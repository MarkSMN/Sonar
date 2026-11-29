#!/usr/bin/env node
// Independent physical test for Cycles 3D - run: node tools/verify_physical.mjs [count]
// Rasterizes each layer's printed front slab at 0.1 mm (SCAD solids minus lens
// openings and rod holes), flood-fills the solid pieces, and requires: every piece
// stands on the ground and holds an anchor, every anchor is attached to a lens
// piece, no loose fragments, and the piece count equals checkLayer()'s.
import * as P from '../js/cycles-parts.js';
const D = P.DIMS, RES = 0.1;
export function rasterCheck(s, li) {
  const L = s.layers[li], G = s.groundY, g = P.layerGeometry(L, G);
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
    if (!grounded[p]) problems.push('piece not on the ground');
    if (!anchorLab.includes(p)) problems.push('piece holds no anchor');
  });
  shortFeet.forEach(d => problems.push(`foot ${d} mm above the floor`));
  anchorLab.forEach((l, k) => { if (!frameLab.includes(l)) problems.push(`anchor ${k + 1} attached to no lens`); });
  // solid bits that belong to no lens piece and no anchor (loose fragments)
  for (let p = 1; p <= n; p++) if (!pieces.has(p) && !anchorLab.includes(p)) problems.push('loose fragment');
  return { pieces: pieces.size, problems, components: n };
}
import { createCyclesEngine } from '../js/cycles-engine.js';
import * as S from '../js/cycles-styles.js';
const e = createCyclesEngine();
const N = +process.argv[2] || 300;
// --styles: rotate through every depth plan x color plan x overlap target
const STYLED = process.argv.includes('--styles');
const combos = [];
for (const depth of Object.keys(S.DEPTH_PLANS)) for (const color of Object.keys(S.COLOR_PLANS)) for (const overlap of Object.keys(S.OVERLAP_TARGETS)) combos.push({ depth, color, overlap });
let layers = 0, bad = 0, mismatch = 0; const probs = {}; const badSeeds = [];
const t0 = Date.now();
for (let k = 1; k <= N; k++) {
  const seed = k * 104729 + 17;
  const s = STYLED
    ? S.generateStyled(e, { seed, accept: P.checkLayer }, combos[k % combos.length])
    : e.generateSculpture({ seed, accept: P.checkLayer });
  const chk = P.checkSculpture(s);
  s.layers.forEach((L, i) => {
    layers++;
    const r = rasterCheck(s, i);
    if (r.problems.length) { bad++; r.problems.forEach(p => probs[p] = (probs[p] || 0) + 1); if (badSeeds.length < 8) badSeeds.push(`${seed} L${i + 1}: ${[...new Set(r.problems)].join(', ')}`); }
    if (r.pieces !== chk.layers[i].pieces) { mismatch++; if (badSeeds.length < 8) badSeeds.push(`${seed} L${i + 1}: pieces raster ${r.pieces} vs check ${chk.layers[i].pieces}`); }
  });
}
console.log(`${N} sculptures / ${layers} layers in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
console.log(`layers failing the pixel test: ${bad}; piece-count mismatches vs structure check: ${mismatch}`);
console.log('problems:', probs); badSeeds.forEach(x => console.log('  ', x));
