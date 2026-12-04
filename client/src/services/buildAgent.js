import { calculateBuildTotals } from '@/lib/buildTotals';
import { fallbackBuild } from '@/lib/scoring/fallbackBuild';
import { BUILD_ORDER, ESSENTIAL_CATEGORIES } from '@/lib/navigation';
import { geminiClient } from './ai/client';
import { createToolExecutor } from './aiTools';
import {
    BUILD_TOOLS,
    buildRecoveryPrompt,
    buildSystemPrompt,
    buildUserPrompt,
} from './prompts/buildGenerator';

export const MAX_TOOL_ROUNDS = 4;
export const MAX_OUTPUT_TOKENS = 8_192;
const MAX_TOOL_CALLS = 4;

/** Transport/quota failures must not consume the remaining AI attempts. */
const TERMINAL_ERRORS = ['rate_limited', 'unauthorized', 'not_configured', 'network', 'upstream_timeout'];

const FINALIZE_SCHEMA = {
    type: 'OBJECT',
    properties: {
        name: { type: 'STRING' },
        explanation: { type: 'STRING' },
        items: {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: {
                    category: { type: 'STRING' },
                    componentId: { type: 'STRING' },
                    quantity: { type: 'NUMBER' },
                    reason: { type: 'STRING' },
                },
                required: ['category', 'componentId'],
            },
        },
    },
    required: ['items'],
};

function appendUserText(contents, text) {
    const last = contents[contents.length - 1];
    if (last?.role === 'user'
        && Array.isArray(last.parts)
        && last.parts.length > 0
        && last.parts.every((part) => typeof part?.text === 'string')) {
        last.parts.push({ text });
        return;
    }
    contents.push({ role: 'user', parts: [{ text }] });
}

function parseFinalizeJson(text) {
    const raw = String(text ?? '').trim();
    if (!raw)
        return null;
    const fenced = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(raw);
    const body = (fenced?.[1] ?? raw).trim();
    try {
        return JSON.parse(body);
    }
    catch {
        return null;
    }
}

function functionCalls(parts) {
    return (parts ?? [])
        .filter((part) => part?.functionCall?.name)
        .map((part) => ({
            name: part.functionCall.name,
            args: part.functionCall.args ?? {},
            id: part.functionCall.id ?? null,
        }));
}

function normaliseSelection(payload, executor) {
    const selection = {};
    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    if (rawItems.length) {
        for (const item of rawItems) {
            const component = executor.getComponent(item?.componentId);
            if (!component || component.category !== item?.category)
                continue;
            if (component.stockStatus === 'out_of_stock')
                continue;
            selection[component.category] = component;
        }
        return selection;
    }
    for (const [category, id] of Object.entries(payload ?? {})) {
        const component = executor.getComponent(id);
        if (component && component.category === category && component.stockStatus !== 'out_of_stock')
            selection[category] = component;
    }
    return selection;
}

function toItems(selection) {
    return BUILD_ORDER
        .filter((category) => selection?.[category])
        .map((category) => ({ category, componentId: selection[category].id, quantity: 1 }));
}

function buildResult(result, meta = {}) {
    const selection = result.selection ?? {};
    const chosen = BUILD_ORDER
        .map((category) => selection[category])
        .filter((component) => Boolean(component) && component.stockStatus !== 'out_of_stock');
    const totals = calculateBuildTotals(chosen);
    return {
        name: result.name ?? '',
        explanation: result.explanation ?? '',
        items: toItems(selection),
        selection,
        source: meta.source ?? 'ai',
        toolBreakdown: meta.toolBreakdown ?? {},
        recovery: meta.recovery ?? '',
        ...totals,
    };
}

async function selectBuildFromSnapshot(req, executor, attempt) {
    const snapshot = await executor.getFinalisationSnapshot(req.budget, 10);
    const catalogueText = JSON.stringify(snapshot);
    const prompt = buildRecoveryPrompt(req, catalogueText);
    const base = {
        tier: 'quality',
        model: 'quality',
        systemInstruction: buildSystemPrompt(),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        thinkingLevel: 'MEDIUM',
        signal: req.signal,
    };
    let result;
    if (attempt === 0) {
        result = await geminiClient.structured({ ...base, responseSchema: FINALIZE_SCHEMA });
    }
    else {
        result = await geminiClient.generate(base);
    }
    const payload = result.json ?? parseFinalizeJson(result.text);
    if (!payload)
        throw new Error('invalid_selection_json');
    return {
        selection: normaliseSelection(payload, executor),
        payload,
        text: result.text,
    };
}

