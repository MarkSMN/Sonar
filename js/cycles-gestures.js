// Cycles 3D - Echo and Window (Mark, 2026-12-27, from the composition studies: 63-65 and 119-121, 82, 83, 125, 126).
//
// Like Bloom, these are solved as whole pieces, around one idea:
//   Echo   - one figure (a large lens with one or two small ones on its rim), repeated in all three
//            layers. It slides, swings around an anchor, or grows from front to back. The copies are
//            exact, so the figure is read three times and the overlaps make the third color.
//   Window - lenses gather around one round opening. Each layer carries its own run of touching
//            lenses, and the runs overlap where they meet. Nothing crosses the opening: no lens,
//            no leg, no anchor.
// The lenses are placed first, then the 3 anchors go where they touch as many of the layers as
// possible, so few small helper lenses are needed. Legs follow the same strength rules as Bloom
// (js/cycles-bloom.js layerStrength): no straight leg over 76 mm unbraced, and a touching group
// with a large lens has feet on both sides. Every layer also passes P.checkLayer, and the piece
// P.checkSculpture.
import * as P from './cycles-parts.js';
import { makeTools, dist, rng, MIN_R } from './cycles-bloom.js';

const aR = P.DIMS.anchorDiameter / 2, OFF = P.DIMS.legOffset, TAU = Math.PI * 2, { cos, sin, PI } = Math;
const lines = (q) => [q.x, q.x - q.r + OFF, q.x + q.r - OFF];

// ------------------------------------------------------------------ the two ideas, in mm at size 1 (front to back)
function echo(u, count, figure = null) {
    const r = figure ? figure[0].r : u(30, 46), fig = figure ? figure.map(q => ({ ...q })) : [{ x: 0, y: 0, r }], more = count === 'sparse' ? 0 : count === 'medium' ? 0.35 : 0.6;
    // small lenses on the rim, never at the same size, each one part of the figure
    const n = 1 + (u() < more ? 1 : 0) + (u() < more * 0.35 ? 1 : 0);
    for (let i = 0, t = 0; !figure && i < n && t < 30; t++) {
        const on = i && u() < 0.4 ? fig[fig.length - 1] : fig[0], q = r * (i ? u(0.2, 0.42) : u(0.28, 0.66)), a = u(0, TAU);
        const c = { x: on.x + cos(a) * (on.r + q), y: on.y + sin(a) * (on.r + q), r: q };
        if (fig.some(p => p !== on && dist(p, c) < p.r + c.r + 2)) continue;
        fig.push(c); i++;
    }
    const m = u(), side = u() < 0.5 ? -1 : 1, L = [];
    const move = m < 0.4 ? 'slide' : m < 0.8 ? 'swing' : 'grow';
    const g = move === 'grow' ? u(0.62, 0.8) : u() < 0.55 ? 1 : u(0.78, 0.93);                 // each copy forward is this much smaller
    if (move === 'slide') {
        const step = r * u(0.34, 0.8), a = u() < 0.75 ? u(-0.6, 0.6) : u(-1.4, 1.4);            // mostly sideways
        for (let i = 0; i < 3; i++) { const s = g ** (2 - i); L.push(fig.map(q => ({ x: side * cos(a) * step * (i - 1) + q.x * s, y: sin(a) * step * (i - 1) + q.y * s, r: q.r * s }))); }
        return { L, move };
    }
    // swing and grow keep every copy's large lens on one anchor, the pivot
    const phi = u(0, TAU), turn = side * (move === 'grow' ? u(0.1, 0.35) : u(0.36, 0.95)), d = fig[0].r;
    for (let i = 0; i < 3; i++) {
        const s = g ** (2 - i), th = turn * (i - 1), cx = cos(phi + th) * (d * s + aR), cy = sin(phi + th) * (d * s + aR);
        L.push(fig.map(q => ({ x: cx + (q.x * cos(th) - q.y * sin(th)) * s, y: cy + (q.x * sin(th) + q.y * cos(th)) * s, r: q.r * s, d: q === fig[0] ? d * s : 0 })));
    }
    return { L, move, pivot: { x: 0, y: 0 } };
}

