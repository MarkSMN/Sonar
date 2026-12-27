// Cycles 3D - will it hold its own weight? (Mark, 2026-12-27: "think through the physics of the mass ... stop us from
// creating really interesting looking compositions, but then fail when I physically print them out".)
//
// The whole piece as a 3D frame of printed bars: ring walls, legs, U bottoms, the small necks where lenses touch, the
// anchor discs, and the rods between layers. Each bar and lens film is loaded with its own weight. Results:
//   sag     mm the worst point moves when the piece takes its own weight
//   sway    mm it moves in a light bump: a sideways push of half its own weight
//   reserve how many times its own weight it could carry before the legs buckle
//   stress  MPa at the most loaded place; where = 'leg' | 'ring' | 'neck' | 'rod'
// Units: mm, N, MPa. MATERIAL is an ASSUMPTION (printed PLA) until Mark says what he prints with.
import * as P from './cycles-parts.js';
const D = P.DIMS, aR = D.anchorDiameter / 2;
export const MATERIAL = { E: 2500, nu: 0.35, rho: 1.24e-3, film: 1.24e-3, strength: 20 };   // MPa, -, g/mm3, g/mm3, MPa across layer lines / necks
export const BUMP = 0.5;
export const WEIGHT_RULES = { sag: 1.5, sway: 5, reserve: 3, stress: 10 };

