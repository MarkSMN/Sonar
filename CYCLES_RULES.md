# Cycles - How the 2D Builder Solves (rulebook)

Source: `cycles-250mm.html` (the homebase, live at sonar-ten.vercel.app). Line numbers refer to that file.
Purpose: the reference the 3D visualizer must follow. Anything the 3D build does that isn't described here is a deviation.

Coordinates: mm, origin at the workspace center, **y points down**, ground line at `y = +height/2` (125 mm on the 250 workspace).

---

## 1. Parts vocabulary

| Part | Geometry | Notes |
|---|---|---|
| **Lens frame** | ring, outer radius `r`; outer wall `r-1.2 .. r` full depth; ledge `r-2.4 .. r-1.2` below the channel | frame depth 3.175, channel depth 1.5875 |
| **Lens** | disc radius `r-1.2` sitting on the ledge | colored acrylic |
| **Anchor** | disc Ø6.36 with a 2.8 mm square hole | same 3 positions in every layer; a square rod runs through all layers |
| **Straight leg** | 1.2 mm bar, straight down to the ground | |
| **Curved leg (U)** | two straight drops joined by a half-circle whose bottom sits on the ground | |
| **Bridge** | U connecting two different lenses, bottom on the ground | |

There are **no horizontal arms**. Every leg element is vertical or a U that bottoms out on the ground line.

## 2. Anchors (`generate()`, l.1334)

- 3 anchors per composition, chosen from 6 constellations: classic triangle, tight cluster, wide triangle, linear, asymmetric (two close + one far), right triangle. All are clamped inside the workspace.
- Anchors are created **once** and shared by every layer (re-rolling lenses with N keeps the anchors).

## 3. Lens placement: the core rule

**Every lens is solved tangent to an anchor AND tangent to a second body** (another lens or another anchor).
`solveTangentCircle(anchor, target, radius)` (l.3718) is the two-circle Apollonius solve: the new center sits at distance `anchor.r + r` from the anchor and `target.r + r` from the target, on a randomly chosen side. The first lens, when nothing else exists yet, is placed tangent to an anchor at a random angle.

So in a tangent-solved layer every lens **touches an anchor directly**, and the layer is held by the anchors.

Strategy-by-strategy (measured over 60 layers each; "anchor" = touches an anchor):

| Strategy | How it places | Touches an anchor | Touches nothing |
|---|---|---|---|
| Dense Packing, Top-Heavy, Bottom-Heavy, Ring Formation, Triangulated Core, Void Triangle | `step()`: anchor + target tangent, weighted radius 10-100 mm | 100% | 0% |
| Sparse Giant | anchor + target tangent, 50-90 mm | 100% | 0% |
| Minimalist | anchor + target tangent, largest radius that fits (100 -> 30 mm) | 100% | 0% |
| Micro Cluster (OG) | anchor + target tangent, 10-25 mm, stops after 2 misses | 100% | 0% |
| Twins | anchor + target tangent, 2-3 repeated sizes | 100% | 0% |
| Wave Flow | anchor + target tangent, wave-modulated 15-40 mm | 100% | 0% |
| Apollonian | one lens at the anchor centroid (approximate, not truly tangent), then `step()` | 100%* | 0% |
| Halo | giant lens: 50% tangent to an anchor, 50% near the center; swarm: anchor + target tangent 8-18 mm | 97% | 0% |
| Micro Cluster | tangent to ONE random body (lens or anchor), 10-25 mm | 30% | 0% (chains back to an anchor) |
| **Vogel Spiral** | golden-angle positions, **no tangency** | **0%** | **88%** |
| **Force Physics** | repulsion simulation, **no tangency** | **0%** | **92%** |

\* measured 100% because the follow-on `step()` lenses dominate; the centroid lens itself may not touch.

**Vogel Spiral and Force Physics break the system**: their lenses are placed by pattern/simulation and rarely touch anything. They are the source of nearly all floating lenses.

