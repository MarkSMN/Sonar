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
            // (Grounded needs its own low anchors unless the donor was Grounded too)
            ...(style.layout === 'grounded' && (donor.style || {}).layout !== 'grounded' ? {} : { anchors: donor.anchors.map(a => ({ ...a })) }),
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
