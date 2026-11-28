// tilted_lens_test.scad
// Proof-of-concept: tilted channel floor for angled iridescent lenses
//
// Three lenses at increasing diameter + increasing tilt:
//   25mm dia  /  5° tilt
//   45mm dia  /  8° tilt
//   65mm dia  / 10° tilt
//
// WASHER UPDATE: lens is now sandwiched between TWO identical washers
//   (0.79375mm = 1/32" each) instead of one 1.5875mm washer.
//   Stack: back_plate + washer(0.79375) + lens(1.0) + washer(0.79375) + lip(0.5875) = 3.175mm
//   The two washer faces seal the lens edge against the channel wall,
//   eliminating light leak from the stepped/faceted inner cylinder surface.
//   PRINT THE WASHER FILE TWICE — both washers are identical.
//
// ============================================================
// DISPLAY MODES
// ============================================================
SHOW_ASSEMBLY   = true;    // 3-lens frame cluster
SHOW_WASHERS    = true;    // Single washer specimen — PRINT FILE TWICE per lens
SHOW_LENSES     = false;   // 1mm-thick fit-check discs (PLA)
SHOW_SECTION    = false;   // Cluster sliced at y=0 to inspect ramps
SHOW_FULL_STACK = false;   // Overlay washer+lens+washer inside each frame
                           // (combine with SHOW_SECTION for best view)

$fn = 96;

// ============================================================
// PHYSICAL CONSTANTS  (mm)
// ============================================================
frame_wall    = 1.2;       // Retaining lip thickness
acrylic_t     = 1.0;       // Iridescent plexi disc thickness
washer_h      = 0.79375;   // Single washer height = 1/32" — PRINT FILE TWICE
                           // Both washers are identical; one goes below the lens,
                           // one above. Together they equal the original 1.5875mm.
min_back_wall = 0.4;       // Minimum frame material below deep side of ramp
min_low_wall  = 3.175;     // Minimum outer wall height at lowest point of tilted
                           // top — legs/bridges/anchors attach anywhere on frame

// ============================================================
// PER-LENS PARAMETERS  (lens_dia, tilt_deg, tilt_rot)
// ============================================================
// tilt_rot aims the slope; 0° = high side faces +Y.
lenses = [
    // [diameter, tilt_deg, tilt_rot]
    [25,  5,   0],
    [45,  8, 137],
    [65, 10, 251],
];

// ============================================================
// HELPERS
// ============================================================

function lens_r(dia)        = dia / 2;
function outer_r(dia)       = lens_r(dia) + 0.1;
function channel_r(dia)     = lens_r(dia) - frame_wall;
function hole_r(dia)        = lens_r(dia) - 2 * frame_wall;
function ramp_delta(dia, t) = channel_r(dia) * tan(t);
function stack_h()          = acrylic_t + 2 * washer_h;   // 0.79375 + 1.0 + 0.79375 = 2.5875

// channel_d_mid: height of channel floor at lens center.
// Constraint (a): back plate ≥ min_back_wall at deepest ramp point.
// Constraint (b): outer wall ≥ min_low_wall at lowest point of tilted top.
function channel_d_mid(dia, t) = max(
    channel_r(dia) * tan(t) + min_back_wall,
    outer_r(dia)   * tan(t) + min_low_wall - stack_h()
);

// Maximum frame height — high side of the tilted outer rim.
function frame_h_max(dia, t) =
    channel_d_mid(dia, t) + stack_h() + outer_r(dia) * tan(t);

// ============================================================
// MAIN
// ============================================================

// ============================================================
// LAYOUT POSITIONS
// ============================================================
//   Frames  → concentric at origin (0, 0)
//   Washers → concentric at (0, -80)   — rings nest fine
//   Lenses  → spaced row at y=-155     — solid discs must be spread apart
//              x positions centered, 10mm gap between each disc

washer_y = -80;              // concentric washers
lens_y   = -155;             // spaced lens disc row
lens_x   = [-62, -20, 42];  // small / medium / large  (10mm gaps, row centered)

// ============================================================
// MAIN
// ============================================================

if (SHOW_ASSEMBLY) {
    // All three frames concentric at origin
    for (i = [0:2]) {
        lens_assembly(lenses[i][0], lenses[i][1], lenses[i][2]);
    }
}

if (SHOW_FULL_STACK) {
    // Washer+lens+washer sandwich overlaid inside each concentric frame
    for (i = [0:2]) {
        lens_stack(lenses[i][0], lenses[i][1], lenses[i][2]);
    }
}

if (SHOW_WASHERS) {
    // Single washer specimen — print this file TWICE per composition.
    // Bottom washer rests on ramp floor; top washer press-fits over lens.
    // Both identical: outer = channel_r (zero clearance), inner = hole_r.
    // All three sizes concentric at (0, washer_y).
    translate([0, washer_y, 0])
        for (i = [0:2])
            flat_washer(
                channel_r(lenses[i][0]),
                hole_r(lenses[i][0]) + 0.10,
                washer_h
            );
}

