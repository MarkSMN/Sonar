// Cycles 3D - statement lens (Mark, 2026-11-29: "never with a single large lens").
//
// The cluster styles (Constellation, Poles, Drift, the homebase strategies)
// keep lenses small, so pieces read as clusters. A statement lens is one big
// lens (110-180 mm across on the 250 square) placed first in a layer - on a pole
// above an anchor (its own leg drops through the anchor) or touching an anchor -
// and the layer's clusters grow around it as usual. Bridges, balance and every
// other rule apply; a layer that can't hold one is rebuilt until it does.
//   one   - one layer gets it (the back layer when the depth plan grows toward the back)
//   each  - every layer gets one, each at a different anchor (aimed larger toward the
//           back; a lens shrinks to fit, and depth plans that need the order still check it)
// Simple, Hub and Orbit already make big lenses, so they are left as they are.
import * as P from './cycles-parts.js';
import { buildPoleLayer, rng } from './cycles-poles.js';
import { buildLayoutLayer } from './cycles-layouts.js';

export const STATEMENT_MODES = {
    none: { name: 'None' },
    one:  { name: 'One (a single big lens in the piece)' },
    each: { name: 'One per layer (at different anchors)' },
};
export const STATEMENT_SKIPS = ['simple', 'hub', 'orbit'];      // layouts that already have big lenses
const KIND_OF = { Drift: 'drift', Constellation: 'constellation', Orbit: 'orbit' };

/** Which layers should carry a statement lens (indexes), for a mode. */
export function statementLayers(s, mode, seed, ordered) {
    const n = s.layers.length;
    if (mode === 'each') return s.layers.map((_, i) => i);
    if (mode !== 'one') return [];
    return [ordered ? n - 1 : Math.floor(rng((seed ^ 0x51ED270B) >>> 0)() * n)];
}

/** Layers that have their statement lens. */
export const statementCount = (s) => s.layers.filter(l => l.rings.some(q => q.statement)).length;

/**
 * Rebuild the chosen layers of s around a statement lens (in place). Layers made
 * by a layout keep their layout; homebase layers become a big lens + clusters
 * (pole layer). Returns the number of layers that got one.
 */
export function applyStatement(engine, s, mode, seed, { layout = 'homebase', ordered = false } = {}) {
    if (!STATEMENT_MODES[mode] || mode === 'none' || STATEMENT_SKIPS.includes(layout)) return 0;
    const which = statementLayers(s, mode, seed, ordered);
    const r = rng((seed ^ 0x3B9AC9FB) >>> 0);
    const k = s.width / 250;
    const start = Math.floor(r() * s.anchors.length);
    let done = 0;
    which.forEach((li, j) => {
        const old = s.layers[li];
        // sizes grow toward the back (so depth plans still read): 55-90 mm radius at 250
        const band = mode === 'each' ? [55 + 12 * li, 66 + 12 * li] : [62, 90];
        const R = [band[0] * k, band[1] * k];
        const anchor = (start + j) % s.anchors.length;
        let colors = [...new Set(old.rings.map(q => q.color))];
        if (!colors.length) colors = old.colorsHint || (engine.COLOR_PALETTES[old.palette] || {}).colors || ['#FAFF78', '#008CFF', '#FADCFF'];
        const kind = layout !== 'homebase' ? KIND_OF[old.strategy] : null;
        for (let t = 0; t < 30; t++) {
            const o = {
                anchors: s.anchors, width: s.width, height: s.height, groundY: s.groundY, workspace: s.workspace, zone: s.zone, wind: s.wind, layerCount: s.layers.length,
                seed: (seed * 37 + li * 6151 + t * 92821) >>> 0, sculptureSeed: seed, variant: li + Math.floor(t / 10),
                colors: old.colorsHint || colors, lensScale: old.lensScale || s.lensScale || 1, index: li,
                statement: { anchor: (anchor + Math.floor(t / 10)) % s.anchors.length, R },
                poleShare: 0.4, extra: [2, 5],
            };
            const L = kind ? buildLayoutLayer(engine, kind, o) : buildPoleLayer(engine, o);
            if (L && P.checkLayer(L, s.anchors, s.groundY).ok) {
                L.palette = old.palette;
                if (old.role) { L.role = old.role; L.lensScale = old.lensScale; }
                if (old.colorsHint) L.colorsHint = old.colorsHint;
                s.layers[li] = L;
                done++;
                return;
            }
        }
    });
    s.statement = mode;
    return done;
}
