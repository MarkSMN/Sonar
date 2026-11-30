// Cycles 3D - stylistic plans for a set of layers (layer 1 = front, last = back).
//
// Depth plans give each layer a role (lens size, how many, which strategies).
// Color plans give each layer its own lens colors, so the third colors only
// appear where layers overlap in the front view (the lenses multiply).
// frontStats() measures that front view, and generateStyled() can pick the
// candidate closest to an overlap target. Every candidate still goes through the
// normal structure rules (accept), so every result is printable.

import { sculptureBalance } from './cycles-parts.js';
import { pruneLegs, connectParts, centipedeLayer, LEG_MODES } from './cycles-structure.js';
import { checkLayer, PART_RULES } from './cycles-parts.js';
import { applyAnchorMode, rescueFailedLayers, ANCHOR_MODES } from './cycles-poles.js';
import { applyLayout, hubAnchors, LAYOUTS } from './cycles-layouts.js';
import { suspendLenses, SUSPEND_MODES } from './cycles-suspend.js';
import { ZONE_MODES, makeZone, zoneHits, zoneViolations } from './cycles-zones.js';
import { STATEMENT_MODES, STATEMENT_SKIPS, applyStatement, statementLayers, statementCount } from './cycles-statement.js';
export { LEG_MODES, ANCHOR_MODES, LAYOUTS, SUSPEND_MODES, ZONE_MODES, STATEMENT_MODES };

// Strategy indices (engine.STRATEGIES): 0 Dense Packing, 1 Sparse Giant, 2 Minimalist,
// 3 Top-Heavy, 4 Bottom-Heavy, 5 Ring Formation, 6 Micro Cluster, 7 Micro Cluster (OG),
// 8 Twins, 9 Apollonian, 10 Halo, 11 Vogel Spiral, 12 Force Physics,
// 13 Triangulated Core, 14 Void Triangle, 15 Wave Flow
// lensCount = the count the strategy aims for; the homebase strategies often place
// fewer (every lens must be tangent to an anchor or another lens). Measured medians
// (25 seeds): Micro Cluster ~13, Halo ~8, Micro Cluster (OG) ~7, Sparse Giant 3-6.
export const ROLES = {
    accent:  { name: 'Accents',  strategyPool: [7],                lensScale: 0.75, lensCount: [4, 8] },
    middle:  { name: 'Middle',   strategyPool: [8, 5, 15, 3, 4, 0], lensScale: 0.9 },
    field:   { name: 'Field',    strategyPool: [1, 2, 9],          lensScale: 1.0 },
    lattice: { name: 'Lattice',  strategyPool: [6],                lensScale: 0.75, lensCount: [14, 20] },
};

// roles listed front -> back
export const DEPTH_PLANS = {
    random:   { name: 'Random', help: 'Every layer chosen on its own (as before).', roles: null },
    field:    { name: 'Field + accents', help: 'Back: a few big lenses set the color field. Middle: medium. Front: small, sparse accents - you see through to the field.', roles: ['accent', 'middle', 'field'] },
    window:   { name: 'Window', help: 'Front: a dense lattice of small lenses with an opening. Back: big lenses seen through it.', roles: ['lattice', 'middle', 'field'] },
    telescope:{ name: 'Telescope', help: 'One strategy on every layer, lenses growing toward the back (60% / 80% / 100%) - one gesture repeated in depth.', roles: 'telescope' },
};

// Acrylic colors (from the C4D renders / physical acrylic)
const C = {
    paleYellow: '#FFFFBE', yellow: '#FAFF78', peach: '#FFE68C', orange: '#FFA03C', salmon: '#FF8264',
    palePink: '#FADCFF', hotPink: '#FF82C8', lavender: '#F0A0FF', violet: '#DC78FF',
    periwinkle: '#AAC8FF', sky: '#008CFF', royal: '#0032FF', greige: '#BEB4AA',
};

