# Research: GPU line rendering techniques

Status: resolved
Type: research
Blocked by: (none)

## Question

How do we render ~800 polylines (~400 segments each, per-vertex widths, tapered to zero, round caps/joins, alpha-composited over a background color) on WebGPU at 5K in a single pass under ~33 ms? Cover: triangle-strip/instanced expansion vs other stroking techniques; anti-aliasing approaches (analytic/SDF/MSAA) that match Canvas2D quality; render-once-then-static patterns (no continuous loop, OffscreenCanvas in a Worker, transferToImageBitmap/copyExternalImageToTexture blit) and their battery implications; image encode (PNG at 5K) off the main thread.

## Answer

Findings: [research/gpu-line-rendering.md](../research/gpu-line-rendering.md)

Verdict gist: current `background.ts` semantics are exactly "independent round-capped capsule per segment, premultiplied src-over, then one opacity composite" — so the spike should be **one instanced draw call (per-segment quads from `(p0,p1,w0,w1,color)`) + per-fragment capsule/uneven-capsule SDF coverage** (analytic AA, the only approach close to Canvas2D/Skia quality — WebGPU caps MSAA at 4×, inadequate for tapered hairlines) into an rgba8 target, plus a fullscreen background×opacity composite pass. Run it all in a Worker on an OffscreenCanvas webgpu context, present once via `transferToImageBitmap` → main-thread `bitmaprenderer` (no rAF loop → battery-safe; verify the webgpu-context `transferToImageBitmap` quirk in Chrome, texture-copy fallback documented), encode PNG via `convertToBlob` in the Worker. 320k thin segments at 14.7 Mpx is far under the 33 ms budget on any recent GPU; 5120 px fits the 8192 `maxTextureDimension2D` default.
