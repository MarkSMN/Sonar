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
import { WIND_MODES, makeWind, windRejects, windDrift } from './cycles-wind.js';
import { COUNT_MODES, thinLenses, capLenses, lensTotal } from './cycles-count.js';
import { solveBloom, bloomColor } from './cycles-bloom.js';
import { solveGesture, echoColors, windowColors } from './cycles-gestures.js';
import { solveMinimal, minimalColors } from './cycles-minimal.js';
import { firmUp } from './cycles-joins.js';
export { firmUp };
export { COUNT_MODES, capLenses, lensTotal };
export { LEG_MODES, ANCHOR_MODES, LAYOUTS, SUSPEND_MODES, ZONE_MODES, STATEMENT_MODES, WIND_MODES };

// Layers (Mark, 2026-12-01 "get freakier"): each layer gets its own personality -
// its own layout and lens size - instead of the three sharing one. Wild also
// pushes the sizes to extremes and gives one layer Centipede legs.
export const LAYER_MODES = {
    same:  { name: 'Same (one personality for all)' },
    mixed: { name: 'Mixed (each layer its own layout + size)' },
    wild:  { name: 'Wild (extreme sizes, one Centipede layer)' },
};
const LAYER_KINDS = ['homebase', 'drift', 'constellation', 'orbit', 'simple'];
const KIND_NAMES = { homebase: 'Homebase', drift: 'Drift', constellation: 'Constellation', orbit: 'Orbit', simple: 'Simple' };

/** Per-layer kinds, lens scales and the Centipede layer (-1 = none) for a Layers mode. Deterministic. */
export function layerPlan(mode, seed, n) {
    if (!LAYER_MODES[mode] || mode === 'same') return null;
    let a = hash32(seed, 4242);
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const kinds = [...LAYER_KINDS].sort(() => r() - 0.5).slice(0, n);
    while (kinds.length < n) kinds.push(LAYER_KINDS[Math.floor(r() * LAYER_KINDS.length)]);
    const sizes = mode === 'wild' ? [0.5, 0.6, 0.75, 1.25, 1.45] : [0.7, 0.85, 1, 1.15, 1.3];
    const scales = kinds.map(() => sizes[Math.floor(r() * sizes.length)]);
    if (mode === 'wild' && n > 1 && scales.every(x => x < 1) ) scales[Math.floor(r() * n)] = 1.45;   // at least one giant
    if (mode === 'wild' && n > 1 && scales.every(x => x > 1)) scales[Math.floor(r() * n)] = 0.5;     // and one tiny
    // Centipede needs layers that hold together without bridges
    const ok = kinds.map((k, i) => (k === 'homebase' || k === 'simple' ? i : -1)).filter(i => i >= 0);
    const centipede = mode === 'wild' && ok.length ? ok[Math.floor(r() * ok.length)] : -1;
    return { mode, kinds, scales, centipede };
}
export function layerPlanLabel(p) {
    if (!p) return '';
    return p.kinds.map((k, i) => `${KIND_NAMES[k] || k} ×${p.scales[i]}${p.centipede === i ? ' (Centipede)' : ''}`).join(' / ');
}

