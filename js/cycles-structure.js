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
    return P.checkLayer(s.layers[li], s.anchors, s.groundY, { support: sup }).ok;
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
