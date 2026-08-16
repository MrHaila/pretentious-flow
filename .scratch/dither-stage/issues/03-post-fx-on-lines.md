# 03 — Post FX semantics on transparent-backed lines

Type: grilling
Status: resolved
Blocked by: 01

## Question

If the chain reorders (ticket 01), Post FX — bloom threshold, gaussian blur, tone curve — runs on transparent-backed, premultiplied lines instead of the composited image. How should each effect behave?

- Bloom: threshold on luminance ignoring alpha? Does bloom still read/leak the background color at all?
- Tone curve: applied to premultiplied rgb, or unpremultiplied then re-premultiplied?
- Does the bright-pass + blur pipeline need an alpha-aware variant of `BRIGHT_WGSL`/`BLUR_WGSL`?

If ticket 01 rejects the reorder, close this as moot and record why.

## Answer

Decided (grilling, 2026-08-16); ticket 01 chose the reorder, so this is live:

- **Bloom thresholds unpremultiplied ink luminance**: `l = a > 0 ? dot(rgb/a, vec3f(0.3, 0.59, 0.11)) : 0`; emitted energy stays coverage-weighted premultiplied (`c·k`). Threshold keeps its meaning as a *color* test — thin bright strokes bloom proportional to their energy instead of dropping below threshold.
- **Bloom reads ink only.** No path from Background hue/lightness into bloom. Threshold-semantics shift (composited luminance → ink-color luminance) accepted, no paper term, no threshold compensation — the fix behind ticket 01's "bug wearing a feature's clothes".
- **Tone curve is alpha-anchored affine**: `toned = a·pivot + (rgb − a·pivot)·contrast`, rgb clamped to [0, 1]. Division-free; exactly equals unpremultiply→tone→re-premultiply for an affine curve; zero wherever `a = 0` (no fog on the paper — naive premult tone would fog the whole field with `pivot·(1−contrast)`).
- **No alpha-aware BRIGHT/BLUR variants.** Bloom lives entirely in premultiplied rgb as energy; bright/blur scratch textures keep their alpha=1 convention; FINAL adds `bloom·intensity` to premult rgb and passes `fg.a` through **untouched** — glow never creates coverage, keeping ticket 02's "alpha never dithered" boundary clean (glow is light, not ink).
- **Ordering: add-bloom-then-tone kept.** Bloom-only pixels (`a = 0`) anchor pivot at 0, so halos get pure contrast amp (`bloom·contrast`) rather than the pivot-lifted curve — accepted for cohesion; one ordering across old and new chains.

Spec notes for ticket 06: BRIGHT_WGSL gains the unpremultiply guard; FINAL_WGSL switches to the alpha-anchored tone and passes alpha through; both read `fg` (transparent-backed) instead of `comp`.