// Glitch dice: one knob for how weird to get. Each piece rolls a few changes to
// its style from its seed (so the seed and the setting reproduce it). The
// physical checks are untouched.
export const GLITCH_LEVELS = {
    off:      { name: 'Off', n: [0, 0] },
    nudge:    { name: 'Nudge (1-2 surprises)', n: [1, 2] },
    weird:    { name: 'Weird (2-4)', n: [2, 4] },
    unhinged: { name: 'Unhinged (4-6)', n: [4, 6] },
};
const GLITCHES = [
    ['layers', ['mixed', 'wild']],
    ['wind', ['breeze', 'gale']],
    ['zone', ['corner', 'band', 'diagonal', 'round']],
    ['statement', ['one', 'each']],
    ['legs', ['centipede']],
    ['spread', ['wide', 'far']],
    ['layout', ['drift', 'constellation', 'orbit', 'simple', 'hub', 'mix']],
    ['suspend', ['some', 'many']],
    ['anchors', ['mixed', 'poles']],
    ['color', ['plates', 'greens', 'warmcool', 'tonalBlue', 'tonalPink']],
    ['depth', ['field', 'window', 'telescope']],
];
/** The style a glitch level rolls for a seed, and what it changed ([key, value] pairs). */
export function rollGlitch(style, seed) {
    const lv = GLITCH_LEVELS[style.glitch];
    const out = { ...style, glitch: 'off' };
    if (!lv || !lv.n[1]) return { style: out, changes: [] };
    let a = hash32(seed, 0x6117C4);
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const want = lv.n[0] + Math.floor(r() * (lv.n[1] - lv.n[0] + 1));
    const order = GLITCHES.map((g, i) => [r(), i]).sort((x, y) => x[0] - y[0]).map(x => GLITCHES[x[1]]);
    const changes = [];
    for (const [key, vals] of order) {
        if (changes.length >= want) break;
        // Centipede can't stand on layouts that need bridges, or with a layout per layer
        const bridgy = ['drift', 'constellation', 'orbit', 'mix'];
        // Bloom, Echo and Window place their own lenses, anchors and legs: these settings would do nothing
        if (isWhole(out.layout) && (!out.layers || out.layers === 'same') && BLOOM_SKIPS.includes(key)) continue;
        const options = vals.filter(v => v !== style[key]
            && !(key === 'legs' && (out.layers !== 'same' && out.layers || bridgy.includes(out.layout)))
            && !(key === 'layers' && out.legs === 'centipede')
            && !(key === 'layout' && out.legs === 'centipede' && bridgy.includes(v)));
        if (!options.length) continue;
        const v = options[Math.floor(r() * options.length)];
        out[key] = v;
        changes.push([key, v]);
    }
    return { style: out, changes };
}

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

/** Layouts that solve the whole piece at once: Bloom, Echo, Window, Minimal, Micro + minimal. */
export const isWhole = (layout) => !!(LAYOUTS[layout] && LAYOUTS[layout].whole);
/** Settings those layouts leave out (they solve lenses, anchors and legs together). */
export const BLOOM_SKIPS = ['depth', 'spread', 'anchors', 'legs', 'suspend', 'statement'];
/** A Bloom, Echo or Window sculpture for baseOpts.seed, or null (js/cycles-bloom.js, js/cycles-gestures.js). Wind and overlap pick among a few candidates. */
function wholeSculpture(engine, baseOpts, style, o) {
    const kind = style.layout, label = LAYOUTS[kind].name.split(' (')[0], solve = kind === 'bloom' ? solveBloom : kind === 'minimal' || kind === 'micro' ? (x) => solveMinimal(kind, x) : (x) => solveGesture(kind, x);
    const { ws, zone, wind, n, target } = o, seed0 = baseOpts.seed;
    const lo = layerOpts({ ...style, depth: 'random' }, 3, seed0);
    let best = null;
    for (let k = 0; k < n; k++) {
        const seed = k ? hash32(seed0, k) : seed0;
        const b = solve({ seed, width: ws.width, height: ws.height, groundY: ws.height / 2, scale: baseOpts.lensScale || 1, count: style.count, anchors: baseOpts.anchors, opening: baseOpts.opening, figure: baseOpts.figure, idea: baseOpts.idea, zone, blocked: zone ? (c) => zoneHits(zone, c) : null, tries: baseOpts.anchors ? 3000 : 900 });
        if (!b) continue;
        const s = {
            seed: seed0, anchorSeed: seed, workspace: engine.WORKSPACES[baseOpts.workspace] ? baseOpts.workspace : 'square', width: b.width, height: b.height, groundY: b.groundY,
            lensScale: baseOpts.lensScale || 1, anchors: b.anchors, attempts: b.tries, layout: kind, legs: b.legs, ...(b.opening ? { opening: b.opening } : {}), ...(b.minimal ? { minimal: b.minimal } : {}),
            layers: b.layers.map((L, i) => ({ index: i, strategy: label, legStrategy: label, ...L, attempts: b.tries })),
            ...(zone ? { zone } : {}), ...(wind ? { wind } : {}),
        };
        if (lo[0] && lo[0].colors) s.layers.forEach((L, i) => { const c = lo[i].colors, off = hash32(seed, 50 + i) % c.length; L.rings.forEach((q, j) => { q.color = c[(j + off) % c.length]; }); L.palette = lo[i].paletteName; bloomColor(L); });
        else dealPalette(engine, s, pickPalette(engine, seed0), seed, baseOpts.palettes || []);
        const st = frontStats(s);
        const score = (target === null ? 0 : Math.abs(st.overlap - target) - 0.005 * Math.min(st.mixes, 8)) - (wind ? 3 * wind.spread * windDrift(s, wind) / wind.half : 0);
        if (!best || score < best.score) best = { s, st, score, k };
    }
    if (!best) return null;
    return Object.assign(best.s, { front: best.st, pickedCandidate: best.k, roleViolations: 0 });
}

