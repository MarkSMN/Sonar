# CLAUDE.md - Project Guide for SONAR

## Project Overview

SONAR is a generative 3D sculpture system that creates unique compositions with colored acrylic rings, curved connections, and anchor-based structural elements. Based on the "Cycles" algorithm by OWMO Studio, extended with interactive editing, multiple compositional strategies, and support for different workspace sizes (desktop 160mm, wall 250mm, tower variants).

**Live:** https://sonar-ten.vercel.app

## Tech Stack

- **Vanilla JavaScript** (ES6 modules, no build step)
- **Three.js** for 3D WebGL rendering, STL export
- **Canvas 2D API** for composition preview
- **Vercel** for deployment (static, no backend)
- Newton-Raphson iteration for tangent circle solving
- Seeded RNG for reproducible compositions

## Key Files

| File | Purpose |
|------|---------|
| `tangent-solver-wall.html` | **Current default** - Wall sculpture (250mm) |
| `tangent-solver-experimental.html` | Desktop version with strategies (160mm) |
| `tangent-solver-tower.html` | Tower/vertical variant |
| `tangent-solver.html` | Original production version |
| `scadx.html` | OpenSCAD export interface |
| `three-exporter.html` | Three.js model exporter |
| `js files/original.js` | Production OWMO code (minified) |
| `js files/main.js` | Readable reference implementation |
| `js files/vercel.json` | Deployment routing config |

## Running Locally

```bash
python3 -m http.server 8080
# Then open http://localhost:8080
```

No npm, no build tools. All dependencies loaded as ES6 module imports in HTML files.

## URL Parameters

- `?fast=true` - Low-res rendering (32 segments vs 96)
- `?rotate=true` - Auto-rotate 3D view
- `?export=true` - Auto-export mode
- `?seed=N` - Set random seed
- `?anchors=N`, `?baseRadius=N`, `?jitter=N`, `?variation=N` - Parametric anchor control

## Code Conventions

### Two Code Styles in This Project

1. **Production code** (`original.js`) uses minified/obfuscated names:
   - `we` = 3.175mm (frame height), `ii` = 2.4mm (frame thickness), `re` = 1.6mm (channel depth)
   - `no` = 2.8mm (connector hole), `uo` = 19mm (min radius), `Ga` = 150mm (max radius)
   - `Te` = bounding box, `Qn` = radial segments, `Pv` = palette function

2. **Reference implementation** (`main.js`) uses descriptive names:
   - `generateAnchorPoints()`, `generateLayerCircles()`, `findTangentCircle()`

### Key Patterns

- **Seeded random generation** (xorshift algorithm) for reproducible results
- **Three-point anchor system**: 3 layers share same anchor points at 120deg intervals
- **Iterative circle placement**: 200 attempts per circle, 8-15 circles per layer, -5mm overlap buffer
- **Strategy pattern**: 10 compositional strategies as objects with `name`, `radiusMode`, `minLenses`, `maxLenses`
- **Two-phase generation**: anchors + lenses first, then support structures (legs, arches)
- **70/30 split**: straight legs vs curved paths

### Physical Constants (mm)

- Leg thickness: 1.2mm | Lens/frame thickness: 2.4mm
- Anchor diameter: 6.36mm | Anchor hole: 2.8mm square
- Layer spacing: 38.1mm (3 layers)
- Min circle radius: 19mm | Max circle radius: 150mm
- Desktop workspace: 160mm x 160mm | Wall workspace: 250mm x 250mm

## Architecture Notes

- All HTML files are self-contained (inline JS, no separate CSS files)
- Main application files are large single-file HTML (1000-3200 lines each)
- No test framework; test data exists as JSON composition files
- Export formats: STL, JSON, PNG, SVG, SCAD

## Git Tags

- `stable-1mm-plexi-checkpoint` - **Current stable** — cycles-250mm homebase + 1mm plexi variant confirmed working (2026-04-28)
- `stable-production-v1` - Previous stable version
- `v1.0-original-working` - Initial working version
- `v1.1-light-blue-experiment` - Palette experiment

## Active Production Files (Bookmarks)

| File | Status |
|------|--------|
| `cycles-250mm.html` | **HOMEBASE** — Wall sculpture, 4 workspace sizes, full SCAD export |
| `cycles-1mm-plexi.html` | 1mm iridescent plexi variant — `lens_frame_height = 4.175mm`, test-printed and confirmed |
| `cycles-3d.html` | **3D visualizer** — 3 layers on shared anchors, three.js render, auto-randomize, layer locking, favorites; exports JSON / one SCAD for all layers / render.sh / lens SVGs / per-layer homebase JSON |

### Cycles 3D architecture

