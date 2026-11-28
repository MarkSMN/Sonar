// ============================================================
// 8x8 Frame — SONAR Channel + Washer System (Rectangular)
// ============================================================
// Outer frame: 203.2mm x 203.2mm (8" x 8")
// Same channel/washer logic as SONAR circular lens frames.
// Lens is laser-cut to fit; washer press-fits to hold it.
//
// Print frame and washer separately.
// Laser cut lens to the size echoed at the bottom.
// ============================================================

// --- Adjust these ---
acrylic_t    = 1.0;     // thickness of your laser-cut lens material (mm)
border_w     = 20.0;    // outer frame border width (mm)

// --- SONAR constants (match your production files) ---
outer_w      = 203.2;   // 8 inches
outer_h      = 203.2;   // 8 inches
frame_wall   = 1.2;     // channel ledge width (same as SONAR)
back_plate_d = 1.5875;  // back plate depth
washer_h     = 1.5875;  // washer thickness

// --- Computed ---
frame_h      = back_plate_d + acrylic_t + washer_h;
inner_w      = outer_w - 2 * border_w;
inner_h      = outer_h - 2 * border_w;
channel_w    = inner_w  - 2 * frame_wall;   // channel opening (lens rests here)
channel_h    = inner_h  - 2 * frame_wall;
hole_w       = inner_w  - 4 * frame_wall;   // through-hole (what you see)
hole_h       = inner_h  - 4 * frame_wall;
lens_w       = channel_w - 0.6;             // laser-cut lens size (0.3mm clearance each side)
lens_h       = channel_h - 0.6;
washer_out_w = channel_w + 0.4;             // washer outer (slight press-fit interference)
washer_out_h = channel_h + 0.4;

// ============================================================
// FRAME
// ============================================================
module frame() {
    difference() {
        // Full solid block
        cube([outer_w, outer_h, frame_h]);

        // Channel void — opens from back_plate_d upward, channel_w wide
        translate([border_w + frame_wall, border_w + frame_wall, back_plate_d])
            cube([channel_w, channel_h, frame_h]);

        // Through-hole — full depth (back plate has no center, lens covers it)
        translate([border_w + 2 * frame_wall, border_w + 2 * frame_wall, -0.1])
            cube([hole_w, hole_h, frame_h + 0.2]);
    }
}

// ============================================================
// WASHER — press-fits into channel, holds lens from front
// ============================================================
module washer() {
    difference() {
        // Outer matches channel opening + press-fit interference
        cube([washer_out_w, washer_out_h, washer_h]);

        // Inner opening matches through-hole
        translate([frame_wall + 0.2, frame_wall + 0.2, -0.1])
            cube([hole_w + 0.4, hole_h + 0.4, washer_h + 0.2]);
    }
}

// ============================================================
// OUTPUT — frame at origin, washer offset to the right
// ============================================================
frame();

translate([outer_w + 20, (outer_h - washer_out_h) / 2, 0])
    washer();

// ============================================================
// LENS SIZE — cut this on the laser cutter
// ============================================================
echo("=== LASER CUT LENS ===");
echo(str("  Width:  ", lens_w, " mm  (", lens_w  / 25.4, " in)"));
echo(str("  Height: ", lens_h, " mm  (", lens_h / 25.4, " in)"));
echo("=== FRAME DEPTH ===");
echo(str("  Total frame depth: ", frame_h, " mm"));
echo(str("  (back plate ", back_plate_d, " + acrylic ", acrylic_t, " + washer ", washer_h, ")"));
