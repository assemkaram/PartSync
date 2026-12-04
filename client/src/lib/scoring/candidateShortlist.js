import { isValidComponentPrice } from '../offerRanking.js';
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
 * Budget-balanced shortlist for the AI tools.
 *
 * A pure "top by performance" list is useless at a 20,000 EGP budget: every row
 * is either unaffordable or a placeholder. The shortlist therefore reserves half
 * the slots for affordable parts, a quarter for strong performers, and the rest
 * for the best value, then fills any remaining room from the affordable pool.
 */
export function selectBudgetBalancedCandidates(rows, budget, limit = 8) {
    limit = Number.isFinite(Number(limit)) ? Math.max(1, Math.floor(Number(limit))) : 8;
    const total = Number(budget);
    if (!Number.isFinite(total) || total <= 0)
        return [];

    const eligible = uniqueById((rows ?? []).filter((row) => (
        row
        && row.stockStatus !== 'out_of_stock'
        && isValidComponentPrice(row)
        && priceOf(row) <= total
    )));

    if (eligible.length === 0)
        return [];

    const affordable = [...eligible].sort(
        (a, b) => priceOf(a) - priceOf(b) || stale(a) - stale(b),
    );
    const performance = [...eligible].sort(
        (a, b) => performanceOf(b) - performanceOf(a) || stale(a) - stale(b),
    );
    const value = [...eligible].sort(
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