## 4. Validity (`isValid`, l.3780)

- Inside the workspace: `|x| + r <= width/2`, `|y| + r <= height/2`.
- Lens vs lens: may not overlap by more than **1 mm** (`dist >= r1 + r2 - 1`). Tangent lenses touch.
- Lens vs anchor: may not overlap, except **tangency within 2 mm**. An anchor can never sit inside a lens.
- Strategy constraints: Top-Heavy `y <= 0`; Bottom-Heavy `y >= 0`; Ring Formation center >= 50 mm from origin; Triangulated Core inside the anchor triangle; Void Triangle outside it.

## 5. Legs (assigned after the lenses, `regenerateLegs()` l.881)

Leg strategies set how many lenses get legs (`legDensity`), which types are allowed, and how many bridges:

| Leg strategy | Density | Types | Bridges |
|---|---|---|---|
| Minimal Support | 35% | single, none, curved_lc, curved_cr | 1-3 |
| Heavy Foundation | 100% | mostly double, some single | 0 |
| Bridge Network | 20% | single, none | 2-4 |
| Organic Flow | 60% | curved_lc, curved_cr, curved_lr, none | 0-2 |
| Geometric Clean | 70% | single, double, left_only, right_only | 0 |
| Asymmetric | 80% | left_only, right_only, none | 0-2 |
| Balanced | 65% | all types | 1-4 |

Note: the type itself is drawn by `assignLegType()` (l.641) from one fixed distribution - single 25%, double 20%, left 10%, right 10%, curved_lc 7%, curved_cr 7%, curved_lr 6%, curved_adjacent 10%, none 5%. The strategy's `legTypes` list is not actually used by that function; strategies differ by density and bridge count.

Limits: **max 8 legs per layer** (`MAX_LEG_COUNT`; double/curved/bridge count as 2). At least 1 leg; if fewer than 3 lenses have a leg or bridge, single legs are added until 3 do. A lens with a bridge gets no other legs.
About half of all lenses have no leg at all - they are held by tangency to an anchor/neighbor.

### Where legs attach - always on the frame (draw, l.3930)

`legOffset = 0.6`: the 1.2 mm leg is centered 0.6 mm inside the outer edge, so it lines up exactly with the frame's 1.2 mm outer wall. Legs never stop short of the frame and never stick out past it.

| Type | Drops from | To |
|---|---|---|
| single | bottom center `(x, y + r - 0.6)` | ground |
| double | left side `(x - (r-0.6), y)` and right side `(x + (r-0.6), y)` | ground |
| left_only / right_only | one side at the lens's horizontal center line | ground |
| curved_lc | left side + bottom center | U between them, bottom on the ground |
| curved_cr | bottom center + right side | U, bottom on the ground |
| curved_lr | left side + right side | wide U, bottom on the ground |
| curved_adjacent | two drops 3 mm apart at the tangent point between two touching lenses | tiny U on the ground |

A U is only drawn if its arc center is below the lens (`arcCenterY > y + r`); otherwise **nothing is drawn** for that lens, even though its legType says curved (this happens to a few large/low lenses).

### Bridges (l.4296)

A bridge joins attachment points `L`, `C` or `R` of two lenses (left side, bottom center, right side), each point not already used by a leg. Two drops go down to a U whose radius is half the horizontal distance between them and whose bottom sits on the ground. Not drawn if the U's center would be above either lens's bottom.

## 6. What holds a layer together

- Lenses fuse where they are tangent (1 mm overlap allowed); frames print with +0.1 mm overlap for the boolean union.
- Each tangent-solved lens touches an anchor, so each lens hangs on a rod.
- Legs and Us carry the weight to the ground; a leg that passes over an anchor or another frame fuses to it.
- A layer can be up to 3 separate pieces (one per anchor cluster) - each still hangs on its rod.
- Anchor discs are printed in **every** layer, whether or not a lens in that layer touches them (on average 1.9-3.0 of the 3 anchors are touched per layer).

