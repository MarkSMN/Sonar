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
import * as S from './cycles-styles.js';

const GENES = {
    depth: () => S.DEPTH_PLANS, color: () => S.COLOR_PLANS, overlap: () => S.OVERLAP_TARGETS,
    layout: () => S.LAYOUTS, spread: () => S.SPREAD_MODES, anchors: () => S.ANCHOR_MODES,
    legs: () => S.LEG_MODES, suspend: () => S.SUSPEND_MODES, zone: () => S.ZONE_MODES, statement: () => S.STATEMENT_MODES,
};
const DEFAULTS = { depth: 'random', color: 'palette', overlap: 'any', layout: 'homebase', spread: 'classic', anchors: 'classic', legs: 'classic', suspend: 'none', zone: 'none', statement: 'none' };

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
        const childSeed = 1 + Math.floor(r() * 2_000_000_000);
        // a parent's keep-out zone is inherited as it was (the same empty corner)
        const zoneFrom = [A, B].find(p => p.zone && p.style && p.style.zone === style.zone);
        const s = S.generateStyled(engine, {
            ...base, seed: childSeed, layerCount: donor.layers.length, workspace: donor.workspace,
            anchors: donor.anchors.map(a => ({ ...a })),
            ...(zoneFrom ? { zone: JSON.parse(JSON.stringify(zoneFrom.zone)) } : {}),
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
                if (P.checkSculpture(s).ok) { kept = i; break; }
                s.layers[i] = before;
            }
        }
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
 * A close relative of A (the Neighbors sheet, Mark 2026-11-29): same anchors and
 * Style (half the time one setting is changed), with one or two of A's frames
 * kept exactly - the others are new. Same palette as A. Passes every rule, or null.
 */
export function neighbor(engine, A, seed, base = {}) {
    for (let t = 0; t < 10; t++) {
        const r = rng((seed + t * 0x85EBCA6B) >>> 0);
        const style = { ...DEFAULTS, ...(A.style || {}) };
        let changed = null;
        if (r() < 0.5) {
            const genes = Object.keys(GENES);
            const g = genes[Math.floor(r() * genes.length)];
            const opts = Object.keys(GENES[g]());
            const v = opts[Math.floor(r() * opts.length)];
            if (v !== style[g]) { style[g] = v; changed = `${g} → ${v}`; }
        }
        const s = S.generateStyled(engine, {
            ...base, seed: 1 + Math.floor(r() * 2_000_000_000), layerCount: A.layers.length, workspace: A.workspace,
            anchors: A.anchors.map(a => ({ ...a })),
            ...(A.zone && A.style && A.style.zone === style.zone ? { zone: JSON.parse(JSON.stringify(A.zone)) } : {}),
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
                if (P.checkSculpture(s).ok) kept.push(i); else s.layers[i] = before;
            }
            if (kept.length >= want) break;
        }
        if (!kept.length) continue;
        s.front = S.frontStats(s);
        s.style = style;
        s.neighborOf = A.seed;
        s.keptFrames = kept.map(i => i + 1).sort();
        s.changed = changed;
        return s;
    }
    return null;
}
