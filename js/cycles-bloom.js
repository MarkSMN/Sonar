// Cycles 3D - Bloom layout (Mark, 2026-12-27, from the composition studies: pieces 227-231).
//
// A tight heap of very different sizes, overlapping through the three layers: one
// big lens at the back, medium and small ones in front, and one small lens - the
// bloom - floating off the top. The bloom's stem is a leg that runs up along the
// side of a lens in its own layer and keeps going.
//
// The whole piece is solved at once (lenses, then 3 anchors, then legs), because
// the heap, the bloom and the leg limits depend on each other. Mark's rules:
//   - a bloom may stand on one leg if it is 38 mm across or less and its free
//     stem is under 38 mm (to be proven in print);
//   - any other touching group with a lens of 30 mm or more needs feet on both
//     sides of its weight, set apart;
//   - no straight leg runs more than 76 mm without a frame or an anchor bracing
//     it (curved legs: 125 mm, an estimate);
//   - one bloom, never on the edge of the piece, never singled out by color;
//   - tight side to side, and no knots of small overlapping lenses.
// Every layer also passes P.checkLayer, and the piece P.checkSculpture.
import * as P from './cycles-parts.js';
import { connectParts } from './cycles-structure.js';

export const BLOOM_RULES = { size: 38, stem: 38, straight: 76, curved: 125, bigLens: 15 };

const aR = P.DIMS.anchorDiameter / 2, OFF = P.DIMS.legOffset;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const rng = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ------------------------------------------------------------------ strength
/** Free length of the bloom's stem: from its middle down to the first frame of its layer, or anchor, on the line. */
export function stemLength(L, i, anchors, groundY) {
    const q = L.rings[i], x = q.x + (q.bloom === 'left_only' ? -1 : 1) * (q.radius - OFF);
    let y1 = groundY;
    L.rings.forEach((k, j) => { const d = Math.abs(k.x - x); if (j !== i && d < k.radius) { const t = k.y - Math.sqrt(k.radius ** 2 - d * d); if (t > q.y) y1 = Math.min(y1, t); } });
    for (const a of anchors) if (Math.abs(a.x - x) < 2.6 && a.y > q.y) y1 = Math.min(y1, a.y);
    return y1 - q.y;
}

/** The bloom takes the color of the lens its stem runs along - it is never singled out by color. */
export function bloomColor(L) {
    for (const q of L.rings) if (q.bloom) {
        const x = q.x + (q.bloom === 'left_only' ? -1 : 1) * (q.radius - OFF);
        const host = L.rings.filter(k => k !== q && k.y > q.y && Math.abs(k.x - x) < k.radius).sort((a, b) => a.y - a.radius - (b.y - b.radius))[0];
        if (host) q.color = host.color;
    }
}

