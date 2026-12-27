// Cycles 3D - physical part geometry + file writers (JSON, OpenSCAD, SVG).
//
// One geometry description drives the 3D viewer and the SCAD export, so what you
// see is what OpenSCAD renders. Leg/bridge/arc math matches exportSCAD() in
// cycles-250mm.html exactly (same offsets, same +0.1 overlaps).
//
// Coordinates are the homebase's 2D coordinates in mm: x right, y DOWN,
// origin at workspace center, ground plane at y = +height/2.
// SCAD z = 0 is the print-bed face (the front face of the front layer).

import { zoneViolations } from './cycles-zones.js';

export const DIMS = {
    frameHeight: 3.175,     // frame / leg depth
    frameWall: 2.4,         // ring wall (outer r -> inner hole r - 2.4)
    channelInset: 1.2,      // channel radius = r - 1.2 (lens radius)
    channelDepth: 1.5875,   // channel cut from z = channelDepth up
    legWidth: 1.2,
    legOffset: 0.6,
    anchorDiameter: 6.36,
    anchorHole: 2.8,
    lensThickness: 0.2,     // lens film, rests in the back cut-out under the retaining ring
    rodLength: 76.2,        // 3" printed square stock through all three anchors
    minGroundGap: 1.0,      // lens frames never touch the ground
};
// Open space between layers so the 3" rod passes fully through 3 anchors:
// (76.2 - 3 x 3.175) / 2 = 33.34 mm; layer pitch = gap + frame = 36.51 mm
DIMS.layerGap = (DIMS.rodLength - 3 * DIMS.frameHeight) / 2;
DIMS.layerPitch = DIMS.layerGap + DIMS.frameHeight;

export const COLOR_NAMES = {
    '#F4E8A0': 'Yellow', '#E8C5A0': 'Orange', '#E8C4D5': 'Pink', '#A0B0E8': 'Blue',
    '#C4A0E8': 'Purple', '#999999': 'Gray', '#E89090': 'Red',
    // acrylic colors sampled from the C4D renders
    '#FADCFF': 'Pale Pink', '#FAFF78': 'Acrylic Yellow', '#008CFF': 'Sky Blue', '#FFE68C': 'Peach',
    '#FFA03C': 'Acrylic Orange', '#DC78FF': 'Violet', '#0032FF': 'Royal Blue', '#FF8264': 'Salmon',
    '#AAC8FF': 'Periwinkle', '#FFFFBE': 'Cream', '#BEB4AA': 'Greige', '#FF82C8': 'Hot Pink', '#F0A0FF': 'Lavender',
};
export const colorName = (hex) => COLOR_NAMES[(hex || '').toUpperCase()] || hex;

const legTypeName = (lt) => (typeof lt === 'object' && lt) ? lt.type : lt;

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

/**
 * Describe one layer's printable structure.
 * Returns { frames:[{x,y,r,color}], legs:[{x0,y0,w,h,src}], arcs:[{cx,cy,r,src}] }
 *   legs: axis-aligned boxes from (x0,y0) extending +y by h (SCAD cube semantics)
 *   arcs: half-annulus centered (cx,cy), centerline radius r, spanning the +y half
 */
/** Floor plane of a printed layer: the outer bottom edge of the U's. */
export function floorY(groundY) { return groundY + DIMS.legWidth / 2; }

export function layerGeometry(layer, groundY) {
    const D = DIMS;
    const off = D.legOffset;
    const half = D.legWidth / 2;
    const rings = layer.rings;
    const legs = [];
    const arcs = [];
    // The print's floor is the bottom of every U (centerline at groundY + half a
    // leg width), so straight legs run exactly to it: all feet share one plane.
    const floor = floorY(groundY);
    const leg = (x, y0, h, src) => { if (h > 0) legs.push({ x0: x - half, y0, w: D.legWidth, h, src }); };
    const arc = (cx, cy, r, src) => { if (r > 0) arcs.push({ cx, cy, r, src }); };

    rings.forEach((ring, idx) => {
        const { x, y } = ring;
        const r = ring.radius;
        const lt = ring.legType;
        const t = legTypeName(lt);
        const src = `L${idx + 1}:${t}`;
        if (!t || t === 'none') return;

        switch (t) {
            case 'single':
                leg(x, y - r, floor - (y - r), src);
                break;
            case 'double':
                leg(x - (r - off), y, floor - y, src);
                leg(x + (r - off), y, floor - y, src);
                break;
            case 'left_only':
                leg(x - (r - off), y, floor - y, src);
                break;
            case 'right_only':
                leg(x + (r - off), y, floor - y, src);
                break;
            case 'curved_lc': {
                const lx = x - (r - off), cbY = y + (r - off);
                const ar = (x - lx) / 2, acx = lx + ar, acy = groundY - ar;
                if (acy > y + r) {
                    leg(lx, y, acy - y + 0.1, src);
                    leg(x, cbY, acy - cbY + 0.1, src);
                    arc(acx, acy, ar, src);
                }
                break;
            }
            case 'curved_cr': {
                const cbY = y + (r - off), rx = x + (r - off);
                const ar = (rx - x) / 2, acx = x + ar, acy = groundY - ar;
                if (acy > y + r) {
                    leg(x, cbY, acy - cbY + 0.1, src);
                    leg(rx, y, acy - y + 0.1, src);
                    arc(acx, acy, ar, src);
                }
                break;
            }
            case 'curved_lr': {
                const lx = x - (r - off), rx = x + (r - off);
                const ar = (rx - lx) / 2, acy = groundY - ar;
                if (acy > y + r) {
                    leg(lx, y, acy - y + 0.1, src);
                    leg(rx, y, acy - y + 0.1, src);
                    arc(x, acy, ar, src);
                }
                break;
            }
            case 'curved_adjacent': {
                const ai = ring.adjacentRingIndex;
                if (ai === undefined || ai < 0 || ai >= rings.length) break;
                const adj = rings[ai];
                const dx = adj.x - x, dy = adj.y - y;
                const dist = Math.hypot(dx, dy);
                if (dist === 0) break;
                const tx = x + (dx / dist) * r, ty = y + (dy / dist) * r;
                const spacing = 3, ar = spacing / 2, acy = groundY - ar;
                if (acy > y + r && acy > adj.y + adj.radius) {
                    leg(tx - spacing / 2, ty, acy - ty + 0.1, src);
                    leg(tx + spacing / 2, ty, acy - ty + 0.1, src);
                    arc(tx, acy, ar, src);
                }
                break;
            }
            // Object-based "floating" leg types (only present in loaded JSON)
            case 'floating_single': {
                const stop = groundY - lt.floatHeight;
                if (stop > y + r) leg(x, y - r, stop - (y - r), src);
                break;
            }
            case 'floating_double': {
                const stop = groundY - lt.floatHeight;
                if (stop > y + r) {
                    leg(x - (r - off), y, stop - y, src);
                    leg(x + (r - off), y, stop - y, src);
                }
                break;
            }
            case 'floating_double_asymmetric': {
                const s1 = groundY - lt.floatHeight1, s2 = groundY - lt.floatHeight2;
                if (s1 > y + r) leg(x - (r - off), y, s1 - y, src);
                if (s2 > y + r) leg(x + (r - off), y, s2 - y, src);
                break;
            }
            case 'curved_lc_floating':
            case 'curved_cr_floating':
            case 'curved_lr_floating': {
                const acy = groundY - lt.arcDepth;
                if (!(acy > y + r)) break;
                const lx = x - (r - off), rx = x + (r - off), cbY = y + (r - off);
                if (t === 'curved_lc_floating') {
                    const ar = (x - lx) / 2;
                    leg(lx, y, acy - y + 0.1, src); leg(x, cbY, acy - cbY + 0.1, src); arc(lx + ar, acy, ar, src);
                } else if (t === 'curved_cr_floating') {
                    const ar = (rx - x) / 2;
                    leg(x, cbY, acy - cbY + 0.1, src); leg(rx, y, acy - y + 0.1, src); arc(x + ar, acy, ar, src);
                } else {
                    const ar = (rx - lx) / 2;
                    leg(lx, y, acy - y + 0.1, src); leg(rx, y, acy - y + 0.1, src); arc(x, acy, ar, src);
                }
                break;
            }
        }
    });

    // Bridges (lens-to-lens U connections)
    (layer.bridges || []).forEach((b, bi) => {
        const l1 = rings[b.lens1Index], l2 = rings[b.lens2Index];
        if (!l1 || !l2) return;
        const p1 = bridgePoint(l1, b.lens1Position), p2 = bridgePoint(l2, b.lens2Position);
        const ar = Math.abs(p2.x - p1.x) / 2;
        const acx = (p1.x + p2.x) / 2, acy = groundY - ar;
        const src = `B${bi + 1}`;
        if (acy > l1.y + l1.radius && acy > l2.y + l2.radius && ar > 0) {
            leg(p1.x, p1.y, acy - p1.y + 0.1, src);
            leg(p2.x, p2.y, acy - p2.y + 0.1, src);
            arc(acx, acy, ar, src);
        }
    });

    return {
        frames: rings.map(r => ({ x: r.x, y: r.y, r: r.radius, color: r.color })),
        legs,
        arcs,
    };
}

