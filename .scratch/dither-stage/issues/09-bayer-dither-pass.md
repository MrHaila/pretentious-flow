# 09 — Bayer dither pass

**What to build:** Ordered dithering on the GPU. The renderer gains the DITHER pass: exact box-average downsample from the Post texture onto a grid that is **proportional per raster** (`Gw = round(f × rasterWidth)`, `Gh = round(f × rasterHeight)` — every raster scale gets its own grid at the same normalized cell size), then per-channel quantization to `levels` steps using the standard 8×8 bayer matrix threshold, tiled by mod/mask. Alpha stays continuous from the box average — coverage is never dithered, no stray dots on paper; near-zero premult energy quantizes to zero. Composite samples the dither texture via scaled exact `textureLoad` (identical code path when off, `inkScale = (1,1)` sampling Post). Render slots gain the dither texture + premultiplied canvas, recreated when grid dims change. The worker frame carries the dither output when requested; the live Dither pane shows the real dithered ink over the paper fill. Follows spec §3 (DITHER module WGSL, params `dither`/`inkScale`, slots, renderToCanvases) and §4/§5 plumbing.

**Blocked by:** 08 — Dither config surface.

**Status:** resolved

- [x] Editor: selecting `bayer` produces visible dither dots at the chosen grid/levels; `"none"` is exact pass-through of the Post output (same code path, byte-identical to pre-dither composite)
- [x] Quantization is exact: with `levels = 4`, every interior stroke pixel's rgb bytes ∈ {0, 85, 170, 255}
- [x] Paper purity: pixels outside the stroke region equal the background color byte-for-byte (alpha never dithered, no stray dots)
- [x] Grid is proportional: draft/thumb/preview rasters show the same normalized cell size (crisp squares, no minification)
- [x] Dither pane + intermediates carry the real dither bitmap when on, `null` when off; grid-slider changes recreate slot textures without leaks
- [x] E2e: dither harness + spec (quantized set, paper purity, off = pass-through) mirroring the bloom pair, all suites green

## Comments

- Implemented 2026-08-16. DITHER module keeps spec binding numbering (params @binding(2)); binding 1 stays free for the blue-noise texture — fsBayer's auto layout excludes it, so ticket 10 adds `bnTex` + `fsBlue` + `ditherBlueNoise` without renumbering. `ditherActive()` gates on `algorithm === "bayer"`; `"blueNoise"` renders as pass-through until 10 wires fsBlue (only listed options can select it).
- `gridDims()` clamps to `Math.max(1, round(f·W))` — spec-literal `round` everywhere reachable (grid ≥ 0.05 × width ≥ 512 never hits the clamp); it only guards zero-size textures.
- Drafts now request `outputs: ["post", "dither", "image"]` too, so the Dither pane stays live during slider drags; `intermediates.dither` takes `frame.dither` directly (no carry-forward — a null frame means off, the pane falls back to Post per 08).
- Harness renders a third pass at grid 0.4 (Gw=205, Gh=115 — uneven 512/205 cells) to pin slot-recreate + non-divisible boxAvg; `done` resolving (gpuMs ≥ 0) doubles as a no-validation-error check.
- Out-of-ticket fix: `store.test.ts` "randomizes every stage slice away from the defaults" was inherently flaky at HEAD (pathTracing alone lands on its default 1/25 draws); now redraws up to 10× and asserts an all-off-defaults draw appears. Test-only change.