/** null if a leg is too long or a big lens stands on one leg; else the longest free leg (mm). */
export function layerStrength(L, anchors, groundY) {
    const g = P.layerGeometry(L, groundY), R = L.rings, n = R.length, grp = R.map((_, i) => i), root = (i) => (grp[i] === i ? i : root(grp[i]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (dist(R[i], R[j]) < R[i].radius + R[j].radius + 0.3) grp[root(i)] = root(j);
    for (let i = 0; i < n; i++) if (R[i].bloom && (R[i].radius * 2 > BLOOM_RULES.size || !(stemLength(L, i, anchors, groundY) < BLOOM_RULES.stem))) return null;
    const feet = R.map(() => []);
    let worst = 0;
    for (const l of g.legs) {
        const x = l.x0 + l.w / 2, low = l.y0 + l.h;
        const U = g.arcs.some(a => Math.abs(Math.abs(x - a.cx) - a.r) < 0.7 && Math.abs(low - a.cy) < 1), end = U ? groundY : low;
        const id = parseInt(l.src.slice(1), 10) - 1;
        if (l.src[0] === 'L') feet[root(id)].push(x);
        else {
            const b = L.bridges[id];
            for (const i of [b.lens1Index, b.lens2Index]) if ([R[i].x, R[i].x - R[i].radius + OFF, R[i].x + R[i].radius - OFF].some(v => Math.abs(v - x) < 0.1)) feet[root(i)].push(x);
        }
        // a leg running along a frame's wall carries that lens too
        R.forEach((q, i) => { if (Math.abs(Math.abs(q.x - x) - (q.radius - OFF)) < 0.1 && l.y0 < q.y - 1 && end > q.y + 1) feet[root(i)].push(x); });
        const ys = [l.y0, end];
        for (const a of anchors) if (Math.abs(a.x - x) < 2.6 && a.y > l.y0 && a.y < end) ys.push(a.y);
        for (const q of R) { const d = Math.abs(q.x - x); if (d < q.radius) { const h = Math.sqrt(q.radius ** 2 - d * d); for (const y of [q.y - h, q.y + h]) if (y > l.y0 && y < end) ys.push(y); } }
        ys.sort((a, b) => a - b);
        let free = 0;
        for (let i = 1; i < ys.length; i++) free = Math.max(free, ys[i] - ys[i - 1]);
        if (free > (U ? BLOOM_RULES.curved : BLOOM_RULES.straight)) return null;
        worst = Math.max(worst, free * (U ? 0.75 : 1));
    }
    for (let i = 0; i < n; i++) if (root(i) === i) {
        const m = R.filter((_, j) => root(j) === i), big = Math.max(...m.map(q => q.radius));
        if (big < BLOOM_RULES.bigLens || m.some(q => q.bloom)) continue;
        const w = m.reduce((t, q) => t + q.radius ** 2, 0), cx = m.reduce((t, q) => t + q.x * q.radius ** 2, 0) / w;
        if (!feet[i].length) return null;
        const lo = Math.min(...feet[i]), hi = Math.max(...feet[i]);
        if (hi - lo < big * 0.95 || cx < lo - 1 || cx > hi + 1) return null;
    }
    return worst;
}

/**
 * Chained support (Mark, 2026-12-27; rule 29). A layer is one printed piece, so a lens is held by everything it
 * touches, not only by its own legs. Mark's rule: one touch point is enough at any size if it leads in a chain to an
 * anchor (the anchor itself, or a lens whose own chain reaches one without going back through this lens). A lens with
 * no such chain stands on its legs alone, and a leg to one side, with the lens pushed out past it, is never allowed:
 * its center must sit between its legs, and from 30 mm across it needs two legs, not one under the middle.
 * Legs hold too (Mark, from the printed layer 2 of 1951461893): an anchor on a leg braces it, and a leg that runs
 * through another lens is printed into it, so both carry the chain on. The one exception is a lens's own leg at its
 * side: an anchor further down that leg does not excuse a lens pushed out past it.
 * Groups are followed through lenses, legs AND anchors; a group that reaches an anchor is held by it. The 76 mm straight limit stays firm. A curved leg over the limit
 * is allowed only as a helper: the layer must still stand, and every lens stay held, without it.
 * Returns { ok, reasons: [text], worst }. New layouts use this one; layerStrength stays as it is, because Bloom,
 * Echo and Window seeds that are already shared depend on it.
 */
export function chainedStrength(L, anchors, groundY) {
    const g = P.layerGeometry(L, groundY), R = L.rings, n = R.length, N = n + anchors.length, B = [...R.map(q => ({ x: q.x, y: q.y, r: q.radius })), ...anchors.map(a => ({ x: a.x, y: a.y, r: aR }))];
    const near = B.map((p, i) => B.map((q, j) => j).filter(j => j !== i && !(i >= n && j >= n) && dist(p, B[j]) < p.r + B[j].r + 0.3)), reasons = [];
    let worst = 0;
    // the legs: which lenses each one carries, and its longest unbraced stretch
    const legs = g.legs.map(l => {
        const x = l.x0 + l.w / 2, low = l.y0 + l.h, U = g.arcs.some(a => Math.abs(Math.abs(x - a.cx) - a.r) < 0.7 && Math.abs(low - a.cy) < 1), end = U ? groundY : low, id = parseInt(l.src.slice(1), 10) - 1, on = new Set();
        if (l.src[0] === 'L') on.add(id);
        else { const b = L.bridges[id]; for (const i of [b.lens1Index, b.lens2Index]) if ([R[i].x, R[i].x - R[i].radius + OFF, R[i].x + R[i].radius - OFF].some(v => Math.abs(v - x) < 0.1)) on.add(i); }
        R.forEach((q, i) => { if (Math.abs(Math.abs(q.x - x) - (q.radius - OFF)) < 0.1 && l.y0 < q.y - 1 && end > q.y + 1) on.add(i); });
        const ys = [l.y0, end];
        for (const a of anchors) if (Math.abs(a.x - x) < 2.6 && a.y > l.y0 && a.y < end) ys.push(a.y);
        for (const q of R) { const d = Math.abs(q.x - x); if (d < q.radius) { const h = Math.sqrt(q.radius ** 2 - d * d); for (const y of [q.y - h, q.y + h]) if (y > l.y0 && y < end) ys.push(y); } }
        ys.sort((a, b) => a - b);
        // what the leg is printed into on its way down: anchors on it, and frames it crosses
        const pins = anchors.map((a, k) => (Math.abs(a.x - x) < aR && a.y > l.y0 && a.y < end ? n + k : -1)).filter(k => k >= 0);
        const cross = R.map((q, i) => (!on.has(i) && Math.abs(q.x - x) < q.radius - 0.6 && q.y + Math.sqrt(q.radius ** 2 - (q.x - x) ** 2) > l.y0 + 1 && q.y - Math.sqrt(q.radius ** 2 - (q.x - x) ** 2) < end ? i : -1)).filter(i => i >= 0);
        const under = [...on].filter(i => Math.abs(R[i].x - x) < R[i].radius * 0.5);                 // lenses it stands under, not beside
        let free = 0;
        for (let i = 1; i < ys.length; i++) free = Math.max(free, ys[i] - ys[i - 1]);
        if (!U && free > BLOOM_RULES.straight) reasons.push(`straight leg ${Math.round(free)} mm`);
        worst = Math.max(worst, free * (U ? 0.75 : 1));
        return { x, on, pins, cross, under, helper: U && free > BLOOM_RULES.curved };
    }).filter(l => !l.helper);
    // what each lens or anchor leads to: what it touches, and what the legs through it or under it lead to
    const links = B.map((b, i) => { const to = new Set(near[i]); for (const l of legs) if (i >= n ? l.pins.includes(i) : l.cross.includes(i) || l.under.includes(i)) for (const j of [...l.pins, ...l.cross, ...l.on]) if (j !== i) to.add(j); return [...to]; });
    const reaches = (from, without) => { const seen = new Set([without, from]), st = [from]; while (st.length) { const i = st.pop(); if (i >= n) return true; for (const j of links[i]) if (!seen.has(j)) { seen.add(j); st.push(j); } } return false; };
    R.forEach((q, i) => {
        if (q.bloom || links[i].some(j => reaches(j, i))) return;
        const own = [...new Set(legs.filter(l => l.on.has(i)).map(l => l.x))], lo = Math.min(...own), hi = Math.max(...own);
        if (!own.length) reasons.push(`lens ${i + 1} is not held`);
        else if (q.x < lo - 1 || q.x > hi + 1) reasons.push(`lens ${i + 1} hangs out past a leg on one side`);
        else if (q.radius >= BLOOM_RULES.bigLens && hi - lo < 1) reasons.push(`lens ${i + 1} stands on one leg`);
    });
    // each connected group stands on feet either side of its weight, unless it reaches an anchor
    const seen = new Set();
    for (let i = 0; i < n; i++) if (!seen.has(i)) {
        const m = [], st = [i]; seen.add(i);
        while (st.length) { const k = st.pop(); m.push(k); for (const j of links[k]) if (!seen.has(j)) { seen.add(j); st.push(j); } }
        const r = m.filter(k => k < n), big = Math.max(...r.map(k => R[k].radius));
        if (m.some(k => k >= n) || big < BLOOM_RULES.bigLens || r.some(k => R[k].bloom)) continue;
        const f = legs.filter(l => r.some(k => l.on.has(k))).map(l => l.x), w = r.reduce((t, k) => t + R[k].radius ** 2, 0), cx = r.reduce((t, k) => t + R[k].x * R[k].radius ** 2, 0) / w;
        if (!f.length || Math.max(...f) - Math.min(...f) < big * 0.95 || cx < Math.min(...f) - 1 || cx > Math.max(...f) + 1) reasons.push('weight not between its feet');
    }
    return { ok: !reasons.length, reasons, worst };
}

// ------------------------------------------------------------------ the heap
// wanted lenses per layer, front to back, in mm for the 250 square at scale 1 (floor at y = 0, up is negative)
function heap(u, count, room = 0) {
    const sd = u() < 0.5 ? -1 : 1, R = u(34, 44), c = u(-12 - room, 12 + room), cy = -u(33, 41) - R, l = u() < 0.5 ? 0 : 1, L = [[], [], []];
    const extra = count === 'sparse' ? 0 : count === 'medium' ? 0.5 : 1;       // chance of each small one
    L[2].push({ x: c, y: cy, r: R });
    if (u() < 0.6 * extra) L[2].push({ x: c + sd * (R + u(6, 14)), y: -u(43, 65), r: u(8, 14) });
    L[l].push({ x: c - sd * u(5, 30), y: cy - R * u(0.45, 0.95), r: u(11, 18), host: 1 });
    if (u() < (extra === 1 ? 1 : 0.6)) L[l].push({ x: c + sd * u(10, 40), y: -u(47, 77), r: u(9, 26) });
    L[1 - l].push({ x: c - sd * u(10, 45), y: -u(53, 85), r: u(20, 30) });
    if (u() < extra) L[1 - l].push({ x: c + sd * u(5, 45), y: -u(41, 80), r: u(8, 14) });
    const edge = u() < 0.5 ? -1 : 1;
    return { L, bloom: { layer: l, stem: u(16, 37), r: u(8, 15), edge, side: u() < 0.6 ? edge : -edge } };
}

/** The heap has to fit: larger lens scales are held to this. */
export const bloomMaxScale = (W, H, leg) => Math.min((H - 4 - leg) / 122, (W - 4) / 112);
const LEG = 37;      // mm of open leg under the big lens at scale 1; the lenses grow with the piece, this doesn't

const TYPES = ['single', 'double', 'left_only', 'right_only', 'curved_lc', 'curved_cr', 'curved_lr'];
export const MIN_R = 6.5;

/**
 * The tools the whole-piece layouts share (Bloom here; Echo and Window in js/cycles-gestures.js).
 * chained: legs are judged by the chained support rule instead of the stricter layerStrength (Minimal, Micro + minimal).
 * k = lens size, top = highest y a lens may reach, hole = a circle no lens, leg or anchor may enter (Window).
 */
export function makeTools(o, { k, top, hole = null, chained = false }) {
    const { width: W, groundY: G } = o;
    const inside = (c) => c.x - c.r > -W / 2 + 2 && c.x + c.r < W / 2 - 2 && c.y - c.r > top && c.y + c.r < G - 12;
    const free = (c, rings, A) => inside(c) && rings.every(q => dist(c, q) >= c.r + q.r - 0.15) && A.every(a => dist(c, a) >= c.r + aR - 0.15) && !(o.blocked && o.blocked({ x: c.x, y: c.y, radius: c.r })) && !(hole && dist(c, hole) < c.r + hole.r);
    const touching = (a, q) => Math.abs(dist(a, q) - q.r - aR) < 0.6;

    // the nearest legal lens that touches an anchor or another lens of its layer
    const snap = (t, rings, A) => {
        const bodies = [...A.map(a => ({ x: a.x, y: a.y, r: aR })), ...rings], c = [{ x: t.x, y: t.y, r: t.r, cost: 7 }], reach = 15 * Math.max(k, 0.7);
        for (const b of bodies) { const d = dist(t, b) || 1; if (d < b.r + t.r + reach) c.push({ x: b.x + (t.x - b.x) / d * (b.r + t.r), y: b.y + (t.y - b.y) / d * (b.r + t.r), r: t.r, cost: 1.5 }); }
        for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) for (const z of [0.86, 0.93, 1, 1.07, 1.15]) {
            const p = bodies[i], q = bodies[j], R = t.r * z, d1 = R + p.r, d2 = R + q.r, d = dist(p, q);
            if (R < MIN_R || !d || d > d1 + d2 || d < Math.abs(d1 - d2)) continue;
            const a = (d1 * d1 - d2 * d2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, d1 * d1 - a * a)), dx = (q.x - p.x) / d, dy = (q.y - p.y) / d;
            for (const s of [1, -1]) c.push({ x: p.x + a * dx - s * h * dy, y: p.y + a * dy + s * h * dx, r: R, cost: Math.abs(R - t.r) * 0.5 });
        }
        let best = null;
        for (const q of c) { const d = dist(q, t); q.cost += d; if (d < reach && (!best || q.cost < best.cost) && free(q, rings, A)) best = q; }
        return best;
    };

    // three anchors: mostly where one can touch lenses of two layers at once
    const pickAnchors = (L, u) => {
        const all = L.flatMap((l, li) => l.map(q => ({ ...q, li }))), A = [];
        for (let t = 0; t < 120 && A.length < 3; t++) {
            const q = all[Math.floor(u() * all.length)], m = u();
            let p;
            if (m < 0.6) {
                const b = all[Math.floor(u() * all.length)], d1 = q.r + aR, d2 = b.r + aR, d = dist(q, b);
                if (b.li === q.li || !d || d > d1 + d2 || d < Math.abs(d1 - d2)) continue;
                const a = (d1 * d1 - d2 * d2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, d1 * d1 - a * a)), s = u() < 0.5 ? 1 : -1, dx = (b.x - q.x) / d, dy = (b.y - q.y) / d;
                p = { x: q.x + a * dx - s * h * dy, y: q.y + a * dy + s * h * dx };
            } else if (m < 0.85) { const a = u(0, 2 * Math.PI); p = { x: q.x + Math.cos(a) * (q.r + aR), y: q.y + Math.sin(a) * (q.r + aR) }; }
            else p = { x: q.x + [0, 1, -1][Math.floor(u() * 3)] * (q.r - OFF), y: u(q.y + q.r + 5, G - 17) };
            if (Math.abs(p.x) > W / 2 - 9 || p.y > G - 17 || p.y < top + 5) continue;
            if (all.some(z => dist(p, z) < z.r + aR - 2.5) || A.some(z => dist(p, z) < Math.max(18, 26 * k))) continue;
            if (o.blocked && o.blocked({ x: p.x, y: p.y, radius: aR })) continue;
            A.push(p);
        }
        return A.length === 3 ? A : null;
    };

    // longest open stretch of a straight leg from lens q down the line x (frames and anchors on the line brace it)
    const span = (rings, q, x, A) => {
        const ys = [x === q.x ? q.y + q.r : q.y, G];
        for (const a of A) if (Math.abs(a.x - x) < 2.6 && a.y > ys[0]) ys.push(a.y);
        for (const p of rings) { const d = Math.abs(p.x - x); if (p !== q && d < p.r) { const h = Math.sqrt(p.r ** 2 - d * d); for (const y of [p.y - h, p.y + h]) if (y > ys[0]) ys.push(y); } }
        ys.sort((a, b) => a - b);
        let m = 0;
        for (let i = 1; i < ys.length; i++) m = Math.max(m, ys[i] - ys[i - 1]);
        return m;
    };
    // Window: a leg down the line x from height y would cut across the opening / something of the layer does
    const crosses = (x, y) => !!hole && Math.abs(x - hole.x) < hole.r + 0.6 && y < hole.y + Math.sqrt(Math.max(0, hole.r ** 2 - (x - hole.x) ** 2));
    const enters = (L) => {
        const g = P.layerGeometry(L, G), nx = (l) => Math.max(l.x0, Math.min(hole.x, l.x0 + l.w)), ny = (l) => Math.max(l.y0, Math.min(hole.y, l.y0 + l.h));
        if (g.legs.some(l => Math.hypot(nx(l) - hole.x, ny(l) - hole.y) < hole.r)) return true;
        return g.arcs.some(a => { for (let i = 0; i <= 24; i++) { const th = Math.PI * i / 24; if (Math.hypot(a.cx + Math.cos(th) * a.r - hole.x, a.cy + Math.sin(th) * a.r - hole.y) < hole.r + 0.6) return true; } return false; });
    };
    const dress = (rings, A, u, outer, trials) => {
        let best = null, found = 0;
        // straight legs that would run too long are never tried
        const can = rings.map(q => {
            const [oc, ol, or] = [q.x, q.x - q.r + OFF, q.x + q.r - OFF].map(x => !crosses(x, q.y));             // clear of the opening
            const c = oc && span(rings, q, q.x, A) <= BLOOM_RULES.straight, l = ol && span(rings, q, q.x - q.r + OFF, A) <= BLOOM_RULES.straight, r = or && span(rings, q, q.x + q.r - OFF, A) <= BLOOM_RULES.straight;
            return { single: c, left_only: l, right_only: r, double: l && r, curved_lc: ol && oc, curved_cr: oc && or, curved_lr: ol && or };
        });
        if (rings.some((q, i) => q.bloom && !can[i][q.bloom])) return null;
        for (let t = 0; t < trials && found < 3; t++) {
            const p = u(0.1, 0.75);
            const R = rings.map(q => ({ x: q.x, y: q.y, radius: q.r, legType: q.bloom || (q.r >= 24 * k && u() < 0.8 ? ['double', 'curved_lr', 'curved_lc', 'curved_cr'][Math.floor(u() * 4)] : u() < p ? TYPES[Math.floor(u() * 7)] : 'none'), adjacentRingIndex: -1, ...(q.bloom ? { bloom: q.bloom } : {}) }));
            // an anchor no lens touches needs a leg through it
            for (const a of A) if (!rings.some(q => touching(a, q))) rings.forEach((q, i) => {
                if (q.bloom || q.y >= a.y) return;
                for (const [ty, x] of [['single', q.x], ['left_only', q.x - (q.r - OFF)], ['right_only', q.x + (q.r - OFF)]]) if (Math.abs(x - a.x) < 1.4) R[i].legType = u() < 0.55 ? (ty === 'single' ? 'single' : 'double') : ty;
            });
            R.forEach((q, i) => { if (q.legType !== 'none' && !can[i][q.legType]) q.legType = ['curved_lr', 'curved_lc', 'curved_cr', 'none'][Math.floor(u() * 4)]; });
            if (hole) R.forEach((q, i) => { if (q.legType !== 'none' && !can[i][q.legType]) q.legType = 'none'; });
            const L = { rings: R, bridges: [] };
            connectParts(L, A, G, Math.floor(u() * 1e9), 2);
            if (L.bridges.some(b => R[b.lens1Index].bloom || R[b.lens2Index].bloom)) continue;
            if (!P.checkLayer(L, A, G, { ...P.PART_RULES, support: { outer, anchorsTotal: 3 } }).ok) continue;
            if (hole && enters(L)) continue;
            const c = chained ? chainedStrength(L, A, G) : null, w = c ? (c.ok ? c.worst : null) : layerStrength(L, A, G);
            if (w === null) continue;
            found++;
            const g = P.layerGeometry(L, G), n = g.legs.length + g.arcs.length * 0.3 + w / 25;      // few, short legs
            if (!best || n < best.n) best = { L, n };
        }
        return best && best.L;
    };
    return { inside, free, touching, snap, pickAnchors, span, dress };
}

