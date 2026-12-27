// Cycles 3D - Minimal and Micro + minimal (Mark, 2026-12-27, from the composition studies 235-242, 261-266 and 297-321).
//
//   Minimal          - 3 to 5 lenses in the whole piece. Either two circles, one of them printed in two
//                      layers so it reads as one deeper color, or every lens the same size.
//   Micro + minimal  - one micro cluster (8 to 14 small lenses, 20-50 mm across, touching, never
//                      overlapping) in one layer, one big quiet lens in each of the other two.
//                      The contrast is the point: many against one, never small over small.
//
// The big lenses come first, then the 3 anchors go where every big lens holds all of them (on its
// rim, or on a leg), so no helper lenses are needed. The cluster grows outward from the anchors and
// always as one connected group. Every layer passes P.checkLayer and the chained support rule
// (rule 29), and the piece passes P.checkSculpture and the weight check (rule 30).
import * as P from './cycles-parts.js';
import { makeTools, chainedStrength, dist, rng, MIN_R } from './cycles-bloom.js';
import { weightCheck } from './cycles-weight.js';

const aR = P.DIMS.anchorDiameter / 2, OFF = P.DIMS.legOffset, TAU = Math.PI * 2, SMALL = 26;
const lines = (q) => [q.x, q.x - q.r + OFF, q.x + q.r - OFF];
const touch = (a, q) => Math.abs(dist(a, q) - q.r - aR) < 0.3;
const holds = (a, q) => touch(a, q) || (q.y < a.y - 1 && dist(a, q) > q.r + aR - 0.3 && lines(q).some(x => Math.abs(x - a.x) < 0.8));
/** Where a lens of radius r touches two round things (anchors or lenses), on side s. */
const tangent = (p, q, r, s) => {
    const d1 = p.r + r, d2 = q.r + r, d = dist(p, q);
    if (!(d > 0.01) || d > d1 + d2 || d < Math.abs(d1 - d2)) return null;
    const a = (d1 * d1 - d2 * d2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, d1 * d1 - a * a)), dx = (q.x - p.x) / d, dy = (q.y - p.y) / d;
    return { x: p.x + a * dx - s * h * dy, y: p.y + a * dy + s * h * dx, r };
};
/** How much of the smaller circle the larger one covers (0 to 1). */
const lap = (a, b) => {
    const d = dist(a, b), r = Math.min(a.r, b.r), R = Math.max(a.r, b.r);
    if (d >= r + R) return 0;
    if (d <= R - r) return 1;
    const x = (d * d + r * r - R * R) / (2 * d), y = (d * d - r * r + R * R) / (2 * d);
    return (r * r * Math.acos(x / r) + R * R * Math.acos(y / R) - 0.5 * Math.sqrt((-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R))) / (Math.PI * r * r);
};
/** A layer of small lenses (so a relative never ends up with two of them). */
export const isCluster = (L) => L.rings.length > 5 && L.rings.every(q => q.radius <= SMALL);
/** What a relative keeps: the family, the shared lens size, and which layer the cluster is in. */
export const minimalIdea = (s) => (s && s.minimal ? { ...s.minimal } : undefined);
/** A piece with frames swapped in still keeps to its layout: one cluster at most, and it stands under its own weight. */
export function minimalHolds(s) {
    return s.layers.filter(isCluster).length <= 1 && s.layers.every(L => chainedStrength(L, s.anchors, s.groundY).ok) && weightCheck(s).ok;
}

