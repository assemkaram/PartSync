import { apiUrl } from '@/lib/apiBase';
import { AIError } from '@/lib/aiError';
import { modelsForTier } from '../models';
import { toGeminiContents } from '../translate';
import { parseGoogleApiError } from './googleError';

/** A first token that takes longer than this is treated as a dead stream. */
export const FIRST_TOKEN_TIMEOUT_MS = 8_000;

const TERMINAL_CODES = new Set(['rate_limited', 'unauthorized', 'not_configured', 'network', 'upstream_timeout', 'cancelled']);

function endpointFor(model, stream) {
    const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    return apiUrl(`/api/ai/v1beta/models/${model}:${method}`);
}

/**
 * Build the REST body. `toolConfig` and `thinkingConfig` are the two fields the
 * agent relies on, so they are forwarded explicitly instead of being lost in a
 * spread of an unknown options object.
 */
function buildRequestBody(req) {
    const { thinkingLevel } = req;
    const generationConfig = {
        ...(req.generationConfig ?? {}),
    };
    if (req.temperature !== undefined)
        generationConfig.temperature = req.temperature;
    if (req.maxOutputTokens !== undefined)
        generationConfig.maxOutputTokens = req.maxOutputTokens;
    if (req.responseMimeType)
        generationConfig.responseMimeType = req.responseMimeType;
    if (req.responseSchema)
        generationConfig.responseSchema = req.responseSchema;

    const body = {
        contents: toGeminiContents(req.contents ?? req.messages ?? []),
        generationConfig: {
            ...generationConfig,
            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
    };
    if (req.systemInstruction)
        body.systemInstruction = { parts: [{ text: req.systemInstruction }] };
    if (req.tools)
        body.tools = req.tools;
    if (req.toolConfig)
        body.toolConfig = req.toolConfig;
    return body;
}

async function safeJson(response) {
    try {
        return await response.json();
    }
    catch {
        return null;
    }
}

async function request(model, req, stream) {
    let response;
    try {
        response = await fetch(endpointFor(model, stream), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildRequestBody({ ...req, model })),
            signal: req.signal,
        });
    }
    catch (error) {
        if (error?.name === 'AbortError')
            throw new AIError('cancelled', { code: 'cancelled', cause: error });
        throw new AIError(error?.message || 'network', { code: 'network', cause: error });
    }

    if (response.status === 429) {
        const payload = await safeJson(response);
        const parsed = parseGoogleApiError(payload, response.headers.get('retry-after'));
        throw new AIError(
            `Google Gemini API rate limit/quota reached: ${parsed.message || 'quota exhausted'}`,
            {
                code: 'rate_limited',
                status: 429,
                retryAfterSeconds: parsed.retryAfterSeconds,
                quotaLabels: parsed.quotaLabels,
            },
        );
    }

    if ([404, 503].includes(response.status)) {
        const upstreamIsGoogle = String(response.headers.get('x-ai-upstream') ?? '').toLowerCase() === 'google';
        throw new AIError(`model ${model} unavailable`, {
            code: upstreamIsGoogle ? 'model_unavailable' : 'upstream_error',
            status: response.status,
        });
    }

    if (response.status === 401 || response.status === 403) {
        throw new AIError('unauthorized', { code: 'unauthorized', status: response.status });
    }
    if (response.status === 503) {
        throw new AIError('not_configured', { code: 'not_configured', status: response.status });
    }
    if (!response.ok) {
        const payload = await safeJson(response);
        const parsed = parseGoogleApiError(payload);
        throw new AIError(parsed.message || `upstream ${response.status}`, {
            code: 'upstream_error',
            status: response.status,
            retryAfterSeconds: parsed.retryAfterSeconds,
            quotaLabels: parsed.quotaLabels,
        });
    }

    return response;
}

function extractParts(payload) {
    const candidate = payload?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const text = parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('');
    return { parts, text };
}

async function readSse(response, onToken, signal) {
    const reader = response.body?.getReader();
    if (!reader)
        return { parts: [], text: '' };

    const decoder = new TextDecoder();
    const firstTokenController = new AbortController();
    const timer = setTimeout(() => firstTokenController.abort(), FIRST_TOKEN_TIMEOUT_MS);
    const combined = AbortSignal.any([signal, firstTokenController.signal].filter(Boolean));

    let buffer = '';
    let text = '';
    const parts = [];
    let sawToken = false;

    try {
        while (true) {
            if (combined.aborted)
                throw new AIError('upstream_timeout', { code: 'upstream_timeout' });
            const { done, value } = await reader.read();
            if (done)
                break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() ?? '';
            for (const frame of frames) {
                for (const line of frame.split(/\r?\n/)) {
                    if (!line.startsWith('data:'))
                        continue;
                    const data = line.slice(5).trim();
                    if (!data || data === '[DONE]')
                        continue;
                    let payload;
                    try {
                        payload = JSON.parse(data);
                    }
                    catch {
                        continue;
                    }
                    const chunk = extractParts(payload);
                    parts.push(...chunk.parts);
                    if (chunk.text) {
                        sawToken = true;
                        clearTimeout(timer);
                        text += chunk.text;
                        onToken?.(chunk.text);
                    }
                }
            }
        }
    }
    finally {
        clearTimeout(timer);
    }

    if (!sawToken)
        throw new AIError('upstream_timeout', { code: 'upstream_timeout' });

    return { parts, text };
}

async function generateContent(req) {
    const response = await request(req.model, req, false);
    const payload = await safeJson(response);
    const { parts, text } = extractParts(payload);
    return { model: req.model, parts, text, raw: payload };
}

async function streamContent(req) {
    const response = await request(req.model, req, true);
    const { parts, text } = await readSse(response, req.onToken, req.signal);
    return { model: req.model, parts, text };
}

/**
 * Try the requested model, then the tier's fallback chain.
 *
 * Only a model-unavailable response (404/503 reported by the Google upstream)
 * rotates. Quota (429), auth, cancellation and network failures surface
 * immediately — retrying them burns the same quota or the user's time.
 */
export async function generate(req) {
    const models = req.model ? [req.model] : modelsForTier(req.tier ?? 'chat');
    let lastError = null;
    for (const model of models) {
        try {
            return await generateContent({ ...req, model });
        }
        catch (error) {
            lastError = error;
            if (TERMINAL_CODES.has(error?.code) || error?.status === 429)
                throw error;
            if (error?.code === 'model_unavailable' || error?.status === 404 || error?.status === 503)
                continue;
            throw error;
        }
    }
    throw lastError ?? new AIError('model unavailable', { code: 'model_unavailable' });
}

/** Streaming variant used by the advisor (real token-by-token output). */
export async function stream(req) {
    const models = req.model ? [req.model] : modelsForTier(req.tier ?? 'chat');
    let lastError = null;
    for (const model of models) {
        try {
            return await streamContent({ ...req, model });
        }
        catch (error) {
            lastError = error;
            if (TERMINAL_CODES.has(error?.code) || error?.status === 429)
                throw error;
            if (error?.code === 'model_unavailable' || error?.status === 404 || error?.status === 503)
                continue;
            throw error;
        }
    }
    throw lastError ?? new AIError('model unavailable', { code: 'model_unavailable' });
}
