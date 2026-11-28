# Vogel's Sunflower Spiral - Phyllotaxis Packing Strategy

## Overview

New lens packing strategy added to Cycles 2.2 that uses **Vogel's phyllotaxis algorithm** - the same mathematical pattern found in sunflower seed heads, pinecones, and romanesco broccoli. This creates naturally optimal packing with radial symmetry.

## What It Does

Generates lenses in a golden angle spiral pattern:
- **15-30 lenses** distributed using the golden angle (137.508°)
- **Radial symmetry** - organic sunflower aesthetic
- **Size graduation** - larger lenses at center (35mm) → smaller at edges (15mm)
- **Natural perspective** - mimics depth perception

## The Mathematics

### Golden Angle Formula
```javascript
const goldenAngle = Math.PI * (3 - Math.sqrt(5)); // ~137.508°
```

The golden angle (≈137.5°) is derived from the golden ratio φ (1.618...). It's the optimal divergence angle that prevents alignment patterns and maximizes packing efficiency.

### Vogel's Spiral Formula
For each lens at index `i`:
```javascript
theta = i × goldenAngle;      // Angular position
radius = c × √i;               // Radial distance (square root for even density)
x = cos(theta) × radius;       // Cartesian X
y = sin(theta) × radius;       // Cartesian Y
```

Where `c` is the spacing constant:
```javascript
c = workspaceRadius × 0.85 / √targetCount
```

### Why Square Root?

The `√i` term ensures **uniform density** across the spiral. Without it, lenses would cluster at the center. The square root relationship balances radial expansion with angular rotation.

## Size Distribution

Lens size varies smoothly with distance from center:

```javascript
normalizedDistance = √(x² + y²) / maxRadius;  // 0 (center) to 1 (edge)
lensRadius = 35mm - (normalizedDistance × 20mm);  // 35mm → 15mm
lensRadius += random(-2mm, +2mm);  // ±2mm organic variation
```

**Result**: Natural size gradient that enhances depth perception and creates visual focal point at center.

## Placement Strategy

1. **Calculate ideal position** using Vogel's formula
2. **Validate position** - check bounds and lens size
3. **If invalid**: Try reduced radius (move 30% closer to center)
4. **If still invalid**: Skip position and continue
5. **Typical success rate**: 95-100% placement

## How to Use

### Access the Strategy
1. Open Cycles 2.2 (cycles-250mm.html or index.html)
2. Press **Z** to cycle through lens strategies
3. Find **"Vogel Spiral"** strategy
4. Or press **Space** to generate new composition and cycle to find it

### Console Output
```
🌻 Vogel Spiral: Generating 25 lenses with spacing factor 8.23mm
🌻 Vogel Spiral complete: 25/25 lenses placed
```

## Visual Characteristics

### What to Expect
- **Radial arms** - Fibonacci spiral arms emerge naturally (8, 13, or 21 arms)
- **Central cluster** - Larger lenses create focal point
- **Even distribution** - No gaps or overcrowding
- **Organic feel** - Random size variation prevents mechanical look

### Best Workspaces
- **Square (250×250mm)** - Maximum symmetry, full spiral development
- **Tall (125×250mm)** - Vertical ellipse, elongated spiral
- **Desktop (152×152mm)** - Compact spiral, tighter packing

## Mathematical Background

### Phyllotaxis
Greek: *phyllo* (leaf) + *taxis* (arrangement)

The study of the arrangement of leaves, seeds, and other botanical elements. The golden angle minimizes overlap and maximizes sunlight exposure in plants.

### Why 137.508°?

If you divide a circle (360°) by φ² (golden ratio squared ≈ 2.618), you get:
```
360° / φ² = 360° / 2.618 ≈ 137.508°
```

This angle ensures that no two elements align radially, creating optimal packing with minimal wasted space.

### Fibonacci Connection

The visible spiral arms in the pattern correspond to **consecutive Fibonacci numbers**:
- 8 clockwise spirals + 13 counterclockwise spirals = 21 total
- Or: 13 + 21 = 34
- Each pair are consecutive Fibonacci numbers: 1, 1, 2, 3, 5, 8, 13, 21, 34...

## Comparison to Other Strategies

| Strategy | Pattern | Density | Predictability | Organic |
|----------|---------|---------|----------------|---------|
| Dense Packing | Random tangent | High | Low | Medium |
| Apollonian | Nested circles | Very High | Medium | Low |
| Halo | Central + swarm | Variable | Medium | Medium |
| **Vogel Spiral** | **Golden angle** | **Optimal** | **High** | **Very High** |

## Implementation Details

### Key Parameters
- **targetCount**: 15-30 lenses (configurable in STRATEGIES array)
- **spacingFactor**: Auto-calculated based on workspace size
- **goldenAngle**: Mathematical constant (3 - √5) × π
- **Size range**: 35mm (center) to 15mm (edge)
- **Workspace usage**: 85% of radius (15% safety margin)

### Fallback Behavior
If a lens position is invalid:
1. Try 70% radius (closer to center)
2. If still invalid, skip and continue
3. Final placement typically achieves 95%+ success rate

## Fabrication Notes

### Laser Cutting Silhouettes
The spiral pattern creates beautiful paper editions:
- Clear radial structure
- Natural focal point
- Excellent positive/negative space balance

### 3D Printing
- Legs distribute well (avoid center overcrowding)
- Bridges connect adjacent spirals elegantly
- Stable structure despite apparent complexity

## Future Enhancements

Potential variations to explore:
- **Variable golden angle** - Adjust from 137.508° to create different arm counts
- **Reverse spiral** - Larger lenses at edge, smaller at center
- **Double spiral** - Two interleaved spirals with different spacing
- **Logarithmic spiral** - True logarithmic (r = a × e^(bθ)) vs square root
- **3D spiral** - Extend pattern into Z-axis for tower variants

## References

- **H. Vogel (1979)**: "A better way to construct the sunflower head"
- **D'Arcy Thompson**: "On Growth and Form" (1917)
- **Fibonacci**: Liber Abaci (1202) - Original Fibonacci sequence

## Try It Now!

Open Cycles 2.2 and generate a Vogel Spiral composition. Notice:
- How quickly the pattern stabilizes
- The natural arm structure that emerges
- The hypnotic quality of the radial symmetry

This is mathematics as nature intended - beautiful, efficient, and endlessly fascinating. 🌻
