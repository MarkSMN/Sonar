// Cycles 3D - breeding sculptures (ROADMAP: Breed from favorites).
//
// A child of parents A and B:
//   - takes every Style setting from A or B at random, and each setting mutates to
//     a random value 12% of the time (so families drift and surprise);
//   - takes the anchor positions of one parent (the donor), so its footprint and
//     where its clusters gather feel related;
//   - often (60%) keeps one whole frame of the donor verbatim - the family
//     resemblance you can see;
//   - takes the palette of A or B (one palette for the whole sculpture, rule 18);
//   - inherits a parent's keep-out zone exactly when it takes that parent's zone setting.
// The child goes through the same generation and rules as everything else, and
// is only returned if it passes every rule and stands.
import * as P from './cycles-parts.js';
import { echoFigure } from './cycles-gestures.js';
import { minimalIdea, minimalHolds } from './cycles-minimal.js';
export { echoFigure };
import * as S from './cycles-styles.js';

const GENES = {
    depth: () => S.DEPTH_PLANS, color: () => S.COLOR_PLANS, overlap: () => S.OVERLAP_TARGETS,
    layout: () => S.LAYOUTS, spread: () => S.SPREAD_MODES, anchors: () => S.ANCHOR_MODES,
    legs: () => S.LEG_MODES, suspend: () => S.SUSPEND_MODES, zone: () => S.ZONE_MODES, statement: () => S.STATEMENT_MODES,
    layers: () => S.LAYER_MODES, wind: () => S.WIND_MODES, glitch: () => S.GLITCH_LEVELS,
};
const DEFAULTS = { depth: 'random', color: 'palette', overlap: 'any', layout: 'homebase', spread: 'classic', anchors: 'classic', legs: 'classic', suspend: 'none', zone: 'none', statement: 'none', layers: 'same', wind: 'none', glitch: 'off' };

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

/** The palette a sculpture was dealt (rule 18), if it used one of the named palettes. */
function paletteOf(engine, s) {
    if (s.palette && engine.COLOR_PALETTES[s.palette]) return s.palette;
    const names = [...new Set(s.layers.map(l => l.palette))];
    return names.length === 1 && engine.COLOR_PALETTES[names[0]] ? names[0] : null;
}

/** After frames were swapped in: back under the lens cap (kept frames untouched), still standing. */
function underCap(engine, s, style, seed, kept) {
    const max = (S.COUNT_MODES[style.count] || {}).max;
    if (!max || S.lensTotal(s) <= max) return true;
    return S.capLenses(engine, s, max, seed, { frozen: kept, done: true }) && P.checkSculpture(s).ok;
}

// a seed for a new piece; one-color palettes stay rare unless the style itself asks for one hue
function newSeed(engine, style, r, base) {
    const draw = () => 1 + Math.floor(r() * 2_000_000_000);
    return base.capNew === undefined ? draw() : S.drawColorful(r, draw, (n) => S.oneHue(engine, style, n));
}

// Minimal and Micro + minimal: a swapped-in frame must keep the piece minimal (one cluster at most) and standing under its own weight
const ideaOf = (A, style) => (A.minimal && style.layout === A.layout && (!style.layers || style.layers === 'same') ? { idea: minimalIdea(A) } : {});
const sameIdea = (s, A) => (s.minimal || A.minimal ? !!s.minimal && minimalHolds(s) : true);

export function childStyle(A, B, r, mutation = 0.12) {
    const st = {};
    for (const [k, opts] of Object.entries(GENES)) {
        const from = (r() < 0.5 ? A : B).style || {};
        st[k] = opts()[from[k]] ? from[k] : DEFAULTS[k];
        if (r() < mutation) { const keys = Object.keys(opts()); st[k] = keys[Math.floor(r() * keys.length)]; }
    }
    return st;
}

/**
 * One child of A and B. base = generation options from the viewer (lensScale,
 * accept, ...). Returns a sculpture or null if no valid child came out.
 */