/** Prune legs for a leg mode (3+ layers only). `frozen` = layer indexes to leave alone. */
export function applyLegMode(s, mode, seed, frozen = []) {
    if (isWhole(s.layout)) return s;                  // its legs are already the fewest its strength rules allow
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
function styledPiece(engine, baseOpts, style, candidates = 8) {
    // glitch dice: roll the extra changes, generate with them, keep the dial setting on the result
    if (style.glitch && style.glitch !== 'off' && GLITCH_LEVELS[style.glitch]) {
        const g = rollGlitch(style, baseOpts.seed);
        const s = styledPiece(engine, baseOpts, g.style, candidates);
        s.glitched = g.changes;
        s.glitchStyle = { ...(s.style || g.style) };     // what was actually built
        s.style = { ...style };                          // menus keep the dial (seed + dial reproduce it)
        if (s.styleFallback) s.styleFallback = { ...style };
        return s;
    }
    const lc = baseOpts.layerCount || 3;
    // Layers: Mixed / Wild - a layout and lens size per layer (replaces Depth and Layout)
    const plan = layerPlan(style.layers, baseOpts.seed, lc);
    const style0 = style;                                // as asked (saved on the result)
    if (plan) style = { ...style, depth: 'random', layout: 'homebase' };
    const wind = WIND_MODES[style.wind] && style.wind !== 'none'
        ? (baseOpts.wind || makeWind(style.wind, baseOpts.seed, (engine.WORKSPACES[baseOpts.workspace] || engine.WORKSPACES.square).width, (engine.WORKSPACES[baseOpts.workspace] || engine.WORKSPACES.square).height)) : null;
    const target = (OVERLAP_TARGETS[style.overlap] || OVERLAP_TARGETS.any).target;
    const ordered = (DEPTH_PLANS[style.depth] || DEPTH_PLANS.random).roles !== null;
    // wind alone also looks at a few candidates: the lenses must hug the shared anchors, so the
    // push only shows when the one that drifted most downwind is kept
    const n = target === null ? (wind ? WIND_MODES[wind.mode].candidates : 1) : candidates;
    const spread = SPREAD_MODES[style.spread];
    const ws = engine.WORKSPACES[baseOpts.workspace] || engine.WORKSPACES.square;
    // keep-out zone: one per sculpture (same in every layer and every candidate)
    const zone = ZONE_MODES[style.zone] && style.zone !== 'none'
        ? (baseOpts.zone || makeZone(style.zone, baseOpts.seed, ws.width, ws.height)) : null;
    const inZone = zone ? (c) => zoneHits(zone, c) : null;
    // Bloom, Echo and Window solve the whole piece at once; if it can't (fewer than 3 layers, or no room), the homebase layout is used
    if (isWhole(style.layout)) {
        const b = lc === 3 ? wholeSculpture(engine, baseOpts, style, { ws, zone, wind, n, target }) : null;
        const s = b || styledPiece(engine, baseOpts, { ...style, layout: 'homebase' }, candidates);
        s.style = { ...style0 };
        if (!b) s.styleFallback = { ...style0 };
        return s;
    }
    // statement lens: one big lens in one layer / every layer (js/cycles-statement.js)
    const wantStatement = STATEMENT_MODES[style.statement] && style.statement !== 'none' && !STATEMENT_SKIPS.includes(style.layout);
    const centipede = !!(LEG_MODES[style.legs] && LEG_MODES[style.legs].straight);
    // layers with straight legs only (all of them for Centipede, one for Layers: Wild)
    // Centipede + Layers: keep the per-layer sizes, but only layouts that stand without bridges
    if (centipede && plan) { plan.kinds = plan.kinds.map(k => (k === 'simple' ? k : 'homebase')); plan.centipede = -1; }
    const straight = centipede ? [...Array(lc).keys()] : plan && plan.centipede >= 0 ? [plan.centipede] : [];
    // what the engine may not place: the keep-out zone, and (per layer) lenses the wind turns away
    const engineZone = (zone || wind) ? (c, li) => (!!zone && zoneHits(zone, c)) || (!!wind && windRejects(wind, c, li, lc)) : null;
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

    const plain = { depth: 'random', color: 'palette', overlap: 'any', legs: 'classic', anchors: 'classic', spread: 'classic', layout: 'homebase', suspend: 'none', zone: 'none', statement: 'none' };
    // Lens count goes with every fallback: a sparse piece never comes back full
    const thin = COUNT_MODES[style.count] && style.count !== 'full';
    if (thin) plain.count = style.count;
    const max = thin ? COUNT_MODES[style.count].max || 0 : 0;      // the most lenses in the whole piece (0 = no limit)
    const isPlain = JSON.stringify(norm(style)) === JSON.stringify(norm(plain));

    // 1. a candidate: lenses, layout / poles, rescue - cheap, scored on the front view
    const build = (k) => {
        const seed = k === 0 ? baseOpts.seed : hash32(baseOpts.seed, k);
        const given = clearAnchors(() => baseOpts.anchors)
            || (style.layout === 'hub' ? clearAnchors(t => hubAnchors(t ? hash32(seed, 7000 + t) : seed, ws.width, ws.height)) : null)       // anchors on one circle
            || (spread && spread.min ? clearAnchors(t => spreadAnchors(t ? hash32(seed, 9000 + t) : seed, ws.width, ws.height, spread.min)) : null);
        // retries past the first round vary every choice (e.g. Telescope's strategy)
        const lo = layerOpts(style, lc, k < n ? baseOpts.seed : seed);
        if (plan) plan.scales.forEach((sc, i) => { lo[i] = { ...(lo[i] || {}), lensScale: sc * (baseOpts.lensScale || 1) }; });
        const s = engine.generateSculpture({ ...baseOpts, seed, anchors: given || undefined, layerOpts: lo, zone: engineZone || undefined, accept });
        if (zone) s.zone = zone; else delete s.zone;
        if (wind) s.wind = wind; else delete s.wind;
        s.layers.forEach((L, i) => { if (lo[i] && lo[i].colors) L.colorsHint = lo[i].colors; });
        // a layout places its own lenses (and attaches anchors its own way, poles included)
        if (plan) { applyLayout(engine, s, 'layers', seed, { kinds: plan.kinds }); s.layout = 'layers'; s.layerKinds = plan; }
        else if (LAYOUTS[style.layout] && style.layout !== 'homebase') applyLayout(engine, s, style.layout, seed);
        else applyAnchorMode(engine, s, style.anchors, seed);
        if (wantStatement) applyStatement(engine, s, style.statement, seed, { layout: plan ? 'layers' : style.layout, ordered });
        rescueFailedLayers(engine, s, seed);
        // Lens count: Medium / Sparse - take out what the layer can stand without (js/cycles-count.js)
        if (max) capLenses(engine, s, max, seed);
        else if (thin) thinLenses(engine, s, style.count, seed);
        // Centipede: straight legs only, on 75-100% of the lenses (no curves, no bridges)
        if (straight.length) s.layers.forEach((L, i) => { if (straight.includes(i) && L.rings.length && !L.failed && !centipedeLayer(L, s.anchors, s.groundY, seed + i * 7907)) { L.failed = true; L.reasons = ['no straight-leg (Centipede) layout passes']; } });
        s.layers.forEach(L => { delete L.colorsHint; });
        if (!COLOR_PLANS[style.color] || !COLOR_PLANS[style.color].layers) {
            dealPalette(engine, s, pickPalette(engine, baseOpts.seed), seed, baseOpts.palettes || []);
        }
        const misordered = ordered ? roleOrderViolations(s) : 0;
        const st = frontStats(s);
        const pre = s.layers.some(l => l.failed);
        const short = wantStatement ? statementLayers(s, style.statement, seed, ordered).length - statementCount(s) : 0;
        const score = (pre ? 10 : 0) + 5 * Math.max(0, short) + misordered + (target === null ? 0 : Math.abs(st.overlap - target) - 0.005 * Math.min(st.mixes, 8))
            - (wind ? 3 * wind.spread * windDrift(s, wind) / wind.half : 0);
        return { s, st, score, k, seed, misordered };
    };
    // 2. only for the candidate we'd keep: join one-anchor parts with bridges
    //    (the slow step), then the final rules and the tip check
    const finish = (c) => {
        const s = c.s;
        // already out, whatever the slow steps below do (only plain generation keeps a failed piece)
        if (!isPlain && (c.misordered || s.layers.some(l => l.failed))) { c.failed = true; return false; }
        // (Centipede has no bridges: its layers already hold together, or failed)
        s.layers.forEach((L, i) => { if (!straight.includes(i) && L.rings.length && !L.failed) connectParts(L, s.anchors, s.groundY, c.seed + i * 977); });
        // suspended lenses go in last, once every layer already holds together
        if (!s.layers.some(l => l.failed) && !straight.length) suspendLenses(s, style.suspend, c.seed,
            { ...(style.layout === 'simple' || style.layout === 'hub' ? { minRadius: 28 * (s.width / 250) } : {}), ...(thin && !max ? { count: COUNT_MODES[style.count].suspend } : {}) });
        const over = max && !s.layers.some(l => l.failed) ? !capLenses(engine, s, max, c.seed, { done: true }) : false;   // suspended lenses count too
        s.layers.forEach(L => {
            if (!L.rings.length || L.failed) return;
            const chk = checkLayer(L, s.anchors, s.groundY, PART_RULES);
            if (!chk.ok) { L.failed = true; L.reasons = chk.reasons; }
        });
        c.failed = over || s.layers.some(l => l.failed) || (s.layers.length >= 3 && sculptureBalance(s).margin < 0) || zoneViolations(s) > 0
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
        const plainZone = { ...plain, zone: style.zone || 'none', statement: wantStatement ? style.statement : 'none', legs: centipede ? style.legs : 'classic', ...(wind ? { wind: style.wind } : {}) };
        const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
        if ((zone || wantStatement || centipede || wind) && !same(style, plainZone)) {
            const s = styledPiece(engine, baseOpts, plainZone, candidates);
            if (!s.styleFallback) { s.styleFallback = { ...style0 }; return s; }
        }
        if (!isPlain) {
            const s = styledPiece(engine, baseOpts, plain, candidates);
            s.styleFallback = { ...style0 };
            return s;
        }
        best = pool[0];
    }

    const s = best.s;
    applyLegMode(s, style.legs, baseOpts.seed, straight);
    s.seed = baseOpts.seed;            // the seed you typed reproduces this pick
    s.pickedCandidate = best.k;
    s.style = { ...style0 };
    s.front = best.st;
    s.roleViolations = best.misordered;
    return s;
}

/**
 * style.joins = 'firm' (every new piece since 2026-12-27; rule 33): no more than one layer hangs together by a lone wide U.
 * A layer that does gets a second connection; if there is no room for one, the seed's next version is used instead.
 */
export function generateStyled(engine, baseOpts, style, candidates = 8) {
    const s = styledPiece(engine, baseOpts, style, candidates);
    if (style.joins !== 'firm' || firmUp(s)) return s;
    for (let k = 1; k <= 16; k++) {
        const seed = hash32(baseOpts.seed, 51000 + k), t = styledPiece(engine, { ...baseOpts, seed }, style, candidates);
        if (t.styleFallback && !s.styleFallback) continue;
        if (t.layers.some(l => l.failed) || !firmUp(t)) continue;
        if (!COLOR_PLANS[style.color] || !COLOR_PLANS[style.color].layers) dealPalette(engine, t, pickPalette(engine, baseOpts.seed), baseOpts.seed, baseOpts.palettes || []);
        t.seed = baseOpts.seed;            // the seed you typed reproduces this version
        t.version = k + 1;
        return t;
    }
    return s;
}

// a style without lensScale and without new keys left at their defaults (so
// older styles compare the same as before)
function norm(st) {
    const o = { ...st, lensScale: undefined };
    if (!o.layers || o.layers === 'same') delete o.layers;
    if (!o.wind || o.wind === 'none') delete o.wind;
    if (!o.glitch || o.glitch === 'off') delete o.glitch;
    delete o.count;                                      // every fallback keeps it, so it never differs
    delete o.joins;                                      // applied after everything else (generateStyled)
    return o;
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
        bloomColor(layer);
        layer.palette = k;
    });
    gestureColors(s, engine.COLOR_PALETTES[key].colors, n, (i) => !!picked[i]);
    s.palette = key;
}
// Echo and Window deal a shared palette their own way: Echo tells its three copies apart, Window goes around the ring
function gestureColors(s, colors, n, skip) {
    if (s.layout === 'echo') echoColors(s, colors, n, skip);
    else if (s.layout === 'window' && s.opening) windowColors(s, colors, n, skip);
    else if (s.layout === 'minimal' || s.layout === 'micro') minimalColors(s, colors, n, skip);
}
export function pickPalette(engine, n) {
    let a = (n ^ 0x7A3C9E21) >>> 0;
    a = Math.imul(a ^ (a >>> 16), 0x45D9F3B) >>> 0;
    return engine.PALETTE_ORDER[a % engine.PALETTE_ORDER.length];
}