## 7. Decided rules (from Mark, 2026-11-28)

1. **Each layer stands only on its own legs and bridges.** Every piece of a layer needs at least one straight leg, curved leg or bridge that reaches the ground. The anchor rods tie layers together; they don't hold a layer up.
2. **Lens frames never touch the ground.** (Measured: 2 of 13,964 generated lenses touched it; 257 came within 5 mm.)
3. **A curved leg that can't be drawn (lens too close to the ground) falls back to a straight leg** (single, double, left or right) instead of disappearing. Measured: this is why 14-22% of Sparse Giant, Minimalist and Micro Cluster layers end up with no leg on the ground.
4. **Vogel Spiral / Force Physics** only worked when Mark added a lot of legs and nudged lenses slightly into tangency by hand. Automating that means: shift each lens the small distance to tangency with its nearest lens/anchor, then give every resulting piece legs.
5. **Allowed structure is only:** straight legs, curved (U) legs, bridges. No horizontal arms, no added struts. Legs start on the frame's outer wall (`legOffset 0.6`) and end on the ground or in a U - never short, never past.

6. **Reject any layer with a floating anchor or a floating lens** (re-roll it). Attached means: tangent to a frame, OR a leg/U/bridge runs through it. A lens held only because another lens's leg runs through its frame is valid - and a favorite look. (In print the lens opening cuts that leg, but the frame bridges the two halves.)
7. **Vogel Spiral / Force Physics: automate the hand fix** - nudge lenses into tangency, then add legs.
8. **Curved leg that won't fit -> straight leg** (confirmed).
9. **Layers are held together by 3" (76.2 mm) 3D-printed square stock** through the square anchor holes, passing fully through all three anchors (3.175 mm thick each).
   **Gap between layers = (76.2 - 3 x 3.175) / 2 = 33.34 mm** open space; layer pitch (front face to front face) = **36.51 mm**. This replaces the 38.1 mm from the original code.
   Because the rod goes all the way through, the front layer's anchor holes are **not** capped (the homebase export's `FRONT_FACE` defaults to false too).
10. **The lens is 0.2 mm thin** and rests in the back cut-out of its frame: the cut-out is half the frame thickness (1.5875 mm), and the retaining ring (washer) is printed 1.5875 mm thick on top of the lens. Lens + ring stand 0.2 mm proud of the back face - invisible from the front and irrelevant to the build.

Measured pass rate of rule 6 on today's generator (before fixes 7-8): Dense Packing 99%, Apollonian 88%, Ring 86%, Halo/Void 84%, Micro Cluster 65%, Twins/Wave 62%, Sparse Giant 56%, Minimalist/Top-Heavy 47%, OG 40%, Triangulated 36%, Bottom-Heavy 35%, Vogel/Force 0%. Rejections: floating anchor 1225, empty layer 349, piece with no legs 131. At 1-3 ms per attempt, re-rolling is cheap.

11. **No fused legs.** Two legs in the same layer must be on the same line or at least 2.4 mm apart center to center; closer than that they print as one lumpy, thick bar. (Before this rule: 25% of layers had one.) The curved_adjacent pair (3 mm) is fine. Such layers are re-legged.
12. **A leg or U that crosses a lens opening is cut there**, exactly as the print is (the opening is a through-hole). The 3D view and studio render draw it cut, and the structure check treats the two halves as separate - they still count as attached through the frame they enter. (11% of U-arcs cross an opening.)

