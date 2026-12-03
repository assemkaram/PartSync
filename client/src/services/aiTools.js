import { loadCatalogueForAI } from '@/hooks/useComponents';
import { calculateBuildScore } from '@/lib/scoring/buildScore';
import { selectBudgetBalancedCandidates } from '@/lib/scoring/candidateShortlist';
import { evaluateCompatibility } from '@/lib/compatibility/engine';
import { BUILD_ORDER, ESSENTIAL_CATEGORIES } from '@/lib/navigation';
import { getCompatibilityRules } from '@/services/componentsService';

const CANDIDATES_PER_CATEGORY = 12;

const defaultCatalogueLoader = (category) => loadCatalogueForAI(category);

function compact(component) {
    return {
        id: component.id,
        category: component.category,
        name: component.name,
        brand: component.brand,
        price: component.price,
        currency: component.currency,
        performanceScore: component.performanceScore,
        stockStatus: component.stockStatus,
        specs: component.specs,
    };
}

/**
 * The only bridge between the model and the application.
 *
 * Every catalogue read is bounded and budget-balanced, every compatibility and
 * score call goes through the deterministic engines, and finalisation is checked
 * against what this run actually exposed. The model cannot name a part it has
 * not seen.
 */
class ToolExecutor {
    constructor({ catalogue = null, rules = null, build = null, budget = 60_000, useCase = 'gaming', getCatalogue = defaultCatalogueLoader } = {}) {
        this.budget = budget;
        this.useCase = useCase;
        this.build = build ?? {};
        this.getCatalogue = getCatalogue;
        this.providedCatalogue = catalogue;
        this.providedRules = rules;
        this.rulesPromise = null;
        this.categoryCache = new Map();
        this.seen = new Map();
        this.seenCategories = new Map();
        this.validatedSelections = [];
        this.lastScore = null;
        this.lastCompatibility = null;
    }

    async rules() {
        if (this.providedRules)
            return this.providedRules;
        if (!this.rulesPromise)
            this.rulesPromise = getCompatibilityRules();
        return this.rulesPromise;
    }

    async catalogue(category) {
        if (this.providedCatalogue) {
            return category
                ? this.providedCatalogue.filter((component) => component.category === category)
                : this.providedCatalogue;
        }
        const key = category ?? 'all';
        if (!this.categoryCache.has(key))
            this.categoryCache.set(key, await this.getCatalogue(category));
        return this.categoryCache.get(key);
    }

    async listComponents({ category, budget = this.budget } = {}) {
        if (!category || !BUILD_ORDER.includes(category))
            return { category: category ?? null, candidates: [] };
        const perCategory = CANDIDATES_PER_CATEGORY;
        const shortlist = selectBudgetBalancedCandidates(await this.catalogue(category), budget, perCategory);
        for (const component of shortlist) {
            this.seen.set(component.id, component);
            this.seenCategories.set(category, (this.seenCategories.get(category) ?? 0) + 1);
        }
        return { category, candidates: shortlist.map(compact) };
    }

    hasSeen(id) {
        return this.seen.has(id);
    }

    getComponent(id) {
        return this.seen.get(id) ?? null;
    }

    getSeenCategoryCounts() {
        return Object.fromEntries(this.seenCategories.entries());
    }

    rememberValidatedSelection(selection, meta = {}) {
        this.validatedSelections.push({ selection: { ...selection }, meta });
    }

    getValidatedSelections() {
        return [...this.validatedSelections];
    }

    async getFinalisationSnapshot(budget, perCategory = 12) {
        const snapshot = {};
        for (const category of BUILD_ORDER) {
            const rows = await this.catalogue(category);
            const shortlist = selectBudgetBalancedCandidates(rows, budget, perCategory);
            if (shortlist.length === 0)
                continue;
            for (const component of shortlist) {
                this.seen.set(component.id, component);
                this.seenCategories.set(category, (this.seenCategories.get(category) ?? 0) + 1);
            }
            snapshot[category] = shortlist.map(compact);
        }
        return snapshot;
    }

    resolveItems(selection) {
        const byCategory = {};
        for (const [category, id] of Object.entries(selection ?? {})) {
            const component = this.getComponent(id);
            if (component && component.category === category)
                byCategory[category] = component;
        }
        return byCategory;
    }

    async checkCompatibility(items) {
        const rules = await this.rules();
        const report = evaluateCompatibility(items, rules);
        this.lastCompatibility = report;
        return report;
    }

    async getBuildScore(items, useCase = this.useCase) {
        const rules = await this.rules();
        const compatibility = this.lastCompatibility ?? evaluateCompatibility(items, rules);
        const list = Object.values(items ?? {});
        const totalPrice = list.reduce((sum, component) => sum + (Number(component?.price) || 0), 0);
        const totalWatts = list.reduce((sum, component) => sum + (Number(component?.powerDrawWatts) || 0), 0);
        const score = calculateBuildScore({
            items,
            compatibility,
            totalPrice,
            totalWatts,
            useCase,
            budget: this.budget,
        });
        this.lastScore = score;
        return { ...score, totalPrice, totalWatts };
    }

    async suggestAlternatives({ category, budget } = {}) {
        if (!category || !BUILD_ORDER.includes(category))
            return { category: category ?? null, alternatives: [] };
        const rows = await this.catalogue(category);
        const shortlist = selectBudgetBalancedCandidates(rows, budget ?? this.budget, 3);
        for (const component of shortlist)
            this.seen.set(component.id, component);
        return { category, alternatives: shortlist.map(compact) };
    }

    getBuild() {
        return this.build;
    }

    async finalizeBuild(payload) {
        const items = Array.isArray(payload?.items) ? payload.items : [];
        const selection = {};
        const rejected = [];
        for (const item of items) {
            const component = this.getComponent(item?.componentId);
            if (!component || component.category !== item?.category) {
                rejected.push(item?.componentId ?? null);
                continue;
            }
            if (component.stockStatus === 'out_of_stock') {
                rejected.push(component.id);
                continue;
            }
            selection[item.category] = component;
        }
        if (rejected.length > 0)
            return { ok: false, rejected };
        const missing = ESSENTIAL_CATEGORIES.filter((category) => !selection[category]);
        if (missing.length > 0)
            return { ok: false, rejected: [], missing };
        const score = await this.getBuildScore(selection);
        this.rememberValidatedSelection(selection, { source: 'finalize_build', score: score.total });
        return {
            ok: true,
            selection,
            score,
            name: String(payload?.name ?? '').trim(),
            explanation: String(payload?.explanation ?? '').trim(),
        };
    }

    async execute(name, args = {}) {
        switch (name) {
            case 'list_components':
                return this.listComponents(args);
            case 'get_component_details': {
                const component = this.getComponent(args.id);
                return component ? compact(component) : { error: 'unknown_component' };
            }
            case 'check_compatibility':
                return this.checkCompatibility(this.resolveItems(args.items));
            case 'get_build_score':
                return this.getBuildScore(this.resolveItems(args.items), args.useCase ?? this.useCase);
            case 'suggest_alternatives':
                return this.suggestAlternatives(args);
            case 'get_build':
                return this.getBuild();
            case 'finalize_build':
                return this.finalizeBuild(args);
            default:
                return { error: 'unknown_tool' };
        }
    }
}

/** Factory kept separate so pages/agents do not depend on the constructor shape. */
export function createToolExecutor(options) {
    return new ToolExecutor(options);
}
