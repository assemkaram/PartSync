import { isValidComponentPrice } from '../offerRanking.js';
import { isEligibleForBuild } from '../categoryRules.js';
import { valueScore } from './buildScore.js';

/** Stale rows sort after fresh ones when every other signal is equal. */
const stale = (row) => (row?.priceIsStale === true ? 1 : 0);

const priceOf = (row) => Number(row?.price);
const performanceOf = (row) => Number(row?.performanceScore ?? 0);

function take(rows, count) {
    const limit = Math.max(0, Math.ceil(Number(count) || 0));
    return rows.slice(0, limit);
}

function uniqueById(rows) {
    const seen = new Set();
    return rows.filter((row) => {
        if (!row || seen.has(row.id))
            return false;
        seen.add(row.id);
        return true;
    });
}

/**
 * How much of the budget each slot deserves, by use case, as `[min, max]`
 * fractions of the total. For gaming the card is the machine; for a
 * workstation the CPU is.
 */
const SLOT_SHARE = {
    gaming: {
        cpu: [0.12, 0.30],
        motherboard: [0.05, 0.15],
        gpu: [0.25, 0.55],
        ram: [0.05, 0.15],
        storage: [0.03, 0.10],
        psu: [0.04, 0.12],
        case: [0.03, 0.10],
        cooling: [0.02, 0.08],
    },
    ai: {
        cpu: [0.15, 0.35],
        motherboard: [0.05, 0.15],
        gpu: [0.25, 0.55],
        ram: [0.10, 0.25],
        storage: [0.04, 0.12],
        psu: [0.04, 0.12],
        case: [0.03, 0.10],
        cooling: [0.02, 0.08],
    },
    default: {
        cpu: [0.12, 0.32],
        motherboard: [0.05, 0.15],
        gpu: [0.15, 0.50],
        ram: [0.05, 0.18],
        storage: [0.03, 0.12],
        psu: [0.04, 0.12],
        case: [0.03, 0.10],
        cooling: [0.02, 0.08],
    },
};

function bandFor(category, useCase) {
    const table = SLOT_SHARE[useCase] ?? SLOT_SHARE.default;
    return table[category] ?? null;
}

/**
 * Budget-balanced shortlist for the AI tools.
 *
 * A pure "top by performance" list is useless at a 20,000 EGP budget: every row
 * is either unaffordable or a placeholder. The shortlist therefore reserves half
 * the slots for affordable parts, a quarter for strong performers, and the rest
 * for the best value, then fills any remaining room from the affordable pool.
 */
export function selectBudgetBalancedCandidates(rows, budget, limit = 8, options = {}) {
    limit = Number.isFinite(Number(limit)) ? Math.max(1, Math.floor(Number(limit))) : 8;
    const total = Number(budget);
    if (!Number.isFinite(total) || total <= 0)
        return [];

    const eligible = uniqueById((rows ?? []).filter((row) => (
        row
        && row.stockStatus !== 'out_of_stock'
        && isValidComponentPrice(row)
        && priceOf(row) <= total
        // A fan is not a cooler and a case fan is not a chassis.
        && isEligibleForBuild(row)
    )));

    if (eligible.length === 0)
        return [];

    // Keep the rows inside the slot's price band, widened once if the catalogue
    // stocks too few of them; an empty shortlist is worse than an off-band one.
    const band = bandFor(options.category, options.useCase);
    let pool = eligible;
    if (band) {
        const [low, high] = band;
        const inside = (row) => priceOf(row) >= total * low && priceOf(row) <= total * high;
        const banded = eligible.filter(inside);
        if (banded.length >= 2) {
            pool = banded;
        }
        else {
            const widened = eligible.filter((row) => priceOf(row) >= total * low * 0.5 && priceOf(row) <= total * high * 1.5);
            if (widened.length > 0)
                pool = widened;
        }
    }
    const affordablePool = pool;

    const affordable = [...affordablePool].sort(
        (a, b) => priceOf(a) - priceOf(b) || stale(a) - stale(b),
    );
    const performance = [...affordablePool].sort(
        (a, b) => performanceOf(b) - performanceOf(a) || stale(a) - stale(b),
    );
    const value = [...affordablePool].sort(
        (a, b) => valueScore(performanceOf(b), priceOf(b)) - valueScore(performanceOf(a), priceOf(a))
            || priceOf(a) - priceOf(b)
            || stale(a) - stale(b),
    );

    const picked = [];
    const seen = new Set();
    const add = (row) => {
        if (!row || seen.has(row.id) || picked.length >= limit)
            return;
        seen.add(row.id);
        picked.push(row);
    };

    take(affordable, Math.ceil(limit * 0.5)).forEach(add);
    take(performance, Math.ceil(limit * 0.25)).forEach(add);
    take(value, Math.ceil(limit * 0.25)).forEach(add);
    affordable.forEach(add);
    performance.forEach(add);

    return picked.slice(0, limit);
}
