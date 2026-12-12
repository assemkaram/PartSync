import { calculateBuildTotals } from '@/lib/buildTotals';
import { parseBuildConstraints, vendorAllows, requiredIdsFor } from '../buildConstraints.js';
import { ESSENTIAL_CATEGORIES } from '@/lib/navigation';
import { isEligibleForBuild } from '@/lib/categoryRules';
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
 * The parts a build cannot boot without must agree with each other: no AM4 chip
 * on an AM5 board, no DDR4 on a DDR5 board, no 550 W unit with a card that asks
 * for 800 W. These are the minimum a pick must satisfy given what is already
 * chosen; the full rule engine runs afterwards and remains the authority.
 */
const norm = (value) => (typeof value === 'string' ? value.trim().toUpperCase() : '');

/** Socket a processor or board is built for. */
const socketOf = (component) => norm(component?.specs?.socket);

/** Memory generation, however the row spells it (ramType / type / ddr). */
const ramGenOf = (component) => norm(component?.specs?.ramType ?? component?.specs?.type ?? component?.specs?.ddr);

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

function compatiblePick(component, bySlot) {
    const cpu = bySlot.cpu;
    const board = bySlot.motherboard;
    const ram = bySlot.ram;
    const gpu = bySlot.gpu;
    const psu = bySlot.psu;
    const pcCase = bySlot.case;
    const cooling = bySlot.cooling;

    if (component.category === 'motherboard') {
        const boardSocket = socketOf(component);
        const cpuSocket = socketOf(cpu);
        if (cpuSocket && boardSocket && cpuSocket !== boardSocket)
            return false;
        // A board whose socket is unknown cannot be shown to fit a CPU whose
        // socket is known, so it is not offered for that CPU.
        if (cpuSocket && !boardSocket)
            return false;
        const boardRam = ramGenOf(component);
        const cpuRam = ramGenOf(cpu);
        if (cpuRam && boardRam && cpuRam !== boardRam)
            return false;
    }
    if (component.category === 'ram') {
        const ramGen = ramGenOf(component);
        const wanted = ramGenOf(board) || ramGenOf(cpu);
        if (ramGen && wanted && ramGen !== wanted)
            return false;
    }
    if (component.category === 'psu') {
        const needed = num(gpu?.specs?.recommendedPsu);
        const watts = num(component?.specs?.wattage);
        if (needed && watts && watts < needed)
            return false;
    }
    if (component.category === 'case') {
        // A Micro-ATX board does not fit a Mini-ITX chassis, and a card or a
        // cooler must fit the clearance the chassis states.
        const supported = String(component?.specs?.formFactorSupport ?? '')
            .toUpperCase()
            .split(/[,/|]+/)
            .map((entry) => entry.trim())
            .filter(Boolean);
        const boardForm = norm(board?.specs?.formFactor);
        if (supported.length > 0 && boardForm && !supported.includes(boardForm))
            return false;
        const cardLength = num(gpu?.specs?.length);
        const clearance = num(component?.specs?.maxGpuLength);
        if (cardLength && clearance && clearance < cardLength)
            return false;
        const coolerHeight = num(cooling?.specs?.height);
        const maxCooler = num(component?.specs?.maxCoolerHeight);
        if (coolerHeight && maxCooler && maxCooler < coolerHeight)
            return false;
    }
    if (component.category === 'cooling') {
        const maxCooler = num(pcCase?.specs?.maxCoolerHeight);
        const coolerHeight = num(component?.specs?.height);
        if (maxCooler && coolerHeight && maxCooler < coolerHeight)
            return false;
    }
    return true;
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
        // A part must be the thing its slot needs: the cooling and case buckets
        // also hold case fans and fan trays.
        if (!isEligibleForBuild(component))
            continue;
        const list = byCategory.get(component.category) ?? [];
        list.push(component);
        byCategory.set(component.category, list);
    }

    const chosen = [];
    const bySlot = {};
    let remaining = safeBudget;
    // The notes are requirements: "I want an Intel CPU" rules out every AMD part.
    const constraints = parseBuildConstraints(request?.notes, rows);
    // A CPU whose socket no board can take is not a candidate when another chip
    // of the same brand would work.
    const boardSockets = new Set(
        (byCategory.get('motherboard') ?? []).map((component) => socketOf(component)).filter(Boolean),
    );

    for (const category of PICK_ORDER) {
        const candidates = byCategory.get(category) ?? [];
        if (candidates.length === 0)
            continue;
        const share = safeBudget > 0 ? safeBudget * (CATEGORY_SHARE[category] ?? 0.05) : Number.POSITIVE_INFINITY;
        // Only parts that agree with what is already chosen may fill the slot.
        const compatible = candidates.filter((component) => compatiblePick(component, bySlot));
        // A part the notes named outright wins its slot when it is compatible.
        const requiredIds = requiredIdsFor(constraints, category);
        const requiredPick = requiredIds.length > 0
            ? compatible.find((component) => requiredIds.includes(component.id) && component.price <= remaining)
            : undefined;
        if (requiredPick) {
            chosen.push(requiredPick);
            bySlot[category] = requiredPick;
            remaining -= requiredPick.price;
            continue;
        }
        let vendorOk = compatible.filter((component) => vendorAllows(constraints, component));
        // A brand request gets the whole CPU budget, not the slot's share: the
        // choice is made among the chips that brand offers on a socket this
        // catalogue can build on.
        const brandConstrained = category === 'cpu' && (constraints.cpuVendor || constraints.required.length > 0);
        if (category === 'cpu' && vendorOk.length > 1 && boardSockets.size > 0) {
            const servable = vendorOk.filter((component) => {
                const socket = socketOf(component);
                return socket ? boardSockets.has(socket) : false;
            });
            if (servable.length > 0)
                vendorOk = servable;
        }
        const pick = bestWithinShare(
            vendorOk.length > 0 ? vendorOk : compatible,
            remaining,
            brandConstrained ? remaining : share,
        );
        if (!pick)
            continue;
        chosen.push(pick);
        bySlot[category] = pick;
        remaining -= priceOf(pick);
    }

    /**
     * Re-pick the board from the boards whose socket matches the chosen CPU; if
     * none matches, the build keeps the board it has and the rule engine flags it.
     */
    const cpuSocket = socketOf(bySlot.cpu);
    const boardSocket = socketOf(bySlot.motherboard);
    if (bySlot.cpu && (!bySlot.motherboard || (cpuSocket && boardSocket && cpuSocket !== boardSocket))) {
        const boards = (byCategory.get('motherboard') ?? []).filter((component) => (
            socketOf(component) === cpuSocket
            && component.price <= remaining + priceOf(bySlot.motherboard)
            && compatiblePick(component, { ...bySlot, motherboard: undefined })
        ));
        const replacement = boards.sort((a, b) => priceOf(a) - priceOf(b))[0];
        if (replacement) {
            if (bySlot.motherboard) {
                remaining += priceOf(bySlot.motherboard);
                const at = chosen.indexOf(bySlot.motherboard);
                if (at >= 0)
                    chosen.splice(at, 1);
            }
            chosen.push(replacement);
            bySlot.motherboard = replacement;
            remaining -= priceOf(replacement);
        }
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