// colors listed front -> back (1, 2 or 3 layers use the first n... see layerColors)
export const COLOR_PLANS = {
    palette:  { name: 'Palettes (as before)', help: 'Each layer gets a palette from the list.', layers: null },
    plates:   { name: 'Print plates (Y / M / C)', help: 'Yellow front, magenta middle, cyan back - like printing plates. Reds, greens and blues appear only where layers overlap.',
                layers: [[C.yellow, C.paleYellow, C.peach], [C.hotPink, C.lavender, C.palePink, C.violet], [C.sky, C.periwinkle, C.royal]] },
    greens:   { name: 'Greens from overlaps', help: 'Yellows in front, blues at the back, pale cream between: green exists only where they overlap.',
                layers: [[C.yellow, C.paleYellow], [C.paleYellow, C.periwinkle, C.greige], [C.sky, C.royal, C.periwinkle]] },
    warmcool: { name: 'Warm over cool', help: 'Warm front, light neutrals between, cool back.',
                layers: [[C.yellow, C.orange, C.salmon, C.peach], [C.paleYellow, C.palePink, C.greige], [C.sky, C.royal, C.violet, C.periwinkle]] },
    tonalBlue:{ name: 'Tonal blues', help: 'Light front to deep back in one hue - overlaps deepen toward royal blue.',
                layers: [[C.periwinkle, C.palePink], [C.sky, C.periwinkle], [C.royal, C.sky]] },
    tonalPink:{ name: 'Tonal pinks', help: 'Pale pink front to violet back.',
                layers: [[C.palePink, C.paleYellow], [C.hotPink, C.lavender], [C.violet, C.hotPink]] },
};

// Anchor spread: the homebase's constellations put the farthest-apart anchors a
// median 83 mm apart in a 250 mm space; wider triangles give each anchor's group
// (or pole) its own room.
export const SPREAD_MODES = {
    classic: { name: 'Classic (homebase constellations)', min: null },
    wide:    { name: 'Wide (anchors 120 mm+ apart)', min: 120 },
    far:     { name: 'Far (170 mm+ apart)', min: 170 },
};

/** Three anchors at least `min` mm apart, clear of the edges and above the floor. */
export function spreadAnchors(seed, width, height, min) {
    let a = (seed ^ 0x7F4A7C15) >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const X = width / 2 - 30, yTop = -height / 2 + 40, yBot = height / 2 - 45;
    for (let want = min; want > 40; want -= 10) {           // tall/narrow workspaces may not fit `min`
        for (let t = 0; t < 400; t++) {
            const pts = [0, 1, 2].map(() => ({ x: (r() * 2 - 1) * X, y: yTop + r() * (yBot - yTop), radius: 3.18 }));
            const ok = pts.every((p, i) => pts.every((q, j) => i >= j || Math.hypot(p.x - q.x, p.y - q.y) >= want));
            if (ok) return pts;
        }
    }
    return null;
}

export const OVERLAP_TARGETS = {
    any:    { name: 'Any (fastest)', target: null },
    light:  { name: 'Light (~15% of the color overlaps)', target: 0.15 },
    medium: { name: 'Medium (~30%)', target: 0.30 },
    heavy:  { name: 'Heavy (~50%)', target: 0.50 },
};

function hash32(a, b) {
    let h = (a ^ Math.imul(b + 0x9E3779B9, 0x85EBCA6B)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7FEB352D) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846CA68B) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) || 1;
}

/** Per-layer engine overrides for a style. layerCount 1..3; roles/colors taken from the back. */
export function layerOpts(style, layerCount, seed) {
    const depth = DEPTH_PLANS[style.depth] || DEPTH_PLANS.random;
    const color = COLOR_PLANS[style.color] || COLOR_PLANS.palette;
    const out = [];
    // with fewer layers keep the back roles (a single layer is the "field")
    const pickBack = (arr) => arr.slice(arr.length - layerCount);
    let roles = null;
    if (depth.roles === 'telescope') {
        const strat = [0, 3, 4, 5, 8, 13, 14, 15, 10][hash32(seed, 77) % 9];
        const scales = pickBack([0.6, 0.8, 1.0]);
        roles = scales.map(sc => ({ name: 'Telescope', strategyPool: [strat], lensScale: sc }));
    } else if (depth.roles) {
        roles = pickBack(depth.roles).map(k => ROLES[k]);
    }
    const colors = color.layers ? pickBack(color.layers) : null;
    for (let i = 0; i < layerCount; i++) {
        const o = {};
        if (roles) Object.assign(o, { strategyPool: roles[i].strategyPool, lensScale: roles[i].lensScale * (style.lensScale || 1), lensCount: roles[i].lensCount, role: roles[i].name });
        if (colors) Object.assign(o, { colors: colors[i], paletteName: `${color.name} · layer ${i + 1}` });
        out.push(Object.keys(o).length ? o : null);
    }
    return out;
}