/**
 * A Bloom sculpture for opts.seed: { anchors, layers: [{rings, bridges}], bloom, tries } or null.
 * Deterministic. opts: { seed, width, height, groundY, scale, count, anchors (given), tries, zone, blocked(circle) }.
 */
export function solveBloom(o) {
    // each seed has its own size; if nothing stands at that size, the next smaller one is tried
    for (let shrink = 1; shrink > 0.45; shrink *= 0.91) { const s = solveAt(o, shrink); if (s) return s; }
    return null;
}
function solveAt(o, shrink) {
    const { width: W, groundY: G } = o, sc = Math.min(o.scale || 1, W / 145, o.height / 200), full = Math.min((o.scale || 1) * 1.75, bloomMaxScale(W, o.height, LEG * sc)),
        k = shrink * full * (0.84 + 0.16 * rng(o.seed ^ 0x51ED270B)()), top = G - o.height + 2, maxW = Math.min(W - 4, 145 * Math.max(k, 0.6)), wider = Math.min(1.25, Math.max(1, W / o.height * 1.15));   // Wide and Square pieces open up sideways a little
    // with a keep-out zone the heap may stand anywhere that is free; with given anchors, around them
    const mid = o.anchors ? o.anchors.reduce((a, p) => a + p.x / 3, 0) : 0, room = o.anchors ? 22 : o.blocked ? Math.max(0, (W / 2 - 62 * k) / k - 12) : 0;
    const { free, touching, snap, pickAnchors, dress } = makeTools(o, { k, top });

    for (let t = 0; t < (o.tries || 900); t++) {
        const r = rng((o.seed ^ Math.imul(t + 1, 0x9E3779B1)) >>> 0), u = (a = 0, b = 1) => a + r() * (b - a);
        const { L, bloom: b } = heap(u, o.count, room);
        L.flat().forEach(q => { q.x = mid + q.x * k * wider; q.y = G + Math.min(-(q.r * k + 13), -LEG * sc + (q.y + LEG) * k); q.r = Math.max(MIN_R, q.r * k); });
        const A0 = o.anchors ? o.anchors.map(a => ({ x: a.x, y: a.y })) : pickAnchors(L, u);
        if (!A0) continue;
        // lenses first, all three layers: cheap, and most ideas fail here
        const lay = [];
        for (let i = 0; i < 3 && lay.length === i; i++) {
            const rings = [];
            for (const w of [...L[i]].sort((p, q) => q.r - p.r)) { const q = snap(w, rings, A0); if (!q) break; rings.push({ x: q.x, y: q.y, r: q.r, host: w.host }); }
            if (rings.length === L[i].length) lay.push(rings);
        }
        if (lay.length < 3) continue;
        const h = lay[b.layer].find(q => q.host), sx = h.x + b.edge * (h.r - OFF), br = Math.min(BLOOM_RULES.size / 2 - 0.1, Math.max(MIN_R + 0.5, b.r * k));
        const bl = { x: sx + b.side * (br - OFF), y: h.y - Math.sqrt(h.r ** 2 - (h.r - OFF) ** 2) - Math.max(12, Math.min(37.5, b.stem * Math.max(k, 0.6))), r: br, bloom: b.side > 0 ? 'left_only' : 'right_only' };
        const stands = () => {
            const rest = lay.flat().filter(q => q !== bl), lo = Math.min(...rest.map(q => q.x - q.r)), hi = Math.max(...rest.map(q => q.x + q.r));
            if (hi - lo > maxW || rest.length > 9) return false;                                                     // tight
            if (rest.some(q => dist(q, bl) < q.r + bl.r + 3 || q.y - q.r < bl.y - bl.r + 6 * k)) return false;      // clear of everything, on top
            if (!rest.some(q => q.x < bl.x) || !rest.some(q => q.x > bl.x)) return false;
            if (bl.x - bl.r < lo + 14 * k || bl.x + bl.r > hi - 14 * k) return false;                                // never on the edge
            let knots = 0;                                                                                           // small lenses piled on small lenses
            for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) for (const p of lay[i]) for (const q of lay[j]) if (p.r < 15 * k && q.r < 15 * k && dist(p, q) < p.r + q.r - 2) knots++;
            return knots <= 1;
        };
        if (!free(bl, lay[b.layer], A0) || A0.some(a => dist(bl, a) < bl.r + 8)) continue;
        lay[b.layer].push(bl);
        if (!stands()) continue;
        // an anchor with nothing to hold in a layer: one small lens on it (at most one per layer)
        const order = [b.layer, 2, 1 - b.layer].filter((v, i, a) => a.indexOf(v) === i), done = [];
        let ok = true;
        for (const i of order) {
            const reach = (a, rings) => rings.some(q => touching(a, q) || (!q.bloom && q.y < a.y && [q.x, q.x - q.r + OFF, q.x + q.r - OFF].some(x => Math.abs(x - a.x) < 1.4)) || (q.bloom && Math.abs(q.x - (q.bloom === 'left_only' ? 1 : -1) * (q.r - OFF) - a.x) < 1.4));
            const loose = A0.filter(a => !reach(a, lay[i]));
            if (loose.length > 1) { ok = false; break; }
            const helper = () => {
                const a = loose[0] || A0.find(z => !lay[i].some(q => touching(z, q)));
                if (!a) return false;
                for (let z = 0; z < 24; z++) {
                    const R = Math.max(MIN_R, u(8, 14) * k), th = u(0, 2 * Math.PI), q = { x: a.x + Math.cos(th) * (R + aR), y: a.y + Math.sin(th) * (R + aR), r: R };
                    if (!free(q, lay[i], A0)) continue;
                    lay[i].push(q);
                    if (stands()) return true;
                    lay[i].pop();
                }
                return false;
            };
            if (loose.length && !helper()) { ok = false; break; }
            let D = dress(lay[i], A0, u, i !== 1, 14);
            if (!D && !loose.length && helper()) D = dress(lay[i], A0, u, i !== 1, 14);
            if (!D) { ok = false; break; }
            done[i] = D;
        }
        if (!ok) continue;
        const s = { anchors: A0.map(a => ({ ...a, radius: aR })), layers: done, groundY: G, width: W, height: o.height, legs: 'lean', ...(o.zone ? { zone: o.zone } : {}) };
        if (!P.checkSculpture(s).ok || P.sculptureBalance(s).margin < 6 * Math.max(k, 0.6)) continue;
        const li = b.layer, bi = done[li].rings.findIndex(q => q.bloom);
        return { ...s, tries: t + 1, bloom: { layer: li, size: bl.r * 2, stem: stemLength(done[li], bi, A0, G) } };
    }
    return null;
}
