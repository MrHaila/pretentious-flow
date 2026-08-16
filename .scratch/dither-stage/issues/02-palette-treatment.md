# 02 — Palette treatment: mono, paired, or keep colors?

Type: prototype
Status: resolved

## Question

Which color treatment should the Dither stage ship with? Build rough side-by-side prototypes (canvas or WGSL stub, via `/prototype`) and pick from:

- (a) 1-bit: black ink on white paper.
- (b) 1-bit paired: ink + paper derived from the Background hue/lightness.
- (d) Keep rendered colors: per-channel quantization with ordered dither (colors stay, get chunky).

While prototyping, also observe downscale filtering (area average vs nearest) at fraction-of-width grids — note which looks right for the spec.

Link the prototype as an asset from the resolution.

## Answer

Decided by prototype review, 2026-08-16. Asset: [prototypes/palette.html](../prototypes/palette.html) (double-click; three stacked tiles a/b/d, shared controls).

- **Winner: (d) keep rendered colors** — per-channel quantization with ordered dither. The levels-per-channel control ("how colors are mangled") is the shipped control. (a) 1-bit mono and (b) paired ink/paper rejected — no ink/paper controls ship (moot).
- **Downsample: area average.** Nearest drops hairlines narrower than a grid cell (a stroke not crossing the sampled point vanishes); averaged coverage keeps them visible. Spec note for ticket 06: GPU dither pass downsamples with a box/area filter.
- **Spec-level rule (from review bug): coverage (alpha) is never dithered.** Ordered-dithering alpha sprays stray dots wherever coverage is small-but-nonzero — bloom halos over the paper read as background noise (observed live in review). Fix verified numerically: 0 stray dots, strokes intact. Dither applies to premultiplied color channels only; alpha passes through continuous from the area average. Bloom-halo × alpha-dither interaction is further evidence for ticket 03's alpha-aware Post semantics.
- Config implication for ticket 05: palette params reduce to a levels-per-channel slider (range/default TBD there).
- Prototype's blue-noise texture is a runtime approximation (high-pass white noise, histogram-equalized); production uses the real PNG per ticket 04. Bayer 8×8 and the threshold math match production intent.
