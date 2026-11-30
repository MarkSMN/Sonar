// Cycles 3D - lens layouts built for the 3-layer piece (ROADMAP: new 3D-native strategies).
//
// The homebase strategies mostly fall short of their lens counts and hug the
// anchors, so 16 of them collapse into about three looks. These layouts place
// lenses on purpose, keeping the core rule: every lens is tangent to an anchor or
// to another lens, or hangs on a pole (its own leg drops through an anchor).
// Each layer is a different variation, so the three layers relate instead of
// stacking:
//   Drift         - each layer chains lenses away from its own anchor, in its own
//                   direction (the three layers fan apart).
//   Constellation - a small group at each anchor; the space between the anchors
//                   is kept empty.
//   Orbit         - one big lens per layer with small satellites tangent to its
//                   outside edge; a different anchor is the center in each layer.
// Legs come from the homebase leg logic (legUp); every layer goes through
// P.checkLayer and is retried until it passes.
import { zoneHits } from './cycles-zones.js';
import * as P from './cycles-parts.js';
import { rng, legUp } from './cycles-poles.js';

export const LAYOUTS = {
    homebase:      { name: 'Homebase strategies (as before)' },
    drift:         { name: 'Drift (layers fan apart)' },
    constellation: { name: 'Constellation (groups + empty space)' },
    orbit:         { name: 'Orbit (big lens + satellites)' },
    simple:        { name: 'Simple (2-3 large lenses per layer, no small ones)' },
    hub:           { name: 'Hub (one big lens touches all 3 anchors)' },
    grounded:      { name: 'Grounded (big lenses low on tiny legs, no curves or bridges)' },
    mix:           { name: 'Mix (a different layout per layer)' },
};
const KINDS = ['drift', 'constellation', 'orbit'];
const D = P.DIMS, aR = D.anchorDiameter / 2;

