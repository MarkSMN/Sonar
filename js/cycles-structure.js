// Cycles 3D - leg logic beyond the homebase (CYCLES_RULES rule 15).
//
// Pruning: start from a fully legged sculpture and take legs, curved legs and
// bridges away one at a time, in a seeded random order. A removal stays only if
//   - every layer still passes the structure rules, with the layer-aware support
//     rule (front and back layers keep at least one foot; a part with no foot of
//     its own must hold all 3 anchors), and
//   - the whole sculpture still balances: its center of gravity stays at least
//     `margin` mm inside the footprint of all the feet.
// Removing a leg never helps another rule, so one pass leaves a skeleton where
// no further leg can come out. A different order gives a different skeleton.
import * as P from './cycles-parts.js';

export const LEG_MODES = {
    classic: { name: 'Classic (every part on its own legs)', margin: null },
    lean:    { name: 'Lean (prune, 12 mm tip margin)', margin: 12 },
    minimal: { name: 'Minimal (just enough to stand, 4 mm margin)', margin: 4 },
    centipede: { name: 'Centipede (only straight legs, on 75-100% of lenses)', margin: null, straight: true },
};

function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const STRAIGHT_REMOVE = { single: 'none', left_only: 'none', right_only: 'none' };
const legName = (lt) => (typeof lt === 'string' ? lt : lt && lt.type) || 'none';

/** Every removable piece of structure: [{layer, kind, ring|bridge, to}] */
function units(s) {
    const out = [];
    s.layers.forEach((L, li) => {
        L.rings.forEach((r, ri) => {
            const t = legName(r.legType);
            if (STRAIGHT_REMOVE[t]) out.push({ layer: li, kind: 'leg', ring: ri, to: 'none' });
            else if (t === 'double') {            // either half can go first
                out.push({ layer: li, kind: 'leg', ring: ri, to: 'right_only', from: 'double' });
                out.push({ layer: li, kind: 'leg', ring: ri, to: 'left_only', from: 'double' });
            } else if (t.startsWith('curved_') && typeof r.legType === 'string') out.push({ layer: li, kind: 'leg', ring: ri, to: 'none' });
        });
        (L.bridges || []).forEach((b, bi) => out.push({ layer: li, kind: 'bridge', bridge: b }));
    });
    return out;
}

function layerOK(s, li) {
    const sup = P.supportFor(li, s.layers.length, s.anchors);
    return P.checkLayer(s.layers[li], s.anchors, s.groundY, { ...P.PART_RULES, support: sup }).ok;
}

/**
 * Prune a sculpture in place. Returns a report:
 * { removed, kept, margin, before: {legs, bridges}, after: {legs, bridges} }.
 */
export function pruneLegs(s, { margin, seed, frozen = [] }) {
    const count = () => s.layers.reduce((a, L) => {
        L.rings.forEach(r => { const t = legName(r.legType); if (t === 'double') a.legs += 2; else if (t !== 'none') a.legs++; });
        a.bridges += (L.bridges || []).length;
        return a;
    }, { legs: 0, bridges: 0 });
    const before = count();
    const r = rng(seed ^ 0x51ED270B);
    const list = units(s).filter(u => !frozen.includes(u.layer));   // locked layers keep their legs
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }

    let removed = 0;
    for (const u of list) {
        const L = s.layers[u.layer];
        let undo;
        if (u.kind === 'leg') {
            const ring = L.rings[u.ring], was = ring.legType, now = legName(was);
            if (u.from) {
                // u.to = what is left after this unit's half goes ('right_only' = left half removed)
                const keeps = u.to, removesHalf = keeps === 'right_only' ? 'left_only' : 'right_only';
                if (now === 'double') ring.legType = keeps;
                else if (now === removesHalf) ring.legType = 'none';   // this half is the last one left
                else continue;                                           // already gone
            } else ring.legType = u.to;
            undo = () => { ring.legType = was; };
        } else {
            const k = L.bridges.indexOf(u.bridge);
            if (k < 0) continue;
            L.bridges.splice(k, 1);
            undo = () => { L.bridges.splice(k, 0, u.bridge); };
        }
        const ok = layerOK(s, u.layer) && P.sculptureBalance(s).margin >= margin;
        if (ok) removed++; else undo();
    }
    const after = count();
    return { removed, before, after, margin: P.sculptureBalance(s).margin };
}

// ---------------------------------------------------------------------------
// Connecting parts with bridges (Mark, 2026-11-29). A part held by one anchor
// rocks on its rod. The look that works: a bridge from one cluster to another,
// often crossing a third cluster's frame on the way, so the whole layer becomes
// one piece. Bridges first; never a lens where a bridge can do it.
// ---------------------------------------------------------------------------
const USES = {
    single: ['C'], double: ['L', 'R'], left_only: ['L'], right_only: ['R'],
    curved_lc: ['L', 'C'], curved_cr: ['C', 'R'], curved_lr: ['L', 'R'],
};
function usedPoints(L) {
    const used = L.rings.map(r => new Set(USES[legName(r.legType)] || []));
    for (const b of L.bridges || []) { used[b.lens1Index]?.add(b.lens1Position); used[b.lens2Index]?.add(b.lens2Position); }
    return used;
}
function point(ring, pos) {
    const o = P.DIMS.legOffset;
    if (pos === 'L') return { x: ring.x - (ring.radius - o), y: ring.y };
    if (pos === 'R') return { x: ring.x + (ring.radius - o), y: ring.y };
    return { x: ring.x, y: ring.y + (ring.radius - o) };
}
function parts(L, anchors, groundY) {
    return P.analyzeLayer(L, anchors, groundY, { framesGround: false }).components.filter(c => c.rings.length);
}
const weak = (cs) => cs.filter(c => c.anchors.length < 2).length;

