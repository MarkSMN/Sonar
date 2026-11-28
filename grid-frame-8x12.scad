// ============================================================
// Scaling Grid Frame — 8 columns × 12 rows
// SONAR channel + washer system per cell
// Cells scale geometrically: largest top-left → smallest bottom-right
// ============================================================

// --- Grid ---
cols      = 8;
rows      = 12;

// --- Cell size range ---
// Column widths scale left → right (largest to smallest)
max_cell_w = 22.0;   // mm — largest column width
min_cell_w = 10.0;   // mm — smallest column width

// Row heights scale top → bottom (largest to smallest)
max_cell_h = 22.0;   // mm — largest row height
min_cell_h = 10.0;   // mm — smallest row height

// --- Structure ---
divider_w  = 1.5;    // mm — lead width between cells
border_w   = 12.0;   // mm — outer frame border

// --- SONAR channel constants (match production files) ---
frame_wall = 1.2;    // channel ledge width
back_plate = 1.5875; // back plate depth
washer_h   = 1.5875; // washer thickness
acrylic_t  = 1.0;    // 1mm iridescent plexi
frame_h    = back_plate + acrylic_t + washer_h; // 4.175mm total

// ============================================================
// Geometric sequences
// ============================================================
col_ratio = pow(min_cell_w / max_cell_w, 1.0 / (cols - 1));
row_ratio = pow(min_cell_h / max_cell_h, 1.0 / (rows - 1));

col_widths  = [for (i = [0:cols-1]) max_cell_w * pow(col_ratio, i)];
row_heights = [for (j = [0:rows-1]) max_cell_h * pow(row_ratio, j)];

// Cumulative positions (cell origin = leading edge of that cell)
function col_x(i) = (i == 0) ? 0 : col_x(i-1) + col_widths[i-1]  + divider_w;
function row_y(j) = (j == 0) ? 0 : row_y(j-1) + row_heights[j-1] + divider_w;

// Total inner span
total_inner_w = col_x(cols - 1) + col_widths[cols - 1];
total_inner_h = row_y(rows - 1) + row_heights[rows - 1];

// Outer frame dimensions (computed — not fixed)
outer_w = total_inner_w + 2 * border_w;
outer_h = total_inner_h + 2 * border_w;

// ============================================================
// FRAME
// ============================================================
module grid_frame() {
    difference() {
        // Solid outer block
        cube([outer_w, outer_h, frame_h]);

        // Subtract each cell's channel void + through-hole
        for (i = [0:cols-1]) {
            for (j = [0:rows-1]) {
                cx = border_w + col_x(i);
                cy = border_w + row_y(j);
                cw = col_widths[i];
                ch = row_heights[j];

                // Channel void — lens rests here on back plate ledge
                translate([cx + frame_wall, cy + frame_wall, back_plate])
                    cube([cw - 2*frame_wall, ch - 2*frame_wall, frame_h]);

                // Through-hole — view through the lens, full depth
                translate([cx + 2*frame_wall, cy + 2*frame_wall, -0.1])
                    cube([cw - 4*frame_wall, ch - 4*frame_wall, frame_h + 0.2]);
            }
        }
    }
}

// ============================================================
// WASHERS — one per cell, laid out in a grid to the right
// Print these separately; press-fit to hold lens in channel
// ============================================================
module all_washers() {
    spacing = max_cell_w + 3;
    for (i = [0:cols-1]) {
        for (j = [0:rows-1]) {
            cw = col_widths[i];
            ch = row_heights[j];
            // Washer outer matches channel opening; inner matches through-hole
            wo_w = cw - 2*frame_wall - 0.4;  // slight clearance
            wo_h = ch - 2*frame_wall - 0.4;
            wi_w = cw - 4*frame_wall + 0.4;  // slight clearance inside
            wi_h = ch - 4*frame_wall + 0.4;

            translate([outer_w + 20 + i * spacing, j * (max_cell_h + 3), 0])
                difference() {
                    cube([wo_w, wo_h, washer_h]);
                    translate([frame_wall - 0.2, frame_wall - 0.2, -0.1])
                        cube([wi_w, wi_h, washer_h + 0.2]);
                }
        }
    }
}

// ============================================================
// OUTPUT
// ============================================================
grid_frame();
// Uncomment to also render washers:
// all_washers();

// ============================================================
// DIMENSIONS
// ============================================================
echo("=== FRAME ===");
echo(str("  Outer: ", outer_w, " x ", outer_h, " mm"));
echo(str("  Outer: ", outer_w/25.4, " x ", outer_h/25.4, " inches"));
echo(str("  Depth: ", frame_h, " mm"));
echo(str("  Cells: ", cols, " wide x ", rows, " tall = ", cols*rows, " total"));
echo("=== LENS CUT SIZES (laser) ===");
echo(str("  Largest:  ", max_cell_w - 4*frame_wall - 0.6, " x ", max_cell_h - 4*frame_wall - 0.6, " mm"));
echo(str("  Smallest: ", min_cell_w - 4*frame_wall - 0.6, " x ", min_cell_h - 4*frame_wall - 0.6, " mm"));
echo("  (each cell is unique — measure from frame or adjust min/max to fit your stock)");