class Builder {
    constructor(o) {
        Object.assign(this, o);
        this.r = rng(o.seed ^ 0x6C8E9CF5);
        this.rings = [];
        this.poles = [];
        this.attached = new Set();
        this.voids = [];                      // [{x, y, r}] areas kept empty
    }
    between(a, b) { return a + this.r() * (b - a); }
    color() { return this.colors[Math.floor(this.r() * this.colors.length)]; }
    fits(c) {
        const { width: W, height: H, groundY: G } = this;
        if (c.radius < 6) return false;
        if (c.x - c.radius < -W / 2 + 2 || c.x + c.radius > W / 2 - 2) return false;
        if (c.y - c.radius < -H / 2 + 2 || c.y + c.radius > G - 8) return false;
        for (const q of this.rings) if (Math.hypot(c.x - q.x, c.y - q.y) < c.radius + q.radius - 0.2) return false;
        for (const a of this.anchors) if (Math.hypot(c.x - a.x, c.y - a.y) < c.radius + aR - 0.2) return false;
        for (const v of this.voids) if (Math.hypot(c.x - v.x, c.y - v.y) < c.radius + v.r) return false;
        if (zoneHits(this.zone, c)) return false;                     // keep-out zone
        return true;
    }
    add(c) { c.color = c.color || this.color(); this.rings.push(c); return this.rings.length - 1; }
    // a lens tangent to anchor ai at angle th
    tangentToAnchor(ai, R, th) {
        const a = this.anchors[ai];
        const c = { x: a.x + Math.cos(th) * (R + aR), y: a.y + Math.sin(th) * (R + aR), radius: R };
        if (!this.fits(c)) return -1;
        this.attached.add(ai);
        return this.add(c);
    }
    // a lens tangent to ring k at angle th
    tangentToRing(k, R, th) {
        const p = this.rings[k];
        const c = { x: p.x + Math.cos(th) * (p.radius + R), y: p.y + Math.sin(th) * (p.radius + R), radius: R };
        return this.fits(c) ? this.add(c) : -1;
    }
    // a lens hanging above anchor ai whose own leg drops through it
    pole(ai, R, gap) {
        const a = this.anchors[ai];
        const kind = this.r() < 0.5 ? 'single' : this.r() < 0.5 ? 'left_only' : 'right_only';
        const y = a.y - aR - gap - R;
        const x = kind === 'single' ? a.x : kind === 'left_only' ? a.x + (R - D.legOffset) : a.x - (R - D.legOffset);
        const c = { x, y, radius: R };
        if (!this.fits(c)) return -1;
        const k = this.add(c);
        this.poles.push({ ring: k, legType: kind, anchor: ai });
        this.attached.add(ai);
        return k;
    }
    // a lens of radius R tangent to two circles (anchor discs or lenses), on `side` (+1/-1)
    tangentToTwo(p, q, R, side) {
        const d1 = R + p.r, d2 = R + q.r, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d === 0 || d > d1 + d2 || d < Math.abs(d1 - d2)) return -1;
        const a = (d1 * d1 - d2 * d2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, d1 * d1 - a * a));
        const mx = p.x + (a * dx) / d, my = p.y + (a * dy) / d;
        const c = { x: mx - side * (h * dy) / d, y: my + side * (h * dx) / d, radius: R };
        return this.fits(c) ? this.add(c) : -1;
    }
    anchorCircle(ai) { const a = this.anchors[ai]; return { x: a.x, y: a.y, r: aR }; }
    ringCircle(k) { const q = this.rings[k]; return { x: q.x, y: q.y, r: q.radius }; }
    // attach anchor ai somehow (pole first with probability pPole)
    attach(ai, pPole, rMin, rMax) {
        for (let t = 0; t < 40; t++) {
            const R = this.between(rMin, rMax) * this.scale;
            const k = (t < 25 && this.r() < pPole)
                ? this.pole(ai, R, this.between(3, 60))
                : this.tangentToAnchor(ai, R, -Math.PI * this.r());
            if (k >= 0) return k;
        }
        return -1;
    }
    attachRest(pPole) {
        for (let ai = 0; ai < this.anchors.length; ai++) {
            if (this.attached.has(ai)) continue;
            if (this.attach(ai, pPole, 14, 34) < 0) return false;
        }
        return true;
    }
}

// ---------------------------------------------------------------- layouts
function drift(b) {
    const home = b.variant % b.anchors.length;
    // each layer drifts its own way: thirds of a turn apart, pulled upward
    let dir = b.baseAngle + (2 * Math.PI / 3) * b.variant;
    dir = Math.atan2(Math.sin(dir) - 0.6, Math.cos(dir));           // bias up (y is down)
    let R = b.between(18, 40) * b.scale;
    let k = -1;
    for (let t = 0; t < 30 && k < 0; t++) k = b.tangentToAnchor(home, R, dir + b.between(-0.5, 0.5));
    if (k < 0) k = b.attach(home, 0.5, 16, 40);
    if (k < 0) return false;
    const grow = b.r() < 0.5 ? 0.82 : 1.15;                          // the trail shrinks or swells
    const n = 3 + Math.floor(b.r() * 5);
    for (let i = 0; i < n; i++) {
        R = Math.max(8, Math.min(60 * b.scale, R * grow * b.between(0.85, 1.15)));
        let next = -1;
        for (let t = 0; t < 20 && next < 0; t++) next = b.tangentToRing(k, R, dir + b.between(-0.7, 0.7));
        if (next < 0) break;
        k = next;
    }
    return b.attachRest(0.7);
}

function constellation(b) {
    const A = b.anchors;
    const cx = A.reduce((s, a) => s + a.x, 0) / A.length, cy = A.reduce((s, a) => s + a.y, 0) / A.length;
    const minD = Math.min(...A.flatMap((a, i) => A.map((q, j) => (i < j ? Math.hypot(a.x - q.x, a.y - q.y) : Infinity))));
    b.voids.push({ x: cx, y: cy, r: Math.max(12, minD * 0.3) });   // the empty middle
    for (let ai = 0; ai < A.length; ai++) {
        const first = b.attach(ai, 0.5, 14, 32);
        if (first < 0) return false;
        const group = [first];
        const n = Math.floor(b.r() * 3);                             // 0-2 satellites per group
        for (let i = 0; i < n; i++) {
            const p = group[Math.floor(b.r() * group.length)];
            let k = -1;
            for (let t = 0; t < 20 && k < 0; t++) k = b.tangentToRing(p, b.between(9, 26) * b.scale, b.r() * Math.PI * 2);
            if (k >= 0) group.push(k);
        }
    }
    return true;
}