13. **One floor plane for every foot.** A U's centerline bottoms out on the ground line, so its outer edge sits half a leg width (0.6 mm) lower. The homebase stops straight legs at ground + 0.1 mm, so in any layer with a U or bridge the straight legs float 0.5 mm above the floor and the piece rocks on its U's (found on the physical prints). In the 3D build the floor is `floorY = ground + 0.6` (the U bottoms) and straight legs run exactly to it. The structure check and the pixel test both require feet on that plane (tolerance 0.01 mm / one pixel row), and the pixel test flags any 1.2 mm leg tip that ends above it. The homebase `cycles-250mm.html` SCAD and silhouette-SVG exports were fixed the same way (2026-11-28), and its U's narrower than one leg width (tiny bridges) now export as a solid half-disc instead of an OpenSCAD `rotate_extrude` error that left their drops hanging.
14. **The lens cut-out cuts everything in the back half.** The SCAD subtracts the cut-out (radius r - 1.2, back 1.5875 mm) from the whole union, so a leg, U or anchor crossing it keeps only its front half there - the lens and retaining ring sit in that space. The 3D view and studio render build legs, U's and anchors as two slabs cut exactly that way (front at the opening, back at the cut-out), following the circle in 0.1 mm strips. Checked: no vertex inside any opening or cut-out over 450 layers, and a 0.1 mm pixel comparison against the print shows only single edge pixels.

15. **Balance and just-enough legs** (Mark, 2026-11-29). The square rods lock every anchor, so the assembled layers are one rigid body. It stands if its center of gravity, seen from above, sits inside the footprint of *all* feet of *all* layers (x across the piece, 76 mm of depth front to back). Hard rules for the pruned leg modes (Lean / Minimal):
    - the front and back layers always keep at least one leg, curved leg or bridge on the floor (without feet on both outer layers the footprint has no depth and it tips);
    - the middle layer may have no feet;
    - a part with no foot of its own must hold **all 3 anchors** - one rod (or two) can't hold a part perpendicular; small bits on a single rod rock (tried and failed);
    - the center of gravity stays at least the mode's margin inside the footprint (Lean 12 mm, Minimal 4 mm).
    Pruning removes legs/bridges one at a time in a seeded random order and keeps a removal only if all of that still holds. Classic mode keeps the old per-part rule but now also rejects sculptures that tip (measured: 8 of 300 classic sculptures had their center of gravity outside their feet). Strength limits (longest reach, biggest lens on one leg) are not modeled yet: push, print, and tighten the specific limit that fails.

16. **Anchors on poles** (Mark, 2026-11-29: his hand-edit move in the 2D). An anchor may be attached only by a leg running through it. A pole layer (`js/cycles-poles.js`) hangs a lens above an anchor, positioned so that one of the lens's own leg lines (single = center, left_only / right_only = r - 0.6 from center) drops through the anchor to the floor: that leg holds the lens up and attaches the anchor. Other anchors get one tangent lens; a few lenses grow tangent to those; the homebase leg logic legs the rest. A pole on its own would be a one-anchor part, so connecting bridges join it to the rest of the layer (rule 17). Anchors menu: Classic / Mixed (one layer on poles) / Poles (every layer). With spread anchors (Wide 120 mm+, Far 170 mm+ apart), any layer a homebase strategy cannot solve is rebuilt as a pole layer (rescue); the layer card says so.

17. **Every part holds at least 2 anchors; connect with bridges first** (Mark, 2026-11-29). A separate part held by only one anchor rocks on its rod, even with its own foot (a part with no foot still needs all 3 anchors, rule 15). The look that works: a bridge from one cluster to another, often crossing a third cluster's frame, so the whole layer is one piece. After lenses are placed, `connectParts()` adds bridges between parts (preferring bridges that join the most parts, e.g. by crossing a frame) until every part holds 2+ anchors; pruning never removes a bridge that holds parts together. Measured before: 7% of classic layers and 58-76% of pole/layout layers had a one-anchor part; after: every layer in every mode is one piece.