/**
 * Front view, straight on (layers aligned in x/y), sampled every `res` mm:
 * coverage = share of the workspace behind at least one lens opening;
 * overlap  = share of that colored area where 2+ layers' lenses stack;
 * mixes    = distinct color combinations seen in the overlaps.
 */
export function frontStats(s, res = 1.5) {
    const lenses = [];
    s.layers.forEach((L, li) => L.rings.forEach(r => {
        const a = r.radius - 2.4;
        if (a > 0) lenses.push({ li, x: r.x, y: r.y, a2: a * a, a, color: r.color });
    }));
    let covered = 0, over = 0, cells = 0;
    const mixes = new Set();
    const x0 = -s.width / 2, y0 = -s.height / 2;
    for (let y = y0 + res / 2; y < s.groundY; y += res) {
        const row = lenses.filter(l => Math.abs(y - l.y) < l.a);
        for (let x = x0 + res / 2; x < s.width / 2; x += res) {
            cells++;
            let n = 0, mask = 0, key = '';
            for (const l of row) {
                const dx = x - l.x, dy = y - l.y;
                if (dx * dx + dy * dy < l.a2) { n++; mask |= 1 << l.li; key += l.color; }
            }
            if (!n) continue;
            covered++;
            if (mask & (mask - 1)) { over++; mixes.add(key); }
        }
    }
    return {
        coverage: covered / cells,
        overlap: covered ? over / covered : 0,
        mixes: mixes.size,
        seeThrough: 1 - covered / cells,
    };
}

/** Prune legs for a leg mode (3+ layers only). `frozen` = layer indexes to leave alone. */
export function applyLegMode(s, mode, seed, frozen = []) {
    if (!LEG_MODES[mode] || mode === 'classic' || !LEG_MODES[mode].margin || s.layers.length < 3) return s;
    s.legs = mode;
    s.prune = pruneLegs(s, { margin: LEG_MODES[mode].margin, seed, frozen });
    return s;
}

/**
 * Every depth plan grows toward the back: each layer's biggest lens must be
 * smaller than the biggest lens of the layer behind it. Returns the number of
 * pairs that break this (0 = the roles read correctly from the front).
 */
export function roleOrderViolations(s) {
    const big = s.layers.map(l => Math.max(0, ...l.rings.map(r => r.radius)));
    let v = 0;
    for (let i = 0; i + 1 < big.length; i++) if (big[i] >= big[i + 1]) v++;
    return v;
}

/**
 * Generate with a style. With an overlap target, `candidates` sculptures are made
 * from seeds derived from `seed` and the closest one is kept - deterministic, so
 * the same seed + style always gives the same sculpture.
 */