function orbit(b) {
    const center = b.variant % b.anchors.length;
    let big = -1;
    for (let t = 0; t < 40 && big < 0; t++) {
        const R = b.between(42, 78) * b.scale * (1 - t / 80);       // shrink if it won't fit
        big = (b.r() < 0.4)
            ? b.pole(center, R, b.between(3, 40))
            : b.tangentToAnchor(center, R, -Math.PI * b.r());
    }
    if (big < 0) return false;
    const n = 3 + Math.floor(b.r() * 5);
    const span = b.between(Math.PI * 0.8, Math.PI * 2), start = b.r() * Math.PI * 2;
    const sat = b.between(7, 20) * b.scale;
    for (let i = 0; i < n; i++) {
        const th = start + (span * i) / n + b.between(-0.08, 0.08);
        for (let t = 0; t < 6; t++) if (b.tangentToRing(big, sat * b.between(0.8, 1.25), th + t * 0.05) >= 0) break;
    }
    return b.attachRest(0.6);
}

// Simple: the early desktop pieces (Mark's photo, 2026-11-29) - 6-9 lenses in all,
// every one large enough to read as a color field, no small filler. A lens
// touches two anchors at once where it can; the next touches an anchor and that
// lens; a third lens or a pole only when needed.
function simple(b) {
    const k = b.width / 250;                                          // sizes follow the workspace
    // large workspaces push the size (up to ~160 mm across on 250 x 250)
    const R = () => b.between(30, k >= 0.9 ? 80 : 66) * k * b.scale;
    const minR = 28 * k * b.scale;
    b.fits = ((fits) => (c) => c.radius >= minR && fits.call(b, c))(b.fits);
    const order = [0, 1, 2].sort(() => b.r() - 0.5);
    const [A, B, C] = order;
    const side = () => (b.r() < 0.5 ? 1 : -1);
    let first = -1;
    // a lens touching anchors A and B
    for (let t = 0; t < 12 && first < 0; t++) {
        const pa = b.anchorCircle(A), pb = b.anchorCircle(B);
        const need = Math.hypot(pa.x - pb.x, pa.y - pb.y) / 2 - aR + 1;
        first = b.tangentToTwo(pa, pb, Math.max(R(), need), side());
        if (first >= 0) { b.attached.add(A); b.attached.add(B); }
    }
    if (first < 0) first = b.attach(A, 0.3, 30 * k, 60 * k);       // or one anchor at a time
    if (first < 0) return false;
    // each other anchor: a lens touching it AND an existing lens, else a lens or pole of its own
    for (const ai of [B, C]) {
        if (b.attached.has(ai)) continue;
        let got = -1;
        for (let t = 0; t < 16 && got < 0; t++) {
            const kk = Math.floor(b.r() * b.rings.length);
            got = b.tangentToTwo(b.anchorCircle(ai), b.ringCircle(kk), R(), side());
        }
        if (got >= 0) b.attached.add(ai);
        else if (b.attach(ai, 0.5, 30 * k, 56 * k) < 0) return false;
    }
    // sometimes one more lens, tangent to two lenses (never more than 3)
    if (b.rings.length < 3 && b.r() < 0.6) {
        for (let t = 0; t < 12; t++) {
            const i = Math.floor(b.r() * b.rings.length), j = Math.floor(b.r() * b.rings.length);
            const got = i !== j ? b.tangentToTwo(b.ringCircle(i), b.ringCircle(j), R(), side())
                                : b.tangentToRing(i, R(), b.r() * Math.PI * 2);
            if (got >= 0) break;
        }
    }
    return b.rings.length <= 3;
}