/**
 * Add bridges until every part holds 2+ anchors (ideally one piece). Each step
 * tries candidate bridges between lenses of different parts and keeps the one
 * that joins the most (a bridge whose legs or U cross other frames can join
 * three parts at once). Returns the number of bridges added.
 */
export function connectParts(L, anchors, groundY, seed, maxBridges = 4) {
    const r = rng(seed ^ 0x2C1B3C6D);
    let added = 0;
    for (let step = 0; step < maxBridges; step++) {
        const cs = parts(L, anchors, groundY);
        if (cs.length <= 1 || weak(cs) === 0) break;
        const compOf = new Map();
        cs.forEach((c, ci) => c.rings.forEach(ri => compOf.set(ri, ci)));
        const used = usedPoints(L);
        const cands = [];
        for (let i = 0; i < L.rings.length; i++) for (let j = 0; j < L.rings.length; j++) {
            if (i >= j || compOf.get(i) === compOf.get(j)) continue;
            const ci = cs[compOf.get(i)], cj = cs[compOf.get(j)];
            if (ci.anchors.length >= 2 && cj.anchors.length >= 2) continue;   // only bridges that help a weak part
            for (const p1 of ['L', 'C', 'R']) for (const p2 of ['L', 'C', 'R']) {
                if (used[i].has(p1) || used[j].has(p2)) continue;
                const a = point(L.rings[i], p1), b = point(L.rings[j], p2);
                const ar = Math.abs(b.x - a.x) / 2, acy = groundY - ar;
                if (ar < 2 || !(acy > L.rings[i].y + L.rings[i].radius && acy > L.rings[j].y + L.rings[j].radius)) continue;
                cands.push({ lens1Index: i, lens1Position: p1, lens2Index: j, lens2Position: p2 });
            }
        }
        for (let k = cands.length - 1; k > 0; k--) { const q = Math.floor(r() * (k + 1)); [cands[k], cands[q]] = [cands[q], cands[k]]; }
        let best = null;
        const before = weak(cs) * 100 + cs.length;
        let sinceBest = 0;
        for (const b of cands.slice(0, 60)) {
            if (best && ++sinceBest > 8) break;                              // good enough: a few more tries for a better join
            L.bridges.push(b);
            const chk = P.checkLayer(L, anchors, groundY);                  // no crowding, no dangling, ...
            if (chk.ok) {
                const after = chk.parts;                                     // same analysis, no second pass
                const score = before - (weak(after) * 100 + after.length);
                if (score > 0 && (!best || score > best.score)) { best = { b, score }; sinceBest = 0; }
            }
            L.bridges.pop();
        }
        if (!best) break;
        L.bridges.push(best.b);
        added++;
    }
    if (added) L.connectingBridges = (L.connectingBridges || 0) + added;
    return added;
}

/**
 * Centipede legs (Mark, 2026-11-29: "only straight legs ... on 75%-100% of the
 * frames, centipede like"). Every leg in the layer is straight (single, double,
 * left or right), no curved legs and no bridges, and 75-100% of its lenses get
 * legs. Legs that cross a lens below are cut there (rule 12), so long legs thread
 * through the piece. Tries assignments until the layer passes every rule;
 * returns false (layer unchanged) if none does.
 */
const STRAIGHT = ['single', 'single', 'double', 'double', 'left_only', 'right_only'];
const OUTER = 10;     // mm: a lens this close to the layer's outer edge counts as outermost
export function centipedeLayer(L, anchors, groundY, seed) {
    const n = L.rings.length;
    if (!n) return false;
    const r = rng(seed ^ 0x1F123BB5);
    const keep = { rings: L.rings.map(q => [q.legType, q.adjacentRingIndex]), bridges: L.bridges };
    const left = Math.min(...L.rings.map(q => q.x - q.radius)), right = Math.max(...L.rings.map(q => q.x + q.radius));
    for (let t = 0; t < 60; t++) {
        const want = Math.min(n, Math.max(1, Math.ceil((0.75 + r() * 0.25) * n - 1e-9)));
        const order = L.rings.map((_, i) => i).sort(() => r() - 0.5);
        const legged = new Set(order.slice(0, want));
        L.rings.forEach((q, i) => { q.adjacentRingIndex = -1; q.legType = legged.has(i) ? STRAIGHT[Math.floor(r() * STRAIGHT.length)] : 'none'; });
        // no leg on the outside edge of the outermost lenses (Mark: it boxes the piece
        // in) - their legs step in to the center or the inside edge
        L.rings.forEach(q => {
            const outL = q.x - q.radius <= left + OUTER, outR = q.x + q.radius >= right - OUTER;
            if (!outL && !outR) return;
            if (q.legType === 'double' || (outL && q.legType === 'left_only') || (outR && q.legType === 'right_only')) {
                q.legType = outL && outR ? 'single' : r() < 0.5 ? 'single' : outL ? 'right_only' : 'left_only';
            }
        });
        L.bridges = [];
        if (P.checkLayer(L, anchors, groundY, P.PART_RULES).ok) { L.centipede = +(want / n).toFixed(2); return true; }
    }
    L.rings.forEach((q, i) => { [q.legType, q.adjacentRingIndex] = keep.rings[i]; });
    L.bridges = keep.bridges;
    return false;
}