export function generateStyled(engine, baseOpts, style, candidates = 8) {
    const lc = baseOpts.layerCount || 3;
    const target = (OVERLAP_TARGETS[style.overlap] || OVERLAP_TARGETS.any).target;
    const ordered = (DEPTH_PLANS[style.depth] || DEPTH_PLANS.random).roles !== null;
    const n = target === null ? 1 : candidates;
    const spread = SPREAD_MODES[style.spread];
    const ws = engine.WORKSPACES[baseOpts.workspace] || engine.WORKSPACES.square;
    // keep-out zone: one per sculpture (same in every layer and every candidate)
    const zone = ZONE_MODES[style.zone] && style.zone !== 'none'
        ? (baseOpts.zone || makeZone(style.zone, baseOpts.seed, ws.width, ws.height)) : null;
    const inZone = zone ? (c) => zoneHits(zone, c) : null;
    // statement lens: one big lens in one layer / every layer (js/cycles-statement.js)
    const wantStatement = STATEMENT_MODES[style.statement] && style.statement !== 'none' && !STATEMENT_SKIPS.includes(style.layout);
    const centipede = !!(LEG_MODES[style.legs] && LEG_MODES[style.legs].straight);
    const accept0 = baseOpts.accept || ((l) => ({ ok: l.rings.length > 0, reasons: l.rings.length ? [] : ['empty'] }));
    const accept = !zone ? baseOpts.accept : (l, a, g) => {
        const v = accept0(l, a, g);
        return l.rings.some(inZone) ? { ok: false, reasons: [...(v.reasons || []), 'lens in the keep-out zone'] } : v;
    };
    // anchors from a hub / spread / parent must be clear of the zone too
    const clearAnchors = (make) => {
        for (let t = 0; t < 60; t++) { const a = make(t); if (!a || !zone || !a.some(inZone)) return a; }
        return null;
    };

    // 1. a candidate: lenses, layout / poles, rescue - cheap, scored on the front view
    const build = (k) => {
        const seed = k === 0 ? baseOpts.seed : hash32(baseOpts.seed, k);
        const given = clearAnchors(() => baseOpts.anchors)
            || (style.layout === 'hub' ? clearAnchors(t => hubAnchors(t ? hash32(seed, 7000 + t) : seed, ws.width, ws.height)) : null)       // anchors on one circle
            || (spread && spread.min ? clearAnchors(t => spreadAnchors(t ? hash32(seed, 9000 + t) : seed, ws.width, ws.height, spread.min)) : null);
        // retries past the first round vary every choice (e.g. Telescope's strategy)
        const lo = layerOpts(style, lc, k < n ? baseOpts.seed : seed);
        const s = engine.generateSculpture({ ...baseOpts, seed, anchors: given || undefined, layerOpts: lo, zone: inZone || undefined, accept });
        if (zone) s.zone = zone; else delete s.zone;
        s.layers.forEach((L, i) => { if (lo[i] && lo[i].colors) L.colorsHint = lo[i].colors; });
        // a layout places its own lenses (and attaches anchors its own way, poles included)
        if (LAYOUTS[style.layout] && style.layout !== 'homebase') applyLayout(engine, s, style.layout, seed);
        else applyAnchorMode(engine, s, style.anchors, seed);
        if (wantStatement) applyStatement(engine, s, style.statement, seed, { layout: style.layout, ordered });
        rescueFailedLayers(engine, s, seed);
        // Centipede: straight legs only, on 75-100% of the lenses (no curves, no bridges)
        if (centipede) s.layers.forEach((L, i) => { if (L.rings.length && !L.failed && !centipedeLayer(L, s.anchors, s.groundY, seed + i * 7907)) { L.failed = true; L.reasons = ['no straight-leg (Centipede) layout passes']; } });
        s.layers.forEach(L => { delete L.colorsHint; });
        if (!COLOR_PLANS[style.color] || !COLOR_PLANS[style.color].layers) {
            dealPalette(engine, s, pickPalette(engine, baseOpts.seed), seed, baseOpts.palettes || []);
        }
        const misordered = ordered ? roleOrderViolations(s) : 0;
        const st = frontStats(s);
        const pre = s.layers.some(l => l.failed);
        const short = wantStatement ? statementLayers(s, style.statement, seed, ordered).length - statementCount(s) : 0;
        const score = (pre ? 10 : 0) + 5 * Math.max(0, short) + misordered + (target === null ? 0 : Math.abs(st.overlap - target) - 0.005 * Math.min(st.mixes, 8));
        return { s, st, score, k, seed, misordered };
    };
    // 2. only for the candidate we'd keep: join one-anchor parts with bridges
    //    (the slow step), then the final rules and the tip check
    const finish = (c) => {
        const s = c.s;
        // (Centipede has no bridges: its layers already hold together, or failed)
        if (!centipede) s.layers.forEach((L, i) => { if (L.rings.length && !L.failed) connectParts(L, s.anchors, s.groundY, c.seed + i * 977); });
        // suspended lenses go in last, once every layer already holds together
        if (!s.layers.some(l => l.failed) && !centipede) suspendLenses(s, style.suspend, c.seed,
            style.layout === 'simple' || style.layout === 'hub' ? { minRadius: 28 * (s.width / 250) } : {});
        s.layers.forEach(L => {
            if (!L.rings.length || L.failed) return;
            const chk = checkLayer(L, s.anchors, s.groundY, PART_RULES);
            if (!chk.ok) { L.failed = true; L.reasons = chk.reasons; }
        });
        c.failed = s.layers.some(l => l.failed) || (s.layers.length >= 3 && sculptureBalance(s).margin < 0) || zoneViolations(s) > 0
            || (wantStatement && statementCount(s) < statementLayers(s, style.statement, c.seed, ordered).length);
        return !c.failed && !c.misordered;
    };

    const pool = [];
    for (let k = 0; k < n; k++) pool.push(build(k));
    pool.sort((a, b) => a.score - b.score || a.k - b.k);
    let best = pool.find(finish) || null;
    // none of them works: keep trying new candidates
    for (let k = n; !best && k < n + 24; k++) { const c = build(k); if (finish(c)) best = c; else pool.push(c); }
    if (!best) {
        // never ship a sculpture that breaks a rule: plain generation for this seed
        // (a keep-out zone and statement lens are kept for one more try: plain generation with them)
        const plain = { depth: 'random', color: 'palette', overlap: 'any', legs: 'classic', anchors: 'classic', spread: 'classic', layout: 'homebase', suspend: 'none', zone: 'none', statement: 'none' };
        const plainZone = { ...plain, zone: style.zone || 'none', statement: wantStatement ? style.statement : 'none', legs: centipede ? style.legs : 'classic' };
        const same = (a, b) => JSON.stringify({ ...a, lensScale: undefined }) === JSON.stringify({ ...b, lensScale: undefined });
        if ((zone || wantStatement || centipede) && !same(style, plainZone)) {
            const s = generateStyled(engine, baseOpts, plainZone, candidates);
            if (!s.styleFallback) { s.styleFallback = { ...style }; return s; }
        }
        if (JSON.stringify({ ...style, lensScale: undefined }) !== JSON.stringify({ ...plain, lensScale: undefined })) {
            const s = generateStyled(engine, baseOpts, plain, candidates);
            s.styleFallback = { ...style };
            return s;
        }
        best = pool[0];
    }

    const s = best.s;
    applyLegMode(s, style.legs, baseOpts.seed);
    s.seed = baseOpts.seed;            // the seed you typed reproduces this pick
    s.pickedCandidate = best.k;
    s.style = { ...style };
    s.front = best.st;
    s.roleViolations = best.misordered;
    return s;
}

