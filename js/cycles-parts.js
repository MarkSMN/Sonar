// Cycles 3D - physical part geometry + file writers (JSON, OpenSCAD, SVG).
//
// One geometry description drives the 3D viewer and the SCAD export, so what you
// see is what OpenSCAD renders. Leg/bridge/arc math matches exportSCAD() in
// cycles-250mm.html exactly (same offsets, same +0.1 overlaps).
//
// Coordinates are the homebase's 2D coordinates in mm: x right, y DOWN,
// origin at workspace center, ground plane at y = +height/2.
// SCAD z = 0 is the print-bed face (the front face of the front layer).

export const DIMS = {
    frameHeight: 3.175,     // frame / leg depth
    frameWall: 2.4,         // ring wall (outer r -> inner hole r - 2.4)
    channelInset: 1.2,      // channel radius = r - 1.2 (lens radius)
    channelDepth: 1.5875,   // channel cut from z = channelDepth up
    legWidth: 1.2,
    legOffset: 0.6,
    anchorDiameter: 6.36,
    anchorHole: 2.8,
    layerSpacing: 38.1,     // 1.5"
};

export const COLOR_NAMES = {
    '#F4E8A0': 'Yellow', '#E8C5A0': 'Orange', '#E8C4D5': 'Pink', '#A0B0E8': 'Blue',
    '#C4A0E8': 'Purple', '#999999': 'Gray', '#E89090': 'Red',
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
export function layerGeometry(layer, groundY) {
    const D = DIMS;
    const off = D.legOffset;
    const half = D.legWidth / 2;
    const rings = layer.rings;
    const legs = [];
    const arcs = [];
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
                leg(x, y - r, groundY - (y - r) + 0.1, src);
                break;
            case 'double':
                leg(x - (r - off), y, groundY - y + 0.1, src);
                leg(x + (r - off), y, groundY - y + 0.1, src);
                break;
            case 'left_only':
                leg(x - (r - off), y, groundY - y + 0.1, src);
                break;
            case 'right_only':
                leg(x + (r - off), y, groundY - y + 0.1, src);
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

    // Structural repairs: straight vertical struts added by repairSculpture()
    (layer.struts || []).forEach((s, si) => {
        const src = `S${si + 1}:${s.why}`;
        if (s.dir === 'h') legs.push({ x0: s.x0, y0: s.y - half, w: s.x1 - s.x0, h: D.legWidth, src, horiz: true });
        else leg(s.x, s.y0, s.y1 - s.y0, src);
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
export function clipLegToHoles(legBox, frames) {
    // Works along the long axis: y for vertical legs, x for horizontal struts.
    const horiz = !!legBox.horiz;
    const line = horiz ? legBox.y0 + legBox.h / 2 : legBox.x0 + legBox.w / 2;
    let pieces = horiz ? [[legBox.x0, legBox.x0 + legBox.w]] : [[legBox.y0, legBox.y0 + legBox.h]];
    for (const f of frames) {
        const hr = f.r - DIMS.frameWall;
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
        layerSpacing: settings.layerSpacing || DIMS.layerSpacing,
        dimensions: DIMS,
        anchors: anchorsOf(s),
        layers: s.layers.map((l, i) => ({
            index: i + 1,
            strategy: l.strategy,
            legStrategy: l.legStrategy,
            palette: l.palette,
            lensSeed: l.lensSeed,
            legSeed: l.legSeed,
            frames: framesOf(l),
            bridges: l.bridges,
            struts: l.struts || [],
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
    });
    return {
        seed: data.seed || (data.metadata && data.metadata.seed) || 0,
        workspace: ws.name || 'square',
        width: ws.width || 250,
        height,
        groundY: ws.groundY || height / 2,
        lensScale: data.lensScale || 1,
        anchors: data.anchors.map(a => ({ x: a.position.x, y: a.position.y, radius: a.radius })),
        layers: data.layers.map((l, i) => ({
            index: i,
            strategy: l.strategy || 'Loaded',
            legStrategy: l.legStrategy || '',
            palette: l.palette || '',
            lensSeed: l.lensSeed, legSeed: l.legSeed,
            rings: (l.frames || []).map(toRing),
            // homebase single-layer files keep bridges at the top level
            bridges: l.bridges || (i === 0 && data.bridges) || [],
            struts: l.struts || [],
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
            // the 2D builder has no struts; they are listed here so they aren't lost
            struts: l.struts || [],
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
    const spacing = settings.layerSpacing || D.layerSpacing;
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
FRONT_LAYER = 1;      // this layer's anchor holes are capped for a clean front face
SHOW_LENSES = true;   // preview only: show tinted lenses in the assembled view
LAYER_SPACING = ${spacing};

// Physical constants (mm) - same as cycles-250mm.html
frame_height = ${D.frameHeight};
channel_depth = ${D.channelDepth};
leg_width = ${D.legWidth};
anchor_diameter = ${D.anchorDiameter};
anchor_hole_size = ${D.anchorHole};
overlap = 0.1;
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
    translate([cx, cy, 0]) rotate_extrude(angle = 180)
        translate([r - leg_width / 2, 0, 0]) square([leg_width, frame_height]);
}

function frame_color(i) = ${scadSelect(frameColors.slice(0, n).map((c, i) => `"${c || '#EDEAE3'}"`), '"#EDEAE3"')};

// ---------------------------------------------------------------- anchors (shared)
module anchors_outer() {
${s.anchors.map(a => `    translate([${f3(a.x)}, ${f3(a.y)}, 0]) cylinder(r = anchor_diameter / 2 + overlap, h = frame_height);`).join('\n')}
}
module anchor_holes(front) {
${s.anchors.map(a => `    translate([${f3(a.x - D.anchorHole / 2)}, ${f3(a.y - D.anchorHole / 2)}, front ? 0.4 : -0.5]) cube([anchor_hole_size, anchor_hole_size, frame_height + 2]);`).join('\n')}
}
module anchor_rods() {
    rod = anchor_hole_size - 0.2;
${s.anchors.map(a => `    translate([${f3(a.x - D.anchorHole / 2 + 0.1)}, ${f3(a.y - D.anchorHole / 2 + 0.1)}, 0.4]) cube([rod, rod, ${n - 1} * LAYER_SPACING + frame_height - 0.4]);`).join('\n')}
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
        o += `module ${L}_lens_preview() {\n${g.frames.map(f => `    color("${f.color}", 0.55) translate([${f3(f.x)}, ${f3(f.y)}, channel_depth]) cylinder(r = ${f3(f.r - D.channelInset - 0.05)}, h = 1);`).join('\n')}\n}\n`;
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
    g.arcs.forEach((a) => pieces.push({ kind: 'arc', cx: a.cx, cy: a.cy, ro: a.r + D.legWidth / 2, ri: Math.max(0, a.r - D.legWidth / 2), src: a.src }));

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
    const arcPoints = (p, n = 24) => Array.from({ length: n + 1 }, (_, k) => {
        const t = (k / n) * Math.PI; const rr = (p.ro + p.ri) / 2;
        return { x: p.cx + Math.cos(t) * rr, y: p.cy + Math.sin(t) * rr };
    });
    const halfW = D.legWidth / 2;

    for (let a = 0; a < pieces.length; a++) {
        const A = pieces[a];
        for (let b = a + 1; b < pieces.length; b++) {
            const B = pieces[b];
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
            return arcPoints(A).some(p => p.x >= B.bx0 - m && p.x <= B.bx1 + m && p.y >= B.by0 - m && p.y <= B.by1 + m);
        }
        if (A.kind === 'arc' && (B.kind === 'ring' || B.kind === 'anchor')) {
            const ri = B.kind === 'ring' ? B.ri : 0, ro = B.kind === 'ring' ? B.ro : B.r;
            return arcPoints(A).some(p => bandDist(p.x, p.y, B.x, B.y, ri, ro) <= halfW + tol);
        }
        if (A.kind === 'arc' && B.kind === 'arc') {
            const pa = arcPoints(A), pb = arcPoints(B);
            return pa.some(p => pb.some(q => Math.hypot(p.x - q.x, p.y - q.y) <= D.legWidth + tol));
        }
        return false;
    }

    const groundTol = 0.6;
    const isGrounded = (p) =>
        (p.kind === 'leg' && p.by1 >= groundY - groundTol) ||
        (p.kind === 'arc' && p.cy + p.ro >= groundY - groundTol) ||
        (p.kind === 'ring' && opts.framesGround !== false && p.y + p.ro >= groundY - groundTol);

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

    // Multi-layer sculptures: each layer is a 3 mm plate that can't stand alone, so
    // every piece must hang on an anchor rod, and a rod counts once a piece on it
    // reaches the ground in some layer (opts.supportedAnchors, from analyzeSculpture).
    // Single-layer: a piece just has to reach the ground or an anchor.
    const supportedAnchors = opts.supportedAnchors || new Set();
    const multi = opts.multiLayer !== false;
    const floatingRings = [];
    const looseAnchors = [];
    components.forEach(c => {
        c.supported = multi
            ? c.anchors.some(a => supportedAnchors.has(a))
            : (c.grounded || c.anchored);
        c.freeStanding = c.grounded && !c.anchored;   // stands on the floor but on no rod
        if (c.rings.length && !c.supported) floatingRings.push(...c.rings);
        if (c.anchors.length && !c.rings.length && c.pieces === c.anchors.length) looseAnchors.push(...c.anchors);
    });
    const floatingGroups = components
        .filter(c => c.rings.length && !c.supported)
        .map(c => ({ rings: c.rings.slice(), anchors: c.anchors.slice(), grounded: c.grounded }));

    // dangling ends: a leg end that is not on ground and touches nothing else at that end
    const danglingLegs = [];
    pieces.forEach((p, i) => {
        if (p.kind !== 'leg') return;
        for (const end of [p.s, p.e]) {
            if (!p.horiz && end >= groundY - groundTol) continue;
            const probe = legPiece(p.horiz, p.line, end - 0.8, end + 0.8, p.src);
            const hit = pieces.some((q, j) => j !== i && (touches(probe, q) || touches(q, probe)));
            if (!hit) danglingLegs.push(p.horiz ? { x: end, y: p.line, src: p.src } : { x: p.line, y: end, src: p.src });
        }
    });

    return {
        components,
        floatingRings: [...new Set(floatingRings)].sort((a, b) => a - b),
        floatingGroups,
        looseAnchors,
        danglingLegs,
        ok: floatingRings.length === 0 && danglingLegs.length === 0,
    };
}

/**
 * Whole-sculpture check. Anchor rods tie the layers together: an anchor is
 * "supported" when, in any layer, it is fused to a group that reaches the ground.
 * Groups holding a supported anchor count as supported in every layer.
 * opts.requireAllAnchors: every anchor must be fused into every layer.
 */
export function analyzeSculpture(s, opts = {}) {
    const multiLayer = s.layers.length > 1;
    let supported = new Set();
    let layers;
    for (let pass = 0; pass < 8; pass++) {
        layers = s.layers.map(l => analyzeLayer(l, s.anchors, s.groundY, { supportedAnchors: supported, multiLayer }));
        const next = new Set(supported);
        layers.forEach(r => r.components.forEach(c => {
            if (c.grounded || c.anchors.some(a => supported.has(a))) c.anchors.forEach(a => next.add(a));
        }));
        if (next.size === supported.size) break;
        supported = next;
    }
    const anchorUse = s.anchors.map((_, ai) => layers.map(r => !r.looseAnchors.includes(ai)));
    const anchorsOK = !opts.requireAllAnchors || layers.every(r => r.looseAnchors.length === 0);
    return {
        layers,
        anchorUse,                         // [anchor][layer] -> fused?
        supportedAnchors: [...supported],
        groundedRods: supported.size > 0,
        ok: layers.every(r => r.ok) && anchorsOK && (!multiLayer || supported.size > 0),
    };
}

/** Where a vertical line at x crosses each frame band: [[yTop, yBottom], ...] */
function bandSpansAtX(x, frames) {
    const spans = [];
    for (const f of frames) {
        const ro = f.r, ri = f.r - DIMS.frameWall, dx = Math.abs(x - f.x);
        if (dx >= ro - 0.3) continue;   // need a real overlap, not a grazing touch
        const so = Math.sqrt(ro * ro - dx * dx);
        if (dx < ri) {
            const si = Math.sqrt(ri * ri - dx * dx);
            spans.push([f.y - so, f.y - si], [f.y + si, f.y + so]);
        } else {
            spans.push([f.y - so, f.y + so]);
        }
    }
    return spans;
}

/**
 * Add the minimum straight struts needed so the sculpture stands and the rods do work.
 *  - every group of lenses that is neither grounded nor on a supported rod gets a
 *    strut from its lowest lens straight down (to the next frame below, or the ground)
 *  - with tieAnchors, every anchor disc that touches nothing in a layer gets a short
 *    strut to the nearest frame above/below it (or down to the ground)
 * Returns a new sculpture; struts live in layer.struts and appear in the 3D view and SCAD.
 */
export function repairSculpture(s, opts = {}) {
    const tieAnchors = opts.tieAnchors !== false;
    const out = JSON.parse(JSON.stringify(s));
    out.layers.forEach(l => { l.struts = (l.struts || []).filter(st => !st.auto); });
    const aR = DIMS.anchorDiameter / 2;
    const G = out.groundY;
    const multi = out.layers.length > 1;

    for (let pass = 0; pass < 12; pass++) {
        const res = analyzeSculpture(out, { requireAllAnchors: tieAnchors });
        let added = 0;
        res.layers.forEach((r, li) => {
            const layer = out.layers[li];
            const frames = layer.rings.map((q, k) => ({ x: q.x, y: q.y, r: q.radius, k }));
            const push = (st) => { layer.struts.push({ ...st, auto: true }); added++; };

            // 1. every anchor disc fused into this layer
            if (tieAnchors) {
                for (const ai of r.looseAnchors) {
                    const a = out.anchors[ai];
                    const hit = nearestVertical(a.x, a.y - aR + 0.3, a.y + aR - 0.3, frames, () => true);
                    if (hit) push({ x: a.x, y0: Math.min(hit.from, hit.to), y1: Math.max(hit.from, hit.to), why: `anchor${ai + 1}` });
                    else push({ x: a.x, y0: a.y, y1: G + 0.1, why: `anchor${ai + 1}` });
                }
                if (r.looseAnchors.length) return;   // re-analyse before tying lenses
            }

            // 2. every unsupported group gets tied to a rod-holding piece (or the ground)
            const ringComp = new Map();
            r.components.forEach((c, ci) => c.rings.forEach(k => ringComp.set(k, ci)));
            for (const grp of r.floatingGroups) {
                const mine = new Set(grp.rings);
                let best = null;
                if (multi && !grp.anchors.length) {
                    // shortest vertical strut from one of my frames to a frame (or anchor
                    // disc) of a piece that holds an anchor
                    const isTarget = (f) => {
                        if (f.anchor !== undefined) return true;
                        const c = r.components[ringComp.get(f.k)];
                        return c && c.anchors.length > 0 && !mine.has(f.k);
                    };
                    const targets = frames.concat(out.anchors.map((a, ai) => ({ x: a.x, y: a.y, r: aR, disc: true, anchor: ai })));
                    const others = targets.filter(t => t.anchor !== undefined || !mine.has(t.k));
                    const swapped = others.map(t => ({ ...t, x: t.y, y: t.x }));
                    // prefer a rod-holding piece; otherwise merge with the nearest other
                    // group (fewer groups each pass until one reaches a rod)
                    for (const accept of [isTarget, () => true]) {
                        for (const k of grp.rings) {
                            const f = frames[k];
                            const span = Math.max(0, f.r - 1.0);
                            for (let dx = -span; dx <= span + 1e-6; dx += Math.max(1, span / 12)) {
                                const x = f.x + dx;
                                const so = Math.sqrt(Math.max(0, f.r * f.r - dx * dx));
                                const hit = nearestVertical(x, f.y - so + 0.8, f.y + so - 0.8, others, accept);
                                if (hit && (!best || hit.len < best.len)) best = { ...hit, x };
                            }
                            // horizontal ties (for lenses out at the sides); vertical
                            // stays preferred unless horizontal is much shorter
                            for (let dy = -span; dy <= span + 1e-6; dy += Math.max(1, span / 12)) {
                                const y = f.y + dy;
                                const so = Math.sqrt(Math.max(0, f.r * f.r - dy * dy));
                                const hit = nearestVertical(y, f.x - so + 0.8, f.x + so - 0.8, swapped, accept);
                                if (hit && (!best || hit.len * 1.5 < best.len)) best = { ...hit, y, dir: 'h' };
                            }
                        }
                        if (best) break;
                    }
                }
                if (best && best.dir === 'h') {
                    push({ dir: 'h', y: best.y, x0: Math.min(best.from, best.to), x1: Math.max(best.from, best.to), why: `tie:lens${grp.rings[0] + 1}` });
                } else if (best) {
                    push({ x: best.x, y0: Math.min(best.from, best.to), y1: Math.max(best.from, best.to), why: `tie:lens${grp.rings[0] + 1}` });
                } else if (!grp.grounded) {
                    // nothing to tie to: strut from the lowest lens down to the next frame or the ground
                    const ri = grp.rings.reduce((bst, k) => (layer.rings[k].y + layer.rings[k].radius > layer.rings[bst].y + layer.rings[bst].radius ? k : bst), grp.rings[0]);
                    const ring = layer.rings[ri];
                    const yStart = ring.y + ring.radius - 0.8;
                    const below = bandSpansAtX(ring.x, frames.filter(f => !mine.has(f.k))).filter(([t]) => t > yStart).sort((p, q) => p[0] - q[0])[0];
                    push({ x: ring.x, y0: yStart, y1: below ? below[0] + 0.8 : G + 0.1, why: `lens${ri + 1}` });
                }
            }
        });
        if (!added) break;
    }
    out.repaired = out.layers.reduce((n, l) => n + l.struts.length, 0);
    return out;
}

/**
 * From the vertical extent [yTop, yBot] of something at x, find the closest piece of
 * material straight up or down. Only the FIRST material hit counts (a strut can't pass
 * through a frame - it would fuse there, or be cut by the lens opening).
 * Returns { from, to, len } for a strut overlapping both ends by 0.8 mm, or null if the
 * first hit isn't accepted by isTarget.
 */
function nearestVertical(x, yTop, yBot, things, isTarget) {
    let best = null;
    const consider = (dir) => {
        let first = null;
        for (const t of things) {
            for (const [a, b] of spansOf(x, t)) {
                if (dir > 0 && a > yBot - 0.01) { if (!first || a < first.y) first = { y: a, t }; }
                if (dir < 0 && b < yTop + 0.01) { if (!first || b > first.y) first = { y: b, t }; }
            }
        }
        if (!first || !isTarget(first.t)) return;
        const len = dir > 0 ? first.y - yBot : yTop - first.y;
        const cand = dir > 0 ? { from: yBot - 0.8, to: first.y + 0.8, len } : { from: yTop + 0.8, to: first.y - 0.8, len };
        if (!best || len < best.len) best = cand;
    };
    consider(1); consider(-1);
    return best;
}

function spansOf(x, t) {
    if (t.disc) {
        const dx = Math.abs(x - t.x);
        if (dx >= t.r - 0.3) return [];
        const h = Math.sqrt(t.r * t.r - dx * dx);
        return [[t.y - h, t.y + h]];
    }
    return bandSpansAtX(x, [t]);
}
