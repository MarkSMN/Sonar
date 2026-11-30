// Cycles 3D - keep-out zones (Mark, 2026-11-29).
//
// One area of the square, the same in every layer, where no lens and no anchor
// may go - not even partly. It pushes the composition off one wall or around an
// empty shape, so pieces stop filling the whole square evenly. Legs, curved legs
// and bridges may still cross it (legs have to reach the floor).
//
// A zone is plain data (it is saved with the sculpture, in favorites and sheets):
//   { kind:'rect',  x0, y0, x1, y1, shape }          corner block / side band
//   { kind:'half',  nx, ny, c, pts, shape }          diagonal cut: n·p >= c is inside
//   { kind:'round', cx, cy, r, shape }               round void
// Coordinates are the homebase's: x across, y down, 0 at the center of the square.

export const ZONE_MODES = {
    none:     { name: 'None' },
    corner:   { name: 'Corner (an empty corner block)' },
    band:     { name: 'Side band (one wall stays open)' },
    diagonal: { name: 'Diagonal cut (a corner cut off)' },
    round:    { name: 'Round void (lenses wrap around nothing)' },
    random:   { name: 'Random' },
};
const KINDS = ['corner', 'band', 'diagonal', 'round'];
export const ZONE_GAP = 2;          // mm of air between a lens and the zone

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

/**
 * The zone for a mode, seed and workspace size (null for none). Deterministic.
 * opts.high: keep the zone off the floor (the Grounded layout lives there).
 */
export function makeZone(mode, seed, W, H, opts = {}) {
    if (!ZONE_MODES[mode] || mode === 'none') return null;
    const r = rng((seed ^ 0x2545F491) >>> 0);
    const between = (a, b) => a + r() * (b - a);
    const kind = mode === 'random' ? KINDS[Math.floor(r() * KINDS.length)] : mode;
    const L = -W / 2, R = W / 2, T = -H / 2, B = H / 2;
    if (kind === 'corner') {
        const top = opts.high || r() < 0.6, left = r() < 0.5;
        const w = between(0.35, 0.55) * W, h = between(0.35, 0.55) * H;
        return { kind: 'rect', shape: 'corner', side: (top ? 'top' : 'bottom') + '-' + (left ? 'left' : 'right'),
            x0: left ? L : R - w, x1: left ? L + w : R, y0: top ? T : B - h, y1: top ? T + h : B };
    }
    if (kind === 'band') {
        const u = r();
        const side = u < 0.3 ? 'left' : u < 0.6 ? 'right' : (u < 0.85 || opts.high) ? 'top' : 'bottom';
        const t = (side === 'bottom' ? between(0.2, 0.3) : between(0.25, 0.4)) * (side === 'left' || side === 'right' ? W : H);
        const z = { kind: 'rect', shape: 'band', side, x0: L, x1: R, y0: T, y1: B };
        if (side === 'left') z.x1 = L + t; else if (side === 'right') z.x0 = R - t;
        else if (side === 'top') z.y1 = T + t; else z.y0 = B - t;
        return z;
    }
    if (kind === 'diagonal') {
        const top = opts.high || r() < 0.6, left = r() < 0.5;
        const cx = left ? L : R, cy = top ? T : B, sx = left ? 1 : -1, sy = top ? 1 : -1;
        const a = between(0.5, 0.85) * W, b = between(0.5, 0.85) * H;
        const p1 = { x: cx + sx * a, y: cy }, p2 = { x: cx, y: cy + sy * b };
        let nx = -(p2.y - p1.y), ny = p2.x - p1.x;
        const len = Math.hypot(nx, ny); nx /= len; ny /= len;
        if (nx * cx + ny * cy < nx * p1.x + ny * p1.y) { nx = -nx; ny = -ny; }   // n points at the corner
        return { kind: 'half', shape: 'diagonal', side: (top ? 'top' : 'bottom') + '-' + (left ? 'left' : 'right'),
            nx, ny, c: nx * p1.x + ny * p1.y, pts: [{ x: cx, y: cy }, p1, p2] };
    }
    // round
    const rad = between(0.22, 0.34) * W;
    if (r() < 0.5) {
        const u = r();
        const side = u < 0.35 ? 'left' : u < 0.7 ? 'right' : 'top';
        const out = between(-0.1, 0.4) * rad;                         // how far it pokes out of the square
        const along = between(-0.5, 0.5);
        const z = { kind: 'round', shape: 'round', side, r: rad,
            cx: side === 'left' ? L - out : side === 'right' ? R + out : along * W,
            cy: side === 'top' ? T - out : opts.high ? along * (H * 0.3) - H * 0.25 : along * (H * 0.6) - H * 0.1 };
        return z;
    }
    return { kind: 'round', shape: 'round', side: 'inside', r: rad,
        cx: between(-1, 1) * (W / 2 - rad - 12), cy: between(-H / 2 + rad + 12, opts.high ? -H * 0.05 : H / 2 - rad - 40) };
}

/** Does a circle {x, y, radius} reach into the zone (closer than ZONE_GAP)? */
export function zoneHits(z, c, gap = ZONE_GAP) {
    if (!z) return false;
    const r = (c.radius || 0) + gap;
    if (z.kind === 'rect') {
        const dx = Math.max(z.x0 - c.x, 0, c.x - z.x1), dy = Math.max(z.y0 - c.y, 0, c.y - z.y1);
        return dx * dx + dy * dy < r * r;
    }
    if (z.kind === 'half') return z.nx * c.x + z.ny * c.y + r > z.c;
    if (z.kind === 'round') return Math.hypot(c.x - z.cx, c.y - z.cy) < z.r + r;
    return false;
}

/** Lenses and anchors of s inside its zone (0 = the rule holds). */
export function zoneViolations(s, z = s.zone) {
    if (!z) return 0;
    let n = s.anchors.filter(a => zoneHits(z, a)).length;
    for (const L of s.layers) n += L.rings.filter(q => zoneHits(z, q)).length;
    return n;
}

/** Outline of the zone inside the W x H square, as a polygon [{x,y}] (for drawing). */
export function zoneOutline(z, W, H) {
    if (!z) return [];
    const L = -W / 2, R = W / 2, T = -H / 2, B = H / 2;
    let pts;
    if (z.kind === 'rect') pts = [{ x: z.x0, y: z.y0 }, { x: z.x1, y: z.y0 }, { x: z.x1, y: z.y1 }, { x: z.x0, y: z.y1 }];
    else if (z.kind === 'half') pts = z.pts;
    else {
        // the circle clipped to the square (sampled)
        pts = [];
        for (let i = 0; i < 96; i++) {
            const t = (i / 96) * Math.PI * 2;
            pts.push({ x: Math.min(R, Math.max(L, z.cx + z.r * Math.cos(t))), y: Math.min(B, Math.max(T, z.cy + z.r * Math.sin(t))) });
        }
    }
    return pts.map(p => ({ x: Math.min(R, Math.max(L, p.x)), y: Math.min(B, Math.max(T, p.y)) }));
}

export function zoneLabel(z) {
    if (!z) return '';
    const name = { corner: 'corner', band: 'side band', diagonal: 'diagonal cut', round: 'round void' }[z.shape] || z.shape;
    return `${name} (${z.side})`;
}
