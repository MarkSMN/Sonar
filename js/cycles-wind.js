// Cycles 3D - wind (Mark, 2026-12-01: "I think we can get freakier").
//
// One wind direction per sculpture. Each layer is pushed a bit further along it
// than the layer in front: the front layer gathers upwind, the back layer is
// blown downwind, the middle sits between - the piece reads as if blown
// sideways through its own depth.
//
// It is a soft push, not a wall: a lens far from its layer's spot is usually
// turned away while lenses are placed (deterministically, from its position),
// so most of a layer ends up near its spot, but any lens may still land
// anywhere. Lenses touching an anchor are let through more often (every layer
// must still reach all 3 anchors). Nothing here changes the physical rules;
// every layer still has to pass checkLayer and the balance check.
//
// Wind is plain data (saved with the sculpture):
//   { mode, dx, dy, half, spread, k, label }

export const WIND_MODES = {
    none:   { name: 'None' },
    breeze: { name: 'Breeze (layers drift apart a little)', spread: 0.4, k: 2.2, max: 0.9, candidates: 4 },
    gale:   { name: 'Gale (the back layer is blown far)', spread: 0.9, k: 2.4, max: 0.93, candidates: 12 },
    random: { name: 'Random' },
};
const AR = 3.18;    // anchor radius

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
function hash(a, b, c, d) {
    let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x7F4A7C15, 0xC2B2AE35);
    h = Math.imul(h ^ (h >>> 15) ^ c, 0x27D4EB2F) ^ Math.imul(d + 1, 0x165667B1);
    h = Math.imul(h ^ (h >>> 13), 0x85EBCA6B);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The wind for a mode, seed and workspace (null for none). Deterministic. */
export function makeWind(mode, seed, W, H) {
    if (!WIND_MODES[mode] || mode === 'none') return null;
    const r = rng((seed ^ 0x4F1BBCDC) >>> 0);
    const m = mode === 'random' ? (r() < 0.5 ? 'breeze' : 'gale') : mode;
    const u = r();
    // mostly sideways; sometimes rising on a diagonal (y is down, so up is -y)
    let deg, label;
    if (u < 0.35) { deg = 180 + (r() - 0.5) * 40; label = 'blowing left'; }
    else if (u < 0.7) { deg = (r() - 0.5) * 40; label = 'blowing right'; }
    else if (u < 0.85) { deg = 225 + (r() - 0.5) * 20; label = 'rising left'; }
    else { deg = 315 + (r() - 0.5) * 20; label = 'rising right'; }
    const a = (deg * Math.PI) / 180;
    const dx = Math.cos(a), dy = Math.sin(a);
    // half the square's extent along the wind
    const half = Math.abs(dx) * W / 2 + Math.abs(dy) * H / 2;
    return { mode: m, dx, dy, half, spread: WIND_MODES[m].spread, k: WIND_MODES[m].k, max: WIND_MODES[m].max, label: `${m} ${label}` };
}

/** Where layer li of n sits along the wind (-1 upwind .. +1 downwind). */
export function windSpot(w, li, n) {
    if (n <= 1) return 0;
    return -w.spread + (2 * w.spread * li) / (n - 1);
}

/** Is a lens {x, y, radius} in layer li (of n) turned away by the wind? */
export function windRejects(w, c, li, n, anchors) {
    if (!w || li === undefined || li === null || !(n > 1)) return false;
    const along = (c.x * w.dx + c.y * w.dy) / w.half;
    const d = Math.abs(along - windSpot(w, li, n));
    let p = Math.min(w.max || 0.88, Math.max(0, w.k * (d - 0.15)));
    if (p <= 0) return false;
    if (anchors && anchors.some(a => Math.hypot(c.x - a.x, c.y - a.y) < c.radius + AR + 1.5)) p *= 0.4;
    return hash(Math.round(c.x * 16), Math.round(c.y * 16), Math.round(c.radius * 16), li) < p;
}

/** How far the layers actually spread along the wind (mm between front and back lens centroids). */
export function windDrift(s, w = s.wind) {
    if (!w) return 0;
    const at = s.layers.map(L => {
        let m = 0, sx = 0;
        for (const q of L.rings) { const a = q.radius * q.radius; m += a; sx += a * (q.x * w.dx + q.y * w.dy); }
        return m ? sx / m : 0;
    });
    return at.length > 1 ? at[at.length - 1] - at[0] : 0;
}
