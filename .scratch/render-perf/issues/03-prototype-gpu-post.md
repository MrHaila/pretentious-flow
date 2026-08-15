# Prototype: GPU post pipeline spike

Status: resolved
Type: prototype
Blocked by: 01

## Question

Can Background + Post (alpha compositing, bloom threshold + blur + additive blend, tone curve) be reproduced on the GPU (shaders/LUTs) with side-by-side-identical results to the current `post.ts`/`background.ts` output, at 5K, fast?

## Answer

**Verdict: yes.** Spike extends `#/spike/gpu-lines` (same branch) with a "with Post" checkbox: Canvas2D background+post vs full GPU pipeline (lines → bg×opacity composite → half-res bright-pass → separable Gaussian → additive + tone), same Snapshot at 5120×2880.

Numbers (headed Chrome, warm):

| | Canvas2D (bg + post) | WebGPU full pipeline |
|---|---|---|
| wall time | ~9.5 + ~203 (post) ≈ 212 ms | **12.8–14.9 ms** |
| pixel diff vs Canvas2D | — | max 97/255, mean 0.069, pixels >1/255: **0.63%** |

- Post reproduction recipe that matched: half-res bilinear downsample → hard luma threshold (0.3/0.59/0.11, `>` not `≥`) → separable Gaussian σ = `bloomRadius/2` half-res px, kernel radius ⌈3σ⌉ → bilinear-upsampled additive at `bloomIntensity` → `clamp(pivot + (v−pivot)·contrast)` per channel. Chrome's CSS blur is close enough to a true Gaussian that the additive halo diff stays sub-1%.
- Canvas2D post is the CPU bottleneck it looked like: ~203 ms of `getImageData` round-trips at 5K; GPU does the same work essentially free on top of the line pass.

Gotchas found:

1. **First submit includes shader compilation**: ~425 ms one-time; warm 12.8 ms. Real integration needs pipeline warmup (precompile at idle, keep device alive across renders — also mandated by battery/run-once goals).
2. **`queue.writeBuffer` before a single `submit` cannot re-write the same uniform buffer for different passes** — the last write wins for all passes. One param buffer per pass (bg / bright / blurH / blurV / final).
3. Same webgpu-canvas readback race as ticket 02 affects `drawImage` even in headed Chrome — the in-page referee now reads via `toDataURL` → Image, which is reliable.
