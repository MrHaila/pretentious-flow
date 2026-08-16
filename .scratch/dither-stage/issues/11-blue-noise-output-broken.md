# 11 — Blue-noise output is visually broken

**What to build:** Blue-noise dithering produces wrong output in the app: fully white pixels come through, and areas that should read as dithered mid-tones render as black or odd off-colors. Bayer looks correct; blueNoise does not. The e2e gate does not catch this (it only asserts bayer ≠ blueNoise and paper purity — not output quality). Diagnose the root cause (suspects: PNG decode/upload path, texture format/usage flags, the threshold formula `(texel + 0.5) / 256` from ticket 10's documented deviation, `.r` channel contents of the asset) and fix it so blueNoise renders the expected ordered-but-noisy quantization like the palette prototype (`.scratch/dither-stage/prototypes/palette.html`) showed. Then extend the dither e2e harness so this class of regression is caught: interior dithered pixels must sit on the quantization ladder near the stroke color — no fully-white pixels unless the stroke color justifies them, no unexplained off-ladder colors. Amend spec §3 if the threshold/decode story changes.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Reproduced and root-caused (not papered over — a written diagnosis in the ticket comments)
- [x] blueNoise in the app looks like proper blue-noise ordered dithering; no stray white pixels, no black/off-color blotches in mid-tones
- [x] Paper purity + bayer behavior unchanged (existing dither e2e a–c stay green)
- [x] New e2e assertion fails on the pre-fix code and passes on the fix (demonstrated in ticket comments)
- [x] Spec §3 updated if the threshold formula or asset decode story changed

## Comments

- Root cause (2026-08-17): fsBlue's threshold `(texel + 0.5) / 256` divided an already-normalized value. `textureLoad` on `rgba8unorm` returns `.r` ∈ [0,1], unlike `f32(BAYER[...])` which is a raw 0–63 integer — so the `(v + 0.5) / N` bin-midpoint convention only holds for bayer. The whole noise range collapsed to t ∈ [0.002, 0.006] ≈ constant zero: `floor(avg·k + t)` never crossed level boundaries → no dithering, interiors posterized to one flat off-color per channel, and bloom/tone-pushed channels (premult-clamped to 1.0) floored straight to level k → solid white blobs. Ticket 10's "keeps every other threshold effectively unchanged" conflated raw-byte and normalized semantics; the stray-dot observation itself was real (raw `.r` = 1.0 at byte-255 texels puts level-1 dots on zero-coverage paper), but the /256 cure killed the dithering along with the dots.
- Evidence (Playwright probes against the real renderer, dev server, headed Chrome):
  - Upload path exonerated: GPU readback of the uploaded texture shows `.r` = perfect flat blue-noise (256 distinct values, exactly 64 texels per value incl. 64 at 255); alpha is 255 everywhere; `copyExternalImageToTexture` validates clean in an error scope. CPU-side `createImageBitmap({colorSpaceConversion:"none", premultiplyAlpha:"none"})` decode is exact in every variant probed.
  - Symptom repro: hued mid-tone stroke hsl(210 70% 60%) at levels 6, identity post — pre-fix blueNoise interior = ONE flat color (51,153,204) across all 3775 probe pixels (zero dither spread); bayer = 3 colors across adjacent levels.
- Fix: `renderer.ts` fsBlue threshold → `(textureLoad(bnTex, g & vec2i(127), 0).r * 255.0 + 0.5) / 256.0` — restores raw-byte scale before the (v+0.5)/N midpoint, matching fsBayer. Max t = 255.5/256 < 1, so ticket-02's zero-coverage purity invariant holds (raw `.r`'s 1.0 top-end was the actual stray-dot mechanism). Post-fix probe: blueNoise interior = 3 colors, adjacent levels r∈{51,102}, b∈{204,255} — same span as bayer, different (noise) pattern.
- New e2e quality gate (would have caught this): harness exposes `bayerLevels`/`blueLevels` — the distinct interior per-channel bytes; spec asserts both equal `[85, 170]`, the adjacent ladder pair for the stroke color (130/255 · 3 = 1.53). Set membership generalizes the bayer-style ladder check to blueNoise and rules out flat posterize (single level), stray white (255), and black blotches (0) in one assertion. Proof: pre-fix run fails with `blueLevels = [85]` (bayer assertion green above it); post-fix run all green.
- Verification: `pnpm check`, `pnpm test` (140), `pnpm test:e2e` (10/10 — the documented 5K-export env flake did not fire), dither gate green, `pnpm build` green. Spec §3 fsBlue amended (normalized-load note + corrected literal).