function bridgePoint(lens, pos) {
    const o = DIMS.legOffset;
    if (pos === 'L') return { x: lens.x - (lens.radius - o), y: lens.y };
    if (pos === 'R') return { x: lens.x + (lens.radius - o), y: lens.y };
    return { x: lens.x, y: lens.y + (lens.radius - o) }; // 'C' bottom center
}

/**
 * Split a vertical leg into the visible pieces left after OpenSCAD's
 * difference() with every lens hole (r - 2.4). Used by the viewer only.
 */
/**
 * Split a U-arc into the angle ranges that survive OpenSCAD's difference() with
 * every lens opening (r - 2.4) of its layer. The U spans angles 0..PI (its
 * bottom is at PI/2). Returns [[t0, t1], ...]. Used by the viewer, the studio
 * render and the structure check, so a U crossing a lens shows as cut, the way
 * it prints.
 */
export function clipArcToHoles(arc, frames, steps = 360, inset = DIMS.frameWall) {
    // only openings the U's circle can actually reach (same answer, far fewer checks)
    frames = frames.filter(f => Math.abs(Math.hypot(arc.cx - f.x, arc.cy - f.y) - arc.r) < f.r - inset + 1e-6);
    if (!frames.length) return [[0, Math.PI]];
    const inHole = (t) => {
        const x = arc.cx + Math.cos(t) * arc.r, y = arc.cy + Math.sin(t) * arc.r;
        return frames.some(f => Math.hypot(x - f.x, y - f.y) < f.r - inset);
    };
    // sample, then pin each cut exactly by bisection between the two samples
    const edge = (lo, hi) => {   // inHole(lo) !== inHole(hi)
        const a0 = inHole(lo);
        for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (inHole(m) === a0) lo = m; else hi = m; }
        return (lo + hi) / 2;
    };
    const out = [];
    let start = inHole(0) ? null : 0, prevT = 0, prevIn = inHole(0);
    for (let k = 1; k <= steps; k++) {
        const t = (k / steps) * Math.PI, cur = inHole(t);
        if (cur !== prevIn) {
            const c = edge(prevT, t);
            if (cur) { if (start !== null && c - start > 1e-3) out.push([start, c]); start = null; }
            else start = c;
        }
        prevT = t; prevIn = cur;
    }
    if (start !== null && Math.PI - start > 1e-3) out.push([start, Math.PI]);
    return out;
}

// inset: DIMS.frameWall = the through-opening (front half); DIMS.channelInset = the
// lens cut-out, which also removes the back half of any leg or U crossing it.
export function clipLegToHoles(legBox, frames, inset = DIMS.frameWall) {
    // Works along the long axis (all Cycles legs are vertical; horiz kept for completeness).
    const horiz = !!legBox.horiz;
    const line = horiz ? legBox.y0 + legBox.h / 2 : legBox.x0 + legBox.w / 2;
    let pieces = horiz ? [[legBox.x0, legBox.x0 + legBox.w]] : [[legBox.y0, legBox.y0 + legBox.h]];
    for (const f of frames) {
        const hr = f.r - inset;
        const d = Math.abs(line - (horiz ? f.y : f.x));
        if (hr <= 0 || d >= hr) continue;
        const half = Math.sqrt(hr * hr - d * d);
        const c = horiz ? f.x : f.y;
        const a = c - half, b = c + half;
        const next = [];
        for (const [s, e] of pieces) {
            if (e <= a || s >= b) { next.push([s, e]); continue; }
            if (s < a) next.push([s, a]);
            if (e > b) next.push([b, e]);
        }
        pieces = next;
    }
    return pieces.filter(([s, e]) => e - s > 0.05);
}

// ---------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------

const framesOf = (layer) => layer.rings.map(r => ({
    radius: r.radius,
    position: { x: r.x, y: r.y },
    color: r.color,
    legType: r.legType,
    adjacentRingIndex: r.adjacentRingIndex !== undefined ? r.adjacentRingIndex : -1,
    ...(r.suspended ? { suspended: r.suspended } : {}),
    ...(r.statement ? { statement: true } : {}),
    ...(r.bloom ? { bloom: r.bloom } : {}),
}));
const anchorsOf = (s) => s.anchors.map(a => ({ position: { x: a.x, y: a.y }, radius: a.radius }));