18. **A palette belongs to the whole sculpture** (Mark, 2026-11-29). The 2D palettes were made for the three-frame piece: all three frames use the same palette and, inside each frame, the lenses mix its colors (e.g. Warm Triad: yellow, orange and red in every frame; a monochrome piece is one color throughout; Full Range: anything goes). Colors are dealt round-robin in lens order (the 2D rule: lens i gets colors[i % n], P re-deals them); the starting color shifts per frame. The 3D color plans (Print plates, Greens, Warm over cool, Tonal) are a separate idea with a color family per frame. Recolor (P) keeps the shape and mostly deals a new palette.

19. **Suspended lenses** (Mark: "a lens suspended in the air, held up by a leg or bridge, not touching another anchor or lens"). Placed last (`js/cycles-suspend.js`), clear of every lens and anchor by 2 mm, held only by structure: an existing leg crossing its opening (the leg is cut there and joins the frame top and bottom) or running exactly along its frame wall; cradled between the drops of a U (drops on its frame wall, at least 6 mm above the U's center); or floating free and joined by a bridge to one outside edge. A placement is undone if the layer then breaks any rule. Suspended menu: None / Some (~1 per layer) / Many (2-3 per layer). With Simple and Hub they keep the 28 mm (250-scale) minimum size.

20. **Keep-out zones** (Mark, 2026-11-29: "areas where there isn't a lens allowed ... an invisible boundary that pushes the compositions to be asymmetrical"). One area of the square, the same in all 3 layers, where no lens and no anchor may go, not even partly (2 mm of air). Legs, curved legs and bridges may cross it - they have to reach the floor. Shapes (`js/cycles-zones.js`): Corner (a 35-55% block in one corner), Side band (left / right / top 25-40%, bottom 20-30%), Diagonal cut (a corner cut off along a slanted line), Round void (22-34% of the width, on an edge or floating inside). Every placer respects it: the homebase strategies (through `isValid()` in the engine, and new anchors until all 3 are clear), the layouts, pole layers, rescue and suspended lenses; `checkSculpture()` fails any sculpture with a lens or anchor in it. Saved with the sculpture (links, favorites, sheets); breeding inherits a parent's zone as it was. Shuffle picks a zone about half the time. Old seeds are unchanged with the zone at None.

21. **Statement lens** (Mark, 2026-11-29: "never with a single large lens ... always small clusters"). The cluster styles cap lens size (Constellation 14-34 mm radius, pole layers 14-52), not any physical rule. Statement menu: None / One (a single big lens in the piece; the back layer when the depth plan grows toward the back) / One per layer (each at a different anchor). The big lens (55-90 mm radius at 250 mm, scaled to the workspace; shrinks to fit) is placed first - on a pole above an anchor (its own leg drops through the anchor) or touching an anchor - and the layer's layout (Drift / Constellation / Mix) or clusters (homebase layers become big lens + pole clusters) grow around it (`js/cycles-statement.js`). Keep-out zones, bridges, balance and every other rule apply; a candidate without its statement lens is rejected. Simple, Hub and Orbit already have big lenses and ignore the setting.

22. **Centipede legs** (Mark, 2026-11-29: "only straight legs ... on 75%-100% of the frames, centipede like"). A Legs setting: every leg is straight (single, double, left or right), on 75-100% of the lenses, with no curved legs and no bridges (`centipedeLayer()` in `js/cycles-structure.js`); legs that cross a lens below are cut there (rule 12). The outermost lenses of each layer (outer edge within 10 mm of the layer's extreme left or right) get no leg on their outside edge - it boxes the piece in - so their legs step in to the center or the inside edge, and the layout is only kept if it still stands. Without bridges a layer must hold together by tangency, so layouts that join separate clusters with bridges (Drift, Constellation, Orbit, Mix) often can't; then the homebase strategies are used with Centipede kept. No pruning, no suspended lenses.

### How it's verified

`node tools/verify_physical.mjs [count]` rasterizes each layer's printed front slab at 0.1 mm (SCAD solids minus lens openings and rod holes), flood-fills the solid pieces, and requires every piece to stand on the ground and hold an anchor, every anchor to be attached, no loose fragments, and the same piece count as `checkLayer()`. It shares no connectivity code with `checkLayer()`; on unrestricted generator output the two flag exactly the same layers.

### Untouched anchors - why they happen

Every lens picks **one random anchor** to be tangent to. With few lenses, an anchor can simply never be picked (or every attempt next to it is blocked). Measured unused anchors per layer: Micro Cluster (OG) 1.4, Twins 1.2, Wave Flow 0.9, Triangulated Core 0.7, most others 0.0-0.6. In that layer the disc prints but nothing touches it.

### Spacing rules as they exist in code

- **Lens to lens:** placed exactly tangent (touching). The validity check tolerates up to 1 mm of overlap; there is no gap rule.
- **Lens to anchor:** tangent (within 2 mm); never overlapping.
- **Layer to layer:** 38.1 mm (1.5") between layers on the rods. This comes from the original Cycles code (layers at z = 0, 38.1, 76.2 mm, see `js files /CODE_REFERENCE.md`), not from the 2D builder, which only makes one layer at a time.

23. **Layers / Wind / Glitch (2026-12-01, "get freakier").** None of these loosens a physical rule; every piece still passes checkLayer, the balance check and the keep-out zone.
    - *Layers: Mixed / Wild* - each layer gets its own layout (Homebase, Drift, Constellation, Orbit, Simple; never twice) and lens size. Wild uses extreme sizes (50%-145%) and gives one Homebase/Simple layer Centipede legs. With Legs: Centipede every layer is Homebase or Simple.
    - *Wind* - one direction per piece; a soft per-layer push (js/cycles-wind.js): front layer upwind, back layer downwind. Lenses far from their layer's spot are usually turned away while placing; the most-blown of 4 (Breeze) or 12 (Gale) candidates is kept. Saved with the piece like a keep-out zone.
    - *Glitch* - Nudge 1-2 / Weird 2-4 / Unhinged 4-6 extra style changes rolled from the seed (same seed, same changes). It never rolls Centipede together with a layout that needs bridges.
    - Generation runs in a worker (js/builder-worker.js); no attempt limit was added.

24. **Lens count and size defaults (2026-12-26).** *Full* is the generator as it was. *Medium* (about 12 lenses) and *Sparse* (about 8, 5-12) build the layer as usual, then take lenses out one at a time, mostly smallest first, while the layer still passes checkLayer; the lenses that stay may get new legs. Suspended lenses are limited too. Fallbacks keep the lens count. Defaults by size: Desktop is Sparse, the others Full. Lens scale follows the size: 250 = 100%, Desktop 60% (75% when Sparse), Tall and Wide 70%; Simple and Hub stay at 100% except in Wide.

25. **Bloom layout (Mark, 2026-12-27, from the composition studies, pieces 227-231).** A tight heap of very different lens sizes across the 3 layers, with one small lens - the bloom - floating off the top. `js/cycles-bloom.js` solves lenses, anchors and legs together.
    - *Bloom:* 38 mm across or less, on a free stem under 38 mm. It may stand on one leg. Mark feels confident about this; not yet proven in print. The stem runs up along the side of another lens in the same layer, and the bloom leans off it. One per piece, always the highest lens, never past the outermost lenses, and it takes the color of the lens it grows from.
    - *Legs:* no straight leg runs more than 76 mm without a frame or anchor bracing it (Mark's limit). Curved legs: 125 mm, an estimate. A touching group with a lens of 30 mm or more needs feet on both sides of its weight, set apart. **These leg limits apply to Bloom only**; the other layouts still have no limit.
    - *Heap:* fills the size it is made for (about 175 x 180 mm at 250 mm), at most 10 lenses, no piles of small overlapping lenses. The lenses grow with the piece; the bloom, its stem and the open leg length do not grow past their limits. Each seed has its own size; if nothing stands at that size, the next smaller one is tried.
    - Depth, Spread, Anchors, Legs, Suspended and Statement are left out. Needs 3 layers. Glitch never rolls Bloom, so old seeds are unchanged; the light box wall leaves it out for the same reason.
    - Check it with `node tools/verify_physical.mjs 200 --styles --layout=bloom`.

26. **Lens cap: 18 (Mark, 2026-12-27).** "The 30 lens comps are totally unusable. The colors get muddy, the form loses all reason, more busy work in assembly than anything else." Measured over 1,806 pieces at 250 mm: by 16 lenses the typical color area is less than half what it is at 8. New pieces have 18 lenses or fewer in total, suspended ones included (`capLenses()` in js/cycles-count.js): a fuller piece is thinned to its own number, 9 to 18, drawn from the seed (stopping at 18 made every full piece land on 18: "there went the variety"); mostly the smallest go first, some layers give more than others, every layer keeps at least two, and a piece that can't get down to 18 is not used. Pieces with 18 or fewer are untouched. Lens count menu: *Up to 18 lenses* is the default for Square, Tall and Wide; Desktop stays Sparse; *No limit* is the generator as it was, and links without a count open that way. Children and Neighbors follow the cap; kept and locked frames are left alone.

27. **One-color pieces are rare: under 5% (Mark, 2026-12-27).** Six of the 16 palettes are monochrome, so 37% of palette pieces came out in one color. A seed still always gives its own palette; new pieces, contact sheets, recolors, colorways, children and Neighbors mostly skip seeds that would come out in one color, and Shuffle picks a Tonal plan about 1 time in 40 (`drawColorful()`, `pickColorPlan()` in js/cycles-styles.js). Picking a Tonal plan or a monochrome palette by hand still works every time.

28. **Echo and Window layouts (Mark, 2026-12-27; js/cycles-gestures.js).** Solved as whole pieces like Bloom, with the same strength rules (76 mm straight legs, feet on both sides of a large lens). **Echo:** one figure, a large lens with one to three small ones on its rim, repeated exactly in all three layers; it slides, swings around an anchor, or grows from front to back. With a palette the three large lenses take different colors where the palette allows. **Window:** lenses ring one round opening, each layer carrying its own run of the ring. No lens, leg or anchor crosses the opening. Colors run around the ring, so overlaps mix. Neighbors stay whole: a Window keeps its opening with a new ring around it, an Echo keeps its figure and repeats it another way (`wholeNeighbor()` in js/cycles-breed.js). Children of a Window keep the opening, but a kept frame can leave a gap in the ring.

29. **Chained support (Mark, 2026-12-27; `chainedStrength()` in js/cycles-bloom.js).** "A really crucial understanding of the physical quality": a layer is one printed piece, so a lens is held by everything it touches, not only by its own legs. A lens on one leg that also touches a lens whose chain leads to an anchor is supported. Chains run through lenses and anchors. One touch point is enough at any size when it leads in a chain to an anchor (Mark: "that's a yes"). A leg to one side with the lens pushed out past it: "absolutely not". So a lens with no chain needs its center between its own legs, and two legs from 30 mm up. The 76 mm straight limit stays firm. A curved leg over 125 mm is allowed only as a helper, when the layer stands without it. The 125 mm figure is Claude's estimate. **Legs carry the chain too (Mark, same day, from the printed layer 2 of 1951461893):** an anchor on a leg braces it, and a leg that runs through another lens is printed into it, so every lens on that layer leads to an anchor. A group that reaches an anchor needs no feet of its own. One exception: an anchor further down a lens's own side leg does not excuse a lens pushed out past that leg. Mark wants the odd moments this allows kept in the system: do not tighten it, or apply it to older layouts, without asking. New layouts use this rule; Bloom, Echo and Window keep `layerStrength()`, so links already shared open unchanged.

30. **Weight check (Mark, 2026-12-27; `weightCheck()` in js/cycles-weight.js).** "Stop us from creating really interesting looking compositions, but then fail when I physically print them out." The whole piece is solved as a 3D frame of printed bars (rings, legs, U bottoms, the small necks between touching lenses, anchor discs, rods), loaded with its own weight. Limits: bends at most 1.5 mm under its own weight, moves at most 5 mm in a light bump (a sideways push of half its weight), could carry 3 times its weight before a leg buckles, and no spot over 10 MPa. **All four limits and the material (printed PLA, 0.2 mm lens film) are Claude's assumptions; calibrate them against real prints.** The math matches the textbook answers for a bending post, a buckling post and a squeezed ring. It does not cover drops, handling, layer splitting or warping. Not yet used by the builder.

31. **Minimal and Micro + minimal layouts (2026-12-27; js/cycles-minimal.js).** Solved as whole pieces like Bloom. **Minimal:** 3 to 5 lenses, either two circles (one of them printed in two layers, so its color reads deeper) or every lens the same size. **Micro + minimal:** one micro cluster (6 to 14 small lenses that touch and never overlap each other) in one layer, one big quiet lens in each of the other two, sometimes the same lens twice. Mark: "the contrast between the two feels important" and "too many small overlapping lenses will never be a choice of mine", so there is never a second cluster, and on average at least half of each small lens stands clear of the big ones. The cluster always grows as one connected group. Both layouts must pass rule 29 and rule 30 before a piece is shown. Relatives keep the family, the lens size and the cluster's layer. Glitch never rolls them, so old seeds are unchanged. Check with `node tools/verify_physical.mjs 200 --styles --cap --layout=minimal` (or micro).

32. **Rendered contact sheet (Mark, 2026-12-27; `startSheet()` in js/cycles-render.js).** 1080 x 1920 px, 4 across and 8 down, each 270 x 240 px, no gaps. In the High-quality render panel; saved only with Save PNG.

## 8. Open questions for the 3D build

1. An anchor disc that no lens in that layer touches prints as a loose disc on the rod. Is that acceptable (a spacer), or must every layer touch every anchor?
2. Vogel Spiral and Force Physics: exclude from 3D, or snap their lenses to the tangent rule?
3. Lenses whose curved leg can't be drawn silently lose their leg. Re-roll the leg, or leave as is (still held by tangency)?
4. In 3 layers, must each layer reach the ground with its own legs (every layer stands), or can a layer hang only from the rods?

33. **No two layers on a lone U (Mark, 2026-12-27; `firmUp()` in js/cycles-joins.js).** From the first full print (Orbit 1951461893): layers 1 and 2 each had one giant U as the only link between the side with two anchors and the side with one, and the piece wobbled. "It's like a giant U shape and there's not enough to support." Layer 3, whose big lens touches the lone anchor, was the strongest. A layer whose two parts are joined only by a U wider than 40 mm (Claude's estimate; the two that failed were 70 and 93 mm) needs a second connection, to an anchor or to another lens. One such layer in a piece is allowed, two are not. The repair adds a U or a straight leg and never moves a lens: of the 4 shortest connections per layer that keep every rule, the one that steadies the piece most. New pieces in every layout, and relatives, carry `joins: 'firm'` (`&joins=firm` in the link); links and favorites without it open unchanged. Locked layers and kept frames are left alone.

34. **The sheet is a wall of plexi shelves (Mark, 2026-12-27; `shelfView()` in js/cycles-render.js).** "Let's imagine the camera is facing the whole sheet. The floor could be seen as a thin plexi shelf." One camera, level with the middle of the sheet; each of the 32 cells is one window of that view, so the bottom rows show the tops of their shelves and the top rows show them from below. Shelves are clear, 5 mm thick, and run unbroken across a row. "Each from the front" keeps the earlier look.
