# 04 — Blue-noise texture on the GPU

Type: research
Status: resolved

## Question

How should `src/assets/blue-noise-128.png` (tiling 128px blue-noise texture) reach the WebGPU render worker as a usable dither threshold texture?

Determine, against primary sources (Vite docs, WebGPU/WGSL spec, existing `src/pipeline/gpu/renderer.ts` patterns):
- Asset URL resolution inside a module Worker under Vite (`new URL(..., import.meta.url)` behavior in worker context).
- Decode path: `createImageBitmap` / `OffscreenCanvas` in the worker; determinism of PNG decode.
- Texture creation: format, `COPY_DST | TEXTURE_BINDING` usage, sampler (repeat/tiling) config.
- Threshold-indexing math at arbitrary grid fractions: mapping dither-grid pixels to the 128px tiling texture so the pattern tiles correctly when the grid resolution differs from 128.
- Where it fits the existing GpuRenderer lifecycle (persistent texture, created once).

Write findings to `.scratch/dither-stage/research/blue-noise-gpu.md`, citing sources.

## Answer

Static-import the PNG in the renderer module (`import blueNoiseUrl from "../../assets/blue-noise-128.png"`) — bundled/hashed, dev+build correct, worker-safe. In `GpuRenderer.create()` (already async): `fetch` → `blob` → `createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" })` for deterministic decode. Create one persistent 128×128 `rgba8unorm` texture with `TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT` (spec mandates both copy-related flags for `copyExternalImageToTexture`) and upload the ImageBitmap directly — no staging buffer. Dither pass runs at the canonical export-res grid (`Gw = round(f×5120)`, shared by all rasters per the map); each fragment looks up `textureLoad(bnTex, g & 127, 0).r` — mod-128/bitmask wrap tiles seamlessly for any grid size, sampler-free. Preview/thumb/export see identical dots by construction (same grid texture, nearest-upscaled). Texture lives beside `this.sampler`, never in a `DimsSlot`, bind group per-submit via existing `bind()`; HMR worker-recreate refetches from browser cache.

Findings: `.scratch/dither-stage/research/blue-noise-gpu.md` · branch `research/blue-noise-gpu`.