/** Full sculpture (all layers). Re-loadable by cycles-3d.html. */
export function sculptureToJSON(s, settings = {}) {
    return {
        format: 'cycles-sculpture',
        version: 1,
        generated: new Date().toISOString(),
        seed: s.seed,
        workspace: { name: s.workspace, width: s.width, height: s.height, groundY: s.groundY },
        lensScale: s.lensScale,
        layerGap: settings.layerGap ?? DIMS.layerGap,
        ...(s.style ? { style: s.style, frontView: s.front } : {}),
        ...(s.legs ? { legs: s.legs, prune: s.prune } : {}),
        ...(s.anchorMode ? { anchorMode: s.anchorMode } : {}),
        ...(s.layout ? { layout: s.layout } : {}),
        ...(s.opening ? { opening: s.opening } : {}),
        ...(s.zone ? { zone: s.zone } : {}),
        ...(s.wind ? { wind: s.wind } : {}),
        ...(s.layerKinds ? { layerKinds: s.layerKinds } : {}),
        ...(s.glitched ? { glitched: s.glitched } : {}),
        ...(s.palette ? { palette: s.palette } : {}),
        ...(s.recolor ? { recolor: s.recolor, recolorPlan: s.recolorPlan } : {}),
        ...(s.parents ? { parents: s.parents, keptFrame: s.keptFrame } : {}),
        balance: (() => { const b = sculptureBalance(s); return { tipMarginMm: +b.margin.toFixed(2), centerOfGravity: b.com, feet: b.feet.length }; })(),
        dimensions: DIMS,
        anchors: anchorsOf(s),
        layers: s.layers.map((l, i) => ({
            index: i + 1,
            strategy: l.strategy,
            legStrategy: l.legStrategy,
            palette: l.palette,
            ...(l.role ? { role: l.role, lensScale: l.lensScale } : {}),
            ...(l.poles ? { poles: l.poles } : {}),
            lensSeed: l.lensSeed,
            legSeed: l.legSeed,
            frames: framesOf(l),
            bridges: l.bridges,
        })),
    };
}

/** Inverse of sculptureToJSON (also accepts a single-layer homebase JSON). */
export function sculptureFromJSON(data) {
    if (!data || !Array.isArray(data.layers) || !Array.isArray(data.anchors)) {
        throw new Error('Not a Cycles composition (needs layers[] and anchors[])');
    }
    const ws = data.workspace || {};
    const height = ws.height || 250;
    const toRing = (f) => ({
        x: f.position.x, y: f.position.y, radius: f.radius, color: f.color,
        legType: f.legType || 'none',
        adjacentRingIndex: f.adjacentRingIndex !== undefined ? f.adjacentRingIndex : -1,
        ...(f.suspended ? { suspended: f.suspended } : {}),
        ...(f.statement ? { statement: true } : {}),
        ...(f.bloom ? { bloom: f.bloom } : {}),
    });
    return {
        seed: data.seed || (data.metadata && data.metadata.seed) || 0,
        workspace: ws.name || 'square',
        width: ws.width || 250,
        height,
        groundY: ws.groundY || height / 2,
        lensScale: data.lensScale || 1,
        ...(data.style ? { style: data.style, front: data.frontView } : {}),
        ...(data.legs ? { legs: data.legs, prune: data.prune } : {}),
        ...(data.zone ? { zone: data.zone } : {}),
        ...(data.wind ? { wind: data.wind } : {}),
        ...(['echo', 'window'].includes(data.layout) ? { layout: data.layout } : {}),       // they color their lenses their own way
        ...(data.opening ? { opening: data.opening } : {}),
        ...(data.layerKinds ? { layerKinds: data.layerKinds } : {}),
        ...(data.glitched ? { glitched: data.glitched } : {}),
        ...(data.palette ? { palette: data.palette } : {}),
        ...(data.recolor ? { recolor: data.recolor, recolorPlan: data.recolorPlan } : {}),
        ...(data.parents ? { parents: data.parents, keptFrame: data.keptFrame } : {}),
        anchors: data.anchors.map(a => ({ x: a.position.x, y: a.position.y, radius: a.radius })),
        layers: data.layers.map((l, i) => ({
            index: i,
            strategy: l.strategy || 'Loaded',
            legStrategy: l.legStrategy || '',
            palette: l.palette || '',
            ...(l.role ? { role: l.role, lensScale: l.lensScale } : {}),
            ...(l.poles ? { poles: l.poles } : {}),
            lensSeed: l.lensSeed, legSeed: l.legSeed,
            rings: (l.frames || []).map(toRing),
            // homebase single-layer files keep bridges at the top level
            bridges: l.bridges || (i === 0 && data.bridges) || [],
        })),
    };
}

/** One layer in the homebase's own format, so it opens in cycles-250mm.html (Load JSON). */
export function layerToHomebaseJSON(s, i) {
    const l = s.layers[i];
    return {
        layers: [{ frames: framesOf(l) }],
        anchors: anchorsOf(s),
        bridges: l.bridges,
        metadata: {
            seed: s.seed, lensSeed: l.lensSeed, legSeed: l.legSeed,
            strategy: l.strategy, legStrategy: l.legStrategy, palette: l.palette,
            workspace: s.workspace, source: 'cycles-3d.html', layer: i + 1,
            timestamp: new Date().toISOString(),
        },
    };
}

// ---------------------------------------------------------------------------
// OpenSCAD
// ---------------------------------------------------------------------------

const f3 = (n) => (Math.abs(n) < 5e-4 ? 0 : n).toFixed(3);

/**
 * One .scad file for the whole sculpture.
 *   LAYER = 0  -> assembled color preview of every layer (F5 in OpenSCAD)
 *   LAYER = n  -> layer n laid flat for printing; PART picks structure/washers/lenses
 */