export function breed(engine, A, B, seed, base = {}) {
    for (let t = 0; t < 8; t++) {
        const r = rng((seed + t * 0x9E3779B9) >>> 0);
        const style = childStyle(A, B, r);
        const donor = r() < 0.5 ? A : B;
        const count = (donor.style || {}).count;                  // as sparse as the parent it takes its anchors from
        if (count && count !== 'full') style.count = count;
        else if (base.capNew) style.count = 'capped';             // a child of an old, fuller piece is still a new piece
        if (base.joins) style.joins = base.joins;                 // new pieces follow rule 33, whatever the parents did
        const childSeed = newSeed(engine, style, r, base);
        // a parent's keep-out zone is inherited as it was (the same empty corner)
        const zoneFrom = [A, B].find(p => p.zone && p.style && p.style.zone === style.zone);
        const windFrom = [A, B].find(p => p.wind && p.style && p.style.wind === style.wind);   // and its wind
        const s = S.generateStyled(engine, {
            ...base, seed: childSeed, layerCount: donor.layers.length, workspace: donor.workspace,
            anchors: donor.anchors.map(a => ({ ...a })),
            ...(zoneFrom ? { zone: JSON.parse(JSON.stringify(zoneFrom.zone)) } : {}),
            ...(windFrom ? { wind: { ...windFrom.wind } } : {}),
            ...(donor.opening && style.layout === 'window' ? { opening: { ...donor.opening } } : {}),       // the same window, so a kept frame stays clear of it
            ...ideaOf(donor, style),
        }, { ...style, lensScale: base.lensScale || 1 });
        if (!P.checkSculpture(s).ok) continue;

        // keep one frame of the donor (the family resemblance), if the result still stands
        let kept = -1;
        if (r() < 0.6) {
            // try the donor's frames in a random order until one fits this child
            const order = s.layers.map((_, i) => i).sort(() => r() - 0.5);
            for (const i of order) {
                const before = s.layers[i];
                s.layers[i] = JSON.parse(JSON.stringify(donor.layers[i]));
                if (P.checkSculpture(s).ok && sameIdea(s, donor)) { kept = i; break; }
                s.layers[i] = before;
            }
        }
        if (!underCap(engine, s, style, childSeed, kept >= 0 ? [kept] : [])) continue;
        if (style.joins === 'firm' && !S.firmUp(s, kept >= 0 ? [kept] : [])) continue;      // a kept frame can bring a lone U back (rule 33)
        // one palette for the whole sculpture, from A or B
        const pal = paletteOf(engine, r() < 0.5 ? A : B) || paletteOf(engine, A) || paletteOf(engine, B);
        // (the kept frame takes it too: its resemblance is its shape, rule 18 is one palette)
        if (pal) { S.dealPalette(engine, s, pal, childSeed); s.front = S.frontStats(s); }
        s.style = { ...style };
        s.parents = [A.seed, B.seed];
        s.keptFrame = kept >= 0 ? kept + 1 : null;
        s.bred = seed;
        return s;
    }
    return null;
}

/**
 * Echo and Window only work as a whole, so their neighbors keep the idea instead of
 * frames (Mark, 2026-12-27): a Window keeps its opening and gets a new ring around it,
 * an Echo keeps its figure and repeats it another way. Same style and colors as A.
 */
