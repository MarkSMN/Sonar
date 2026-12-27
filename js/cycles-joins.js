// Cycles 3D - no two layers held together by a lone U (Mark, 2026-12-27; rule 33).
//
// From the first full print (1951461893): on two of its layers one giant U was the only thing joining the left side to
// the right, and the whole piece wobbled. "It's like a giant U shape and there's not enough to support." A layer like
// that needs a second connection, to an anchor or to another lens. One such layer in a piece is allowed, two are not.
//
// New pieces only: style.joins = 'firm' (links carry &joins=firm). Without it a seed gives what it always gave.
import * as P from './cycles-parts.js';
import { weightCheck, quickSway } from './cycles-weight.js';
const D = P.DIMS, aR = D.anchorDiameter / 2;
/** wide: a U narrower than this is stiff enough alone (the two that failed were 70 and 93 mm; 40 is Claude's estimate). */
export const JOIN_RULES = { wide: 40, layers: 1, straight: 76 };

// which points of a path (leg or U) touch a lens frame, an anchor, a leg or another U
function hits(e, o) {
    const out = [], n = e.p.length;
    for (let i = 0; i < n; i++) {
        const [x, y] = e.p[i]; let on;
        if (o.k === 'lens') { const d = Math.hypot(x - o.x, y - o.y); on = d < o.r + 0.6 && d > o.r - D.frameWall - 0.6; }
        else if (o.k === 'anchor') on = Math.hypot(x - o.x, y - o.y) < aR + 0.5;
        else if (o.k === 'leg') on = Math.abs(x - o.x) < 1.1 && y > o.y0 - 0.6 && y < o.y1 + 0.6;
        else on = y >= o.y - 0.6 && Math.abs(Math.hypot(x - o.x, y - o.y) - o.r) < 1.1;
        if (on) out.push(i);
    }
    return out;
}
const solid = (e) => e.k === 'lens' || e.k === 'anchor';
function touch(a, b) {
    if (solid(a) && solid(b)) {
        if (a.k === 'anchor' && b.k === 'anchor') return false;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (a.k === b.k) return d < a.r + b.r + 0.3 && d > Math.abs(a.r - b.r) - D.frameWall;
        return Math.abs(d - (a.k === 'lens' ? a.r : b.r)) < aR + 0.3;
    }
    return solid(a) ? hits(b, a).length > 0 : hits(a, b).length > 0;
}

/** The wide Us that are the only link between two parts of a layer: [{src, width, sides: [[lens indexes], [lens indexes]]}]. */
export function loneBridges(L, anchors, groundY, wide = JOIN_RULES.wide) {
    const g = P.layerGeometry(L, groundY), E = [];
    if (!g.arcs.some(a => a.r * 2 > wide)) return [];
    L.rings.forEach((q, i) => E.push({ k: 'lens', i, x: q.x, y: q.y, r: q.radius }));
    anchors.forEach((a, i) => E.push({ k: 'anchor', i, x: a.x, y: a.y }));
    for (const l of g.legs) { const x = l.x0 + l.w / 2, m = Math.max(1, Math.ceil(l.h / 0.5)); E.push({ k: 'leg', x, y0: l.y0, y1: l.y0 + l.h, p: Array.from({ length: m + 1 }, (_, i) => [x, l.y0 + l.h * i / m]) }); }
    for (const a of g.arcs) { const m = Math.ceil(Math.PI * a.r / 0.5); E.push({ k: 'arc', src: a.src, x: a.cx, y: a.cy, r: a.r, p: Array.from({ length: m + 1 }, (_, i) => [a.cx - a.r * Math.cos(Math.PI * i / m), a.cy + a.r * Math.sin(Math.PI * i / m)]) }); }
    const N = E.length, adj = E.map(() => []);
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (touch(E[i], E[j])) { adj[i].push(j); adj[j].push(i); }
    const out = [];
    E.forEach((e, i) => {
        if (e.k !== 'arc' || e.r * 2 <= wide) return;
        const seen = new Set(), parts = [];
        for (const s of adj[i]) if (!seen.has(s)) {
            const st = [s], lens = []; seen.add(s);
            while (st.length) { const k = st.pop(); if (E[k].k === 'lens') lens.push(E[k].i); for (const j of adj[k]) if (j !== i && !seen.has(j)) { seen.add(j); st.push(j); } }
            if (lens.length) parts.push(lens);          // a side with no lens is only this U's own foot
        }
        if (parts.length > 1) out.push({ src: e.src, width: e.r * 2, sides: parts });
    });
    return out;
}

/** How many layers of a piece hang together by a lone U. */
export const loneLayers = (s) => s.layers.map((L, i) => (loneBridges(L, s.anchors, s.groundY).length ? i : -1)).filter(i => i >= 0);
export const joinsOk = (s) => s.layers.length < 2 || loneLayers(s).length <= JOIN_RULES.layers;