export function sculptureToSCAD(s, settings = {}) {
    const D = DIMS;
    const gap = settings.layerGap ?? D.layerGap;
    const n = s.layers.length;
    const frameColors = settings.frameColors || [];
    let o = '';
    o += `// Cycles 3D - ${n}-layer sculpture
// Generated: ${new Date().toISOString()}
// Seed: ${s.seed}   Workspace: ${s.width} x ${s.height} mm   Lens scale: ${Math.round(s.lensScale * 100)}%
${s.layers.map((l, i) => `//   Layer ${i + 1}: ${l.strategy} / ${l.legStrategy} / ${l.palette} - ${l.rings.length} lenses, ${l.bridges.length} bridges`).join('\n')}
//
// HOW TO USE
//   Open in OpenSCAD and press F5 for a colored preview of the assembled sculpture.
//   To make STL files, set LAYER and PART, press F6, then File > Export > STL.
//   Or run the render.sh that was exported alongside this file to do every layer at once.

LAYER = 0;            // 0 = assembled preview, 1..${n} = single layer for printing
PART = "structure";   // "structure" | "washers" | "lenses" (2D lens outlines - export as SVG/DXF)
FRONT_LAYER = 0;      // 0 = no capped anchor holes (the 3in rod passes fully through every layer)
SHOW_LENSES = true;   // preview only: lenses + retaining rings in the assembled view
LAYER_GAP = ${gap.toFixed(4)};      // open space between layers: (76.2 - 3 x 3.175) / 2 for a 3in rod


// Physical constants (mm) - same as cycles-250mm.html
frame_height = ${D.frameHeight};
channel_depth = ${D.channelDepth};
leg_width = ${D.legWidth};
anchor_diameter = ${D.anchorDiameter};
anchor_hole_size = ${D.anchorHole};
overlap = 0.1;
lens_thickness = ${D.lensThickness};   // lens film in the back cut-out
LAYER_SPACING = LAYER_GAP + frame_height;   // layer pitch
$fn = 80;

if (LAYER == 0) {
    assembled();
} else {
    if (PART == "structure") layer_structure(LAYER);
    else if (PART == "washers") layer_washers(LAYER);
    else if (PART == "lenses") layer_lenses(LAYER);
}

module assembled() {
    // Front layer at z=0 (bed face toward the viewer, i.e. looking from -Z); others stack behind.
    for (i = [1:${n}]) {
        translate([0, 0, (i - 1) * LAYER_SPACING]) {
            color(frame_color(i)) layer_structure(i);
            if (SHOW_LENSES) layer_lens_preview(i);
        }
    }
    // Connector rods through the shared anchors
    color("#333333") anchor_rods();
}

module layer_structure(i) {
    difference() {
        union() {
            layer_frames(i);
            layer_legs(i);
            layer_arcs(i);
            anchors_outer();
        }
        union() {
            layer_channels(i);
            layer_holes(i);
            anchor_holes(i == FRONT_LAYER);
        }
    }
}

module leg_box(x0, y0, w, h) { translate([x0, y0, 0]) cube([w, h, frame_height]); }
module u_arc(cx, cy, r) {
    if (r > leg_width / 2 + 0.01) {
        translate([cx, cy, 0]) rotate_extrude(angle = 180)
            translate([r - leg_width / 2, 0, 0]) square([leg_width, frame_height]);
    } else {
        // the two drops (nearly) coincide: close the bottom with a solid foot
        translate([cx - r - leg_width / 2, cy, 0]) cube([2 * r + leg_width, r + leg_width / 2, frame_height]);
    }
}

function frame_color(i) = ${scadSelect(frameColors.slice(0, n).map((c, i) => `"${c || '#222222'}"`), '"#222222"')};

// ---------------------------------------------------------------- anchors (shared)
module anchors_outer() {
${s.anchors.map(a => `    translate([${f3(a.x)}, ${f3(a.y)}, 0]) cylinder(r = anchor_diameter / 2 + overlap, h = frame_height);`).join('\n')}
}
module anchor_holes(front) {
${s.anchors.map(a => `    translate([${f3(a.x - D.anchorHole / 2)}, ${f3(a.y - D.anchorHole / 2)}, front ? 0.4 : -0.5]) cube([anchor_hole_size, anchor_hole_size, frame_height + 2]);`).join('\n')}
}
module anchor_rods() {
    // 3in square stock, fully through every anchor: length = (layers-1) x pitch + frame
    rod = anchor_hole_size - 0.2;
${s.anchors.map(a => `    translate([${f3(a.x - D.anchorHole / 2 + 0.1)}, ${f3(a.y - D.anchorHole / 2 + 0.1)}, 0]) cube([rod, rod, ${n - 1} * LAYER_SPACING + frame_height]);`).join('\n')}
}
`;

    const dispatch = (name) => `module layer_${name}(i) {\n${s.layers.map((_, i) => `    if (i == ${i + 1}) L${i + 1}_${name}();`).join('\n')}\n}\n`;
    o += '\n// ---------------------------------------------------------------- per-layer dispatch\n';
    ['frames', 'legs', 'arcs', 'channels', 'holes', 'washers', 'lenses', 'lens_preview'].forEach(k => { o += dispatch(k); });

    s.layers.forEach((layer, li) => {
        const g = layerGeometry(layer, s.groundY);
        const L = `L${li + 1}`;
        o += `\n// ================================================================ LAYER ${li + 1}\n`;
        o += `// ${layer.strategy} / ${layer.legStrategy} / ${layer.palette}\n`;
        o += `module ${L}_frames() {\n${g.frames.map((f, k) => `    translate([${f3(f.x)}, ${f3(f.y)}, 0]) cylinder(r = ${f3(f.r + 0.1)}, h = frame_height); // lens ${k + 1}`).join('\n')}\n}\n`;
        o += `module ${L}_channels() {\n${g.frames.map(f => `    translate([${f3(f.x)}, ${f3(f.y)}, channel_depth]) cylinder(r = ${f3(f.r - D.channelInset)}, h = frame_height);`).join('\n')}\n}\n`;
        o += `module ${L}_holes() {\n${g.frames.map(f => `    translate([${f3(f.x)}, ${f3(f.y)}, -0.5]) cylinder(r = ${f3(f.r - D.frameWall)}, h = frame_height + 1);`).join('\n')}\n}\n`;
        o += `module ${L}_legs() {\n${g.legs.map(b => `    leg_box(${f3(b.x0)}, ${f3(b.y0)}, ${f3(b.w)}, ${f3(b.h)}); // ${b.src}`).join('\n') || '    // none'}\n}\n`;
        o += `module ${L}_arcs() {\n${g.arcs.map(a => `    u_arc(${f3(a.cx)}, ${f3(a.cy)}, ${f3(a.r)}); // ${a.src}`).join('\n') || '    // none'}\n}\n`;
        o += `module ${L}_washers() {\n${g.frames.map(f => {
            const ro = f.r - D.channelInset, ri = ro - D.channelInset;
            return `    translate([${f3(f.x)}, ${f3(f.y)}, 0]) difference() { cylinder(r = ${f3(ro)}, h = ${D.channelDepth}); translate([0, 0, -0.5]) cylinder(r = ${f3(ri)}, h = ${D.channelDepth + 1}); }`;
        }).join('\n')}\n}\n`;
        o += `module ${L}_lenses() {\n${g.frames.map((f, k) => `    translate([${f3(f.x)}, ${f3(f.y)}]) circle(r = ${f3(f.r - D.channelInset)}); // lens ${k + 1} ${colorName(f.color)}`).join('\n')}\n}\n`;
        o += `module ${L}_lens_preview() {\n${g.frames.map(f => `    color("${f.color}", 0.55) translate([${f3(f.x)}, ${f3(f.y)}, channel_depth]) cylinder(r = ${f3(f.r - D.channelInset - 0.05)}, h = lens_thickness);`).join('\n')}\n    color(frame_color(${li + 1})) translate([0, 0, channel_depth + lens_thickness]) ${L}_washers();\n}\n`;
    });
    o += '\n// END\n';
    return o;
}

function scadSelect(values, fallback) {
    // Builds: i == 1 ? a : i == 2 ? b : fallback
    if (!values.length) return fallback;
    return values.map((v, k) => `i == ${k + 1} ? ${v} : `).join('') + fallback;
}

/** Shell script that renders every layer's STLs with the OpenSCAD CLI. */
export function renderScript(scadName, s) {
    const base = scadName.replace(/\.scad$/, '');
    const n = s.layers.length;
    return `#!/bin/bash
# Renders STL files for every layer of ${scadName}
# Usage: put this next to ${scadName}, then run:  bash render.sh
set -e
cd "$(dirname "$0")"

OPENSCAD="\${OPENSCAD:-}"
if [ -z "$OPENSCAD" ]; then
  for c in openscad /Applications/OpenSCAD*.app/Contents/MacOS/OpenSCAD; do
    if command -v "$c" >/dev/null 2>&1 || [ -x "$c" ]; then OPENSCAD="$c"; fi
  done
fi
if [ -z "$OPENSCAD" ]; then echo "OpenSCAD not found. Install it or set OPENSCAD=/path/to/openscad"; exit 1; fi
echo "Using $OPENSCAD"

mkdir -p stl
for L in $(seq 1 ${n}); do
  echo "Layer $L: structure"
  "$OPENSCAD" -o "stl/${base}_layer\${L}_structure.stl" -D "LAYER=$L" -D 'PART="structure"' "${scadName}"
  echo "Layer $L: washers"
  "$OPENSCAD" -o "stl/${base}_layer\${L}_washers.stl" -D "LAYER=$L" -D 'PART="washers"' "${scadName}"
  echo "Layer $L: lens outlines (SVG)"
  "$OPENSCAD" -o "stl/${base}_layer\${L}_lenses.svg" -D "LAYER=$L" -D 'PART="lenses"' "${scadName}"
done
echo "Done - files are in ./stl"
`;
}

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------

