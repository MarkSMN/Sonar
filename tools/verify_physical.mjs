#!/usr/bin/env node
// Independent physical test for Cycles 3D - run: node tools/verify_physical.mjs [count]
// Rasterizes each layer's printed front slab at 0.1 mm (SCAD solids minus lens
// openings and rod holes), flood-fills the solid pieces, and requires: every piece
// stands on the ground and holds an anchor, every anchor is attached to a lens
// piece, no loose fragments, and the piece count equals checkLayer()'s.
import { joinsOk } from '../js/cycles-joins.js';
import * as P from '../js/cycles-parts.js';
import * as S from '../js/cycles-styles.js';
import { createCyclesEngine } from '../js/cycles-engine.js';
import { pathToFileURL } from 'node:url';
const D = P.DIMS, RES = 0.1;
export function rasterCheck(s, li) {
  const L = s.layers[li], G = s.groundY, g = P.layerGeometry(L, G);
  const pruned = s.legs && s.legs !== 'classic';
  const x0 = -s.width / 2 - 8, y0 = -s.height / 2 - 8, W = Math.ceil((s.width + 16) / RES), H = Math.ceil((G - y0 + 3) / RES);
  const im = new Uint8Array(W * H);
  const px = (x) => Math.floor((x - x0) / RES), py = (y) => Math.floor((y - y0) / RES);
  const paint = (bx0, by0, bx1, by1, inside, v) => {
    for (let j = Math.max(0, py(by0)); j <= Math.min(H - 1, py(by1)); j++) {
      const y = y0 + (j + 0.5) * RES;
      for (let i = Math.max(0, px(bx0)); i <= Math.min(W - 1, px(bx1)); i++) {
        const x = x0 + (i + 0.5) * RES; if (inside(x, y)) im[j * W + i] = v;
      }
    }
  };
  // solids
  for (const f of g.frames) { const ro = f.r + 0.1; paint(f.x - ro, f.y - ro, f.x + ro, f.y + ro, (x, y) => Math.hypot(x - f.x, y - f.y) <= ro, 1); }
  for (const l of g.legs) paint(l.x0, l.y0, l.x0 + l.w, l.y0 + l.h, () => true, 1);
  for (const a of g.arcs) {
    const ro = a.r + 0.6, ri = a.r - 0.6;
    if (ri > 0.01) paint(a.cx - ro, a.cy, a.cx + ro, a.cy + ro, (x, y) => { const d = Math.hypot(x - a.cx, y - a.cy); return y >= a.cy && d >= ri && d <= ro; }, 1);
    else paint(a.cx - a.r - 0.6, a.cy, a.cx + a.r + 0.6, a.cy + a.r + 0.6, () => true, 1);
  }
  const aR = D.anchorDiameter / 2 + 0.1;
  for (const a of s.anchors) paint(a.x - aR, a.y - aR, a.x + aR, a.y + aR, (x, y) => Math.hypot(x - a.x, y - a.y) <= aR, 1);
  // voids (front slab: lens openings + square rod holes; channels are only in the back half)
  for (const f of g.frames) { const h = f.r - D.frameWall; if (h > 0) paint(f.x - h, f.y - h, f.x + h, f.y + h, (x, y) => Math.hypot(x - f.x, y - f.y) < h, 0); }
  const hs = D.anchorHole / 2;
  for (const a of s.anchors) paint(a.x - hs, a.y - hs, a.x + hs, a.y + hs, () => true, 0);
  // floor = bottom of the U's; a piece stands only if it reaches this pixel row
  const FLOOR = G + D.legWidth / 2, floorRow = Math.round((FLOOR - y0) / RES) - 1;
  // leg feet: any flat downward edge 1.0-1.4 mm wide (a 1.2 mm leg end) within 6 mm of the floor
  // must sit on the floor row - catches legs that stop short of the floor
  const shortFeet = [];
  // a leg is a straight column: the same 1.2 mm span stays solid, with empty pixels
  // beside it, for 1 mm above the tip (a round frame bottom widens instead)
  const isColumn = (a, b, j) => {
    for (let k = 1; k <= 10 && j - k >= 0; k++) {
      const r = (j - k) * W;
      for (let i = a; i < b; i++) if (!im[r + i]) return false;
      if (a - 2 >= 0 && im[r + a - 2] && b + 1 < W && im[r + b + 1]) return false;
    }
    return true;
  };
  for (let j = Math.max(0, floorRow - 60); j < floorRow; j++) {
    // a leg tip: a whole solid segment of this row, 1.0-1.4 mm wide, with nothing under any of it
    let a = -1, open = true;
    for (let i = 0; i <= W; i++) {
      const solid = i < W && im[j * W + i];
      if (solid) { if (a < 0) { a = i; open = true; } if (j + 1 < H && im[(j + 1) * W + i]) open = false; }
      else if (a >= 0) { const w = i - a; if (open && w >= 10 && w <= 14 && isColumn(a, i, j)) shortFeet.push(+((floorRow - j) * RES).toFixed(2)); a = -1; }
    }
  }
  // 4-connected flood fill
  const lab = new Int32Array(W * H); let n = 0; const q = new Int32Array(W * H);
  const grounded = [];
  for (let k = 0; k < W * H; k++) {
    if (!im[k] || lab[k]) continue;
    n++; let h = 0, t = 0; q[t++] = k; lab[k] = n; let gr = false;
    while (h < t) {
      const c = q[h++], i = c % W, j = (c / W) | 0;
      if (j >= floorRow) gr = true;
      const nb = [i > 0 ? c - 1 : -1, i < W - 1 ? c + 1 : -1, j > 0 ? c - W : -1, j < H - 1 ? c + W : -1];
      for (const m of nb) if (m >= 0 && im[m] && !lab[m]) { lab[m] = n; q[t++] = m; }
    }
    grounded[n] = gr;
  }
  const labelAt = (x, y) => { const i = px(x), j = py(y); return (i >= 0 && j >= 0 && i < W && j < H) ? lab[j * W + i] : 0; };
  // each frame: label from band samples; each anchor: from its ring between hole and edge
  const frameLab = g.frames.map(f => { for (let k = 0; k < 16; k++) { const t = k * Math.PI / 8, rr = f.r - 1.2; const l = labelAt(f.x + Math.cos(t) * rr, f.y + Math.sin(t) * rr); if (l) return l; } return 0; });
  const anchorLab = s.anchors.map(a => labelAt(a.x + 2.3, a.y) || labelAt(a.x - 2.3, a.y) || labelAt(a.x, a.y + 2.3));
  const pieces = new Set(frameLab.filter(Boolean));
  const problems = [];
  pieces.forEach(p => {
    // pruned sculptures (rule 15): a part may have no foot only if it holds every anchor
    const held = anchorLab.filter(l => l === p).length;
    if (!grounded[p] && !(pruned && held === s.anchors.length)) problems.push('piece not on the ground');
    if (!anchorLab.includes(p)) problems.push('piece holds no anchor');
    else if (held === 1) problems.push('part held by only 1 anchor');   // it rocks on its rod (Mark, 2026-11-29)
  });
  shortFeet.forEach(d => problems.push(`foot ${d} mm above the floor`));
  const outer = li === 0 || li === s.layers.length - 1;
  if (outer && ![...pieces].some(p => grounded[p])) problems.push('front/back layer without feet');
  anchorLab.forEach((l, k) => { if (!frameLab.includes(l)) problems.push(`anchor ${k + 1} attached to no lens`); });
  // solid bits that belong to no lens piece and no anchor (loose fragments)
  for (let p = 1; p <= n; p++) if (!pieces.has(p) && !anchorLab.includes(p)) problems.push('loose fragment');
  // independent balance inputs: solid area x-moment (front slab image, full thickness)
  // and the feet = solid runs on the floor pixel row
  let area = 0, ax = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (im[j * W + i]) { area++; ax += x0 + (i + 0.5) * RES; }
  const feet = []; let a0 = -1;
  for (let i = 0; i <= W; i++) {
    const on = i < W && im[floorRow * W + i];
    if (on && a0 < 0) a0 = i;
    if (!on && a0 >= 0) { feet.push([x0 + a0 * RES, x0 + i * RES]); a0 = -1; }
  }
  return { pieces: pieces.size, problems, components: n, area: area * RES * RES * D.frameHeight, ax: ax * RES * RES * D.frameHeight, feet };
}
// ---- independent balance from the pixels vs the model
export function rasterBalance(s, rs) {
  const H = D.frameHeight, pitch = P.BALANCE.pitch, n = s.layers.length;
  let m = 0, mx = 0, md = 0; const pts = [];
  rs.forEach((r, i) => {
    const dc = i * pitch + H / 2;
    m += r.area; mx += r.ax; md += r.area * dc;
    for (const [a, b] of r.feet) pts.push({ x: a, d: i * pitch }, { x: b, d: i * pitch }, { x: a, d: i * pitch + H }, { x: b, d: i * pitch + H });
  });
  const rodLen = (n - 1) * pitch + H, rodV = (D.anchorHole - 0.2) ** 2 * rodLen;
  for (const a of s.anchors) { m += rodV; mx += rodV * a.x; md += rodV * rodLen / 2; }
  const c = { x: mx / m, d: md / m };
  // convex hull (gift wrap) + signed distance
  const p = [...pts].sort((a, b) => a.x - b.x || a.d - b.d), cr = (o, a, b) => (a.x - o.x) * (b.d - o.d) - (a.d - o.d) * (b.x - o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1));
  if (h.length < 3) return -Infinity;
  let mg = Infinity;
  for (let k = 0; k < h.length; k++) { const a = h[k], b = h[(k + 1) % h.length], L = Math.hypot(b.x - a.x, b.d - a.d); mg = Math.min(mg, ((b.x - a.x) * (c.d - a.d) - (b.d - a.d) * (c.x - a.x)) / L); }
  return mg;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
