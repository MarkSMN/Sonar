// Cycles 3D - anchors on poles (ROADMAP: Mark's hand-edit move from the 2D).
//
// A pole layer attaches each anchor in one of two ways:
//   - pole: a lens hangs ABOVE the anchor, placed so that one of its own leg lines
//     (single = center, left_only / right_only = r - 0.6 from center) drops
//     through the anchor to the floor. That one leg holds the lens up and attaches
//     the anchor; the lens touches nothing else.
//   - tangent: one lens tangent to the anchor (as in the homebase).
// Then a few more lenses grow tangent to those, and the homebase's own leg logic
// (engine.legsForLayer) gives them legs, curved legs and bridges. The pole legs are
// put back on top. Every layer still goes through P.checkLayer, so it only ships
// if it is physically sound.
import { zoneHits } from './cycles-zones.js';
import { windRejects } from './cycles-wind.js';
import * as P from './cycles-parts.js';

export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const ANCHOR_MODES = {
    classic: { name: 'Classic (lenses around every anchor)' },
    mixed:   { name: 'Mixed (one layer hangs lenses on poles)' },
    poles:   { name: 'Poles (every layer)' },
};

const D = P.DIMS, aR = D.anchorDiameter / 2;

/**
 * Build one pole layer. o = { anchors, width, height, groundY, workspace, seed,
 * colors, lensScale=1, poleShare=0.67, extra:[min,max], index }
 * Returns a layer snapshot or null.
 */
export function buildPoleLayer(engine, o) {
    const r = rng(o.seed ^ 0x9E3779B9);
    const scale = o.lensScale || 1;
    const W = o.width, H = o.height, G = o.groundY;
    const between = (a, b) => a + r() * (b - a);
    const rad = () => between(14, 52) * scale;
    const rings = [], poles = [];
    const fits = (c) => {
        if (c.x - c.radius < -W / 2 + 2 || c.x + c.radius > W / 2 - 2) return false;
        if (c.y - c.radius < -H / 2 + 2) return false;
        if (c.y + c.radius > G - 8) return false;                       // room for legs/U's
        for (const q of rings) if (Math.hypot(c.x - q.x, c.y - q.y) < c.radius + q.radius - 0.2) return false;
        for (const a of o.anchors) if (Math.hypot(c.x - a.x, c.y - a.y) < c.radius + aR - 0.2) return false;
        if (zoneHits(o.zone, c)) return false;                           // keep-out zone
        if (windRejects(o.wind, c, o.index, o.layerCount, o.anchors)) return false;   // wind
        return true;
    };
    const color = () => o.colors[Math.floor(r() * o.colors.length)];

    // 0. a statement lens (js/cycles-statement.js): one big lens on a pole or touching its anchor
    if (o.statement) {
        const a = o.anchors[o.statement.anchor];
        let placed = false;
        for (let t = 0; t < 60 && !placed; t++) {
            const R = between(o.statement.R[0], o.statement.R[1]) * (1 - t / 160);
            let c, pole = null;
            if (r() < 0.5) {
                const kind = r() < 0.5 ? 'single' : r() < 0.5 ? 'left_only' : 'right_only';
                c = { x: kind === 'single' ? a.x : kind === 'left_only' ? a.x + (R - D.legOffset) : a.x - (R - D.legOffset), y: a.y - aR - between(3, 40) - R, radius: R };
                pole = kind;
            } else {
                const th = -Math.PI * 1.2 * r() + 0.1 * Math.PI;
                c = { x: a.x + Math.cos(th) * (R + aR), y: a.y + Math.sin(th) * (R + aR), radius: R };
            }
            c.color = color();
            if (!fits(c)) continue;
            c.statement = true;
            rings.push(c);
            if (pole) poles.push({ ring: rings.length - 1, legType: pole, anchor: o.statement.anchor });
            placed = true;
        }
        if (!placed) return null;
    }

    // 1. every anchor: a pole lens above it, or a lens tangent to it
    const order = o.anchors.map((_, i) => i).filter(i => !(o.statement && i === o.statement.anchor)).sort(() => r() - 0.5);
    for (const ai of order) {
        const a = o.anchors[ai];
        let placed = false;
        const pole = r() < (o.poleShare ?? 0.67);
        for (let t = 0; t < 40 && !placed; t++) {
            if (pole && t < 30) {
                const R = rad(), gap = between(3, 70);
                const kind = r() < 0.5 ? 'single' : r() < 0.5 ? 'left_only' : 'right_only';
                const y = a.y - aR - gap - R;
                const x = kind === 'single' ? a.x : kind === 'left_only' ? a.x + (R - D.legOffset) : a.x - (R - D.legOffset);
                const c = { x, y, radius: R, color: color() };
                if (fits(c)) { rings.push(c); poles.push({ ring: rings.length - 1, legType: kind, anchor: ai }); placed = true; }
            } else {
                const R = rad(), th = -Math.PI * r();                   // upper half: grow up and sideways
                const c = { x: a.x + Math.cos(th) * (R + aR), y: a.y + Math.sin(th) * (R + aR), radius: R, color: color() };
                if (fits(c)) { rings.push(c); placed = true; }
            }
        }
        if (!placed) return null;
    }

    // 2. a few more lenses, tangent to existing ones
    const [eMin, eMax] = o.extra || [1, 4];
    const extra = eMin + Math.floor(r() * (eMax - eMin + 1));
    for (let k = 0, tries = 0; k < extra && tries < 200; tries++) {
        const p = rings[Math.floor(r() * rings.length)];
        const R = rad(), th = r() * Math.PI * 2;
        const c = { x: p.x + Math.cos(th) * (p.radius + R), y: p.y + Math.sin(th) * (p.radius + R), radius: R, color: color() };
        if (fits(c)) { rings.push(c); k++; }
    }

    // 3. legs from the homebase leg logic, then the pole legs on top
    const L = legUp(engine, rings, poles, { ...o, legStrategy: Math.floor(r() * engine.LEG_STRATEGIES.length) });
    rings.forEach((q, i) => { if (q.statement) L.rings[i].statement = true; });
    L.strategy = o.statement ? 'Statement' : 'Poles';
    return L;
}