/** Every lens across all layers, tagged with layer/lens ids. */
export function allLenses(s) {
    const out = [];
    s.layers.forEach((l, li) => l.rings.forEach((r, k) => out.push({
        id: `L${li + 1}-${String(k + 1).padStart(2, '0')}`,
        layer: li + 1, color: r.color, r: r.radius - DIMS.channelInset,
    })));
    return out;
}

/**
 * Laser cut sheets: one SVG per lens color, circles shelf-packed onto the bed.
 * Red hairline = cut (RetinaEngrave default). Returns [{color, name, sheets:[svg...]}].
 */
export function lensCutSheets(s, opts = {}) {
    const W = opts.sheetW || 482.6, H = opts.sheetH || 279.4; // 19 x 11 in
    const gap = opts.gap ?? 2, margin = opts.margin ?? 5;
    const stroke = opts.stroke || '#FF0000';
    const labels = opts.labels !== false;
    const byColor = new Map();
    for (const lens of allLenses(s)) {
        if (lens.r <= 0) continue;
        if (!byColor.has(lens.color)) byColor.set(lens.color, []);
        byColor.get(lens.color).push(lens);
    }
    const result = [];
    for (const [color, lenses] of byColor) {
        lenses.sort((a, b) => b.r - a.r);
        const sheets = [];
        let cur = null, x = margin, y = margin, rowH = 0;
        const newSheet = () => { cur = []; sheets.push(cur); x = margin; y = margin; rowH = 0; };
        newSheet();
        for (const lens of lenses) {
            const d = lens.r * 2;
            if (d > W - 2 * margin || d > H - 2 * margin) { cur.push({ ...lens, cx: margin + lens.r, cy: margin + lens.r, oversize: true }); continue; }
            if (x + d > W - margin) { x = margin; y += rowH + gap; rowH = 0; }
            if (y + d > H - margin) { newSheet(); }
            cur.push({ ...lens, cx: x + lens.r, cy: y + lens.r });
            x += d + gap; rowH = Math.max(rowH, d);
        }
        const name = colorName(color);
        result.push({
            color, name,
            sheets: sheets.map((items, si) => {
                let svg = `<?xml version="1.0" encoding="UTF-8"?>\n`;
                svg += `<!-- Cycles 3D lens cut sheet - seed ${s.seed} - ${name} (${color}) - sheet ${si + 1}/${sheets.length} - ${items.length} lenses -->\n`;
                svg += `<!-- Red hairline = CUT. ${labels ? 'Blue text = lens id (score/engrave or hide the layer).' : ''} -->\n`;
                svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">\n`;
                svg += `  <g id="cut" fill="none" stroke="${stroke}" stroke-width="0.1">\n`;
                items.forEach(it => { svg += `    <circle id="${it.id}" cx="${f3(it.cx)}" cy="${f3(it.cy)}" r="${f3(it.r)}"/>\n`; });
                svg += `  </g>\n`;
                if (labels) {
                    svg += `  <g id="labels" fill="#0000FF" font-family="Arial" text-anchor="middle" dominant-baseline="middle">\n`;
                    items.forEach(it => {
                        const fs = Math.max(2, Math.min(6, it.r * 0.35));
                        svg += `    <text x="${f3(it.cx)}" y="${f3(it.cy)}" font-size="${fs.toFixed(1)}">${it.id}</text>\n`;
                    });
                    svg += `  </g>\n`;
                }
                svg += `</svg>\n`;
                return svg;
            }),
        });
    }
    return result;
}

/** Assembly reference: every layer side by side, lenses filled with their color + labels. */
export function lensReferenceSVG(s) {
    const pad = 10, gap = 20;
    const W = s.width, H = s.height;
    const n = s.layers.length;
    const totalW = pad * 2 + n * W + (n - 1) * gap;
    const totalH = pad * 2 + H + 14;
    let svg = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}mm" height="${totalH}mm" viewBox="0 0 ${totalW} ${totalH}">\n`;
    svg += `  <rect width="${totalW}" height="${totalH}" fill="white"/>\n`;
    s.layers.forEach((l, li) => {
        const ox = pad + li * (W + gap) + W / 2, oy = pad + 14 + H / 2;
        svg += `  <g id="layer${li + 1}">\n`;
        svg += `    <text x="${f3(ox - W / 2)}" y="${pad + 6}" font-family="Arial" font-size="6">Layer ${li + 1}${li === 0 ? ' (front)' : ''} - ${l.strategy} - ${l.rings.length} lenses</text>\n`;
        svg += `    <rect x="${f3(ox - W / 2)}" y="${f3(oy - H / 2)}" width="${W}" height="${H}" fill="none" stroke="#bbb" stroke-width="0.3"/>\n`;
        s.anchors.forEach(a => { svg += `    <circle cx="${f3(ox + a.x)}" cy="${f3(oy + a.y)}" r="${f3(DIMS.anchorDiameter / 2)}" fill="#333"/>\n`; });
        l.rings.forEach((r, k) => {
            const lr = r.radius - DIMS.channelInset;
            const id = `L${li + 1}-${String(k + 1).padStart(2, '0')}`;
            svg += `    <circle cx="${f3(ox + r.x)}" cy="${f3(oy + r.y)}" r="${f3(lr)}" fill="${r.color}" stroke="black" stroke-width="0.4"/>\n`;
            const fs = Math.max(2, Math.min(5, lr * 0.25));
            svg += `    <text x="${f3(ox + r.x)}" y="${f3(oy + r.y)}" font-family="Arial" font-size="${fs.toFixed(1)}" text-anchor="middle" dominant-baseline="middle">${id} Ø${(lr * 2).toFixed(1)} ${colorName(r.color)}</text>\n`;
        });
        svg += `  </g>\n`;
    });
    svg += `</svg>\n`;
    return svg;
}

// ---------------------------------------------------------------------------
// Structural analysis
// ---------------------------------------------------------------------------

/**
 * Connectivity check for one layer, in the same 2D coordinates as layerGeometry.
 * Solid pieces: frame bands (r-2.4..r), leg boxes (after lens-hole cuts), U-arcs,
 * anchor discs. Pieces that touch are fused. A piece group is "grounded" if it
 * reaches the ground line and "anchored" if it includes an anchor disc (the rods
 * tie anchored groups to the other layers).
 *
 * Returns {
 *   components: [{ rings:[i], anchors:[i], grounded, anchored, pieces }],
 *   floatingRings: [i]      rings in a group that is neither grounded nor anchored,
 *   looseAnchors: [i]       anchor discs not fused to any frame/leg (rod connects nothing),
 *   danglingLegs: [{x,y}]   leg/arc ends that touch nothing,
 *   ok: boolean
 * }
 */