const hookX = (q, p) => (p === 'L' ? q.x - q.radius + D.legOffset : p === 'R' ? q.x + q.radius - D.legOffset : q.x);
// every second connection for one layer, shortest first: a U from one side to the other, or a straight leg from a
// lens on one side down through a lens on the other
function options(s, li) {
    const L = s.layers[li], R = L.rings, G = s.groundY, out = [], used = new Set();
    for (const b of loneBridges(L, s.anchors, G)) for (let a = 0; a < b.sides.length; a++) for (let c = a + 1; c < b.sides.length; c++) for (const i of b.sides[a]) for (const j of b.sides[c]) {
        for (const p of 'LCR') for (const q of 'LCR') {
            const x1 = hookX(R[i], p), x2 = hookX(R[j], q), r = Math.abs(x1 - x2) / 2, key = [i + p, j + q].sort().join();
            if (r < 4 || used.has(key)) continue; used.add(key);
            const y1 = R[i].y + (p === 'C' ? R[i].radius : 0), y2 = R[j].y + (q === 'C' ? R[j].radius : 0);
            out.push({ li, len: (G - r - y1) + (G - r - y2) + Math.PI * r, bridge: { lens1Index: i, lens1Position: p, lens2Index: j, lens2Position: q } });
        }
        for (const [u, v] of [[i, j], [j, i]]) if (R[u].legType === 'none' && !R[u].bloom) for (const [t, p] of [['single', 'C'], ['left_only', 'L'], ['right_only', 'R']]) {
            const x = hookX(R[u], p), y = R[u].y + (p === 'C' ? R[u].radius : 0), d = Math.abs(x - R[v].x);
            if (d >= R[v].radius - 0.6 || R[v].y < y) continue;
            const stops = [y, G, ...s.anchors.filter(a => Math.abs(a.x - x) < 2.6 && a.y > y).map(a => a.y)];
            for (const w of R) { const e = Math.abs(w.x - x); if (e < w.radius) { const h = Math.sqrt(w.radius ** 2 - e * e); for (const z of [w.y - h, w.y + h]) if (z > y && z < G) stops.push(z); } }
            stops.sort((m, n) => m - n);
            const key = u + t;
            if (used.has(key) || stops.some((z, k) => k && z - stops[k - 1] > JOIN_RULES.straight)) continue; used.add(key);
            out.push({ li, len: G - y, leg: { i: u, t } });
        }
    }
    return out.sort((m, n) => m.len - n.len);
}

// does the added line stay out of a Window's opening?
function clearOf(o, L, G, n) {
    if (!o) return true;
    const g = P.layerGeometry(L, G), src = `B${n}`, r = (o.r ?? o.radius) - 1;
    return !g.legs.some(l => l.src === src && Math.abs(l.x0 + l.w / 2 - o.x) < r && Math.hypot(l.x0 + l.w / 2 - o.x, Math.max(l.y0, Math.min(l.y0 + l.h, o.y)) - o.y) < r)
        && !g.arcs.some(a => a.src === src && Array.from({ length: 25 }, (_, i) => Math.PI * i / 24).some(t => Math.hypot(a.cx + a.r * Math.cos(t) - o.x, a.cy + a.r * Math.sin(t) - o.y) < r));
}

/**
 * Give layers held by a lone U a second connection until at most one is left. Changes s; frozen layers are left alone.
 * Of the 4 shortest connections per layer that keep every rule, the one that steadies the piece most. false = no room for one.
 */
export function firmUp(s, frozen = []) {
    if (s.layers.length < 2) return true;
    for (let turn = 0; turn < 6; turn++) {
        const lone = loneLayers(s);
        if (lone.length <= JOIN_RULES.layers) return true;
        const pruned = s.legs && s.legs !== 'classic', pick = [];
        for (const li of lone) {
            if (frozen.includes(li)) continue;
            const L = s.layers[li], opts = pruned ? { ...P.PART_RULES, support: P.supportFor(li, s.layers.length, s.anchors) } : { ...P.PART_RULES }, before = loneBridges(L, s.anchors, s.groundY).length, tight = P.crowdedLegs(L, s.groundY).length;
            let kept = 0;
            for (const o of options(s, li)) {
                const c = JSON.parse(JSON.stringify(L));
                if (o.bridge) (c.bridges = c.bridges || []).push(o.bridge); else c.rings[o.leg.i].legType = o.leg.t;
                if (o.bridge && !clearOf(s.opening, c, s.groundY, c.bridges.length)) continue;
                if (P.crowdedLegs(c, s.groundY).length > tight || loneBridges(c, s.anchors, s.groundY).length >= before || !P.checkLayer(c, s.anchors, s.groundY, opts).ok) continue;
                pick.push({ ...o, c });
                if (++kept === 4) break;
            }
        }
        const put = (o) => ({ ...s, layers: s.layers.map((L, i) => (i === o.li ? o.c : L)) });
        const rank = pick.filter(o => P.checkSculpture(put(o)).ok).map(o => ({ ...o, sway: quickSway(put(o)) })).sort((m, n) => m.sway - n.sway);
        const best = s.minimal ? rank.find(o => weightCheck(put(o)).ok) : rank[0];
        if (!best) return false;
        s.layers[best.li] = best.c;
        (s.joined = s.joined || []).push(best.li + 1);
    }
    return joinsOk(s);
}