/**
 * Legs for lenses placed by our own builders: the homebase leg logic for all of
 * them, then each pole lens gets its pole leg back (and no bridge may reuse
 * that attachment point, which would double the leg).
 */
export function legUp(engine, rings, poles, o) {
    const L = engine.legsForLayer({
        rings, anchors: o.anchors, workspace: o.workspace, index: o.index,
        legStrategy: o.legStrategy, seed: o.seed ^ 0x2545F491,
    });
    for (const pl of poles) {
        L.rings[pl.ring].legType = pl.legType;
        L.rings[pl.ring].adjacentRingIndex = -1;
        const pos = pl.legType === 'single' ? 'C' : pl.legType === 'left_only' ? 'L' : 'R';
        L.bridges = L.bridges.filter(b => !((b.lens1Index === pl.ring && b.lens1Position === pos) || (b.lens2Index === pl.ring && b.lens2Position === pos)));
    }
    L.poles = poles.length;
    return L;
}

/**
 * Replace layers of a generated sculpture with pole layers, per mode.
 * Each pole layer is retried (new lenses, new legs) until it passes the rules.
 */
export function applyAnchorMode(engine, s, mode, seed, opts = {}) {
    if (!ANCHOR_MODES[mode] || mode === 'classic') return s;
    const n = s.layers.length;
    const which = mode === 'poles' ? s.layers.map((_, i) => i) : [Math.floor(rng(seed ^ 0xA5A5)() * n)];
    poleLayers(engine, s, which, seed, opts);
    s.anchorMode = mode;
    return s;
}

/**
 * Rebuild layers a homebase strategy could not solve (e.g. Micro Cluster (OG)
 * with anchors far apart: it can only chain from close anchors) as pole layers,
 * which work with anchors anywhere.
 */
export function rescueFailedLayers(engine, s, seed) {
    const failed = s.layers.map((l, i) => (l.failed ? i : -1)).filter(i => i >= 0);
    if (!failed.length) return s;
    poleLayers(engine, s, failed, seed ^ 0x3C6EF372);
    for (const i of failed) if (!s.layers[i].poleFailed) { s.layers[i].rescued = true; delete s.layers[i].failed; delete s.layers[i].reasons; }
    return s;
}

function poleLayers(engine, s, which, seed, opts = {}) {
    for (const li of which) {
        if ((opts.frozen || []).includes(li)) continue;
        const old = s.layers[li];
        let colors = [...new Set(old.rings.map(r => r.color))];
        if (!colors.length) colors = old.colorsHint || (engine.COLOR_PALETTES[old.palette] || {}).colors || [];
        let best = null;
        for (let t = 0; t < 24; t++) {
            const L = buildPoleLayer(engine, {
                anchors: s.anchors, width: s.width, height: s.height, groundY: s.groundY, workspace: s.workspace, zone: s.zone, wind: s.wind, layerCount: s.layers.length,
                seed: (seed * 31 + li * 7919 + t * 104729) >>> 0, colors: colors.length ? colors : ['#FAFF78', '#008CFF', '#FADCFF'],
                lensScale: old.lensScale || s.lensScale || 1, index: li,
            });
            if (!L) continue;
            const chk = P.checkLayer(L, s.anchors, s.groundY);
            if (chk.ok) { best = L; break; }
        }
        if (best) {
            best.palette = old.palette;
            if (old.role) { best.role = old.role; best.lensScale = old.lensScale; }
            s.layers[li] = best;
        } else s.layers[li].poleFailed = true;   // keep the classic layer
    }
}
