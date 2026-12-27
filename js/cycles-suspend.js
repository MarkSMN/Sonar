// Cycles 3D - suspended lenses (ROADMAP: Phase 2 of the leg logic).
//
// A suspended lens touches no other lens and no anchor; it is held only by the
// structure (Mark, 2026-11-29):
//   leg    - an existing leg runs through it: across its opening (the leg is cut
//            there and joins the frame top and bottom) or exactly along its frame
//            wall (the look Mark likes: a lens attached because another lens's
//            leg runs through its frame)
//   cradle - it sits between the two drops of a U (curved leg or bridge), the
//            drops running along its frame wall
//   bridge - it floats in open space and connectParts() joins it with a bridge to
//            one outside edge (confirmed to print)
// Every placement is undone if the layer then breaks a rule (e.g. a leg it cuts
// leaves a part without support).
import * as P from './cycles-parts.js';
import { connectParts } from './cycles-structure.js';
import { zoneHits } from './cycles-zones.js';

export const SUSPEND_MODES = {
    none: { name: 'None', count: [0, 0] },
    some: { name: 'Some (about 1 per layer)', count: [0, 2] },
    many: { name: 'Many (2-3 per layer)', count: [2, 3] },
};

const D = P.DIMS, aR = D.anchorDiameter / 2;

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

/** Free space for a suspended lens: inside the workspace, clear of lenses (2 mm air) and anchors. */
function clear(c, L, anchors, s) {
    if (c.radius < 8) return false;
    if (c.x - c.radius < -s.width / 2 + 2 || c.x + c.radius > s.width / 2 - 2) return false;
    if (c.y - c.radius < -s.height / 2 + 2 || c.y + c.radius > s.groundY - D.minGroundGap - 4) return false;
    for (const q of L.rings) if (Math.hypot(c.x - q.x, c.y - q.y) < c.radius + q.radius + 2) return false;
    for (const a of anchors) if (Math.hypot(c.x - a.x, c.y - a.y) < c.radius + aR + 2) return false;
    if (zoneHits(s.zone, c)) return false;                            // keep-out zone
    return true;
}

function candidate(kind, L, s, r, size) {
    const g = P.layerGeometry(L, s.groundY);
    const R = size();
    if (kind === 'leg') {
        const legs = g.legs.filter(l => l.h > 4 * R);
        if (!legs.length) return null;
        const l = legs[Math.floor(r() * legs.length)], lx = l.x0 + l.w / 2;
        const onWall = r() < 0.5;
        const dx = onWall ? (r() < 0.5 ? -1 : 1) * (R - D.legOffset) : (r() * 2 - 1) * (R - D.frameWall - 1.5);
        const yMin = l.y0 + R + 3, yMax = Math.min(l.y0 + l.h, s.groundY) - R - 8;
        if (yMax <= yMin) return null;
        return { x: lx - dx, y: yMin + r() * (yMax - yMin), radius: R, how: onWall ? 'leg along its wall' : 'leg through it' };
    }
    if (kind === 'cradle') {
        const arcs = g.arcs.filter(a => a.r > 9);
        if (!arcs.length) return null;
        const a = arcs[Math.floor(r() * arcs.length)];
        const Rc = a.r + D.legOffset;                                  // drops run on its frame wall
        // its widest point sits on the drops; it floats in the cup, clear of the U's bottom
        // (lift >= 6 mm keeps its bottom off the floor zone)
        const lift = 6 + r() * 20;
        return { x: a.cx, y: a.cy - lift, radius: Rc, how: 'cradled in a U' };
    }
    // bridge: anywhere with room, joined later by connectParts
    return { x: (r() * 2 - 1) * (s.width / 2 - R - 4), y: -s.height / 2 + R + 4 + r() * (s.groundY - s.height / 2 * -1 - 2 * R - 40), radius: R, how: 'on a single bridge' };
}

/**
 * Add suspended lenses to every layer of s (in place). Returns how many went in.
 * mode: SUSPEND_MODES key. Runs before connectParts/pruning in generation.
 */
export function suspendLenses(s, mode, seed, opts = {}) {
    const m = SUSPEND_MODES[mode];
    if (!m || m.count[1] === 0) return 0;
    const count = opts.count || m.count;                           // Lens count: Medium / Sparse hang fewer
    const r = rng(seed ^ 0x4CF5AD43);
    const k = s.width / 250;
    let total = 0;
    s.layers.forEach((L, li) => {
        if (!L.rings.length) return;
        const want = count[0] + Math.floor(r() * (count[1] - count[0] + 1));
        const colors = [...new Set(L.rings.map(q => q.color))];
        const lo = opts.minRadius ? opts.minRadius / k : 14;          // Simple / Hub: no small lenses
        const size = () => (lo + r() * Math.max(10, 40 - lo)) * k;
        for (let placed = 0, t = 0; placed < want && t < 60; t++) {
            const kind = ['leg', 'leg', 'cradle', 'bridge'][Math.floor(r() * 4)];
            const c = candidate(kind, L, s, r, size);
            if (!c || (opts.minRadius && c.radius < opts.minRadius) || !clear(c, L, s.anchors, s)) continue;
            const ring = { x: c.x, y: c.y, radius: c.radius, color: colors[Math.floor(r() * colors.length)], legType: 'none', adjacentRingIndex: -1, suspended: c.how };
            const keep = JSON.stringify(L.bridges);
            L.rings.push(ring);
            if (kind === 'bridge') connectParts(L, s.anchors, s.groundY, seed + li * 131 + t, 2);
            // the lens must be held, and the layer must still pass every rule
            const chk = P.checkLayer(L, s.anchors, s.groundY, P.PART_RULES);
            if (chk.ok) { placed++; total++; }
            else { L.rings.pop(); L.bridges = JSON.parse(keep); }
        }
        const n = L.rings.filter(q => q.suspended).length;
        if (n) L.suspended = n;
    });
    return total;
}