// One-color pieces are rare (Mark, 2026-12-27: under 5%): 6 of the 16 palettes are monochrome and the
// two Tonal plans read as one hue. A seed always keeps its palette, so instead of changing what a
// seed gives, new pieces mostly skip the seeds that would come out in one color.
const ONE_HUE_PLANS = ['tonalBlue', 'tonalPink'], ONE_HUE_KEEP = 0.04;
/** A color plan for a shuffled style: Tonal about 1 time in 40, the others evenly. */
export function pickColorPlan(r) {
    const from = r() < 0.025 ? ONE_HUE_PLANS : Object.keys(COLOR_PLANS).filter(k => !ONE_HUE_PLANS.includes(k));
    return from[Math.floor(r() * from.length)];
}
/** Would this seed come out in one color with this style? */
export function oneHue(engine, style, seed) {
    const st = style.glitch && style.glitch !== 'off' ? rollGlitch(style, seed).style : style;
    const plan = COLOR_PLANS[st.color] ? st.color : 'palette';
    return ONE_HUE_PLANS.includes(plan) || (plan === 'palette' && engine.COLOR_PALETTES[pickPalette(engine, seed)].colors.length === 1);
}
/** Would recolor number n be one color? (the same first draws as recolorSculpture) */
export function oneHueRecolor(engine, n) {
    let a = (n ^ 0x2F6B9A1D) >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const plans = Object.keys(COLOR_PLANS).filter(k => k !== 'palette');
    if (r() >= 0.7) return ONE_HUE_PLANS.includes(plans[Math.floor(r() * plans.length)]);
    return engine.COLOR_PALETTES[engine.PALETTE_ORDER[Math.floor(r() * engine.PALETTE_ORDER.length)]].colors.length === 1;
}
/** Draw numbers until one is not one color (one in 25 of those is let through). */
export function drawColorful(r, draw, isOne) {
    let n = draw();
    for (let t = 0; t < 60 && isOne(n) && r() >= ONE_HUE_KEEP; t++) n = draw();
    return n;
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
        bloomColor(layer);
        layer.palette = name || `${COLOR_PLANS[plan].name} · layer ${i + 1}`;
    });
    if (!planColors) gestureColors(s, engine.COLOR_PALETTES[shared].colors, n, (i) => !!((opts.locked || [])[i] || (opts.palettes && opts.palettes[i])));
    s.palette = planColors ? null : shared;
    s.recolor = n;
    s.recolorPlan = plan;          // s.style keeps the settings that made the shape (links reproduce it)
    s.front = frontStats(s);
    return plan;
}
