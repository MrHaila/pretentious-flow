# Mask prototype

Type: prototype
Status: resolved
Blocked by: 01, 03

## Question

Should line widths taper to zero away from image center (oval/sphere framing), and if so with what shape and falloff curve? Prototype a radial mask applied to line width on real traced output; parameterize shape (circle/oval), size, and falloff. Decide masked-in vs masked-out (TBD at charting) and record the Config knobs.

## Answer

Prototyped in [prototypes/mask.html](../prototypes/mask.html) (throwaway; iterated live over three semantics — width multiplier → contiguous-segment trim → final termination model).

**Decision: the Mask doesn't thin lines — it *terminates* them.** Width multiplier rejected: lines bending in/out of the masked zone read as broken segments. Final algorithm:

- **Mask factor** f ∈ [0,1] from normalized distance to the shape (1 center → 0 fully out). Shape: **oval** (default aspect 1.15) or circle, centered, no rotation, masked-in only. Falloff curve selectable (smoothstep default; linear, gaussian-ish available), feathered by a softness knob. Default size 0.45.
- **Termination pressure**: each Line gets a seeded per-line threshold = `rnd × endVariance` (default 0.35). Walking outward from the origin, the line ends at the first vertex where f < threshold. Ends vary, but every line confidently stops — no thin lines crawling along the mask edge.
- **Origin cull** (default 0.97): Lines whose origin has f < cull are dropped entirely → Lines cluster in the center of the Image.
- **Widths stay pure linear taper** over the surviving segment (re-normalized to its new ends). Mask outputs Lines, not widths — Line's `pts`/`widths`/`seedIdx` are all rewritten.

**Config knobs**: shape, size, aspect, falloff curve, softness, end variance, origin cull. (Center X/Y and rotation explicitly rejected; masked-out mode rejected.)