// Hub (Mark, 2026-11-29): one large central lens tangent to all three anchors.
// Three points lie on exactly one circle, so the anchors are placed on a circle
// first (hubAnchors) and the hub lens fills it: center = circumcenter,
// radius = circumradius - anchor radius. Works with any anchors (circumcircle),
// but only fits when the anchors were made for it.
export function hubAnchors(seed, width, height) {
    const r = rng(seed ^ 0x68E31DA4);
    const k = width / 250, G = height / 2;
    for (let t = 0; t < 400; t++) {
        const R = (45 + r() * (k >= 0.9 ? 55 : 40)) * k;              // hub lens radius
        const C = R + aR;                                                // anchor circle
        const cx = (r() * 2 - 1) * (width / 2 - C - 4);
        const cy = -height / 2 + C + 4 + r() * Math.max(0, (G - 14) - (-height / 2 + C + 4) - C);
        if (cy + R > G - 14) continue;                                   // room for legs under it
        const a0 = r() * Math.PI * 2, gaps = [0.6 + r(), 0.6 + r(), 0.6 + r()];
        const sum = gaps.reduce((a, b) => a + b, 0);
        let th = a0;
        const pts = gaps.map(g => { const p = { x: cx + Math.cos(th) * C, y: cy + Math.sin(th) * C, radius: 3.18 }; th += (g / sum) * Math.PI * 2; return p; });
        const minGap = Math.min(...gaps) / sum * 360;
        if (minGap < 70) continue;                                       // wide: at least 70 degrees apart
        if (pts.some(p => Math.abs(p.x) > width / 2 - 8 || p.y < -height / 2 + 8 || p.y > G - 20)) continue;
        return pts;
    }
    return null;
}
function circumcircle(A) {
    const [a, b, c] = A;
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(d) < 1e-9) return null;
    const ux = ((a.x ** 2 + a.y ** 2) * (b.y - c.y) + (b.x ** 2 + b.y ** 2) * (c.y - a.y) + (c.x ** 2 + c.y ** 2) * (a.y - b.y)) / d;
    const uy = ((a.x ** 2 + a.y ** 2) * (c.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - c.x) + (c.x ** 2 + c.y ** 2) * (b.x - a.x)) / d;
    return { x: ux, y: uy, r: Math.hypot(a.x - ux, a.y - uy) };
}
function hub(b) {
    const cc = circumcircle(b.anchors);
    if (!cc || cc.r - aR < 15) return false;
    const c = { x: cc.x, y: cc.y, radius: cc.r - aR };
    // the hub lens touches the anchors by construction; fits() would reject the tangency
    const { width: W, height: H, groundY: G } = b;
    if (c.x - c.radius < -W / 2 + 2 || c.x + c.radius > W / 2 - 2 || c.y - c.radius < -H / 2 + 2 || c.y + c.radius > G - 8) return false;
    const hubIdx = b.add(c);
    b.anchors.forEach((_, i) => b.attached.add(i));
    // 0-2 large satellites tangent to the hub's outside
    const k = b.width / 250, n = Math.floor(b.r() * 3);
    for (let i = 0, t = 0; i < n && t < 40; t++) if (b.tangentToRing(hubIdx, b.between(22, 48) * k * b.scale, b.r() * Math.PI * 2) >= 0) i++;
    return true;
}

