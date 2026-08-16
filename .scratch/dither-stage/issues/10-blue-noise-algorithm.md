# 10 — Blue-noise algorithm

**What to build:** The `blueNoise` algorithm option goes live. In renderer creation, statically import the existing 128×128 blue-noise PNG, decode via `createImageBitmap` with `colorSpaceConversion: "none"` / `premultiplyAlpha: "none"`, and upload once to a persistent 128×128 `rgba8unorm` GPU texture (`TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT`) — stored beside the sampler, never in a render slot, no destroy path; fetch/decode failure throws into the existing worker error path. The DITHER module's second fragment entry samples it with `textureLoad(g & 127)` as the quantization threshold (no sampler); its own pipeline + bind group, since the bayer pipeline's auto layout has no binding for the texture. Selecting `blueNoise` in the editor produces the blue-noise look at the same grid/levels knobs. Follows spec §3 (blue-noise texture story, per-pipeline bind groups, `fsBlue`) and §7 (e2e d).

**Blocked by:** 09 — Bayer dither pass.

**Status:** resolved

- [x] Selecting `blueNoise` dithers with the blue-noise texture at the shared grid/levels; bayer and blueNoise outputs differ within the stroke
- [x] Texture uploaded once at renderer creation and reused across all frames/rasters/slots; bitmap closed after upload
- [x] PNG module typing declared; static import works under Vite dev + build
- [x] Fetch/decode failure surfaces through the worker error path (no silent fallback)
- [x] E2e dither spec extended: bayer ≠ blueNoise within the stroke; full suite green

## Comments

- Implemented 2026-08-16. Deviation from spec §3 fsBlue literal: threshold is `(texel + 0.5) / 256`, not raw `.r`. The asset has a flat 0–255 histogram (64 texels per value incl. 255); a raw threshold of 1.0 makes `floor(0·k + 1) = 1` — pure-white texels put stray first-level dots on zero-coverage paper (30 cells = 480 px in the harness crop), violating the ticket-02 no-stray-dots invariant and e2e (b). The bin midpoint mirrors fsBayer's `(v + 0.5) / 64`, stays < 1.0, and keeps every other threshold effectively unchanged. Verified: raw `.r` scored blueBad = 480 with the exact 30-cell signature; midpoint scores 0.
- Bind groups per pipeline as planned: bayer `{0, 2}`, blue `{0, 1, 2}` — fsBayer's auto layout still excludes bnTex (no validation error; `done` resolves, ladder exact).
- e2e harness gained a third algorithm pass: `blueBad` (the shared ladder + paper-purity check on the fsBlue output) and `algoDiff` (interior pixels where bayer ≠ blueNoise; observed 1987). `paneOn` now includes the blue render.
- dither.spec gained a `waitForFunction(window.__ditherRun)` readiness guard: a dev server that first transforms the new PNG import graph can emit a one-time vite full-reload that destroys a racing `evaluate` ("Execution context was destroyed"); polling bridges the reload.
