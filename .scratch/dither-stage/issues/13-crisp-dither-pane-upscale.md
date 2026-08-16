# 13 — Crisp dither pane upscale during slider drags

**What to build:** While dragging sliders, the Dither pane shows the draft-raster dither bitmap (small, grid-sized) upscaled into the preview pane with default image smoothing — blurry and misleading. Fix by drawing the dither bitmap with nearest-neighbor sampling (`imageSmoothingEnabled = false`) in the pane drawer so dots render as crisp squares at any pane scale, matching the composite's exact-`textureLoad` semantics ("dots are crisp squares everywhere", spec §1). Applies to the Dither pane drawing path (incl. the post-fallback case only if the post bitmap is also grid/raster-res — use judgment: post bitmaps are raster-res downscaled into panes, which smoothing suits; dither bitmaps are the upscaled ones that need crispness). Live preview during drags stays enabled.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] During a grid/levels drag, Dither pane dots render as crisp squares (no blur) at the pane's scale
- [ ] Full-render (non-draft) Dither pane appearance unchanged or improved
- [ ] Post/Image/Background panes unchanged
- [ ] All gates green