async function runToolLoop(request, executor, options, toolBreakdown) {
    const contents = [{ role: 'user', parts: [{ text: buildUserPrompt(request) }] }];
    if (request.refinement)
        appendUserText(contents, request.refinement);

    let forceCatalogue = false;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const result = await geminiClient.generate({
            tier: 'quality',
            model: 'quality',
            systemInstruction: buildSystemPrompt(),
            contents,
            tools: BUILD_TOOLS,
            toolConfig: {
                functionCallingConfig: {
                    mode: 'AUTO',
                    allowedFunctionNames: forceCatalogue
                        ? ['list_components']
                        : ['list_components', 'get_component_details', 'check_compatibility', 'get_build_score', 'suggest_alternatives', 'finalize_build'],
                },
            },
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            thinkingLevel: 'MEDIUM',
            signal: request.signal,
        });
        const calls = functionCalls(result.parts);
        if (calls.length === 0) {
            if (result.text)
                options.onNarration?.(result.text);
            forceCatalogue = true;
            continue;
        }

        contents.push({ role: 'model', parts: result.parts });
        const responseParts = [];
        for (const call of calls.slice(0, MAX_TOOL_CALLS)) {
            toolBreakdown[call.name] = (toolBreakdown[call.name] ?? 0) + 1;
            const output = await executor.execute(call.name, call.args);
            if (call.name === 'finalize_build' && output?.ok)
                return buildResult(output, { source: 'ai', toolBreakdown });
            responseParts.push({
                functionResponse: {
                    name: call.name,
                    response: { result: output },
                    id: call.id,
                },
            });
        }
        contents.push({ role: 'user', parts: responseParts });
    }
    return null;
}

async function recoverWithForcedFinalisation(request, executor, options, issue) {
    const snapshot = await executor.getFinalisationSnapshot(request.budget, 10);
    const catalogueText = JSON.stringify(snapshot);
    const prompt = [
        'FINALISATION RECOVERY OVERRIDE',
        'AUTHORITATIVE RECOVERY CATALOGUE',
        buildRecoveryPrompt(request, catalogueText),
    ].join('\n');
    const result = await geminiClient.generate({
        tier: 'quality',
        model: 'quality',
        systemInstruction: buildSystemPrompt(),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: BUILD_TOOLS,
        toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['finalize_build'] } },
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        thinkingLevel: 'MEDIUM',
        signal: request.signal,
    });
    if (result.text)
        options.onNarration?.(result.text);
    const call = functionCalls(result.parts).find((item) => item.name === 'finalize_build');
    if (!call)
        throw new Error('missing_finalize_build');
    const finalized = await executor.finalizeBuild(call.args);
    if (!finalized.ok)
        throw new Error('invalid_finalize_build');
    return buildResult(finalized, { source: 'ai', recovery: issue, toolBreakdown: {} });
}

/**
 * Generate a build.
 *
 * Order of attempts: complete structured selection → tool loop → previously
 * validated selection → forced finalisation → deterministic fallback. The user
 * always gets a valid build, and the response says which path produced it.
 */
export async function generateBuild(request, options = {}) {
    const executor = createToolExecutor({
        catalogue: options.catalogue ?? null,
        rules: options.rules ?? null,
        build: options.build ?? null,
        budget: request.budget,
        useCase: request.useCase,
    });
    const toolBreakdown = {};
    let recoveryIssue = '';

    try {
        const initialSelection = await selectBuildFromSnapshot(request, executor, 0);
        if (initialSelection && Object.keys(initialSelection.selection).length >= ESSENTIAL_CATEGORIES.length) {
            const finalized = await executor.finalizeBuild({
                items: toItems(initialSelection.selection),
                name: initialSelection.payload?.name,
                explanation: initialSelection.payload?.explanation,
            });
            if (finalized.ok)
                return buildResult(finalized, { source: 'ai', toolBreakdown });
            recoveryIssue = 'initial_selection_rejected';
        }
    }
    catch (error) {
        recoveryIssue = error.message;
        if (TERMINAL_ERRORS.includes(error?.code))
            return fallbackResult(request, options, executor, recoveryIssue, toolBreakdown);
    }

    try {
        const loopResult = await runToolLoop(request, executor, options, toolBreakdown);
        if (loopResult)
            return loopResult;
    }
    catch (error) {
        recoveryIssue = error.message;
        if (TERMINAL_ERRORS.includes(error?.code))
            return fallbackResult(request, options, executor, recoveryIssue, toolBreakdown);
    }

    const validated = executor.getValidatedSelections();
    if (validated.length > 0) {
        const last = validated[validated.length - 1];
        return buildResult(
            { ok: true, selection: last.selection, name: '', explanation: '' },
            { source: 'ai', recovery: recoveryIssue, toolBreakdown },
        );
    }

    try {
        const forced = await recoverWithForcedFinalisation(request, executor, options, recoveryIssue);
        if (forced)
            return forced;
    }
    catch (error) {
        recoveryIssue = error.message;
    }

    return fallbackResult(request, options, executor, recoveryIssue, toolBreakdown);
}

async function fallbackResult(request, options, executor, recoveryIssue, toolBreakdown) {
    const catalogue = options.catalogue ?? await executor.catalogue();
    const fallback = fallbackBuild(request, catalogue);
    const recovery = `recovery: ${recoveryIssue.slice(0, 220)}`.replace(/^recovery: /, '');
    return {
        ...fallback,
        source: 'fallback',
        toolBreakdown,
        recovery,
    };
}