function wholeNeighbor(engine, A, idea, seed, base) {
    const style = { ...DEFAULTS, ...(A.style || {}), layout: A.layout, layers: 'same', glitch: 'off' };
    if (A.glitchStyle) for (const k of ['color', 'wind', 'zone', 'overlap']) if (A.glitchStyle[k]) style[k] = A.glitchStyle[k];
    if (base.capNew && (!style.count || style.count === 'full')) style.count = 'capped';
    if (base.joins) style.joins = base.joins;
    for (let t = 0; t < 10; t++) {
        const r = rng((seed + t * 0x85EBCA6B) >>> 0);
        const s = S.generateStyled(engine, {
            ...base, seed: newSeed(engine, style, r, base), layerCount: 3, workspace: A.workspace, lensScale: A.lensScale || base.lensScale || 1,
            ...(A.zone && style.zone !== 'none' ? { zone: JSON.parse(JSON.stringify(A.zone)) } : {}),
            ...(A.wind && style.wind !== 'none' ? { wind: { ...A.wind } } : {}),
            ...(A.layout === 'window' ? { opening: { ...A.opening } } : { figure: idea }),
        }, { ...style });
        if (s.styleFallback || !P.checkSculpture(s).ok) continue;
        const pal = paletteOf(engine, A);
        if (pal) S.dealPalette(engine, s, pal, seed + t);
        s.front = S.frontStats(s);
        s.style = style;
        s.neighborOf = A.seed;
        s.keptFrames = [];
        s.keptIdea = A.layout === 'window' ? 'same opening' : 'same figure';
        return s;
    }
    return null;
}

/**
 * A close relative of A (the Neighbors sheet, Mark 2026-11-29): same anchors and
 * Style (half the time one setting is changed), with one or two of A's frames
 * kept exactly - the others are new. Same palette as A. Passes every rule, or null.
 */
export function neighbor(engine, A, seed, base = {}) {
    const whole = A.layers.length === 3 && ((A.layout === 'window' && A.opening) || (A.layout === 'echo' && echoFigure(A)));
    if (whole) return wholeNeighbor(engine, A, whole, seed, base);
    for (let t = 0; t < 10; t++) {
        const r = rng((seed + t * 0x85EBCA6B) >>> 0);
        const style = { ...DEFAULTS, ...(A.style || {}) };
        if (base.capNew && (!style.count || style.count === 'full')) style.count = 'capped';
        if (base.joins) style.joins = base.joins;
        let changed = null;
        if (r() < 0.5) {
            const genes = Object.keys(GENES);
            const g = genes[Math.floor(r() * genes.length)];
            const opts = Object.keys(GENES[g]());
            const v = opts[Math.floor(r() * opts.length)];
            if (v !== style[g]) { style[g] = v; changed = `${g} → ${v}`; }
        }
        const s = S.generateStyled(engine, {
            ...base, seed: newSeed(engine, style, r, base), layerCount: A.layers.length, workspace: A.workspace,
            anchors: A.anchors.map(a => ({ ...a })),
            ...(A.zone && A.style && A.style.zone === style.zone ? { zone: JSON.parse(JSON.stringify(A.zone)) } : {}),
            ...(A.wind && A.style && A.style.wind === style.wind ? { wind: { ...A.wind } } : {}),
            ...(A.opening && style.layout === 'window' ? { opening: { ...A.opening } } : {}),
            ...ideaOf(A, style),
        }, { ...style, lensScale: base.lensScale || A.lensScale || 1 });
        if (!P.checkSculpture(s).ok) continue;
        const pal = paletteOf(engine, A);
        if (pal) S.dealPalette(engine, s, pal, seed);
        // keep two of A's frames when they fit, else one (the family resemblance)
        const order = s.layers.map((_, i) => i).sort(() => r() - 0.5);
        let kept = [];
        for (const want of (r() < 0.6 ? [2, 1] : [1])) {
            for (let k = 0; k < order.length && kept.length < want; k++) {
                const i = order[k];
                if (kept.includes(i)) continue;
                const before = s.layers[i];
                s.layers[i] = JSON.parse(JSON.stringify(A.layers[i]));
                if (P.checkSculpture(s).ok && sameIdea(s, A)) kept.push(i); else s.layers[i] = before;
            }
            if (kept.length >= want) break;
        }
        if (!kept.length || !underCap(engine, s, style, seed, kept)) continue;
        if (style.joins === 'firm' && !S.firmUp(s, kept)) continue;
        s.front = S.frontStats(s);
        s.style = style;
        s.neighborOf = A.seed;
        s.keptFrames = kept.map(i => i + 1).sort();
        s.changed = changed;
        return s;
    }
    return null;
}
