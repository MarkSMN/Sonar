# Silhouette SVG Export for Laser Cutting

## Overview

New feature added to Cycles 2.2 for exporting black silhouette versions of compositions as SVG files, optimized for laser cutting paper editions.

## What It Does

Exports a complete black-and-white silhouette of your composition including:
- **Lenses** - Solid black circles (full frame radius)
- **Anchors** - Solid black circles (no holes for harmonious visual flow)
- **Straight Legs** - Black filled rectangles (1.2mm width) from lens edge to ground plane
- **Curved Legs** - U-shaped arcs (curved_lc, curved_cr, curved_lr) with vertical rectangles + stroked arc paths
- **Bridges** - Curved black paths (1.2mm stroke) connecting lenses

## Key Design Decisions

1. **No White Background** - SVG exports with transparent background for maximum flexibility in post-processing
2. **Legs as Filled Shapes** - Straight legs converted to filled rectangles; curved legs use rect + arc path combination
3. **Precise Lens Alignment** - Legs start exactly at lens edge (not beyond) to prevent visual artifacts
4. **Curved Leg Support** - Full support for U-shaped curved legs (curved_lc, curved_cr, curved_lr types)

## Export Methods

### 1. Standalone Export
- Click **"✂️ Export Silhouette (Laser Cut)"** button in Export section
- Downloads: `silhouette-{seed}.svg`

### 2. Batch Export
- Click **"Commit Composition"** button
- Exports all files including silhouette SVG automatically

## File Specifications

### SVG Properties
- **Units**: millimeters (mm)
- **Background**: Transparent (no background element)
- **Foreground**: Black (#000000)
- **Padding**: 10mm border around composition
- **Auto-sizing**: Canvas dimensions calculated from composition bounds

### Rendering Order (Back to Front)
1. **Legs** - Background layer
   - Straight legs: Filled rectangles (1.2mm × leg length)
   - Curved legs: Vertical rectangles + arc paths (U-shaped)
2. **Bridges** - Middle layer (stroked paths, 1.2mm stroke width, quadratic Bezier curves)
3. **Lenses** - Foreground layer (filled circles)
4. **Anchors** - Top layer (filled circles, no holes)

### Technical Implementation
- **Straight Legs**: Rendered as `<rect>` elements for clean boolean union operations
- **Curved Legs (curved_lc/cr/lr)**:
  - Two vertical `<rect>` elements (1.2mm width)
  - One arc `<path>` using SVG arc command (A)
  - Offset 0.6mm inward from lens edge for proper attachment
- **Bridges**: Rendered as `<path>` with quadratic curve (Q command) and 1.2mm stroke
- **Leg positioning**: Starts at `lens.radius` (edge of lens), extends to `groundPlane`
- **Group attributes**: No default fill/stroke on parent `<g>` - each element specifies its own

## Design Philosophy

### Why No Anchor Holes?

The square holes in anchors are functional for 3D printing but visually disruptive in 2D silhouettes. For laser-cut paper editions:
- **Harmonious solids** - Anchors appear as pure circles
- **Visual flow** - Eye isn't interrupted by negative space
- **Artistic intent** - Emphasizes the geometric purity of the composition

## Laser Cutting Tips

### Material Recommendations
- **Black cardstock** (300gsm) - Classic high-contrast look
- **White paper** (200-300gsm) - Flip the design (white silhouette on black)
- **Colored paper** - Experiment with single-color compositions

### Cutting Settings
- **Kerf compensation**: Built-in 1.2mm line widths account for laser width
- **Power**: Adjust for paper thickness (typically 20-40% for cardstock)
- **Speed**: Medium-fast (prevents burning on thin lines)

### Post-Processing
- Frame in shadow boxes for depth
- Mount on contrasting backgrounds
- Create multi-layer assemblies (stack 2-3 offset silhouettes)

## Collectible Edition Ideas

### Numbering
Add edition numbers in vector editor before cutting:
- "1/100" in corner
- Seed number on back for reproducibility

### Series Collections
- Export 5-10 compositions from same anchor constellation (cycle strategies)
- Package as limited edition series
- Include QR code linking to 3D model viewer

### Display Options
1. **Standing Cards** - Add fold line at bottom edge
2. **Wall Hangings** - Mount on foam core or wood backing
3. **Book Format** - Bind multiple silhouettes as flip-through catalog

## Technical Details

### Bounding Box Calculation
```javascript
// Automatically calculates composition extents
// Includes all geometry: lenses, anchors, legs (to ground plane)
// Adds 10mm padding on all sides
```

### Bridge Curvature
```javascript
// Bridges use quadratic Bezier curves (SVG path "Q" command)
// Curvature = min(distance * 0.2, 20mm)
// Creates natural, flowing connections
```

## File Output Example

```xml
<?xml version="1.0" encoding="UTF-8"?>
<svg width="180.45mm" height="220.30mm"
     viewBox="0 0 180.45 220.30"
     xmlns="http://www.w3.org/2000/svg">

  <!-- White background -->
  <rect width="180.45" height="220.30" fill="white"/>

  <!-- Black silhouette group -->
  <g id="silhouette" fill="black" stroke="black">
    <!-- Legs -->
    <line x1="90.234" y1="45.123" x2="90.234" y2="210.300" stroke-width="1.2" stroke-linecap="round"/>

    <!-- Bridges -->
    <path d="M 95.000 50.000 Q 100.000 60.000 105.000 70.000" stroke-width="1.2" fill="none" stroke-linecap="round"/>

    <!-- Lenses -->
    <circle cx="90.234" cy="45.123" r="25.500"/>

    <!-- Anchors -->
    <circle cx="85.000" cy="30.000" r="3.180"/>
  </g>
</svg>
```

## Console Feedback

After export, you'll see:
```
✂️ Silhouette SVG exported for laser cutting (12 lenses, 3 bridges)
```

## Next Steps

Try experimenting with:
- Different workspace sizes (Desktop 152×152mm creates smaller prints)
- Minimal/Sparse strategies (cleaner silhouettes with more negative space)
- Bridge-heavy compositions (creates intricate web patterns)

Happy laser cutting! ✂️🖤
