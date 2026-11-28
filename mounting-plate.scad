// 4-Way Mounting Plate
// Flat plate on bed with 45° tapered edges + cross keyhole

/* [Plate Size] */

// Width in inches
plate_w_inches = 2.5;  // [1:0.25:6]
// Length in inches
plate_l_inches = 3.5;  // [1:0.25:8]

/* --- Parameters (mm) --- */

plate_w     = plate_w_inches * 25.4;
plate_l     = plate_l_inches * 25.4;
plate_thick = 4;                    // plate thickness on bed
wall_angle  = 45;                   // taper angle

// At 45°, edges extend outward by plate_thick on each side
taper       = plate_thick * tan(wall_angle);  // = 2.4mm

// Top surface (wider due to taper)
top_w       = plate_w + 2 * taper;  // 68.3mm
top_l       = plate_l + 2 * taper;  // 93.7mm

// Keyhole
key_center_d = 8;
key_span     = 37.5;              // 25 + 50%
key_arm_w    = 4.5;

// Screw head recess (on top side, above keyhole)
screw_head_d = key_span + key_arm_w;  // wide enough to clear full cross
screw_recess = 2.8;                    // depth for screw head

corner_r     = 3;
$fn          = 64;

/* --- Modules --- */

module rrect(w, l, r) {
    offset(r = r)
        square([w - 2*r, l - 2*r], center = true);
}

module cross_keyhole() {
    // Center hole
    circle(d = key_center_d);
    // 4 straight slots, constant width, rounded ends
    for (a = [0, 90, 180, 270]) {
        rotate([0, 0, a])
        hull() {
            translate([key_center_d/2, 0])
                circle(d = key_arm_w);
            translate([key_span/2, 0])
                circle(d = key_arm_w);
        }
    }
}

/* --- Main --- */

difference() {
    // Flat plate with 45° tapered edges
    // Bottom (bed): plate_w x plate_l
    // Top: wider by taper on each side
    hull() {
        linear_extrude(0.01)
            rrect(plate_w, plate_l, corner_r);
        translate([0, 0, plate_thick])
            linear_extrude(0.01)
                rrect(top_w, top_l, corner_r);
    }

    // Keyhole through full thickness
    translate([0, 0, -0.1])
        linear_extrude(plate_thick + 0.2)
            cross_keyhole();

    // Screw head recess — scooped out rounded rect on top side
    // Same shape as base but 4.8mm smaller on each side
    translate([0, 0, plate_thick - screw_recess])
        linear_extrude(screw_recess + 0.1)
            rrect(plate_w - 4.8, plate_l - 4.8, corner_r);
}
