// Cycles 3D - Lens count: Full / Medium / Sparse (Mark, 2026-12-26).
//
// A layer is made as always, then lenses are taken out one at a time, mostly the
// smallest first, as long as the layer still passes every structure rule (all 3
// anchors held, nothing floating, no leg in the air). So a sparse piece keeps the
// gesture of its layout and strategy; only what it can stand without is gone.
// Each layer gets its own target, so the frames of one piece differ.
// Full does nothing: every older seed stays exactly as it was.
//
// Up to 18 (Mark, 2026-12-27: "the 30 lens comps are totally unusable") is the default
// for new pieces. A piece with 18 lenses or fewer is untouched; a fuller one loses lenses,
// mostly the smallest. Each seed has its own number to stop at (9 to 18), and its own idea of
// which layers give the most, so full pieces don't all end up at 18 or thin out the same way.
import * as P from './cycles-parts.js';
import { connectParts } from './cycles-structure.js';

export const COUNT_MODES = {
    capped: { name: 'Up to 18 lenses', max: 18 },
    full:   { name: 'No limit (as before)' },
    medium: { name: 'Medium (about 12 lenses)', keep: [3, 5], suspend: [0, 2] },
    sparse: { name: 'Sparse (about 8 lenses)', keep: [2, 3], suspend: [0, 1] },
};

const RELEG = 10;            // new sets of legs to try before a lens has to stay
function rng(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const legName = (t) => (typeof t === 'string' ? t : (t && t.type) || 'none');

/** Layer L without lens k (bridges to it go too; legs that leaned on it stand straight). */
function without(L, k) {
    const at = (i) => (i > k ? i - 1 : i);
    const rings = L.rings.filter((_, i) => i !== k).map(q => {
        const c = { ...q };
        if (legName(c.legType) === 'curved_adjacent') {
            if (c.adjacentRingIndex === k) { c.legType = 'single'; c.adjacentRingIndex = -1; }
            else c.adjacentRingIndex = at(c.adjacentRingIndex);
        }
        return c;
    });
    const bridges = (L.bridges || []).filter(b => b.lens1Index !== k && b.lens2Index !== k)
        .map(b => ({ ...b, lens1Index: at(b.lens1Index), lens2Index: at(b.lens2Index) }));
    return { ...L, rings, bridges };
}

/** The same lenses on new legs (the homebase's own leg logic): others can then carry what a lost lens held. */
function releg(engine, L, s, li, r) {
    const N = legsFrom(engine, L, s, li, r);
    return { ...L, bridges: N.bridges || [], legStrategy: N.legStrategy ?? L.legStrategy,
        rings: L.rings.map((q, i) => ({ ...q, legType: N.rings[i].legType, adjacentRingIndex: N.rings[i].adjacentRingIndex ?? -1 })) };
}
const legsFrom = (engine, L, s, li, r) => engine.legsForLayer({ rings: L.rings, anchors: s.anchors, workspace: s.workspace,
    legStrategy: Math.floor(r() * engine.LEG_STRATEGIES.length), seed: Math.floor(r() * 4294967296), index: li });

export const lensTotal = (s) => s.layers.reduce((n, L) => n + L.rings.length, 0);

/**
 * If s has more than `max` lenses, take lenses out (in place) toward this seed's own number,
 * AIM_LOW to max. Returns true if it is at max or under.
 * frozen = layers to leave alone. done = the piece is finished (bridged, with suspended
 * lenses): the full part rules apply and legs are kept, only bridges may be added.
 */
const AIM_LOW = 9;
export function capLenses(engine, s, max, seed, { frozen = [], done = false } = {}) {
    if (lensTotal(s) <= max) return true;
    const r = rng((seed ^ 0xCA9018) >>> 0);
    const aim = AIM_LOW + Math.floor(r() * (max - AIM_LOW + 1)), give = s.layers.map(() => 0.5 + 1.2 * r());
    const ok = (L) => L.rings.length > 0 && P.checkLayer(L, s.anchors, s.groundY, done ? P.PART_RULES : undefined).ok;
    const order = s.layers.flatMap((L, li) => (L.failed || frozen.includes(li) ? [] : L.rings.filter(q => !q.statement).map(q => ({ li, x: q.x, y: q.y, k: q.radius * give[li] * (0.55 + 0.9 * r()) })))).sort((a, b) => a.k - b.k);
    for (let pass = 0; pass < 3 && lensTotal(s) > aim; pass++) {
        const before = lensTotal(s);
        for (const o of order) {
            if (lensTotal(s) <= aim) break;
            const L = s.layers[o.li], k = L.rings.findIndex(q => q.x === o.x && q.y === o.y);
            if (k < 0 || L.rings.length <= 2) continue;                       // every layer keeps two
            let T = without(L, k), good = ok(T);
            if (!good && done) { connectParts(T, s.anchors, s.groundY, Math.floor(r() * 1e9), 2); good = ok(T); }
            for (let t = 0; !good && !done && t < RELEG; t++) { T = releg(engine, T, s, o.li, r); good = ok(T); }
            if (!good) continue;
            const n = T.rings.filter(q => q.suspended).length;
            if (n) T.suspended = n; else delete T.suspended;
            s.layers[o.li] = T;
        }
        if (lensTotal(s) === before) break;
    }
    return lensTotal(s) <= max;
}

/** Thin every layer of s (in place) to its target. Returns how many lenses went. */
export function thinLenses(engine, s, mode, seed) {
    const m = COUNT_MODES[mode];
    if (!m || !m.keep) return 0;
    let gone = 0;
    s.layers.forEach((L0, li) => {
        if (L0.failed) return;
        const r = rng((seed ^ (0x7A11 + li * 7919)) >>> 0);
        const want = m.keep[0] + Math.floor(r() * (m.keep[1] - m.keep[0] + 1));
        // small ones first, loosely: now and then a small accent outlives a bigger lens
        let L = { ...L0, rings: L0.rings.map(q => ({ ...q, _k: q.radius * (0.55 + 0.9 * r()) })) };
        for (let pass = 0; pass < 3 && L.rings.length > want; pass++) {
            const before = L.rings.length;
            for (const q of [...L.rings].sort((a, b) => a._k - b._k)) {
                if (L.rings.length <= want) break;
                if (q.statement) continue;
                const k = L.rings.findIndex(x => x.x === q.x && x.y === q.y && x.radius === q.radius);
                let T = without(L, k), ok = T.rings.length && P.checkLayer(T, s.anchors, s.groundY).ok;
                for (let t = 0; !ok && T.rings.length && t < RELEG; t++) { T = releg(engine, T, s, li, r); ok = P.checkLayer(T, s.anchors, s.groundY).ok; }
                if (ok) { L = T; gone++; }
            }
            if (L.rings.length === before) break;              // what is left is holding the layer up
        }
        L.rings.forEach(q => { delete q._k; });
        s.layers[li] = L;
    });
    return gone;
}