// Grounded (Mark, 2026-11-29: "large lens sets with tiny little legs ... close to
// the ground, no curves or bridges"). Each layer is a chain of 2-5 big lenses
// sitting just above the floor, every one on a single short straight leg
// (8-26 mm at 250 mm). The chain holds together by tangency alone - lens to
// lens, and through all 3 anchors - so it needs no bridge. The anchors are made
// low for it (groundedAnchors).
function grounded(b) {
    // (a depth plan's role scale nudges sizes, so they can still grow toward the back)
    const k = b.width / 250 * Math.min(1.2, Math.max(0.7, b.scale || 1)), top = b.groundY - 8, band = 18 * b.width / 250;
    const R = () => b.between(36, b.width >= 225 ? 72 : 62) * k;
    const lowY = (r) => top - b.between(0, band) - r;                 // center height for a low lens
    const isLow = (c) => c.y + c.radius >= top - band - 0.01;
    const A = b.anchors.map((a, i) => ({ ...a, i })).sort((p, q) => p.x - q.x);
    const touches = (ai) => b.rings.some(q => Math.abs(Math.hypot(q.x - b.anchors[ai].x, q.y - b.anchors[ai].y) - q.radius - aR) < 0.3);
    // a low lens tangent to circle p ({x, y, r}), on side dir (+1 right / -1 left)
    const lowNext = (p, dir) => {
        for (let t = 0; t < 30; t++) {
            const r = R() * (1 - t / 90), y = lowY(r), d = p.r + r, dy = y - p.y;
            if (Math.abs(dy) >= d) continue;
            const c = { x: p.x + dir * Math.sqrt(d * d - dy * dy), y, radius: r };
            if (b.fits(c)) return b.add(c);
        }
        return -1;
    };
    // a low lens tangent to both p and q (anchor or lens), scanning sizes
    const lowBetween = (p, q) => {
        const rMax = (b.width >= 225 ? 76 : 64) * k, rMin = 30 * k;
        for (let i = 0; i <= 30; i++) {
            const r = rMax - (rMax - rMin) * (i / 30);
            for (const side of b.r() < 0.5 ? [1, -1] : [-1, 1]) {
                const d1 = r + p.r, d2 = r + q.r, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
                if (d === 0 || d > d1 + d2 || d < Math.abs(d1 - d2)) continue;
                const a = (d1 * d1 - d2 * d2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, d1 * d1 - a * a));
                const c = { x: p.x + (a * dx) / d - side * (h * dy) / d, y: p.y + (a * dy) / d + side * (h * dx) / d, radius: r };
                if (isLow(c) && b.fits(c)) return b.add(c);
            }
        }
        return -1;
    };
    // 1. the first lens touches the leftmost anchor (from its left or right)
    let cur = -1;
    for (let t = 0; t < 30 && cur < 0; t++) cur = lowNext(b.anchorCircle(A[0].i), b.r() < 0.35 ? -1 : 1);
    if (cur < 0) return false;
    b.attached.add(A[0].i);
    // 2. walk right: a lens touching the last lens and the next anchor, with
    //    in-between lenses when the gap is too wide
    for (const a of A.slice(1)) {
        if (touches(a.i)) { b.attached.add(a.i); continue; }
        let got = -1;
        for (let hop = 0; hop < 3 && got < 0; hop++) {
            got = lowBetween(b.ringCircle(cur), b.anchorCircle(a.i));
            if (got < 0) {
                if (b.rings.length >= 5) return false;
                const nxt = lowNext(b.ringCircle(cur), Math.sign(a.x - b.rings[cur].x) || 1);
                if (nxt < 0) return false;
                cur = nxt;
                if (touches(a.i)) { got = cur; break; }
            }
        }
        if (got < 0) return false;
        cur = got;
        b.attached.add(a.i);
    }
    // 3. sometimes one more lens off either end
    if (b.rings.length < 5 && b.r() < 0.5) {
        const left = b.r() < 0.5;
        const end = b.rings.reduce((best, q, i) => (left ? q.x < b.rings[best].x : q.x > b.rings[best].x) ? i : best, 0);
        lowNext(b.ringCircle(end), left ? -1 : 1);
    }
    return b.rings.length >= 2 && b.rings.length <= 5;
}