/**
 * Mark's palette rule (2026-11-29): a palette belongs to the whole sculpture.
 * All three frames use the same palette, and inside each frame the lenses mix
 * its colors (dealt round-robin in lens order, as in the 2D builder; the
 * starting color shifts per frame so the frames aren't copies). A Warm Triad
 * piece has yellow, orange and red in every frame; a monochrome piece is one
 * color throughout; Full Range: anything goes. Layers with a palette picked on
 * their card keep it.
 */
export function dealPalette(engine, s, key, n, picked = []) {
    let a = (n ^ 0x165667B1) >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    s.layers.forEach((layer, i) => {
        const k = picked[i] || key;
        const colors = engine.COLOR_PALETTES[k].colors;
        const offset = Math.floor(r() * colors.length);
        layer.rings.forEach((ring, j) => { ring.color = colors[(j + offset) % colors.length]; });
        layer.palette = k;
    });
    s.palette = key;
}
export function pickPalette(engine, n) {
    let a = (n ^ 0x7A3C9E21) >>> 0;
    a = Math.imul(a ^ (a >>> 16), 0x45D9F3B) >>> 0;
    return engine.PALETTE_ORDER[a % engine.PALETTE_ORDER.length];
}

/**
 * Recolor a sculpture without touching its shape (the homebase's P key): pick a
 * color plan, or a palette per layer, and deal the colors round-robin in lens
 * order - the 2D rule: lens i gets colors[i % n]. Deterministic from `n`.
 * opts: { palettes: [key|null per layer], locked: [bool], samePalette }
 */
export function recolorSculpture(engine, s, n, opts = {}) {
    let a = (n ^ 0x2F6B9A1D) >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // mostly Mark's palettes (one per sculpture); sometimes a 3D color plan
    const plans = Object.keys(COLOR_PLANS).filter(k => k !== 'palette');
    const plan = r() < 0.7 ? 'palette' : plans[Math.floor(r() * plans.length)];
    const L = s.layers.length;
    const planColors = COLOR_PLANS[plan].layers ? COLOR_PLANS[plan].layers.slice(COLOR_PLANS[plan].layers.length - L) : null;
    const shared = engine.PALETTE_ORDER[Math.floor(r() * engine.PALETTE_ORDER.length)];   // one palette for the sculpture
    s.layers.forEach((layer, i) => {
        if ((opts.locked || [])[i]) return;
        const name = (opts.palettes && opts.palettes[i]) || (planColors ? null : shared);
        const colors = name ? engine.COLOR_PALETTES[name].colors : planColors[i];
        const offset = Math.floor(r() * colors.length);
        layer.rings.forEach((ring, k) => { ring.color = colors[(k + offset) % colors.length]; });
        layer.palette = name || `${COLOR_PLANS[plan].name} · layer ${i + 1}`;
    });
    s.palette = planColors ? null : shared;
    s.recolor = n;
    s.recolorPlan = plan;          // s.style keeps the settings that made the shape (links reproduce it)
    s.front = frontStats(s);
    return plan;
}