export function analyzeLayer(layer, anchors, groundY, opts = {}) {
    const D = DIMS;
    const tol = opts.tolerance ?? 0.15;
    const g = layerGeometry(layer, groundY);
    const aR = D.anchorDiameter / 2;

    // ---- pieces
    const pieces = [];
    g.frames.forEach((f, i) => pieces.push({ kind: 'ring', i, x: f.x, y: f.y, ro: f.r, ri: f.r - D.frameWall }));
    anchors.forEach((a, i) => pieces.push({ kind: 'anchor', i, x: a.x, y: a.y, r: aR }));
    g.legs.forEach((leg) => {
        for (const [s, e] of clipLegToHoles(leg, g.frames)) {
            pieces.push(legPiece(!!leg.horiz, leg.horiz ? leg.y0 + leg.h / 2 : leg.x0 + leg.w / 2, s, e, leg.src));
        }
    });
    g.arcs.forEach((a) => {
        for (const [t0, t1] of clipArcToHoles(a, g.frames)) {
            pieces.push({ kind: 'arc', cx: a.cx, cy: a.cy, ro: a.r + D.legWidth / 2, ri: Math.max(0, a.r - D.legWidth / 2), t0, t1, src: a.src });
        }
    });

    // leg piece: a bar along `line` (x for vertical, y for horizontal) from s to e
    function legPiece(horiz, line, s, e, src) {
        return horiz
            ? { kind: 'leg', horiz, line, s, e, src, bx0: s, bx1: e, by0: line - D.legWidth / 2, by1: line + D.legWidth / 2 }
            : { kind: 'leg', horiz, line, s, e, src, bx0: line - D.legWidth / 2, bx1: line + D.legWidth / 2, by0: s, by1: e };
    }

    // ---- union-find
    const parent = pieces.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const join = (a, b) => { parent[find(a)] = find(b); };

    // distance from point to an annulus band (0 if inside)
    const bandDist = (px, py, cx, cy, ri, ro) => {
        const d = Math.hypot(px - cx, py - cy);
        return d < ri ? ri - d : d > ro ? d - ro : 0;
    };
    // does a vertical segment (x, s..e) touch an annulus band?
    const segTouchesBand = (x, s, e, cx, cy, ri, ro, halfW) => {
        const dx = Math.max(0, Math.abs(x - cx) - halfW);
        if (dx > ro + tol) return false;
        // closest/farthest distance from center along the segment
        const yc = Math.min(Math.max(cy, s), e);
        const dmin = Math.hypot(dx, yc - cy);
        const dmax = Math.max(Math.hypot(Math.abs(x - cx) + halfW, s - cy), Math.hypot(Math.abs(x - cx) + halfW, e - cy));
        return dmin <= ro + tol && dmax >= ri - tol;
    };
    // dense enough (<= 0.25 mm apart) that crossings of big Us are never skipped
    // (worked out once per arc and kept, with their bounding box)
    const arcPoints = (p) => {
        if (p.pts) return p.pts;
        const rr = (p.ro + p.ri) / 2;
        const n = Math.max(24, Math.ceil(((p.t1 - p.t0) * rr) / 0.25));
        const pts = new Array(n + 1);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let k = 0; k <= n; k++) {
            const t = p.t0 + (k / n) * (p.t1 - p.t0);
            const x = p.cx + Math.cos(t) * rr, y = p.cy + Math.sin(t) * rr;
            pts[k] = { x, y };
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        p.box = { x0, x1, y0, y1 };
        return (p.pts = pts);
    };
    // can the arc come within m of this box at all?
    const arcNearBox = (p, x0, x1, y0, y1, m) => {
        arcPoints(p);
        const b = p.box;
        return b.x0 <= x1 + m && b.x1 >= x0 - m && b.y0 <= y1 + m && b.y1 >= y0 - m;
    };
    // exact distance from a point to an arc piece's centerline
    const distToArc = (x, y, p) => {
        const rr = (p.ro + p.ri) / 2;
        let t = Math.atan2(y - p.cy, x - p.cx);
        if (t >= p.t0 && t <= p.t1) return Math.abs(Math.hypot(x - p.cx, y - p.cy) - rr);
        const e0 = Math.hypot(x - (p.cx + Math.cos(p.t0) * rr), y - (p.cy + Math.sin(p.t0) * rr));
        const e1 = Math.hypot(x - (p.cx + Math.cos(p.t1) * rr), y - (p.cy + Math.sin(p.t1) * rr));
        return Math.min(e0, e1);
    };
    const halfW = D.legWidth / 2;

    for (let a = 0; a < pieces.length; a++) {
        const A = pieces[a];
        for (let b = a + 1; b < pieces.length; b++) {
            const B = pieces[b];
            if (find(a) === find(b)) continue;      // already one piece
            if (touches(A, B) || touches(B, A)) join(a, b);
        }
    }

    function touches(A, B) {
        if (A.kind === 'ring' && B.kind === 'ring') {
            const d = Math.hypot(A.x - B.x, A.y - B.y);
            if (d > A.ro + B.ro + tol) return false;
            // one ring sitting entirely inside the other's hole doesn't touch
            if (d + B.ro < A.ri - tol || d + A.ro < B.ri - tol) return false;
            return true;
        }
        if (A.kind === 'ring' && B.kind === 'anchor') return bandDist(B.x, B.y, A.x, A.y, A.ri, A.ro) <= B.r + tol;
        if (A.kind === 'anchor' && B.kind === 'anchor') return Math.hypot(A.x - B.x, A.y - B.y) <= A.r + B.r + tol;
        if ((A.kind === 'ring' || A.kind === 'anchor') && B.kind === 'leg') {
            const ri = A.kind === 'ring' ? A.ri : 0, ro = A.kind === 'ring' ? A.ro : A.r;
            return B.horiz
                ? segTouchesBand(B.line, B.s, B.e, A.y, A.x, ri, ro, halfW)
                : segTouchesBand(B.line, B.s, B.e, A.x, A.y, ri, ro, halfW);
        }
        if (A.kind === 'leg' && B.kind === 'leg') {
            return !(B.bx0 > A.bx1 + tol || A.bx0 > B.bx1 + tol || B.by0 > A.by1 + tol || A.by0 > B.by1 + tol);
        }
        if (A.kind === 'arc' && B.kind === 'leg') {
            const m = halfW + tol;
            if (!arcNearBox(A, B.bx0, B.bx1, B.by0, B.by1, m)) return false;
            return arcPoints(A).some(p => p.x >= B.bx0 - m && p.x <= B.bx1 + m && p.y >= B.by0 - m && p.y <= B.by1 + m);
        }
        if (A.kind === 'arc' && (B.kind === 'ring' || B.kind === 'anchor')) {
            const ri = B.kind === 'ring' ? B.ri : 0, ro = B.kind === 'ring' ? B.ro : B.r;
            // the whole circle the U belongs to misses the band: nothing to sample
            const d = Math.hypot(A.cx - B.x, A.cy - B.y), rr = (A.ro + A.ri) / 2, m = halfW + tol + 1e-6;
            if (Math.abs(d - rr) > ro + m || d + rr < ri - m) return false;
            if (!arcNearBox(A, B.x - ro, B.x + ro, B.y - ro, B.y + ro, m)) return false;
            return arcPoints(A).some(p => bandDist(p.x, p.y, B.x, B.y, ri, ro) <= halfW + tol);
        }
        if (A.kind === 'arc' && B.kind === 'arc') {
            const lim = D.legWidth + tol, d = Math.hypot(A.cx - B.cx, A.cy - B.cy), ra = (A.ro + A.ri) / 2, rb = (B.ro + B.ri) / 2;
            if (d > ra + rb + lim + 1e-6 || d + ra < rb - lim - 1e-6 || d + rb < ra - lim - 1e-6) return false;
            arcPoints(B);
            if (!arcNearBox(A, B.box.x0, B.box.x1, B.box.y0, B.box.y1, lim + 0.3)) return false;   // 0.3 > the sampling step
            return arcPoints(A).some(p => distToArc(p.x, p.y, B) <= lim);
        }
        return false;
    }

    // A foot counts only if it reaches the floor plane itself (bottom of the U's).
    const floor = floorY(groundY), floorTol = 0.01;
    const onFloor = (y) => y >= floor - floorTol;
    const isGrounded = (p) =>
        (p.kind === 'leg' && onFloor(p.by1)) ||
        (p.kind === 'arc' && p.t0 <= Math.PI / 2 && p.t1 >= Math.PI / 2 && onFloor(p.cy + p.ro)) ||
        (p.kind === 'ring' && opts.framesGround !== false && onFloor(p.y + p.ro));

    // ---- components
    const byRoot = new Map();
    pieces.forEach((p, i) => {
        const r = find(i);
        if (!byRoot.has(r)) byRoot.set(r, { rings: [], anchors: [], grounded: false, anchored: false, pieces: 0 });
        const c = byRoot.get(r);
        c.pieces++;
        if (p.kind === 'ring') c.rings.push(p.i);
        if (p.kind === 'anchor') { c.anchors.push(p.i); c.anchored = true; }
        if (isGrounded(p)) c.grounded = true;
    });
    const components = [...byRoot.values()];

    // an anchor disc fused to nothing but (maybe) other anchor discs
    const looseAnchors = [];
    components.forEach(c => {
        if (c.anchors.length && !c.rings.length && c.pieces === c.anchors.length) looseAnchors.push(...c.anchors);
    });

    // dangling ends: a leg end that is not on ground and touches nothing else at that end
    const danglingLegs = [];
    pieces.forEach((p, i) => {
        if (p.kind !== 'leg') return;
        for (const end of [p.s, p.e]) {
            if (!p.horiz && onFloor(end)) continue;
            const probe = legPiece(p.horiz, p.line, end - 0.8, end + 0.8, p.src);
            const hit = pieces.some((q, j) => j !== i && (touches(probe, q) || touches(q, probe)));
            if (!hit) danglingLegs.push(p.horiz ? { x: end, y: p.line, src: p.src } : { x: p.line, y: end, src: p.src });
        }
    });

    return { components, looseAnchors, danglingLegs };
}