function main() {

const e = createCyclesEngine();
const N = +process.argv[2] || 300;
// --styles: rotate through every depth plan x color plan x overlap target x leg mode x anchor mode
const STYLED = process.argv.includes('--styles');
const combos = [];
for (const depth of Object.keys(S.DEPTH_PLANS)) for (const color of Object.keys(S.COLOR_PLANS)) for (const overlap of Object.keys(S.OVERLAP_TARGETS)) for (const legs of Object.keys(S.LEG_MODES)) for (const anchors of Object.keys(S.ANCHOR_MODES)) combos.push({ depth, color, overlap, legs, anchors });
let layers = 0, bad = 0, mismatch = 0, nearTouch = 0, sculptures3 = 0, tipping = 0, balMismatch = 0, worstDiff = 0; const probs = {}; const badSeeds = [];
// --layout=bloom (or echo, window): every styled piece uses that layout, over all four sizes
const LAYOUT = (process.argv.find(a => a.startsWith('--layout=')) || '').slice(9);
let lone = 0;                                          // pieces with two or more layers on a lone U
const FIRM = process.argv.includes('--firm');    // as new pieces are made: rule 33, no two layers on a lone U
const CAP = process.argv.includes('--cap');      // every styled piece with the 18-lens cap
const OLD_LAYOUTS = Object.keys(S.LAYOUTS).filter(l => !S.LAYOUTS[l].whole);      // Bloom, Echo and Window are tested with --layout=bloom|echo|window
const SIZES = [['square', 1], ['desktop', 0.7], ['tall', 0.8], ['wide', 0.6]];
const ZONES = Object.keys(S.ZONE_MODES);
// keep-out zone, tested independently of zoneHits(): points around every lens and
// anchor edge (plus the gap) must all lie outside the zone's shape
const inShape = (z, x, y) => z.kind === 'rect' ? (x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1)
  : z.kind === 'half' ? (z.nx * x + z.ny * y >= z.c) : ((x - z.cx) ** 2 + (y - z.cy) ** 2 <= z.r * z.r);
const circleInZone = (z, c) => { for (let i = 0; i < 180; i++) { const a = i / 180 * 2 * Math.PI; for (const f of [0, 0.5, 1]) if (inShape(z, c.x + Math.cos(a) * c.radius * f, c.y + Math.sin(a) * c.radius * f)) return true; } return false; };
let zoned = 0, zoneBad = 0, zoneLost = 0, fallbacks = 0;
const t0 = Date.now();
// --from=K starts at piece K, so a long run can be split over several processes
const FROM = +((process.argv.find(a => a.startsWith('--from=')) || '').slice(7)) || 1;
for (let k = FROM; k < FROM + N; k++) {
  const seed = k * 104729 + 17;
  // the viewer's path: generateStyled (default style = plain generation + tip rejection)
  const s = S.generateStyled(e, { seed, accept: P.checkLayer, ...(LAYOUT ? { workspace: SIZES[k % 4][0], lensScale: SIZES[k % 4][1] } : STYLED && k % 4 === 0 ? { workspace: 'desktop' } : {}) }, STYLED ? { ...combos[k % combos.length], spread: Object.keys(S.SPREAD_MODES)[Math.floor(k / 3) % 3], layout: LAYOUT || OLD_LAYOUTS[Math.floor(k / 9) % OLD_LAYOUTS.length], suspend: Object.keys(S.SUSPEND_MODES)[Math.floor(k / 2) % 3], zone: ZONES[Math.floor(k / 5) % ZONES.length], statement: ['none', 'one', 'each'][Math.floor(k / 7) % 3], layers: LAYOUT ? 'same' : ['same', 'mixed', 'wild'][Math.floor(k / 11) % 3], wind: ['none', 'breeze', 'gale'][Math.floor(k / 13) % 3], glitch: LAYOUT ? 'off' : ['off', 'off', 'nudge', 'weird', 'unhinged'][Math.floor(k / 17) % 5], ...(FIRM ? { joins: 'firm' } : {}), count: CAP ? 'capped' : ['full', 'medium', 'sparse'][Math.floor(k / 4) % 3] } : { depth: 'random', color: 'palette', overlap: 'any', legs: 'classic' });
  if (FIRM && !joinsOk(s)) lone++;
  const chk = P.checkSculpture(s);
  const wantZone = ((s.styleFallback || s.glitchStyle || s.style) || {}).zone; if (s.styleFallback) fallbacks++;
  if (wantZone && wantZone !== 'none') {
    if (!s.zone) zoneLost++;
    else { zoned++; const n = [...s.anchors, ...s.layers.flatMap(l => l.rings)].filter(c => circleInZone(s.zone, c)).length; if (n) { zoneBad++; if (badSeeds.length < 8) badSeeds.push(`${seed}: ${n} in the keep-out zone`); } }
  }
  const rs = [];
  s.layers.forEach((L, i) => {
    layers++;
    const r = rasterCheck(s, i); rs.push(r);
    if (r.problems.length) { bad++; r.problems.forEach(p => probs[p] = (probs[p] || 0) + 1); if (badSeeds.length < 8) badSeeds.push(`${seed} L${i + 1}: ${[...new Set(r.problems)].join(', ')}`); }
    // the checker seeing MORE parts than the pixels is the safe side (e.g. two frames
    // 0.03 mm apart: separate solids in OpenSCAD, joined at 0.1 mm pixel size);
    // the checker seeing FEWER parts would be optimistic, and fails the run
    if (r.pieces > chk.layers[i].pieces) { mismatch++; if (badSeeds.length < 8) badSeeds.push(`${seed} L${i + 1}: pieces raster ${r.pieces} vs check ${chk.layers[i].pieces}`); }
    else if (r.pieces < chk.layers[i].pieces) nearTouch++;
  });
  if (s.layers.length >= 3) {
    sculptures3++;
    const rm = rasterBalance(s, rs), mm = chk.balance.margin;
    if (rm < 0) { tipping++; if (badSeeds.length < 8) badSeeds.push(`${seed}: tips over by the pixel balance (${rm.toFixed(1)} mm)`); }
    worstDiff = Math.max(worstDiff, Math.abs(rm - mm));
    if (mm > rm + 1.0) { balMismatch++; if (badSeeds.length < 8) badSeeds.push(`${seed}: model claims more margin than the pixels: ${mm.toFixed(1)} vs ${rm.toFixed(1)} mm`); }
  }
}
console.log(`${N} sculptures / ${layers} layers in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
console.log(`layers failing the pixel test: ${bad}; checker more optimistic than the pixels: ${mismatch} (stricter, near-touching frames: ${nearTouch})`);
console.log(`balance (${sculptures3} sculptures): tipping by the pixel balance ${tipping}; model more optimistic than pixels: ${balMismatch} (worst ${worstDiff.toFixed(2)} mm)`);
if (STYLED) console.log(`keep-out zones: ${zoned} sculptures with a zone, ${zoneBad} with a lens or anchor in it, ${zoneLost} lost their zone; ${fallbacks} fell back to a plainer style`);
console.log('problems:', probs); badSeeds.forEach(x => console.log('  ', x));
  if (FIRM) console.log('pieces with two or more layers on a lone U:', lone);
}
