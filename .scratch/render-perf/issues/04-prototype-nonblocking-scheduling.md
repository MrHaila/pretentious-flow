# Prototype: non-blocking scheduling spike

Status: resolved
Type: prototype
Blocked by: 02, 03

## Question

What architecture keeps the UI freeze-free end to end? Spike a Worker + OffscreenCanvas pipeline that runs once and blits a static bitmap; include a draft-preview strategy for live slider dragging (low-res draft during drag, full quality on commit). Measure: input latency during render, commit→full-preview time, and confirm no continuous rAF loop after render.

## Answer

**Verdict: the Worker + OffscreenCanvas run-once architecture works end to end.** Spike at `#/spike/scheduling` (same branch): worker owns a persistent `GpuRenderer` (device + pipelines created once — kills the 425 ms shader-compile-per-render) and a persistent `PipelineCache`; main thread holds a `bitmaprenderer` canvas; frames arrive as transferred `ImageBitmap`s. `transferToImageBitmap()` on a **webgpu-context** OffscreenCanvas works in Chrome (research risk item confirmed; buffer-copy fallback implemented but never triggered).

Measured (headed Chrome, real mouse drag, 11 input events):

| metric | worker GPU (draft→commit) | main-thread Canvas2D (today) |
|---|---|---|
| input dispatch p95 / max | 0.3 / 0.5 ms | 0.3 / 0.3 ms |
| **max gap between inputs** | **37 ms** (= drag cadence) | **229 ms** (event starvation — main thread blocked ~230 ms per render) |
| commit→full preview (2560×1440) | **5–10 ms** | 0 ms (already rendered, blocking) |
| 5K export, all in worker | render 15 ms + readback 121 ms + encode → 1.7 MB PNG | — |

- Dispatch latency alone is a lying metric — queued events dispatch fast after unblock. The **inter-input gap** is the freeze signal; the referee protocol should use it (→ ticket 05).
- Draft strategy: low-res (512×288) render per input, coalesced (one in flight, latest pending wins), full render on `change`. Drafts ~5 ms gpu each; slider feels live.
- No rAF anywhere in the render path; page holds a static transferred bitmap. Worker `convertToBlob` encodes PNG off-thread (deterministic texture→buffer readback path since canvas-readback is unreliable).
- Gotcha: `copyTextureToBuffer` needs `COPY_SRC` in the texture's usage flags (validation error otherwise).

Architecture decision for integration: **one render worker owning device + pipelines + geometry cache; main thread sends config + dims, receives ImageBitmaps; drafts coalesced at one-in-flight; export fully in worker.**