function windowRing(u, count) {
    const R = u(27, 47), open = u() < 0.4 ? u(0.7, 1.7) : 0;                                    // sometimes the ring itself is left open, at the top or a side
    const n = (count === 'sparse' ? 6 + Math.floor(u() * 2) : count === 'medium' ? 6 + Math.floor(u() * 2) : 6 + Math.floor(u() * 4)), runs = [2, 2, 2];
    for (let i = 6; i < n; i++) runs[Math.floor(u() * 3)]++;
    // sizes: one swell around the ring, or a free mix; always one clearly large and one clearly small
    const swell = u() < 0.5, ph = u(0, TAU), rs = Array.from({ length: n }, (_, i) => (swell ? 21 + 12 * cos(ph + i / n * TAU) + u(-2.5, 2.5) : u(10, 34)));
    if (Math.max(...rs) < 1.8 * Math.min(...rs)) return null;
    const last = []; runs.reduce((a, b) => { last.push(a + b - 1); return a + b; }, 0);
    const lap = [u(0.42, 0.85), u(0.42, 0.85), u(0.42, 0.85)];                                    // how far neighboring runs overlap where they meet
    const steps = (m) => rs.map((r, i) => {
        const a = R + r * m, b = R + rs[(i + 1) % n] * m, d = (r + rs[(i + 1) % n]) * m, e = last.indexOf(i);
        if (e === 2 && open) return open;
        return Math.acos(Math.max(-1, Math.min(1, (a * a + b * b - d * d) / (2 * a * b)))) * (e >= 0 ? lap[e] : 1);
    });
    // one size factor closes the ring exactly
    let lo = 0.25, hi = 3;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (steps(m).reduce((a, b) => a + b, 0) > TAU) hi = m; else lo = m; }
    const m = (lo + hi) / 2, st = steps(m);
    if (m < 0.55 || m > 1.6) return null;
    const total = st.reduce((a, b) => a + b, 0);
    if (Math.abs(total - TAU) > 0.02) return null;
    // the opening in the ring faces up or sideways; a closed ring starts anywhere
    let a = open ? -PI / 2 + u(-1.3, 1.3) + open / 2 : u(0, TAU);
    const order = [0, 1, 2].sort(() => u() - 0.5), L = [[], [], []];
    for (let i = 0, k = 0; i < n; i++) { L[order[k]].push({ x: cos(a) * (R + rs[i] * m), y: sin(a) * (R + rs[i] * m), r: rs[i] * m }); a += st[i]; if (i === last[k]) k++; }
    return { L, hole: { x: 0, y: 0, r: R }, move: open ? 'open' : 'closed' };
}
const GESTURES = {
    echo:   { name: 'Echo', make: echo, size: 1.9 },
    window: { name: 'Window', make: windowRing, size: 1.5 },
};

/**
 * An Echo or Window sculpture for opts.seed: { anchors, layers: [{rings, bridges}], move, tries } or null.
 * Deterministic. Same opts as solveBloom. Each seed has its own size; smaller ones are tried only if nothing stands there.
 */