/** Symmetric sparse solve: reverse Cuthill-McKee order, then skyline LDL'. Returns null if not positive definite. */
class Frame {
    constructor() { this.n = []; this.e = []; this.fix = new Map(); this.F = []; }
    node(x, y, z) { this.n.push([x, y, z]); this.F.push([0, 0, 0]); return this.n.length - 1; }
    bar(a, b, w, d, kind, mass = true) { if (a !== b) this.e.push({ a, b, w, d, kind, mass }); }
    weigh(m) { for (const e of this.e) { const p = this.n[e.a], q = this.n[e.b], L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (e.mass) { const f = L * e.w * e.d * m.rho * 9.81e-3 / 2; this.F[e.a][1] += f; this.F[e.b][1] += f; } } }
    order() {
        const N = this.n.length, adj = Array.from({ length: N }, () => []); for (const e of this.e) { adj[e.a].push(e.b); adj[e.b].push(e.a); }
        const pos = new Int32Array(N).fill(-1), out = [], ids = [...Array(N).keys()].sort((a, b) => adj[a].length - adj[b].length);
        for (let s of ids) { if (pos[s] >= 0) continue; for (let k = 0; k < 2; k++) { const seen = new Set([s]); let q = [s]; for (let i = 0; i < q.length; i++) for (const j of adj[q[i]]) if (!seen.has(j)) { seen.add(j); q.push(j); } s = q[q.length - 1]; }
            const q = [s]; pos[s] = 0; for (let i = 0; i < q.length; i++) { out.push(q[i]); for (const j of adj[q[i]].sort((a, b) => adj[a].length - adj[b].length)) if (pos[j] < 0) { pos[j] = 0; q.push(j); } } }
        out.reverse().forEach((v, i) => { pos[v] = i; }); return pos;
    }
    local(e, m, Pax) {
        const p = this.n[e.a], q = this.n[e.b], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], len = Math.hypot(dx, dy, dz), L = Math.max(0.4, len);      // two points that coincide are joined by a very short bar
        const x = len > 0.01 ? [dx / len, dy / len, dz / len] : [1, 0, 0], up = Math.abs(x[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];      // local z = through the depth of the layer
        let y = [up[1] * x[2] - up[2] * x[1], up[2] * x[0] - up[0] * x[2], up[0] * x[1] - up[1] * x[0]]; const yl = Math.hypot(...y); y = y.map(v => v / yl);
        const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
        const { w, d } = e, A = w * d, Iz = d * w ** 3 / 12, Iy = w * d ** 3 / 12, a = Math.max(w, d), b = Math.min(w, d), J = a * b ** 3 * (1 / 3 - 0.21 * b / a * (1 - b ** 4 / (12 * a ** 4))), Gm = m.E / 2 / (1 + m.nu), E = m.E;
        const k = Array.from({ length: 12 }, () => new Float64Array(12)), S = (i, j, v) => { k[i][j] += v; if (i !== j) k[j][i] += v; };
        const ax = E * A / L, t = Gm * J / L; S(0, 0, ax); S(6, 6, ax); S(0, 6, -ax); S(3, 3, t); S(9, 9, t); S(3, 9, -t);
        const bend = (v1, r1, v2, r2, I, s) => { const c = E * I / L ** 3, g = Pax / L;      // elastic + geometric (tension positive)
            const A1 = 12 * c + 1.2 * g, B1 = 6 * L * c + g * L / 10, C1 = 4 * L * L * c + 2 * L * L * g / 15, D1 = 2 * L * L * c - L * L * g / 30;
            S(v1, v1, A1); S(v2, v2, A1); S(v1, v2, -A1); S(v1, r1, s * B1); S(v1, r2, s * B1); S(v2, r1, -s * B1); S(v2, r2, -s * B1); S(r1, r1, C1); S(r2, r2, C1); S(r1, r2, D1); };
        bend(1, 5, 7, 11, Iz, 1); bend(2, 4, 8, 10, Iy, -1);
        return { k, R: [x, y, z], L, A, Iz, Iy };
    }
    /** scale = how many times its own weight; axial = bar forces at 1x. */
    solve(m, scale, axial, push) {
        const N = this.n.length, pos = this.pos || (this.pos = this.order()), nd = N * 6, map = new Int32Array(nd).fill(-1), byPos = new Int32Array(N); pos.forEach((p, i) => { byPos[p] = i; });
        let c = 0; for (let p = 0; p < N; p++) { const i = byPos[p], f = this.fix.get(i) || 0; for (let k = 0; k < 6; k++) if (!(f >> k & 1)) map[i * 6 + k] = c++; }
        const top = new Int32Array(c).fill(1e9), els = this.e.map((e, i) => { const l = this.local(e, m, axial ? axial[i] * scale : 0), id = []; for (const nn of [e.a, e.b]) for (let k = 0; k < 6; k++) id.push(map[nn * 6 + k]); const lo = Math.min(...id.filter(v => v >= 0)); for (const v of id) if (v >= 0) top[v] = Math.min(top[v], lo); return { l, id }; });
        const off = new Float64Array(c + 1); let tot = 0; for (let i = 0; i < c; i++) { if (top[i] > i) top[i] = i; off[i] = tot - top[i]; tot += i - top[i] + 1; }
        const K = new Float64Array(tot);
        for (const { l, id } of els) { const g = Array.from({ length: 12 }, () => new Float64Array(12));      // T' k T, block by block
            for (let bi = 0; bi < 4; bi++) for (let bj = 0; bj < 4; bj++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let a = 0; a < 3; a++) { const ra = l.R[a][i]; if (ra) for (let b = 0; b < 3; b++) s += ra * l.k[bi * 3 + a][bj * 3 + b] * l.R[b][j]; } g[bi * 3 + i][bj * 3 + j] = s; }
            for (let i = 0; i < 12; i++) if (id[i] >= 0) for (let j = 0; j < 12; j++) if (id[j] >= 0 && id[j] <= id[i]) K[off[id[i]] + id[j]] += g[i][j]; }
        const u = new Float64Array(c); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { const q = map[i * 6 + k]; if (q >= 0) u[q] = this.F[i][k] * scale + (push && push[k] ? push[k] * this.F[i][1] : 0); }
        const dg = new Float64Array(c); for (let i = 0; i < c; i++) dg[i] = K[off[i] + i];
        for (let i = 0; i < c; i++) { const oi = off[i], ti = top[i]; for (let j = ti; j <= i; j++) { const oj = off[j]; let s = K[oi + j]; for (let k = Math.max(ti, top[j]); k < j; k++) s -= K[oi + k] * K[oj + k]; if (j < i) K[oi + j] = s / K[oj + j]; else { if (s <= dg[i] * 1e-11) return null; K[oi + i] = Math.sqrt(s); } } }
        for (let i = 0; i < c; i++) { let s = u[i]; for (let k = top[i]; k < i; k++) s -= K[off[i] + k] * u[k]; u[i] = s / K[off[i] + i]; }
        for (let i = c - 1; i >= 0; i--) { u[i] /= K[off[i] + i]; for (let k = top[i]; k < i; k++) u[k] -= K[off[i] + k] * u[i]; }
        const U = new Float64Array(nd); for (let i = 0; i < nd; i++) if (map[i] >= 0) U[i] = u[map[i]];
        const react = new Map([...this.fix.keys()].map(i => [i, -this.F[i][1] * scale])); const ax = [], st = [];
        els.forEach(({ l }, i) => { const e = this.e[i], ug = new Float64Array(12); [e.a, e.b].forEach((nn, h) => { for (let b = 0; b < 2; b++) for (let a = 0; a < 3; a++) for (let j = 0; j < 3; j++) ug[h * 6 + b * 3 + a] += l.R[a][j] * U[nn * 6 + b * 3 + j]; });
            const f = l.k.map(r => r.reduce((s, v, j) => s + v * ug[j], 0)); ax.push(f[6]);
            const at = (o) => Math.abs(f[o]) / l.A + Math.abs(f[o + 5]) * e.w / 2 / l.Iz + Math.abs(f[o + 4]) * e.d / 2 / l.Iy; st.push(Math.max(at(0), at(6)));
            [e.a, e.b].forEach((nn, h) => { if (react.has(nn)) react.set(nn, react.get(nn) + l.R[0][1] * f[h * 6] + l.R[1][1] * f[h * 6 + 1] + l.R[2][1] * f[h * 6 + 2]); }); });
        return { U, ax, st, react };
    }
}
export { Frame };

