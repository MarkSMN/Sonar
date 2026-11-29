# Cycles 3D: roadmap

Ideas Mark wants to implement, in rough order. Every item keeps the physical rules
(CYCLES_RULES.md) and goes through tools/verify_physical.mjs before it ships.

## Done
- Style plans: depth roles (Field + accents, Window, Telescope) and color plans (Print plates, Greens, ...).
- Studio look modeled on the backlit photo setup; plexi floor reflection.
- Phase 1, legs: balance model, Classic / Lean / Minimal pruning, footprint map (rule 15).
- Anchors on poles: hanging lenses whose own leg drops through an anchor; Anchors menu Classic / Mixed / Poles (rule 16). Still to do: placing an anchor onto an existing leg of a classic layer.
- Spread anchors: Spread menu Classic / Wide (120 mm+) / Far (170 mm+). Layers a homebase strategy can't solve with anchors that far apart (Micro Cluster (OG), small Telescope layers) are rebuilt as pole layers.
- New lens layouts: Layout menu Drift / Constellation / Orbit / Mix (js/cycles-layouts.js). Each layer is a variation (its own anchor, direction or center), so the layers fan apart instead of stacking (layer centers 36 -> 60-75 mm apart).
- Parts rule + connecting bridges: every part holds 2+ anchors; bridges join clusters (often crossing a third frame) so each layer prints as one piece (rule 17).
- Shuffle: every new sculpture picks random Style settings (checkbox; workspace and Look untouched).
- Simple layout: the early desktop pieces - 2-3 large lenses per layer (6-9 in all), no small filler; scales with the workspace (Desktop 18-53 mm radius, 250 x 250 up to 90 mm). Generation never ships a rule-breaking sculpture (32 tries, then the plain version).
- Hub layout: anchors placed on one circle so a single large lens touches all three (center = circumcenter); one layer is the hub, the others Simple. On Minimal the hub layer can hang on the rods with no legs.
- Recolor (P) and one palette per sculpture (rule 18).
- Suspended lenses: on a leg (through or along its wall), cradled in a U, or on a single bridge; Suspended menu None / Some / Many (rule 19).
- Contact sheet (G): 12 rendered sculptures at once; click to open, star to save.
- Breed: two favorites (or one + the current piece) -> a sheet of 12 offspring: Style genes from either parent (12% mutation), one parent's anchors, often one of its frames, one parent's palette (js/cycles-breed.js).

## Next

### Anchors on poles (first version done, rule 16): a leg runs through the anchor
Seen in Mark's 2D edits (2026-11-29): an anchor attached only because a leg runs through it.
- **Hanging lens:** a lens placed above an anchor so that its own leg drops through the anchor
  to the floor. The lens touches nothing else; that one leg holds the lens and attaches the anchor.
  Leg lines are fixed by the frame (single = center, left/right/double = r - 0.6 from center), so
  the lens center goes at x = anchor.x (single) or anchor.x +/- (r - 0.6) (side leg).
- **Anchor on an existing leg:** choose, or move, the anchor so it lands on a leg's line.
- In 3D, each layer has to attach every anchor. Per layer, an anchor can be attached by tangency
  (as now) or by a pole. Three layers could hang three different lenses on the same anchor at
  different heights: one vertical line through the depth.
- This also fixes the "super cluster": a layer no longer has to ring every anchor with lenses.

### More layouts
Ideas not built yet: Echo (the same shape repeated through the three layers), Rain (lenses hanging at different heights from a high bridge), Window (a ring of lenses around an empty center).

### Breeding, next steps
Ideas: breed a whole sheet from the current child (generations), a mutation slider, lock the genes you like.

### Density control
Candidate picker that scores crowding around the anchors: Airy / Balanced / Dense.

### Editing after generation (the perk of the 2D)
- Quick: send a layer to cycles-250mm.html (already exported per layer), edit it there, and load it
  back into its slot in the 3D sculpture.
- Later: edit in the 3D view itself (drag a lens in the front view, add or remove legs), with the
  rules and balance re-checked live.

### Strength limits (learned from prints)
Not modeled yet: sag over long reaches, the largest lens on one leg. Add each limit when a print
shows it.