if (SHOW_LENSES) {
    // PLA fit-check discs — 0.15mm radial clearance confirmed in POC tests.
    // Spaced in a row — solid discs must be separated to all be visible.
    cut_dias = [22.3, 42.3, 62.3];
    for (i = [0:2])
        translate([lens_x[i], lens_y, 0])
            cylinder(d = cut_dias[i], h = acrylic_t);
}

if (SHOW_SECTION) {
    intersection() {
        union() {
            for (i = [0:2]) {
                lens_assembly(lenses[i][0], lenses[i][1], lenses[i][2]);
            }
            if (SHOW_FULL_STACK) {
                for (i = [0:2]) {
                    lens_stack(lenses[i][0], lenses[i][1], lenses[i][2]);
                }
            }
        }
        // Keep only +Y half — reveals ramp profiles and stack cross-sections
        translate([-200, 0, -1]) cube([400, 200, 25]);
    }
}

// ============================================================
// MODULE: lens_assembly
// ============================================================
module lens_assembly(dia, tilt_deg, tilt_rot) {
    lens_frame(dia, tilt_deg, tilt_rot);
}

// ============================================================
// MODULE: lens_stack
// Shows the complete washer + lens + washer sandwich in position
// inside the tilted channel. Use with SHOW_FULL_STACK (and
// SHOW_SECTION for a clear cross-section view of the fit).
// ============================================================
module lens_stack(dia, tilt_deg, tilt_rot) {
    cd = channel_d_mid(dia, tilt_deg);
    cr = channel_r(dia);
    lr = lens_r(dia) - 0.15;       // disc radius — 0.15mm radial clearance
    hr = hole_r(dia) + 0.10;       // washer inner radius

    // Place the entire stack on the tilted ramp floor.
    // rotate Z to aim the tilt, translate up to the ramp pivot height,
    // rotate X to tilt — now the XY plane IS the tilted channel floor.
    rotate([0, 0, tilt_rot])
        translate([0, 0, cd])
            rotate([tilt_deg, 0, 0]) {

                // Bottom washer — rests on ramp floor
                color("silver", 0.85)
                    flat_washer(cr, hr, washer_h);

                // Lens disc
                translate([0, 0, washer_h])
                    color([0.4, 0.85, 1.0], 0.55)   // translucent teal = iridescent plexi
                    cylinder(r = lr, h = acrylic_t);

                // Top washer — press-fit retainer
                translate([0, 0, washer_h + acrylic_t])
                    color("silver", 0.85)
                    flat_washer(cr, hr, washer_h);
            }
}

// ============================================================
// MODULE: lens_frame
// Cylindrical frame with tilted channel floor and leaning outer top.
//
//   Bottom: flat (print bed / wall face)
//   Channel floor: tilted plane through (0,0,channel_d_mid)
//   Outer top: tilted plane through (0,0,channel_d_mid + stack_h),
//              parallel to channel floor — frame leans with the lens
// ============================================================
module lens_frame(dia, tilt_deg, tilt_rot) {
    cd  = channel_d_mid(dia, tilt_deg);
    cr  = channel_r(dia);
    hr  = hole_r(dia);
    o_r = outer_r(dia);
    fh  = frame_h_max(dia, tilt_deg) + 1;   // pre-cut cylinder height

    difference() {
        // Outer body
        cylinder(r = o_r, h = fh);

        // Cut outer top: tilted plane parallel to channel floor, offset by stack_h
        rotate([0, 0, tilt_rot])
            translate([0, 0, cd + stack_h()])
                rotate([tilt_deg, 0, 0])
                    translate([-(o_r + 1), -(o_r + 1), 0])
                        cube([2*(o_r + 1), 2*(o_r + 1), fh + 2]);

        // Tilted channel: vertical cylinder ∩ region above tilted floor plane
        difference() {
            cylinder(r = cr, h = fh + 1);
            rotate([0, 0, tilt_rot])
                translate([0, 0, cd])
                    rotate([tilt_deg, 0, 0])
                        translate([-(cr + 1), -(cr + 1), -(fh + 2)])
                            cube([2*(cr + 1), 2*(cr + 1), fh + 2]);
        }

        // Through-hole
        translate([0, 0, -0.5])
            cylinder(r = hr, h = fh + 1);
    }
}

// ============================================================
// MODULE: flat_washer
// Both washers are this same module at washer_h = 0.79375mm (1/32").
// Export SHOW_WASHERS and print the file twice per composition.
// ============================================================
module flat_washer(outer_r, inner_r, h) {
    difference() {
        cylinder(r = outer_r, h = h);
        translate([0, 0, -0.5])
            cylinder(r = inner_r, h = h + 1);
    }
}