// every place one anchor is held by both lenses
function spots(p, q) {
    const out = [], d1 = p.r + aR, d2 = q.r + aR, d = dist(p, q);
    if (d > 0.01 && d < d1 + d2 && d > Math.abs(d1 - d2)) for (const s of [1, -1]) out.push(tangent(p, q, aR, s));
    for (const [a, b] of [[p, q], [q, p]]) for (const x of lines(a)) {
        const e = Math.abs(x - b.x);
        if (e < b.r + aR) { const h = Math.sqrt((b.r + aR) ** 2 - e * e); for (const y of [b.y - h, b.y + h]) out.push({ x, y }); }
    }
    return out.filter(a => holds(a, p) && holds(a, q));
}
// lenses that hold all three anchors on their own, radius lo to hi (for anchors that are already set)
function singles(A, lo, hi) {
    const out = [], B = A.map(a => ({ x: a.x, y: a.y, r: aR })), put = (q) => { if (q && q.r >= lo && q.r <= hi && A.every(a => holds(a, q)) && !out.some(z => dist(z, q) < 1.5 && Math.abs(z.r - q.r) < 1.5)) out.push(q); };
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        const c = A[3 - i - j];
        for (const s of [1, -1]) for (const f of [q => dist(q, c) - q.r - aR, q => q.x - c.x, q => q.x + q.r - OFF - c.x, q => q.x - q.r + OFF - c.x]) {
            let was = null;
            for (let r = lo; r <= hi; r += 1) {
                const q = tangent(B[i], B[j], r, s);
                if (!q) { was = null; continue; }
                const v = f(q);
                if (was !== null && was * v < 0) {
                    let a = r - 1, b = r;
                    for (let n = 0; n < 18; n++) { const m = (a + b) / 2, z = tangent(B[i], B[j], m, s); if (!z || f(z) * was > 0) a = m; else b = m; }
                    put(tangent(B[i], B[j], b, s));
                }
                was = v;
            }
        }
        for (const [s, t] of [[-1, 1], [-1, 0], [0, 1]]) {
            const [l, m] = A[i].x < A[j].x ? [A[i], A[j]] : [A[j], A[i]], r = (m.x - l.x) / (t - s) + OFF, x = l.x - s * (r - OFF), d = Math.abs(c.x - x);
            if (d < r + aR) for (const e of [1, -1]) put({ x, y: c.y + e * Math.sqrt((r + aR) ** 2 - d * d), r });
        }
    }
    return out;
}
// lenses of one size that hold at least two of the anchors, or touch one of them
function sized(A, r, u) {
    const out = [], B = A.map(a => ({ x: a.x, y: a.y, r: aR }));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) {
        if (i < j) for (const s of [1, -1]) out.push(tangent(B[i], B[j], r, s));
        for (const s of [0, 1, -1]) { const x = A[j].x - s * (r - OFF), d = Math.abs(A[i].x - x); if (d < r + aR) for (const e of [1, -1]) out.push({ x, y: A[i].y + e * Math.sqrt((r + aR) ** 2 - d * d), r }); }
    }
    for (let i = 0; i < 12; i++) { const a = A[i % 3], t = u(0, TAU); out.push({ x: a.x + Math.cos(t) * (r + aR), y: a.y + Math.sin(t) * (r + aR), r }); }
    return out.filter(Boolean);
}

// ------------------------------------------------------------------ the micro cluster: grown from the anchors, always one group
function cluster(A, u, free, { want, lo, hi, reach }) {
    const B = A.map(a => ({ x: a.x, y: a.y, r: aR })), c = { x: (A[0].x + A[1].x + A[2].x) / 3, y: (A[0].y + A[1].y + A[2].y) / 3 };
    const l = [], group = [B[Math.floor(u() * 3)]], left = B.filter(b => b !== group[0]);
    const lean = u(0, TAU), pull = u(0, 0.8), tight = u(0.4, 1.4);          // each cluster has its own direction and density
    const size = () => lo + (hi - lo) * u() ** 1.5;
    for (let t = 0; t < 260 && (left.length || l.length < want); t++) {
        if (l.length >= want + 2) return null;
        // toward an anchor the group has not reached yet, else outward from the middle
        const goal = left.length ? left.reduce((a, b) => (Math.min(...group.map(g => dist(g, a) - g.r)) <= Math.min(...group.map(g => dist(g, b) - g.r)) ? a : b)) : null;
        let best = null;
        for (let z = 0; z < (goal ? 26 : 14); z++) {
            const p = group[Math.floor(u() * group.length)], r = size(), m = u();
            const q = goal && m < 0.45 ? tangent(p, goal, r, u() < 0.5 ? 1 : -1) : group.length > 1 && m < 0.9 ? tangent(p, group[Math.floor(u() * group.length)], r, u() < 0.5 ? 1 : -1)
                : (() => { const a = u(0, TAU); return { x: p.x + Math.cos(a) * (p.r + r), y: p.y + Math.sin(a) * (p.r + r), r }; })();
            if (!q || dist(q, c) + q.r * 0.5 > reach || !free(q, l, A)) continue;
            const at = goal ? dist(q, goal) - q.r - aR : tight * (dist(q, c) - pull * ((q.x - c.x) * Math.cos(lean) + (q.y - c.y) * Math.sin(lean))) + u(0, 14);
            if (!best || at < best.at) best = { q, at };
        }
        if (!best) continue;
        l.push(best.q); group.push(best.q);
        for (let i = left.length - 1; i >= 0; i--) if (touch(left[i], best.q)) group.push(...left.splice(i, 1));
    }
    if (left.length || l.length < Math.min(want, 6)) return null;
    const rs = l.map(q => q.r);
    return Math.max(...rs) > 1.35 * Math.min(...rs) ? l : null;              // different sizes, always
}