/**
 * The structure rules (CYCLES_RULES.md section 7). A layer passes when:
 *  - it has lenses, and no lens frame comes within minGroundGap of the ground
 *  - every anchor disc is attached (tangent to a frame, or a leg/U/bridge runs through it)
 *  - every piece holds at least one anchor (no floating lenses)
 *  - every piece reaches the ground through its own legs, Us or bridges
 *  - no leg ends in the air (a leg must start on a frame and end on the ground/in a U)
 * Returns { ok, reasons[], floatingRings, unheldRings, looseAnchors, danglingLegs, lowRings, pieces }
 */
/**
 * opts.support (used by the Lean / Minimal leg pruning, CYCLES_RULES rule 15):
 *   { outer: true|false, anchorsTotal: n }
 *   - a piece may have no foot only if it holds all n anchors (held by every rod;
 *     a part on one or two rods rocks - Mark tried it);
 *   - an outer layer (front or back) must still have at least one foot.
 * Without opts.support every piece must reach the floor itself (classic).
 */
export function checkLayer(layer, anchors, groundY, opts = {}) {
    const reasons = [];
    const empty = { floatingRings: [], unheldRings: [], looseAnchors: [], danglingLegs: [], lowRings: [], pieces: 0 };
    if (!layer.rings || !layer.rings.length) return { ok: false, reasons: ['empty layer'], ...empty };

    const lowRings = [];
    layer.rings.forEach((r, i) => { if (r.y + r.radius > groundY - DIMS.minGroundGap) lowRings.push(i); });
    const a = analyzeLayer(layer, anchors, groundY, { multiLayer: false, framesGround: false });
    const pieces = a.components.filter(c => c.rings.length);
    const floatingRings = pieces.filter(c => !c.anchors.length).flatMap(c => c.rings);
    const sup = opts.support;
    const carried = (c) => !c.grounded && sup && c.anchors.length >= sup.anchorsTotal;
    const unheld = pieces.filter(c => !c.grounded && !carried(c));
    const unheldRings = unheld.flatMap(c => c.rings);
    const noFeet = sup && sup.outer && !pieces.some(c => c.grounded);
    // Mark, 2026-11-29: a part held by one anchor rocks on its rod, even with its own foot
    const minA = opts.minPartAnchors || 1;
    const looseParts = pieces.filter(c => c.anchors.length > 0 && c.anchors.length < minA);
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

    if (lowRings.length) reasons.push(`${plural(lowRings.length, 'frame')} on the ground`);
    if (a.looseAnchors.length) reasons.push(`${plural(a.looseAnchors.length, 'floating anchor')}`);
    if (floatingRings.length) reasons.push(`${plural(floatingRings.length, 'floating lens')}`.replace('lenss', 'lenses'));
    if (unheldRings.length) reasons.push(`${plural(unheld.length, 'piece')} without legs${sup ? ' (and not on all 3 rods)' : ''}`);
    if (noFeet) reasons.push('front/back layer without feet');
    if (looseParts.length) reasons.push(`${plural(looseParts.length, 'part')} held by only 1 anchor`);
    if (a.danglingLegs.length) reasons.push(`${plural(a.danglingLegs.length, 'leg end')} in the air`);
    const crowded = crowdedLegs(layer, groundY);
    if (crowded.length) reasons.push(`${plural(crowded.length, 'leg pair')} fused into a thick bar`);

    return {
        ok: reasons.length === 0,
        reasons,
        floatingRings: [...new Set(floatingRings)],
        unheldRings: [...new Set(unheldRings)],
        looseAnchors: a.looseAnchors,
        danglingLegs: a.danglingLegs,
        lowRings,
        crowdedLegs: crowded,
        pieces: pieces.length,
        carried: pieces.filter(carried).length,
        singleAnchorRings: [...new Set(looseParts.flatMap(c => c.rings))],
        parts: pieces,          // the components with lenses (for callers that need them)
    };
}

/** The physical rules every finished layer must meet (generation may be looser). */
export const PART_RULES = { minPartAnchors: 2 };

/** Support rules for layer i of n (outer = front or back). */
export function supportFor(i, n, anchors) {
    return { outer: i === 0 || i === n - 1, anchorsTotal: anchors.length };
}

/**
 * Legs in the same layer that run side by side closer than a clean gap fuse
 * into one lumpy, thick bar. Identical legs (same line) are fine; so is the
 * homebase's 3 mm curved_adjacent pair. Returns [{x, y, a, b}].
 */
