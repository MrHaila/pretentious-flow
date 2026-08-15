# Post-processing prototype

Type: prototype
Status: resolved
Blocked by: 01, 03

## Question

What post-processing does the image actually need? Prototype bloom and a tone curve (contrast control) in Canvas2D at preview resolution on real line-art output. Determine whether Canvas2D speed is acceptable at both preview and 5K export, and whether a GPU seam is needed in v1 or the modular Stage interface alone suffices. Record chosen effects + Config knobs.

## Answer

Prototyped in [prototypes/post.html](../prototypes/post.html) (throwaway; full settled pipeline underneath, Post chain on top).

**Post Stage — effects + Config knobs:**

- **Compositor** (first step): flat background color + foreground raster. Config: bg color.
- **Bloom**: half-res buffer → hard luminance threshold → canvas-filter gaussian blur → additive composite. Config: intensity (default **0.5**), radius **8**, range 2–20 (blur px @full res); threshold (default **0.58**). *Iteration note:* quarter-res + soft-knee/separable-blur variants tried; quarter-res caused hot-spot artefacts, fancy blur deadened the controls. Original algo at **half** res won.
- **Tone curve**: per-pixel contrast around a pivot brightness. Config: contrast (default 1.25), pivot (0.5). Toggleable.

**Perf verdict:** full chain (geometry → composite → bloom → tone) ≈ **203 ms at 2560×1440** on dev laptop — Canvas2D comfortably fast for interactive preview and on-demand 5K export. **No GPU seam needed in v1**; the Stage interface alone suffices.
