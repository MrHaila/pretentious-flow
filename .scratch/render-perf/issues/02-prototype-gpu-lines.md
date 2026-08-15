# Prototype: GPU line renderer spike

Status: resolved
Type: prototype
Blocked by: 01

## Question

Does a WebGPU stroke renderer reproduce today's Line output quality (tapered widths, round caps, AA) at interactive speed? Spike renders Lines from a real Snapshot at 5K; judged by side-by-side against the current Canvas2D render and by wall-clock time.

## Answer

**Verdict: yes.** Spike lives at route `#/spike/gpu-lines` on branch `research/gpu-line-rendering` (throwaway; main untouched). It renders the `first-light` Snapshot's Lines at 5120×2880 both ways and diffs.

Numbers (headed Chrome, M-series hardware):

| | Canvas2D (warm) | WebGPU |
|---|---|---|
| wall time | 8.3 ms | cpu 3.7 + submit 0.1 + **gpu 9.4** ms |
| pixel diff vs Canvas2D | — | max 77/255, mean 0.064, pixels >1/255: **0.10%** |

- 61 lines / 22,653 instances survive Mask culling for this Snapshot (not the 800×400 worst case from research, but same class). 8×8 tile mean colors are identical between the two renders; to the eye side-by-side identical.
- Architecture validated exactly as ticket 01 predicted: one instanced draw (per-segment capsule quads), `clamp(0.5−d)` 1px analytic AA from the tapered-capsule distance, premultiplied src-over into an rgba8 texture, then a fullscreen bg×lineOpacity composite pass. No joins, no MSAA.
- Bonus knob: `trueTaper` checkbox (endpoint widths instead of per-segment average) — visually unverified; left for the human referee.

Gotchas found (integration-relevant):

1. **WGSL storage struct alignment**: `vec4f color` in the instance struct forces a 48-byte stride — pack 12 floats with 2 pad floats, not 10. Misalignment silently renders garbage.
2. **Y-flip between passes**: a pass rendering with NDC y-up stores row 0 at image bottom; a later `textureLoad` at framebuffer coords reads it flipped. Flip y in the first pass's vertex shader.
3. **Headless Chrome can't read a webgpu canvas via `drawImage`/`createImageBitmap`** (returns transparent black; `toDataURL` works). Automation of the side-by-side protocol (ticket 05) must run headed or decode `toDataURL`.