/**
 * A Minimal ('minimal') or Micro + minimal ('micro') sculpture for opts.seed:
 * { anchors, layers: [{rings, bridges}], minimal: {family, r, cluster}, move, tries } or null.
 * Deterministic. Same opts as solveBloom, plus idea (what a relative keeps, from minimalIdea).
 */
export function solveMinimal(kind, o) {
    const { width: W, height: H, groundY: G } = o, k = Math.min(1, Math.min(W, H) / 200, Math.max(W, H) / 250 + 0.1), sc = Math.min(o.scale || 1, k * 1.15), top = G - H + 2;
    const own = rng(o.seed ^ 0x1F83D9AB), micro = kind === 'micro', given = o.anchors ? o.anchors.map(a => ({ x: a.x, y: a.y })) : null;
    // each seed has its own idea, size and place; the tries only look for a way to stand it up
    const family = micro ? (own() < 0.45 ? 'doubled' : 'two') : o.idea && o.idea.family && !['doubled', 'two'].includes(o.idea.family) ? o.idea.family : own() < 0.5 ? 'circles' : 'alike';
    const at = o.idea && Number.isInteger(o.idea.cluster) ? o.idea.cluster : Math.floor(own() * 3), big = 0.55 + 0.45 * own(), wantN = (n => (k < 0.9 ? Math.max(6, Math.round(n * 0.75)) : n))(o.count === 'sparse' ? 7 + Math.floor(own() * 3) : o.count === 'medium' ? 8 + Math.floor(own() * 4) : 9 + Math.floor(own() * 6));          // the smaller sizes have room for fewer
    const lowR = Math.max(12, 30 * k), T = makeTools(o, { k, top, chained: true }), sturdy = makeTools(o, { k, top });
    const own3 = Math.floor(own() * 3);
    // around given anchors (a relative, or locked layers) the lenses that fit are always the same few, so they are found once
    const S0 = given ? singles(given, Math.max(MIN_R + 4, 12 * k), 74 * k).filter(z => T.free(z, [], given)) : [], sets = new Map();
    let weighed = 0, firm = false;            // pieces that stood but were too weak; after 40 of them it starts over with legs that follow the stricter old rule
    const most = given ? 1500 : (o.tries || 900) * 12;
    for (let t = 0; (t < most || !firm) && weighed < 100; t++) {
        if (!firm && (weighed >= 40 || t >= most)) { firm = true; weighed = 40; t = 0; }
        const r0 = rng((o.seed ^ Math.imul(t + 1, 0x9E3779B1)) >>> 0), u = (a = 0, b = 1) => a + r0() * (b - a), ease = Math.max(0.6, 1 - t / 9000);
        let R = Math.max(lowR, (family === 'alike' ? 60 : 78) * sc * big * u(0.9, 1.1) * ease), p, q, A = given;
        const pr = family === 'alike' ? 1 : family === 'doubled' ? 1 : 1 / u(1.25, micro ? 1.7 : 2.7);
        if (given) {
            const S = S0, same = o.idea && o.idea.r ? S.filter(z => Math.abs(z.r - o.idea.r) < 0.6) : [], from = family === 'alike' && same.length ? same : S;
            if (!from.length) return null;
            p = from[Math.floor(u() * from.length)];
            q = family === 'alike' ? { ...p } : S[Math.floor(u() * S.length)];
            if (micro && Math.max(p.r, q.r) < SMALL) return null;
        } else {
            const y1 = G - u(14, 60) * k;
            p = { x: u(-1, 1) * Math.max(0, W / 2 - R - 4), y: 0, r: R }; p.y = u(top + R + 1, Math.max(top + R + 1, y1 - R));
            if (family === 'doubled') q = p;
            else { const r = Math.max(lowR * 0.6, R * pr), a = u(0, TAU), d = (R + r) * u(0.35, 1.12); q = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r }; }
            if (!T.free(p, [], []) || !T.free(q, [], [])) continue;
            const C = (q === p ? spots(p, { ...p, x: p.x + 1e-9 }).concat(lines(p).map(x => ({ x, y: u(p.y + p.r + 6, G - 16) })), [0, 1, 2, 3].map(() => { const a = u(0, TAU); return { x: p.x + Math.cos(a) * (p.r + aR), y: p.y + Math.sin(a) * (p.r + aR) }; })) : spots(p, q))
                .filter(a => Math.abs(a.x) < W / 2 - 9 && a.y < G - 15 && a.y > top + 5 && holds(a, p) && holds(a, q) && !(o.blocked && o.blocked({ ...a, radius: aR })));
            A = [];
            const apart = (micro ? 17 : 24) * Math.max(0.6, k);
            for (let z = 0; z < 14 && A.length < 3 && C.length; z++) { const a = C[Math.floor(u() * C.length)]; if (A.every(b => dist(a, b) >= apart)) A.push({ x: a.x, y: a.y }); }
            if (A.length < 3) continue;
            if (micro) { const e = Math.max(dist(A[0], A[1]), dist(A[1], A[2]), dist(A[0], A[2])); if (e > 105 * sc) continue; }      // the cluster has to reach all three
        }
        // in the middle of the plate, unless a keep-out zone pushes it aside
        if (!given && !o.blocked) {
            const dx = u(-16, 16) * k - (Math.min(p.x - p.r, q.x - q.r) + Math.max(p.x + p.r, q.x + q.r)) / 2;
            p = { ...p, x: p.x + dx }; q = { ...q, x: q.x + dx }; A = A.map(a => ({ x: a.x + dx, y: a.y }));
            if (A.some(a => Math.abs(a.x) > W / 2 - 9)) continue;
        }
        const L = [];
        if (micro) {
            const lo = Math.max(MIN_R + 0.5, 10 * Math.max(sc, 0.62)), hi = Math.max(lo * 1.6, 23 * sc), e = Math.max(dist(A[0], A[1]), dist(A[1], A[2]), dist(A[0], A[2]));
            const K = cluster(A, u, T.free, { want: wantN, lo, hi: Math.min(SMALL - 1, hi), reach: Math.max(e * 0.75, u(42, 66) * sc) });
            if (!K) continue;
            const m = K.reduce((s, z) => s + z.r, 0) / K.length;
            if (Math.min(p.r, q.r) < 2.1 * m || Math.max(p.r, q.r) < 2.7 * m) continue;                       // clearly big against clearly small
            if (family === 'two' && !given && lap(p, q) > 0.7) continue;
            // part of the cluster stands clear of the big lenses, so it reads as its own shape
            const inside = K.reduce((s, z) => s + Math.max(lap(p, z), lap(q, z)), 0) / K.length;
            if (inside > (q === p || family === 'doubled' ? 0.5 : 0.36)) continue;
            if (family === 'two' && K.filter(z => lap(p, z) > 0.25 && lap(q, z) > 0.25).length > 2) continue;    // never a pile of three deep
            const others = [0, 1, 2].filter(i => i !== at);
            if (u() < 0.5) others.reverse();
            L[at] = K; L[others[0]] = [p]; L[others[1]] = [{ ...q }];
        } else if (family === 'circles') {
            const v = lap(p, q), g = p.r / q.r;
            if (v > 0.62 || (g < 1.2 && g > 0.83)) continue;
            const twin = u() < 0.5 ? p : q, one = twin === p ? q : p, w = Math.floor(u() * 3);
            for (let i = 0; i < 3; i++) L[i] = [{ ...(i === w ? one : twin) }];
        } else {
            // every lens the same size, and no two in the same place
            const far = (z, l) => l.every(w => lap(z, w) < 0.58), key = p.r.toFixed(2), old = given && sets.get(key), S = old ? [] : sized(A, p.r, u).filter(z => T.free(z, [], A)), opts = old || [];
            if (given) sets.set(key, opts);
            for (let i = 0; i < S.length; i++) {
                if (A.every(a => holds(a, S[i]))) opts.push([S[i]], [S[i]]);
                for (let j = i + 1; j < S.length; j++) if (dist(S[i], S[j]) >= 2 * p.r - 0.15 && A.every(a => holds(a, S[i]) || holds(a, S[j]))) opts.push([S[i], S[j]]);
            }
            const lay = [[p]], upTo = 3 + own3;                                                             // 3, 4 or 5 lenses
            if (!given) { if (lap(p, q) >= 0.58) continue; lay.push([q]); }
            for (let z = 0; z < 60 && lay.length < 3 && opts.length; z++) { const l = opts[Math.floor(u() * opts.length)]; if (l.every(w => far(w, lay.flat())) && lay.flat().length + l.length <= upTo) lay.push(l); }
            if (lay.length < 3 || (!given && t < 3000 && lay.flat().length < upTo)) continue;
            for (const l of lay) L.splice(Math.floor(u() * (L.length + 1)), 0, l.map(z => ({ ...z })));
        }
        const all = L.flat(), x0 = Math.min(...all.map(z => z.x - z.r)), x1 = Math.max(...all.map(z => z.x + z.r)), y0 = Math.min(...all.map(z => z.y - z.r));
        if (!given && (G - y0 < 0.46 * H * ease || x1 - x0 < 0.3 * W * ease)) continue;                       // not a small thing in a corner
        if (all.some(z => !T.free(z, [], A))) continue;
        const layers = [];
        let ok = true;
        for (const i of [1, 0, 2]) {
            const D = (firm ? sturdy : T).dress(L[i], A, u, i !== 1, 24);
            if (!D || !chainedStrength(D, A, G).ok) { ok = false; break; }
            layers[i] = D;
        }
        if (!ok) continue;
        const s = { anchors: A.map(a => ({ x: a.x, y: a.y, radius: aR })), layers, groundY: G, width: W, height: H, legs: 'lean', ...(o.zone ? { zone: o.zone } : {}) };
        if (!P.checkSculpture(s).ok || P.sculptureBalance(s).margin < 6 * Math.max(k, 0.6)) continue;
        weighed++;
        if (!weightCheck(s).ok) continue;
        return { ...s, tries: t + 1, move: family, minimal: { family, r: p.r, ...(micro ? { cluster: at } : {}) } };
    }
    return null;
}

