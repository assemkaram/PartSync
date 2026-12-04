import { calculateBuildTotals } from '@/lib/buildTotals';
import { ESSENTIAL_CATEGORIES } from '@/lib/navigation';
import { isValidComponentPrice } from '@/lib/offerRanking';

/** How much of the budget each category deserves when no model is available. */
const CATEGORY_SHARE = {
    cpu: 0.2,
    motherboard: 0.1,
    gpu: 0.35,
    ram: 0.08,
    storage: 0.07,
    psu: 0.07,
    case: 0.06,
    cooling: 0.07,
};

/** Essential parts first, then the GPU, then the optional cooler. */
const PICK_ORDER = [
    'cpu',
    'motherboard',
    'gpu',
    'ram',
    'storage',
    'psu',
    'case',
    'cooling',
];

function performanceOf(component) {
    const score = Number(component?.performanceScore);
    return Number.isFinite(score) ? score : 0;
}

function priceOf(component) {
    return Number(component?.price);
}

function bestWithinShare(candidates, remaining, share) {
    const affordable = candidates.filter((component) => priceOf(component) <= remaining);
    if (affordable.length === 0)
        return null;
    const withinShare = affordable.filter((component) => priceOf(component) <= share * 1.15);
    const pool = withinShare.length > 0 ? withinShare : affordable;
    return [...pool].sort(
        (a, b) => performanceOf(b) - performanceOf(a) || priceOf(a) - priceOf(b),
    )[0];
}

/**
 * Deterministic build generator.
 *
 * This is the guaranteed fallback: it never calls Gemini, it only reads the
 * catalogue, and it always returns component IDs that exist. It is intentionally
 * simple — a budget-weighted greedy pick — because a fallback that is clever is
 * also a fallback that can be wrong.
 */
export function fallbackBuild(request, catalogue) {
    const budget = Number(request?.budget);
    const rows = Array.isArray(catalogue) ? catalogue : [];
    const safeBudget = Number.isFinite(budget) && budget > 0 ? budget : 0;

    const byCategory = new Map();
    for (const component of rows) {
        if (!component || !isValidComponentPrice(component))
            continue;
        if (component.stockStatus === 'out_of_stock')
            continue;
        const list = byCategory.get(component.category) ?? [];
        list.push(component);
        byCategory.set(component.category, list);
    }

    const chosen = [];
    let remaining = safeBudget;

    for (const category of PICK_ORDER) {
        const candidates = byCategory.get(category) ?? [];
        if (candidates.length === 0)
            continue;
        const share = safeBudget > 0 ? safeBudget * (CATEGORY_SHARE[category] ?? 0.05) : Number.POSITIVE_INFINITY;
        const pick = bestWithinShare(candidates, remaining, share);
        if (!pick)
            continue;
        chosen.push(pick);
        remaining -= priceOf(pick);
    }

    const totals = calculateBuildTotals(chosen);
    const missingEssential = ESSENTIAL_CATEGORIES.filter(
        (category) => !chosen.some((component) => component.category === category),
    );

    return {
        name: '',
        items: chosen.map((component) => ({
            componentId: component.id,
            category: component.category,
            quantity: 1,
        })),
        explanation: '',
        source: 'fallback',
        missingEssential,
        ...totals,
    };
}