- `js/cycles-engine.js` is **generated** from `cycles-250mm.html` by `python3 tools/build_engine.py` (copies the generator code by marker comments, wraps it in `createCyclesEngine()`, swaps `Date.now()` seeds for a seeded stream). Re-run the script after changing the homebase generator; never edit the engine by hand.
- `js/cycles-parts.js` is the single source of physical geometry (legs/arcs/bridges match homebase `exportSCAD()` exactly) and writes SCAD, SVG and JSON. The viewer and the SCAD export both use it.
- STLs come from OpenSCAD, not the browser: the bundle's `render.sh` runs the CLI per layer (`-D LAYER=n -D PART="structure"|"washers"|"lenses"`). About 1 minute per layer with OpenSCAD 2021.01.
- **Structure follows `CYCLES_RULES.md`.** The engine re-legs, then re-solves, any layer that fails `checkLayer()` in `cycles-parts.js` (floating anchor or lens, piece without legs, frame on the ground, leg end in the air). No repairs or added parts - only the homebase's straight legs, curved legs and bridges. Curved legs that don't fit fall back to straight; Vogel Spiral / Force Physics lenses are nudged into tangency first.
- **Styles** (`js/cycles-styles.js`, viewer "Style" section, saved in the URL hash and sculpture JSON): depth plans give each layer a role (Field + accents, Window, Telescope; layer 1 = front) via the engine's `layerOpts` (strategy pool, lens scale, lens-count range); color plans give each layer its own acrylic colors (Print plates Y/M/C, Greens from overlaps, Warm over cool, Tonal blues/pinks) so mixes only appear where layers overlap. `frontStats()` measures the straight-on front view; with an overlap target, `generateStyled()` picks the closest of 8 deterministic candidates and also rejects candidates whose biggest lenses don't grow front to back. The homebase ignores `MAX_LENS_COUNT`; lens count comes from each strategy's minLenses/maxLenses, which `lensCount` overrides per layer.
- **Legs / balance** (`js/cycles-structure.js`, rule 15): `P.sculptureBalance()` = center of gravity vs the footprint of all feet (tip margin in mm); Lean / Minimal prune legs in a seeded order under the layer-aware support rule (`checkLayer(..., {support})`). All generation goes through `S.generateStyled`, which also rejects tipping sculptures.
- **Poles** (`js/cycles-poles.js`, rule 16): pole layers hang lenses on anchors via their own leg line; legs for those lenses come from `engine.legsForLayer()` (homebase leg logic on given lenses). `applyAnchorMode()` runs inside `generateStyled` per candidate. Spread anchors come from `S.spreadAnchors()`; `rescueFailedLayers()` rebuilds any layer the homebase strategy failed as a pole layer.
- **Layouts** (`js/cycles-layouts.js`): our own lens placement (Drift / Constellation / Orbit / Simple / Hub / Mix) with a small Builder (tangent-to-anchor, tangent-to-lens, pole, kept-empty voids); legs via `legUp()` from cycles-poles.js. A layout replaces the Anchors setting.
- **Parts rule** (rule 17): every part holds 2+ anchors (`P.PART_RULES`, used by `checkSculpture`, pruning and the pixel test). `connectParts()` in cycles-structure.js adds bridges after lens placement; generation (the homebase accept loop) stays on the looser per-layer rule.
- **Suspended / sheet / breed**: `js/cycles-suspend.js` (rule 19) runs after connectParts inside generateStyled; the contact sheet (G) and Breed live in cycles-3d.html, children come from `js/cycles-breed.js` (always re-checked with checkSculpture).
- After changing generation or geometry, run `node tools/verify_physical.mjs 300` (and `node tools/verify_physical.mjs 288 --styles` for every style combination) (independent pixel-level connectivity test; must report 0 failures and 0 mismatches).
- Floor = bottom of the U's (`P.floorY(groundY)` = ground + 0.6 mm); straight legs end exactly on it (rule 13). Never add the homebase's +0.1 mm overshoot to ground legs.
- Layer gap 33.34 mm = (3in rod - 3 x 3.175 mm anchors) / 2; rods pass fully through, so no capped front holes. Lens = 0.2 mm film under a 1.5875 mm retaining ring. SCAD uses the homebase's y-down coordinates.

## Shelved / Experimental Files

| File | Notes |
|------|-------|
| `cycles-rounder.html` | Rounded-rectangle lens experiment — shelved, incomplete, do not use for production |
| `cycles-spine.html` | Identical to cycles-250mm.html — legacy name, ignore |

## Tilted Lens Experiment (Next Session)

**Concept:** Install iridescent plexi lenses at slight angles (5–15°) so color shifts with viewing angle as you move past the sculpture.

**Key design decision — use angled washers, NOT angled frames:**
- Approach A (tilt baked into SCAD frame) was rejected: requires support material inside small cylinder, leaves ugly underside on FDM print
- **Chosen approach:** Frame stays identical. A modified washer with non-parallel faces (one face flat, other face angled 5°/8°/12°) presses the lens to tilt against the flat back plate
- Channel radius needs ~1–1.5mm extra clearance so lens can physically pivot inside the frame
- Tilt direction is set by rotating the washer before pressing in — no lens modification needed
- Angled washer prints flat on FDM bed, zero supports

**To implement:**
1. Write SCAD module for angled washer variants (5°, 8°, 12°)
2. Write modified lens frame with 1.5mm extra channel clearance
3. Print test set, compare color shift angles in real light
4. If promising, add `tilt_angle` parameter to main SCAD export

**Work in a new file** — do not modify `cycles-250mm.html` or `cycles-1mm-plexi.html`.

## Documentation

- `js files/CODE_REFERENCE.md` - Comprehensive technical reference (variable mappings, algorithms, constants)
- `js files/ANCHOR_EXPERIMENTS.md` - Parametric anchor URL parameters and presets
- `EXPERIMENTAL_NOTES.md` - Compositional strategies documentation
- `WALL_SCULPTURE_NOTES.md` - Wall sculpture specs and workflow
