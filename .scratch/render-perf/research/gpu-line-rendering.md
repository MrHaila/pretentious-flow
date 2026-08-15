# Research: GPU line rendering techniques

Ticket: [issues/01-research-gpu-line-rendering.md](../issues/01-research-gpu-line-rendering.md)
Researched: 2026-08-15. Target: ~800 polylines × ~400 segments, per-vertex tapered widths, round caps/joins, opaque strokes composited at `lineOpacity` over a flat background color, 5120×2880, one pass < ~33 ms, latest Chrome only.

## 0. Key insight from the code being reproduced

`background.ts` does **not** draw joined paths — it strokes each segment as an independent round-capped capsule at full opacity onto one fg raster, then alpha-composites that raster over the background in one pass. That is *literally* per-segment capsule coverage with premultiplied src-over blending (Canvas2D AA edges at overlapping caps double-blend the same way the GPU would). So the GPU reproduction needs **no join/miter geometry at all** — a per-segment capsule is a faithful model, including the blend semantics at joints.

## 1. Techniques (quality/perf at 800×400 segments, 5120×2880)

WebGPU has no wide-line primitive: `line-list`/`line-strip` topologies are fixed 1 px ([spec](https://www.w3.org/TR/webgpu/#primitive-topology)). Options:

| Technique | Quality vs Canvas2D | Perf at 5K, 320k segs | Notes |
|---|---|---|---|
| **Instanced quad expansion + per-fragment capsule SDF coverage (analytic AA)** | **Closest** — 8-bit analytic coverage, same class as Skia's analytic AA | Trivial: one `draw(4, N)` call; ~640k tris, thin fills | Round caps + taper come free from the SDF |
| Instanced quads + geometric edges only (no fragment AA) | Poor — jaggies | Fastest | Not acceptable |
| 4× MSAA (max supported) | Mediocre on 1–3 px tapered lines — 4 coverage levels vs 256 | ~2–3× fill cost + resolve | WebGPU v1 only guarantees `count: 4` ([webgpufundamentals: MSAA](https://webgpufundamentals.org/webgpu/lessons/webgpu-multisampling.html)) |
| 2× supersample + bilinear downsample | Decent | 4× fill at 14.7 Mpx + extra pass | Wasteful; still not exact coverage |
| SDF texture / meta-ball tricks | Wrong tool for 320k individual strokes | n/a | For outlines/fx, not mass polylines |

**Geometry**: one instanced draw. Per-instance data: `p0, p1, w0, w1, color` (`stepMode: 'instance'`), vertex shader expands a quad (or 2 triangles) covering the segment + `max(w) + AA margin`. Alternatively a pre-expanded vertex buffer (6 verts/segment) — same result, instancing is simpler and keeps the buffer compact ([MDN WebGPU API](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API), [vertex buffers lesson](https://webgpufundamentals.org/webgpu/lessons/webgpu-vertex-buffers.html)).

**Fragment**: exact 2D SDFs are standard, published formulas — `sdSegment` (capsule) and **`sdUnevenCapsule`** (two different end radii — exactly a tapered round-capped segment) from [Inigo Quilez, 2D distance functions](https://iquilezles.org/articles/distfunctions2d/). Coverage = clamp of distance over a 1 px window (linear `smoothstep`); analytic-coverage vector rendering is the classic technique (Loop & Blinn 2005, [Resolution Independent Curve Rendering](https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf); coverage-buffer lineage Nehab & Hoppe 2008). If the smoothstep approximation shows a visible delta vs Canvas2D at the referee diff, an exact-area approximation (erf-style normalization) is the known refinement.

**Blend**: `rgba8unorm` target, premultiplied src-over with `alpha = coverage`, color = line color at full alpha — order-independent where coverage = 1, double-blends AA edges at overlapping caps exactly like the current Canvas2D output. Then a fullscreen composite pass: `out = bg * (1 − cov·opacity) + fg · opacity` (reproduces `ctx.globalAlpha = lineOpacity; drawImage(fg)`), also absorbing Post's bloom/tone steps later.

Perf verdict: 320k segments of ~1–6 px width over 14.7 Mpx is far below what any recent GPU does per 33 ms frame; a single-pass instanced draw + composite blit will be dominated by texture/bandwidth setup, not fill.

## 2. Matching Canvas2D AA quality

Canvas2D (Skia) strokes are analytically antialiased (per-pixel area coverage, not MSAA). Therefore:

- **Winner: analytic per-fragment coverage from the capsule SDF** — same coverage model, 8-bit alpha. Expect near-pixel-identical side-by-side.
- 4× MSAA gives only ~5 coverage levels on a 1 px edge — visibly worse on tapered hairlines; also costs a 14.7 Mpx multisample texture + resolve. Use MSAA only as an optional crutch if SDF edges misbehave.
- Supersampling is the brute-force fallback (2× costs 4× fill of a 5K target).

## 3. Render-once-then-static (Worker + OffscreenCanvas + WebGPU)

- `OffscreenCanvas` works in Workers and is a transferable; `getContext('webgpu')` on an OffscreenCanvas is part of the WebGPU canvas story; WebGPU is exposed in workers via `WorkerNavigator.gpu` ([MDN WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API), [MDN OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas), [spec](https://www.w3.org/TR/webgpu/)). Chrome shipped WebGPU in 113 (May 2023); worker/OffscreenCanvas support is present in current Chrome.
- Presentation path: in the Worker, render to the OffscreenCanvas's webgpu context → `transferToImageBitmap()` → `postMessage` (ImageBitmap is transferable) → main-thread `<canvas>` with a `bitmaprenderer` context → `transferFromImageBitmap()` ([MDN transferToImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/transferToImageBitmap)). This is the documented synchronous-display pattern.
  - ⚠ Verify in spike: `transferToImageBitmap()` on a **webgpu-context** OffscreenCanvas (docs describe the mechanism context-agnostically, but Chrome has had quirks here). Fallback if broken: `copyTextureToTexture`/`copyExternalImageToTexture` into a separate 2D-context OffscreenCanvas (or main-thread canvas) and blit from that — costs one extra copy, still run-once.
- **Battery**: correct, no rAF loop is needed. WebGPU presents on `queue.submit()` + the canvas compositing step; there is no implicit frame loop. Render once per Image/preview change, then the page holds a static bitmap. (`rAF` doesn't even exist in classic workers; nothing forces a loop.)
- Sizing note: create the OffscreenCanvas at the raster resolution (5120×2880 export / 0.5× preview) and let CSS scale for display.

## 4. Fast 5K PNG encode off main thread

- `OffscreenCanvas.convertToBlob({ type: 'image/png' })` in the Worker — async, PNG is the required-to-support default format, encoding happens off the main thread ([MDN convertToBlob](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/convertToBlob)). Path: render → (if needed, copy the GPU texture into a 2D-context OffscreenCanvas or reuse the webgpu canvas) → `convertToBlob`. Expect hundreds of ms for a 14.7 Mpx PNG — fine because it's off-thread and async.
- `createImageBitmap` is not needed for encode (that's a decode/copy helper); avoid GPU→CPU→ImageBitmap→canvas round trips where possible.
- Alternative: WebCodecs `ImageEncoder` (Chrome) can encode PNG/ImageData off-thread — only worth testing if `convertToBlob` shows up as a bottleneck.

## 5. Known WebGPU gotchas

- **Canvas config**: `context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'premultiplied' })` — never hardcode `rgba8unorm`; preferred format is `bgra8unorm` on many platforms ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/GPUCanvasContext/configure)).
- **`getCurrentTexture()`** is per-present; a canvas resize invalidates it — reconfigure and re-fetch after size changes ([webgpufundamentals: resizing](https://webgpufundamentals.org/webgpu/lessons/webgpu-resizing-the-canvas.html)).
- **Device loss**: await `device.lost`; on loss, re-request adapter/device and re-create resources. Validation errors are async & "contagious" — use `pushErrorScope`/`popErrorScope` + `uncapturederror` event during development ([MDN GPU error handling](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API#gpu_error_handling), [toji.dev best practices](https://toji.dev/webgpu-best-practices/error-handling)).
- **Limits**: default `maxTextureDimension2D` = 8192 → 5120 wide is fine; only request the limits you actually need ([webgpufundamentals: limits & features](https://webgpufundamentals.org/webgpu/lessons/webgpu-limits-and-features.html), [spec limits](https://www.w3.org/TR/webgpu/#limits)).
- **MSAA**: `count` 4 or 1 only in WebGPU v1 ([webgpufundamentals: MSAA](https://webgpufundamentals.org/webgpu/lessons/webgpu-multisampling.html)).
- **Feature detection**: `navigator.gpu` (secure context only — HTTPS/localhost); then `requestAdapter({ powerPreference: 'high-performance' })` may return `null` → surface the front-page warning per the map's note. Adapter/device requests can fail on blocklisted drivers.
- Buffer uploads: `device.queue.writeBuffer` per rerender; geometry is normalized coords × target dims in the shader (matches `widthScale`/`forEachSegment` semantics, including the `w <= 0.05` px cull done CPU-side).

## Verdict — what to build the spike on

1. **One instanced draw call**: per-segment instances `(p0, p1, w0, w1, color)`, vertex shader emits capsule-enveloping quads.
2. **Fragment shader**: `sdUnevenCapsule`-style distance → 1 px analytic coverage → premultiplied src-over into an `rgba8unorm` target. No joins, no miters, no MSAA.
3. **Fullscreen composite pass** for background color × `lineOpacity` (and later Post bloom/tone).
4. **All of it in a Worker** on an OffscreenCanvas webgpu context; present via `transferToImageBitmap` → main-thread `bitmaprenderer` (verify; texture-copy fallback documented above). No rAF loop.
5. **Encode via `convertToBlob('image/png')`** in the Worker.

Risk items to verify in the spike (in order): Chrome's `transferToImageBitmap` on webgpu-context OffscreenCanvas; pixel-diff of smoothstep coverage vs Canvas2D output (upgrade to exact-area coverage if the referee diff complains); 5K offscreen-canvas allocation limits on low-end GPUs.

## Sources

- MDN: [WebGPU API](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API), [OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas), [transferToImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/transferToImageBitmap), [convertToBlob](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/convertToBlob)
- [WebGPU spec](https://www.w3.org/TR/webgpu/) (topology, limits, canvas context) + [gpuweb design docs](https://github.com/gpuweb/gpuweb/tree/main/design) (error conventions, device loss, worker transfer of GPU objects)
- webgpufundamentals.org: [Multisampling](https://webgpufundamentals.org/webgpu/lessons/webgpu-multisampling.html), [Limits & features](https://webgpufundamentals.org/webgpu/lessons/webgpu-limits-and-features.html), [Resizing](https://webgpufundamentals.org/webgpu/lessons/webgpu-resizing-the-canvas.html)
- Inigo Quilez: [2D distance functions](https://iquilezles.org/articles/distfunctions2d/) (`sdSegment`, `sdUnevenCapsule`)
- Loop & Blinn 2005, [Resolution Independent Curve Rendering Using Programmable Graphics Hardware](https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf) (analytic-coverage vector rendering lineage)
- [toji.dev WebGPU error-handling best practices](https://toji.dev/webgpu-best-practices/error-handling)
