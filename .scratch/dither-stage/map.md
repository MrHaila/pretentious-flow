# Wayfinder Map: Dither Stage

Label: `wayfinder:map`

## Destination

A locked, implementation-ready spec for a new Dither Stage at `.scratch/dither-stage/spec.md` — pixel-chain order, config surface, algorithms, and asset story — ready to hand to `/implement`.

## Notes

- Domain: Pretentious Flow pixel chain. Current order: Coloring → Background (GPU composite) → Post (bloom + tone), all WGSL passes in `src/pipeline/gpu/renderer.ts`. Vocabulary in root `CONTEXT.md`; add a Dither entry once the stage's shape settles.
- Skills: `/grilling` + `/domain-modeling` for decision tickets; `/prototype` for look questions. Prototypes live in `.scratch/dither-stage/prototypes/` (precedent: `.scratch/pretentious-flow/prototypes/post.html`).
- Plan, don't do: this map produces decisions; building the stage happens after the spec, via `/implement`.
- Settled at charting (not re-litigated):
  - Destination is the spec, not the build.
  - Export stays 5120×2880; the dither grid is nearest-upscaled (preview 2560×1440, thumbs 640×360 share the grid).
  - Resolution expressed as fraction of image width, so all raster scales show the identical grid.
  - Algo set closed for v1: bayer (fixed 8×8) and blue noise via `src/assets/blue-noise-128.png` (tiling, 128px).
  - Dither gets its own on/off toggle; no generic per-stage enable mechanism.
  - Palette treatment decided by prototype; 1-bit mono, paired ink/paper from Background hue+lightness, and keep-rendered-colors are the candidates.

## Decisions so far

<!-- one line per closed ticket: gist + link -->

- [Blue-noise texture on the GPU](issues/04-blue-noise-on-gpu.md) — static-import the PNG, decode via `createImageBitmap(colorSpaceConversion:"none")` in `GpuRenderer.create()`, upload straight to a persistent 128×128 `rgba8unorm` texture (`TEXTURE_BINDING|COPY_DST|RENDER_ATTACHMENT`) via `copyExternalImageToTexture`; dither pass samples it with `textureLoad(g & 127)` at the shared export-res grid — no sampler, scale-consistent by construction.
- [Pixel-chain order](issues/01-pixel-chain-order.md) — reorder to **Coloring → Post FX → Dither → Background**, unconditional (single pipeline shape, dither pass skipped when off); clean paper confirmed (bg never dithered); coverage-mask alternative rejected; snapshot look change accepted; `background` intermediate = final composite, Post/Dither panes preview over live Background color.
- [Palette treatment](issues/02-palette-treatment.md) — **(d) keep rendered colors** (per-channel quantization + ordered dither, levels-per-channel control); area-average downsample; alpha/coverage never dithered (dithering it sprays dots on paper via bloom halos — verified fix); no ink/paper controls.
- [Dither config surface](issues/05-config-surface.md) — `DitherConfig { algorithm: "none"|"bayer"|"blueNoise" (select-as-toggle, no boolean), grid 0.05–1.0 step 0.05 default 0.5 (fraction of width), levels 2–16 step 1 default 6 }`; joins `categorySlices.post`, ⟳ randomizes all three incl. landing on "none"; editor row chain-ordered between Post FX and Background (Background renumbers to 8).
- [Post FX on transparent-backed lines](issues/03-post-fx-on-lines.md) — bloom thresholds **unpremultiplied ink luminance** (ink-only; paper has no path into bloom; threshold-semantics shift accepted); tone = **alpha-anchored affine** `a·pivot + (rgb − a·pivot)·contrast` (division-free, zero at a=0 — no paper fog); no alpha-aware BRIGHT/BLUR variants — bloom is premult-rgb energy, FINAL passes `fg.a` through untouched (glow ≠ coverage, protects 02's never-dither-alpha rule); add-bloom-then-tone kept (halos get pure contrast amp).
- [11 — Blue-noise output broken](issues/11-blue-noise-output-broken.md) — root cause: `(texel+0.5)/256` divided an already-normalized [0,1] textureLoad by 256 again → thresholds collapsed to ~0.004, no dithering, posterized off-colors + white blobs. Fix: `(texel·255+0.5)/256`; e2e gains adjacent-pair ladder assertions (fails pre-fix: `blueLevels=[85]`). Spec §3 amended.
- [10 — Blue-noise algorithm](issues/10-blue-noise-algorithm.md) — implemented: PNG static-import → `createImageBitmap` (no color-space/premult conversion) → persistent 128×128 rgba8unorm texture uploaded once in `create()`, `fsBlue` + `ditherBlueNoise` at reserved binding 1, per-pipeline bind groups, e2e (d) bayer ≠ blueNoise. Documented deviation: threshold `(texel+0.5)/256` (bin midpoint, mirrors bayer) — raw `.r` puts 255-texels at t=1.0 → stray paper dots, violating the normative no-stray-dots invariant. (Threshold later corrected by ticket 11.)
- [09 — Bayer dither pass](issues/09-bayer-dither-pass.md) — implemented: DITHER WGSL (fsBayer, exact boxAvg, 8×8 BAYER, premult quantize, alpha continuous), ditherBayer pipeline (binding 1 left free for 10's bnTex), proportional grid slots + recreate, `"dither"` output through protocol/worker/client, ViewerView three-output wiring, e2e dither gate (quantized set / paper purity / off pass-through) green. `"blueNoise"` pass-through until 10.
- [08 — Dither config surface](issues/08-dither-config-surface.md) — implemented: `DitherConfig` + `Config.dither` between post/background, config slice + HMR, `categorySlices.post = ["post","dither"]` (⟳ randomizes incl. "none"), editor rows retitled/reordered ("6 Post FX"/"7 Dither"/"8 Background"), shared `paperPane` drawer with `dither ?? post` fallback, normalize backfill `DEFAULT_DITHER`, unit tests per spec §7. No protocol/renderer change (09's).
- [07 — Composite-last chain reorder](issues/07-composite-last-chain-reorder.md) — implemented: Post FX on premult-transparent lines (BRIGHT unpremul-guarded threshold, FINAL alpha-anchored tone), composite last onto paper via scaled `textureLoad` (inkScale=(1,1) until dither), `"background"` output retired for `"post"`, Post pane = paper fill + ink (blit pass, not texture copy — Chrome canvas textures lack COPY_DST), `paperColor()` shared via `lib/color.ts`. All suites green (render.spec 5K-download fail pre-exists on clean tree).
- [Assemble and ratify the Dither stage spec](issues/06-assemble-spec.md) — spec written + ratified at [spec.md](spec.md); grid **proportional per raster** (`Gw = round(f × rasterWidth)` — canonical grid would minify below draft/thumb rasters); dither opt-in (default + legacy backfill both `"none"`); `"background"` worker output retired in favour of `"post"`/`"dither"` transparent outputs (paper fill client-side); e2e dither harness (quantized set, byte-exact paper, off = pass-through, bayer ≠ blueNoise); CONTEXT.md **Dither** term + ADR 0001 (composite-last) recorded. **Map complete** — destination reached; hand to `/implement`.

## Not yet specified

<!-- empty — all fog graduated into and resolved by tickets 02/05/06; map complete -->

## Out of scope

- Generic per-stage enable/disable mechanism (dither-only toggle).
- Additional dither algorithms beyond bayer/blue-noise in v1 (error diffusion — Floyd–Steinberg, Atkinson — deliberately excluded; GPU-unfriendly and a different beast).
- Fixed-palette modes beyond the prototype's candidates (e.g. Game Boy 4-color — dropped at charting; drags in palette-picking UI).