/** Turn a sculpture into the frame. Layers that stand alone (one layer) are held flat, so only sideways and down count. */
export function frameOf(s, m = MATERIAL) {
    const F = new Frame(), G = s.groundY ?? 125, floor = P.floorY(G), pitch = D.layerPitch, one = s.layers.length === 1, feet = [], discs = [];
    s.layers.forEach((L, li) => {
        const z = li * pitch, g = P.layerGeometry(L, G), R = L.rings.map(q => ({ x: q.x, y: q.y, r: q.radius, c: q.radius - D.frameWall / 2, at: [] })), H = D.frameHeight;
        const onRing = (i, th) => { const q = R[i]; th = Math.atan2(Math.sin(th), Math.cos(th)); let k = q.at.find(p => Math.abs(Math.atan2(Math.sin(p.th - th), Math.cos(p.th - th))) * q.c < 0.3); if (!k) { k = { th, n: F.node(q.x + q.c * Math.cos(th), q.y + q.c * Math.sin(th), z) }; q.at.push(k); } return k.n; };
        const A = s.anchors.map(a => F.node(a.x, a.y, z)); discs.push(A);
        const touchA = new Set();
        // lens to lens
        for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j], d = Math.hypot(b.x - a.x, b.y - a.y), th = Math.atan2(b.y - a.y, b.x - a.x), sink = a.r + b.r - d;
            if (sink < -0.3 || d < 1e-6) continue;
            if (sink < D.frameWall) { const Re = a.r * b.r / (a.r + b.r); F.bar(onRing(i, th), onRing(j, th + Math.PI), Math.min(6, Math.max(0.8, 2 * Math.sqrt(2 * Re * Math.max(0, sink)))), H, 'neck', false); }
            else { const h = (a.c ** 2 - b.c ** 2 + d * d) / 2 / d; if (Math.abs(h) < a.c) for (const sg of [1, -1]) { const t = th + sg * Math.acos(h / a.c), X = a.x + a.c * Math.cos(t), Y = a.y + a.c * Math.sin(t); F.bar(onRing(i, t), onRing(j, Math.atan2(Y - b.y, X - b.x)), 3, H, 'neck', false); } else if (a.r > b.r ? d + b.r > a.r - D.frameWall : d + a.r > b.r - D.frameWall) F.bar(onRing(i, a.r > b.r ? th : th + Math.PI), onRing(j, a.r > b.r ? th : th + Math.PI), 2.4, H, 'neck', false); } }
        // lens to anchor disc
        R.forEach((q, i) => s.anchors.forEach((a, k) => { const d = Math.hypot(a.x - q.x, a.y - q.y); if (Math.abs(d - q.c) < aR + D.frameWall / 2 + 0.3 && d > 1e-6) { F.bar(A[k], onRing(i, Math.atan2(a.y - q.y, a.x - q.x)), 3, H, 'neck', false); touchA.add(k); } }));
        // legs and U bottoms as paths
        const paths = [];
        for (const l of g.legs) { if (l.h < l.w && l.w > 2) continue; const x = l.x0 + l.w / 2, U = g.arcs.some(a => Math.abs(Math.abs(x - a.cx) - a.r) < 0.7 && Math.abs(l.y0 + l.h - 0.1 - a.cy) < 1), id = parseInt(l.src.slice(1), 10) - 1, y1 = l.y0 + l.h - (U ? 0.1 : 0), n = Math.max(1, Math.ceil((y1 - l.y0) / 8)); paths.push({ own: l.src[0] === 'L' ? id : -1, foot: !U, p: Array.from({ length: n + 1 }, (_, i) => [x, l.y0 + (y1 - l.y0) * i / n]) }); }
        for (const a of g.arcs) { const n = Math.max(6, 2 * Math.ceil(a.r / 8)); paths.push({ own: -1, arc: true, foot: Math.abs(a.cy + a.r + D.legWidth / 2 - floor) < 1.3, p: Array.from({ length: n + 1 }, (_, i) => [a.cx - a.r * Math.cos(Math.PI * i / n), a.cy + a.r * Math.sin(Math.PI * i / n)]) }); }
        const mid = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], joints = [];
        for (const w of paths) { w.cut = []; for (let k = 0; k + 1 < w.p.length; k++) { const a = w.p[k], b = w.p[k + 1], ux = b[0] - a[0], uy = b[1] - a[1], uu = ux * ux + uy * uy;
            R.forEach((q, i) => { const fx = a[0] - q.x, fy = a[1] - q.y, B = fx * ux + fy * uy, C = fx * fx + fy * fy - q.c * q.c, ds = B * B - uu * C; let hit = false;
                if (ds > 0) for (const sg of [-1, 1]) { const t = (-B + sg * Math.sqrt(ds)) / uu; if (t > -1e-6 && t < 1 + 1e-6) { const v = mid(a, b, t); w.cut.push({ k, t, i, th: Math.atan2(v[1] - q.y, v[0] - q.x) }); hit = true; } }
                if (!hit) { const t = Math.max(0, Math.min(1, -B / uu)), v = mid(a, b, t), d = Math.hypot(v[0] - q.x, v[1] - q.y); if (d > q.c && d < q.r + 0.4) w.cut.push({ k, t, i, th: Math.atan2(v[1] - q.y, v[0] - q.x), graze: d }); } });
            s.anchors.forEach((c, i) => { const t = Math.max(0, Math.min(1, ((c.x - a[0]) * ux + (c.y - a[1]) * uy) / uu)), v = mid(a, b, t); if (Math.hypot(v[0] - c.x, v[1] - c.y) < aR + 0.5) w.cut.push({ k, t, anchor: i }); }); } }
        for (let i = 0; i < paths.length; i++) for (let j = i + 1; j < paths.length; j++) { const v = paths[i], w = paths[j]; if (!v.arc && !w.arc && Math.abs(v.p[0][0] - w.p[0][0]) > 1.2) continue;
            for (let k = 0; k + 1 < v.p.length; k++) for (let l = 0; l + 1 < w.p.length; l++) { const a = v.p[k], b = v.p[k + 1], c = w.p[l], d = w.p[l + 1], r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], x = r[0] * q[1] - r[1] * q[0]; if (Math.abs(x) < 1e-9) continue; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / x, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / x; if (t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99) { const id = joints.length; joints.push([]); v.cut.push({ k, t, joint: id }); w.cut.push({ k: l, t: u, joint: id }); } } }
        const ends = [];
        for (const w of paths) { const pts = w.p.map((p, k) => ({ s: k, p })); for (const c of w.cut) pts.push({ s: c.k + c.t, p: mid(w.p[c.k], w.p[c.k + 1], c.t), c }); pts.sort((a, b) => a.s - b.s);
            const N = []; for (const q of pts) { let l = N[N.length - 1]; if (!l || Math.hypot(l.p[0] - q.p[0], l.p[1] - q.p[1]) > 0.25) { l = { p: q.p, n: F.node(q.p[0], q.p[1], z) }; N.push(l); }
                const c = q.c; if (!c) continue; if (c.anchor >= 0) { F.bar(l.n, A[c.anchor], 3, H, 'neck', false); touchA.add(c.anchor); } else if (c.joint >= 0) joints[c.joint].push(l.n); else if (!(l.on || (l.on = new Set())).has(c.i)) { l.on.add(c.i); F.bar(l.n, onRing(c.i, c.th), 2.4, H, 'neck', false); } }
            for (let k = 0; k + 1 < N.length; k++) { const v = mid(N[k].p, N[k + 1].p, 0.5); if (!R.some(q => Math.hypot(v[0] - q.x, v[1] - q.y) < q.r - D.frameWall)) F.bar(N[k].n, N[k + 1].n, D.legWidth, H, 'leg'); }      // legs stop at a lens and go on below it
            const low = N.reduce((a, b) => (b.p[1] > a.p[1] ? b : a)); if (w.foot && low.p[1] > floor - 2) feet.push(low.n);
            for (const e of [N[0], N[N.length - 1]]) ends.push({ e, w }); }
        for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (ends[i].w !== ends[j].w && Math.hypot(ends[i].e.p[0] - ends[j].e.p[0], ends[i].e.p[1] - ends[j].e.p[1]) < 0.8) F.bar(ends[i].e.n, ends[j].e.n, D.legWidth, H, 'leg', false);
        for (const j of joints) for (let k = 1; k < j.length; k++) F.bar(j[0], j[k], D.legWidth, H, 'leg', false);
        // ring walls, and the lens film resting on them
        R.forEach((q, i) => { for (let k = 0; k < 12; k++) { const t = -Math.PI + (k + 0.5) * Math.PI / 6; if (!q.at.some(p => Math.abs(Math.atan2(Math.sin(p.th - t), Math.cos(p.th - t))) < 0.2)) onRing(i, t); }
            q.at.sort((a, b) => a.th - b.th); const film = Math.PI * (q.r - D.channelInset) ** 2 * D.lensThickness * m.film * 9.81e-3 / q.at.length; q.at.forEach((p, k) => { F.bar(p.n, q.at[(k + 1) % q.at.length].n, D.frameWall, H, 'ring'); F.F[p.n][1] += film; }); });
        s.anchors.forEach((a, k) => { F.F[A[k]][1] += Math.PI * aR * aR * H * m.rho * 9.81e-3; if (one && !touchA.has(k)) F.fix.set(A[k], 63); });
    });
    for (let li = 1; li < discs.length; li++) discs[li].forEach((n, k) => F.bar(discs[li - 1][k], n, D.anchorHole, D.anchorHole, 'rod'));
    const real = new Set(F.e.filter(e => e.mass || e.kind !== 'leg').flatMap(e => [e.a, e.b])); F.e = F.e.filter(e => real.has(e.a) || real.has(e.b));      // a leg corner inside a lens opening is cut away
    const used = new Set(F.e.flatMap(e => [e.a, e.b])); F.n.forEach((_, i) => { if (!used.has(i)) { F.fix.set(i, 63); F.F[i] = [0, 0, 0]; } });      // points behind a lens, where the leg is cut away
    F.weigh(m); if (one) F.n.forEach((_, i) => F.fix.set(i, (F.fix.get(i) || 0) | 0b011100));
    F.feet = [...new Set(feet)].filter(f => used.has(f)); for (const f of F.feet) F.fix.set(f, (F.fix.get(f) || 0) | 0b000111); return F;
}