export function solveGesture(kind, o) {
    for (let shrink = 1; shrink > 0.4; shrink *= 0.9) { const s = solveAt(kind, o, shrink); if (s) return s; if (kind === 'window' && o.opening) break; }      // a kept opening sets the size: smaller tries would repeat the same ones
    return null;
}
function solveAt(kind, o, shrink) {
    const { width: W, height: H, groundY: G } = o, sc = Math.min(1, W / 145, H / 200), top = G - H + 2, GE = GESTURES[kind];
    const own = rng(o.seed ^ 0x3C6EF372), want = shrink * (o.figure ? 1 : (o.scale || 1) * GE.size * (0.74 + 0.26 * own())), spare = o.figure ? 1 : 0.78 + 0.22 * own();     // a given figure keeps its size if it can
    for (let t = 0; t < (o.tries || 900); t++) {
        const r0 = rng((o.seed ^ Math.imul(t + 1, 0x9E3779B1)) >>> 0), u = (a = 0, b = 1) => a + r0() * (b - a);
        const f = GE.make(u, o.count, o.figure);
        if (!f) continue;
        // stand the idea on the floor at its size, with its own gap under it
        const all = f.L.flat(), x0 = Math.min(...all.map(q => q.x - q.r)), x1 = Math.max(...all.map(q => q.x + q.r)), y0 = Math.min(...all.map(q => q.y - q.r)), y1 = Math.max(...all.map(q => q.y + q.r));
        const gap = u(15, 46) * sc, at = f.hole && o.opening, k = at ? (at.r + 1.5) / f.hole.r : Math.min(want, shrink * spare * Math.min((W - 5) / (x1 - x0), (H - 5 - gap) / (y1 - y0)));
        const w2 = (x1 - x0) * k / 2, side = Math.max(0, W / 2 - 3 - w2), given = o.anchors ? o.anchors.map(a => ({ x: a.x, y: a.y })) : null;
        let ox = u(-1, 1) * Math.min(side, o.blocked ? side : 18) - (x0 + x1) / 2 * k, oy = G - gap - y1 * k;
        // the pivot keeps its true distance (an anchor does not scale), so those lenses are placed from it
        if (at) { ox = at.x; oy = at.y; }                    // a relative keeps its parent's window
        else if (given) { const a = given[Math.floor(u() * 3)]; if (f.pivot) { ox = a.x; oy = a.y; } else { ox += given.reduce((s, p) => s + p.x / 3, 0) * 0.7; oy -= u(0, 40) * sc; } }
        const lay = f.L.map(l => { const q0 = l[0], len = Math.hypot(q0.x, q0.y), fix = f.pivot ? (q0.r * k + aR) / len - k : 0; return l.map(q => ({ x: ox + q.x * k + q0.x * fix, y: oy + q.y * k + q0.y * fix, r: q.r * k })); });
        if (lay.flat().some(q => q.r < MIN_R)) continue;
        const hole = f.hole ? { x: ox, y: oy, r: f.hole.r * k - 1.5 } : null;
        const { free, touching, dress, snap } = makeTools(o, { k, top, hole });
        // around given anchors (a relative, or locked layers) the ring gives way a little and leans on them
        if (given && hole) {
            let fits = true;
            for (let i = 0; i < 3 && fits; i++) {
                const l = [];
                for (const w of [...lay[i]].sort((p, q) => q.r - p.r)) { const q = snap(w, l, given); if (!q) { fits = false; break; } l.push({ x: q.x, y: q.y, r: q.r }); }
                lay[i] = l;
            }
            if (!fits) continue;
        }
        if (lay.some((l, i) => l.some((q, j) => !free(q, l.slice(0, j), given || [])))) continue;
        const holds = (a, l) => l.some(q => touching(a, q) || (q.y < a.y && lines(q).some(x => Math.abs(x - a.x) < 0.9)));
        const A = given || fitAnchors(lay, u, o, { k, top, hole, holds, pivot: f.pivot && { x: ox, y: oy } });
        if (!A) continue;
        // few helpers first: more of them only once this size has been tried a while
        if (!given && t < 260 && lay.reduce((n, l) => n + A.filter(a => !holds(a, l)).length, 0) > (kind === 'echo' ? 1 : 2)) continue;
        // an anchor nothing reaches in a layer gets one small lens there, against the figure if it can
        const done = [], cap = given ? 2 : 1;
        let ok = true;
        const helper = (l, a) => {
            for (let z = 0; z < 30; z++) {
                const r = Math.max(MIN_R, u(7, 13) * Math.min(1.2, k)), th = u(0, TAU), c = { x: a.x + cos(th) * (r + aR), y: a.y + sin(th) * (r + aR), r };
                if (free(c, l, A)) { l.push(c); return true; }
            }
            return false;
        };
        for (let i = 0; i < 3 && ok; i++) { const loose = A.filter(a => !holds(a, lay[i])); ok = loose.length <= cap && loose.every(a => helper(lay[i], a)); }
        if (!ok) continue;
        for (const i of [1, 0, 2]) { const D = dress(lay[i], A, u, i !== 1, 24); if (!D) { ok = false; break; } done[i] = D; }
        if (!ok) continue;
        const s = { anchors: A.map(a => ({ ...a, radius: aR })), layers: done, groundY: G, width: W, height: H, legs: 'lean', ...(o.zone ? { zone: o.zone } : {}) };
        if (!P.checkSculpture(s).ok || P.sculptureBalance(s).margin < 6 * Math.max(sc, 0.6)) continue;
        return { ...s, tries: t + 1, move: f.move, ...(hole ? { opening: { x: hole.x, y: hole.y, r: hole.r } } : {}), figure: f.L.map(l => l.length) };
    }
    return null;
}

/** The figure an Echo repeats, in mm around its large lens (from its back layer), or null if the layers no longer share one. */
export function echoFigure(s) {
    const [a, b, c] = s.layers.map(l => l.rings);
    if (!a || !b || !c || !a.length || !b.length || !c.length) return null;
    let n = 1;
    const like = (l, i) => l[i] && Math.abs(l[i].radius / l[0].radius - c[i].radius / c[0].radius) < 0.004
        && [...Array(i).keys()].every(j => Math.abs(dist(l[i], l[j]) / l[0].radius - dist(c[i], c[j]) / c[0].radius) < 0.01);
    while (c[n] && like(a, n) && like(b, n)) n++;
    return n > 1 ? c.slice(0, n).map(q => ({ x: q.x - c[0].x, y: q.y - c[0].y, r: q.radius })) : null;
}