/** Three anchors low in the square, 55-135 mm apart, for the Grounded layout. */
export function groundedAnchors(seed, width, height) {
    const r = rng(seed ^ 0x2C1B3C6D);
    const k = width / 250, top = height / 2 - 8;
    for (let t = 0; t < 400; t++) {
        const g1 = (55 + r() * 80) * k, g2 = (55 + r() * 80) * k;
        const room = width - 2 * 30 * k - g1 - g2;
        if (room < 0) continue;
        const x0 = -width / 2 + 30 * k + r() * room;
        const pts = [x0, x0 + g1, x0 + g1 + g2].map(x => ({ x, y: top - (20 + r() * 65) * k, radius: 3.18 }));
        return pts;
    }
    return null;
}

const BUILD = { drift, constellation, orbit, simple, hub, grounded };

/** One layer with a layout. Returns a layer snapshot or null. */
export function buildLayoutLayer(engine, kind, o) {
    const b = new Builder({ ...o, scale: o.lensScale || 1 });
    b.baseAngle = rng(o.sculptureSeed ^ 0x1B873593)() * Math.PI * 2;  // shared by the layers of one sculpture
    // a statement lens goes in first (js/cycles-statement.js), the layout grows around it
    if (o.statement) {
        let k = -1;
        for (let t = 0; t < 60 && k < 0; t++) {
            const R = b.between(o.statement.R[0], o.statement.R[1]) * (1 - t / 160);
            k = b.r() < 0.5 ? b.pole(o.statement.anchor, R, b.between(3, 40))
                : b.tangentToAnchor(o.statement.anchor, R, -Math.PI * 1.2 * b.r() + 0.1 * Math.PI);
        }
        if (k < 0) return null;
        b.rings[k].statement = true;
    }
    if (!BUILD[kind](b)) return null;
    if (b.attached.size < o.anchors.length) return null;
    const L = legUp(engine, b.rings, b.poles, { ...o, legStrategy: Math.floor(b.r() * engine.LEG_STRATEGIES.length) });
    b.rings.forEach((q, i) => { if (q.statement) L.rings[i].statement = true; });
    if (kind === 'grounded') {
        // one short straight leg under every lens; no curved legs, no bridges
        L.rings.forEach(q => { q.legType = 'single'; q.adjacentRingIndex = -1; });
        L.bridges = [];
    }
    L.strategy = LAYOUTS[kind].name.split(' (')[0];
    return L;
}

/** Replace the (unfrozen) layers of s with layout layers; each is retried until it passes. */
export function applyLayout(engine, s, layout, seed, opts = {}) {
    if (!LAYOUTS[layout] || layout === 'homebase') return s;
    const pick = rng(seed ^ 0x5BD1E995);
    const hubLayer = Math.floor(rng(seed ^ 0x27D4EB2F)() * s.layers.length);
    s.layers.forEach((old, li) => {
        if ((opts.frozen || []).includes(li)) return;
        const kind = layout === 'mix' ? KINDS[Math.floor(pick() * KINDS.length)]
            : layout === 'hub' ? (li === hubLayer ? 'hub' : 'simple') : layout;
        let colors = [...new Set(old.rings.map(r => r.color))];
        if (!colors.length) colors = old.colorsHint || (engine.COLOR_PALETTES[old.palette] || {}).colors || ['#FAFF78', '#008CFF', '#FADCFF'];
        for (let t = 0; t < 30; t++) {
            const L = buildLayoutLayer(engine, kind, {
                anchors: s.anchors, width: s.width, height: s.height, groundY: s.groundY, workspace: s.workspace, zone: s.zone,
                seed: (seed * 31 + li * 7919 + t * 104729) >>> 0, sculptureSeed: seed, variant: li + Math.floor(t / 10),
                colors: old.colorsHint || colors, lensScale: old.lensScale || s.lensScale || 1, index: li,
            });
            if (L && P.checkLayer(L, s.anchors, s.groundY).ok) {
                L.palette = old.palette;
                if (old.role) { L.role = old.role; L.lensScale = old.lensScale; }
                s.layers[li] = L;
                return;
            }
        }
        old.layoutFailed = kind;                                     // keep the layer it had
    });
    s.layout = layout;
    return s;
}