/** Does the piece hold its own weight? { ok, reasons, sag, reserve, stress, where, grams, at } */
export function weightCheck(s, m = MATERIAL, rules = WEIGHT_RULES) {
    const F = frameOf(s, m), grams = F.F.reduce((t, f) => t + f[1], 0) / 9.81e-3, fail = (t) => ({ ok: false, reasons: [t], sag: Infinity, sway: Infinity, reserve: 0, stress: Infinity, where: 'leg', grams });
    let r = null; const base = s.layers.length === 1 ? 0b011100 : 0;
    for (let k = 0; k < 12; k++) {      // the table only pushes up: let go of any foot that would have to be pulled down
        r = F.solve(m, 1, null); if (!r) return fail('it falls over');
        const up = F.feet.filter(f => (F.fix.get(f) & 2) && r.react.get(f) > 1e-7); if (!up.length) break; up.sort((a, b) => r.react.get(b) - r.react.get(a)); F.fix.set(up[0], base);
    }
    const axial = r.ax; let lo = 0, hi = 40; const holds = (x) => F.solve(m, x, axial) !== null;
    if (holds(hi)) lo = hi; else for (let k = 0; k < 6; k++) { const v = (lo + hi) / 2; if (holds(v)) lo = v; else hi = v; }
    const b = lo >= 1 ? F.solve(m, 1, axial) : null; if (!b) return fail('its legs buckle under its own weight');
    let sag = 0, at = 0; for (let i = 0; i < F.n.length; i++) { const d = Math.hypot(b.U[i * 6], b.U[i * 6 + 1], b.U[i * 6 + 2]); if (d > sag) { sag = d; at = i; } }
    // a bump: a sideways push of BUMP times its weight, along the piece and front to back
    let sway = 0, way = '', hit = b.st; const far = (U) => { let d = 0; for (let i = 0; i < F.n.length; i++) d = Math.max(d, Math.hypot(U[i * 6], U[i * 6 + 1], U[i * 6 + 2])); return d; };
    for (const [dir, name] of [[[BUMP, 0, 0], 'sideways'], [[-BUMP, 0, 0], 'sideways'], ...(s.layers.length > 1 ? [[[0, 0, BUMP], 'front to back']] : [])]) { const q = F.solve(m, 1, axial, dir), d = far(q.U); if (d > sway) { sway = d; way = name; } if (Math.max(...q.st) > Math.max(...hit)) hit = q.st; }
    let stress = 0, where = ''; hit.forEach((v, i) => { if (v > stress) { stress = v; where = F.e[i].kind; } });
    const reasons = []; if (sway > rules.sway) reasons.push(`sways ${sway.toFixed(0)} mm ${way} in a light bump`); if (sag > rules.sag) reasons.push(`bends ${sag.toFixed(1)} mm under its own weight`); if (lo < rules.reserve) reasons.push(`its legs can carry only ${lo.toFixed(1)} times its weight`); if (stress > rules.stress) reasons.push(`a ${where} is overloaded`);
    return { ok: !reasons.length, reasons, sag, sway, way, reserve: lo, stress, where, grams, at: F.n[at], move: [b.U[at * 6], b.U[at * 6 + 1], b.U[at * 6 + 2]], nodes: F.n.length };
}

/** Quick measure for comparing versions of one piece: mm it moves in a light bump, all feet held (weightCheck lets lifted feet go). */
export function quickSway(s, m = MATERIAL) {
    const F = frameOf(s, m); let far = 0;
    for (const push of s.layers.length > 1 ? [[BUMP, 0, 0], [0, 0, BUMP]] : [[BUMP, 0, 0]]) { const q = F.solve(m, 1, null, push); if (!q) return Infinity; for (let i = 0; i < F.n.length; i++) far = Math.max(far, Math.hypot(q.U[i * 6], q.U[i * 6 + 1], q.U[i * 6 + 2])); }
    return far;
}