/** Three anchors, set apart, that between them touch (or hang on a leg of) as many layers as they can. */
function fitAnchors(lay, u, o, { k, top, hole, holds, pivot }) {
    const { width: W, groundY: G } = o, all = lay.flat(), C = [], apart = Math.max(18, 30 * Math.min(k, 1.2));
    const add = (x, y) => {
        const p = { x, y };
        if (!(Math.abs(x) < W / 2 - 9 && y < G - 15 && y > top + 5) || all.some(q => dist(p, q) < q.r + aR - 0.12) || (hole && dist(p, hole) < hole.r + aR + 1)) return;
        if (o.blocked && o.blocked({ x, y, radius: aR })) return;
        p.n = lay.filter(l => holds(p, l)).length;
        if (p.n > 1) C.push(p);
    };
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) for (const p of lay[i]) for (const q of lay[j]) {
        if (i < j) {                                                          // against a lens of each
            const d1 = p.r + aR, d2 = q.r + aR, d = dist(p, q);
            if (d > 0.01 && d < d1 + d2 && d > Math.abs(d1 - d2)) {
                const a = (d1 * d1 - d2 * d2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, d1 * d1 - a * a)), dx = (q.x - p.x) / d, dy = (q.y - p.y) / d;
                for (const s of [1, -1]) add(p.x + a * dx - s * h * dy, p.y + a * dy + s * h * dx);
            }
        }
        for (const x of lines(p)) {                                           // against one, on a leg of the other
            const d = Math.abs(x - q.x), h = d < q.r + aR ? Math.sqrt((q.r + aR) ** 2 - d * d) : 0;
            if (h) for (const y of [q.y - h, q.y + h]) add(x, y);
        }
    }
    const fixed = [];
    if (pivot) { const p = { ...pivot }; if (Math.abs(p.x) > W / 2 - 9 || p.y > G - 15 || p.y < top + 5 || all.some(q => dist(p, q) < q.r + aR - 0.12) || (o.blocked && o.blocked({ ...p, radius: aR }))) return null; p.n = 3; fixed.push(p); }
    // a few random sets; the one that reaches the most layers wins
    let best = null;
    for (let z = 0; z < 8; z++) {
        const A = [...fixed];
        C.forEach(p => { p.w = u() + (p.n > 2 ? 0.9 : 0); });
        C.sort((a, b) => b.w - a.w);
        for (const p of C) { if (A.length === 3) break; if (A.every(a => dist(a, p) >= apart)) A.push(p); }
        const n = A.reduce((s, p) => s + p.n, 0);
        if (A.length === 3 && (!best || n > best.n)) best = { A, n };
    }
    return best && best.A.map(p => ({ x: p.x, y: p.y }));
}

/** Echo with a palette: each layer's figure keeps one color, or the large lenses take turns. Never two large lenses alike if the palette can help it. */
export function echoColors(s, colors, n, skip = () => false) {
    const r = rng(n ^ 0x71D67FFF), base = Math.floor(r() * colors.length), whole = r() < 0.6;
    s.layers.forEach((L, i) => { if (!skip(i)) L.rings.forEach((q, j) => { q.color = colors[(base + i + (whole ? 0 : j)) % colors.length]; }); });
}

/** Window: colors run around the ring, so two lenses that meet or overlap differ and their overlap is a mix. */
export function windowColors(s, colors, n, skip = () => false) {
    const h = s.opening, off = Math.floor(rng(n ^ 0x71D67FFF)() * colors.length), ring = [], rest = [];
    s.layers.forEach((L, i) => L.rings.forEach((q) => (Math.abs(dist(q, h) - q.radius - h.r) < 6 ? ring : rest).push({ q, i })));
    ring.sort((a, b) => Math.atan2(a.q.y - h.y, a.q.x - h.x) - Math.atan2(b.q.y - h.y, b.q.x - h.x));
    const m = colors.length, N = ring.length, put = (e, c) => { if (!skip(e.i)) e.q.color = colors[c % m]; };
    ring.forEach((e, j) => put(e, off + j + (m > 2 && j === N - 1 && N % m === 1 ? 1 : 0)));
    // the small ones on the anchors: not the color of a lens they lie on
    rest.forEach((e, j) => { const under = ring.filter(k => dist(k.q, e.q) < k.q.radius + e.q.radius - 1).map(k => k.q.color); let c = off + j; for (let z = 0; z < m && under.includes(colors[c % m]); z++) c++; put(e, c); });
}