/**
 * Colors: one per big lens, never two alike if the palette can help it (a doubled lens keeps one color in
 * both layers, so it reads as one deeper lens). In the cluster, lenses that touch differ where they can.
 */
export function minimalColors(s, colors, n, skip = () => false) {
    const r = rng(n ^ 0x71D67FFF), m = colors.length, base = Math.floor(r() * m), seen = [];
    s.layers.forEach((L, i) => {
        if (isCluster(L)) return;
        L.rings.forEach(q => {
            const twin = seen.find(z => dist(z.q, q) < 0.5 && Math.abs(z.q.radius - q.radius) < 0.5), c = twin ? twin.c : (base + new Set(seen.map(z => z.c)).size) % m;
            seen.push({ q, c });
            if (!skip(i)) q.color = colors[c];
        });
    });
    s.layers.forEach((L, i) => {
        if (!isCluster(L) || skip(i)) return;
        const c = [];
        L.rings.forEach((q, j) => {
            const near = L.rings.slice(0, j).map((z, w) => (dist(z, q) < z.radius + q.radius + 0.5 ? c[w] : -1)), off = Math.floor(r() * m);
            c[j] = [...Array(m).keys()].map(w => (w + off) % m).sort((a, b) => near.filter(z => z === a).length - near.filter(z => z === b).length)[0];
            q.color = colors[c[j]];
        });
    });
}