export function crowdedLegs(layer, groundY, minCenter = 2.4) {
    const legs = layerGeometry(layer, groundY).legs
        .filter(l => !l.horiz)
        .map(l => ({ x: l.x0 + l.w / 2, y0: l.y0, y1: l.y0 + l.h, src: l.src }));
    const out = [];
    for (let i = 0; i < legs.length; i++) for (let j = i + 1; j < legs.length; j++) {
        const A = legs[i], B = legs[j];
        const dx = Math.abs(A.x - B.x);
        if (dx < 0.05 || dx >= minCenter) continue;
        const overlap = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
        if (overlap > 2) out.push({ x: (A.x + B.x) / 2, y: Math.max(A.y0, B.y0) + overlap / 2, a: A.src, b: B.src });
    }
    return out;
}

export function checkSculpture(s) {
    const pruned = s.legs && s.legs !== 'classic';
    const n = s.layers.length;
    const layers = s.layers.map((l, i) => checkLayer(l, s.anchors, s.groundY,
        pruned ? { ...PART_RULES, support: supportFor(i, n, s.anchors) } : { ...PART_RULES }));
    const balance = sculptureBalance(s);
    const zone = zoneViolations(s);          // keep-out zone: no lens or anchor in it
    return { layers, balance, zone, ok: layers.every(r => r.ok) && (n < 3 || balance.margin >= 0) && zone === 0 };
}

// ---------------------------------------------------------------------------
// Balance (CYCLES_RULES rule 15). The square rods lock every anchor, so the
// assembled layers are one rigid body: it stands if its center of gravity,
// seen from above, is inside the footprint of ALL feet of all layers.
// x = across the piece (homebase x), d = depth behind the front face.
// ---------------------------------------------------------------------------
export const BALANCE = { pitch: DIMS.layerPitch, footHalf: 0.5 };

function hull(pts) {   // monotone chain, counter-clockwise
    const p = [...pts].sort((a, b) => a.x - b.x || a.d - b.d);
    if (p.length < 3) return p;
    const cross = (o, a, b) => (a.x - o.x) * (b.d - o.d) - (a.d - o.d) * (b.x - o.x);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Volume (mm^3) and its x-moment for one layer, from the printed geometry. */
export function layerMass(layer, groundY, anchors) {
    const D = DIMS, H = D.frameHeight, cd = D.channelDepth;
    const g = layerGeometry(layer, groundY);
    let m = 0, mx = 0;
    const add = (v, x) => { m += v; mx += v * x; };
    for (const f of g.frames) {
        const ro = f.r, rh = f.r - D.frameWall, rc = f.r - D.channelInset;
        add(Math.PI * (ro * ro - rh * rh) * cd + Math.PI * (ro * ro - rc * rc) * (H - cd), f.x);   // frame
        add(Math.PI * (rc * rc - rh * rh) * cd, f.x);                                                // retaining ring
    }
    // legs and U's count only outside the frames (inset 0): where they cross a frame
    // band the frame already holds that material, and inside an opening there is none
    // legs on the same line (e.g. two bridges from one attachment point) print as one
    const lines = new Map();
    for (const l of g.legs) {
        const key = (l.x0 + l.w / 2).toFixed(2);
        if (!lines.has(key)) lines.set(key, { x: l.x0 + l.w / 2, w: l.w, iv: [] });
        lines.get(key).iv.push(...clipLegToHoles(l, g.frames, 0));
    }
    for (const { x, w, iv } of lines.values()) {
        iv.sort((p, q) => p[0] - q[0]);
        let len = 0, cs = -Infinity, ce = -Infinity;
        for (const [s0, s1] of iv) {
            if (s0 > ce) { if (ce > cs) len += ce - cs; cs = s0; ce = s1; } else ce = Math.max(ce, s1);
        }
        if (ce > cs) len += ce - cs;
        add(w * len * H, x);
    }
    for (const a of g.arcs) {
        const ro = a.r + D.legWidth / 2, ri = Math.max(0, a.r - D.legWidth / 2);
        const keep = clipArcToHoles(a, g.frames, 360, 0).reduce((s0, [t0, t1]) => s0 + (t1 - t0), 0) / Math.PI;
        add(0.5 * Math.PI * (ro * ro - ri * ri) * H * keep, a.cx);
    }
    const aR = D.anchorDiameter / 2;
    for (const a of anchors) add((Math.PI * aR * aR - D.anchorHole * D.anchorHole) * H, a.x);
    return { m, mx };
}

/** Feet of one layer on the floor plane: [{x0, x1}] across the piece. */
export function layerFeet(layer, groundY) {
    const g = layerGeometry(layer, groundY), F = floorY(groundY), feet = [];
    for (const l of g.legs) {
        const pieces = clipLegToHoles(l, g.frames);
        if (pieces.some(([, e]) => e >= F - 0.01)) feet.push({ x0: l.x0, x1: l.x0 + l.w, src: l.src });
    }
    for (const a of g.arcs) {
        if (a.cy + a.r + DIMS.legWidth / 2 < F - 0.01) continue;
        if (!clipArcToHoles(a, g.frames).some(([t0, t1]) => t0 <= Math.PI / 2 && t1 >= Math.PI / 2)) continue;
        const w = a.r <= DIMS.legWidth / 2 ? a.r + DIMS.legWidth / 2 : BALANCE.footHalf;   // solid foot vs. round U bottom
        feet.push({ x0: a.cx - w, x1: a.cx + w, src: a.src });
    }
    return feet;
}

/**
 * margin = how far (mm) the center of gravity sits inside the footprint of all
 * feet (negative = it tips). Also returns the footprint for drawing.
 */
export function sculptureBalance(s) {
    const D = DIMS, H = D.frameHeight, n = s.layers.length;
    let m = 0, mx = 0, md = 0;
    const pts = [], feet = [];
    s.layers.forEach((L, i) => {
        const d0 = i * BALANCE.pitch, dc = d0 + H / 2;
        const lm = layerMass(L, s.groundY, s.anchors);
        m += lm.m; mx += lm.mx; md += lm.m * dc;
        for (const f of layerFeet(L, s.groundY)) {
            feet.push({ ...f, layer: i, d0, d1: d0 + H });
            pts.push({ x: f.x0, d: d0 }, { x: f.x1, d: d0 }, { x: f.x0, d: d0 + H }, { x: f.x1, d: d0 + H });
        }
    });
    // the rods: 2.6 mm square stock through every anchor, front to back
    const rodLen = (n - 1) * BALANCE.pitch + H, rodV = (D.anchorHole - 0.2) ** 2 * rodLen;
    for (const a of s.anchors) { m += rodV; mx += rodV * a.x; md += rodV * rodLen / 2; }
    const com = { x: mx / m, d: md / m };
    const hp = hull(pts);
    let margin = -Infinity;
    if (hp.length >= 3) {
        margin = Infinity;
        for (let k = 0; k < hp.length; k++) {
            const a = hp[k], b = hp[(k + 1) % hp.length];
            const ex = b.x - a.x, ed = b.d - a.d, len = Math.hypot(ex, ed);
            margin = Math.min(margin, (ex * (com.d - a.d) - ed * (com.x - a.x)) / len);   // >0 inside (CCW)
        }
    }
    return { margin, com, hull: hp, feet, mass: m, depth: rodLen };
}
