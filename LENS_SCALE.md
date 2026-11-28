# Lens Scale Feature

## Overview

New parametric control added to Cycles 2.2 that allows real-time adjustment of lens sizes independent of workspace dimensions. This opens up a new dimension of aesthetic exploration where you can create delicate, jewelry-like compositions or bold, oversized statements.

## How It Works

### UI Control
- **Location**: Display section (above Composition Info)
- **Range**: 30% to 150%
- **Default**: 100% (full scale)
- **Step**: 5% increments
- **Live Preview**: Real-time percentage display

### What It Scales
✅ **ALL lens radii** - Every lens size calculation multiplied by scale factor
✅ **Strategy variations** - All weighted random, small_only, large_only, etc.
✅ **Special strategies** - Halo giant lens, Vogel Spiral, Apollonian, etc.
✅ **Fallback radii** - Test radius loops in maximal/halo strategies

### What It Doesn't Scale
❌ **Anchors** - Always 6.36mm diameter
❌ **Legs** - Always 1.2mm thickness
❌ **Bridges** - Always 1.2mm thickness
❌ **Frame thickness** - Always 2.4mm
❌ **Workspace bounds** - Actual mm dimensions unchanged

## Aesthetic Discovery

### 30% Scale (Micro Jewelry)
- Lenses: 3mm - 30mm range
- **Feel**: Intricate filigree, delicate detail
- **Packing**: Many tiny lenses, dense compositions
- **Structure**: Full-size anchors/legs create substantial armature
- **Best for**: Collectors' pieces, fine detail appreciation

### 60% Scale (Desktop Proportion)
- Lenses: 6mm - 60mm range
- **Feel**: Balanced, proportional to 152mm workspace
- **Packing**: Moderate density, clear forms
- **Structure**: Harmonious lens-to-structure ratio
- **Best for**: Desktop sculptures, intimate viewing

### 100% Scale (Standard)
- Lenses: 10mm - 100mm range
- **Feel**: Bold, architectural, statement pieces
- **Packing**: Standard Cycles 2.2 density
- **Structure**: Lenses dominate composition
- **Best for**: Wall sculptures, exhibition pieces

### 150% Scale (Macro Monumentality)
- Lenses: 15mm - 150mm range
- **Feel**: Oversized, dramatic, sculptural mass
- **Packing**: Few large lenses, negative space
- **Structure**: Lenses approach workspace bounds
- **Best for**: Bold statements, gallery installations

## Technical Implementation

### Global Variable
```javascript
let lensScale = 1.0; // 30% = 0.3, 100% = 1.0, 150% = 1.5
```

### Application Pattern
Every lens radius calculation follows this pattern:

**Before:**
```javascript
radius = rng() * 15 + 10; // 10-25mm
```

**After:**
```javascript
radius = (rng() * 15 + 10) * lensScale; // Scaled range
```

### Functions
```javascript
updateLensScale(value)  // Called by slider onChange
resetLensScale()        // Resets to 100%
```

Both functions automatically regenerate the composition with the new scale.

## Keyboard Shortcuts

Currently none - slider only. Could add:
- `[` / `]` - Decrease/increase by 5%
- `\` - Reset to 100%

## Use Cases

### Design Exploration
1. Generate composition at 100%
2. Slide to 60% - see delicate version
3. Slide to 150% - see bold version
4. Find sweet spot for your vision

### Series Development
- Create 3 variants of same seed at different scales
- 60% / 100% / 150% trilogy
- Progressive scale series (30%, 50%, 70%, 90%, 110%, 130%, 150%)

### Workspace Adaptation
- 250mm workspace with 60% lens scale = desktop aesthetic in wall format
- 152mm workspace with 150% lens scale = bold impact in compact size

## Mathematical Properties

### Packing Efficiency
- **Lower scale** (30-60%): More lenses fit, tighter packing
- **Higher scale** (110-150%): Fewer lenses fit, more negative space

### Tangent Relationships
The tangent circle packing algorithm still works perfectly because:
- Relative proportions maintained
- All lenses scaled equally
- Anchors provide fixed reference points

### Boundary Collision
- Lower scales rarely hit boundaries
- Higher scales (120%+) may cause placement failures
- Strategies gracefully degrade (place fewer lenses)

## Export Behavior

All export formats respect the lens scale:
- **STL files**: Scaled lens geometry
- **SCAD files**: Scaled radius parameters
- **SVG silhouettes**: Scaled circles
- **JSON**: Scaled radius values stored

### Fabrication Note
A composition at 60% scale is NOT the same as printing at 60% scale:
- Anchors/legs remain full size
- Only lens circles are reduced
- Creates unique structural aesthetic

## Console Output

When changing scale:
```
🔍 Lens scale updated to 60% (0.608×)
[Regeneration output...]
```

When resetting:
```
🔍 Lens scale reset to 100%
```

## Tips for Exploration

1. **Start with seed you love** - Generate a composition you like, then explore scales
2. **Try 60% first** - The desktop ratio (60.8%) is surprisingly magical
3. **Go extreme** - Don't be afraid of 30% or 150% - discoveries await
4. **Compare side-by-side** - Export PNG at different scales, compare aesthetics
5. **Match to fabrication** - Small printer? Use 60-80% scale for better prints

## Future Enhancements

Potential additions:
- **Per-strategy scale** - Different default scales for different strategies
- **Animate scale** - Export GIF showing scale morphing
- **Dual scale** - Different scales for inner vs outer lenses
- **Logarithmic scale** - Non-linear size distribution

## The Discovery

This feature emerged from observing that 152mm compositions (with proportional lens scaling) created unexpectedly compelling aesthetics - more delicate, intricate, and jewelry-like than their 250mm counterparts.

By decoupling lens scale from workspace size, you can now access this entire aesthetic spectrum on any workspace size. The 250mm canvas can host delicate micro-compositions, and the 152mm canvas can host bold macro statements.

**Result**: A new parametric dimension for creative exploration. 🔍✨
