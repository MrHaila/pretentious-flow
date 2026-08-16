# 07 — Composite-last chain reorder

**What to build:** The pixel chain reorders to Coloring → Post FX → Background. Post FX (bloom + tone) now runs on the transparent-backed, premultiplied lines instead of the opaque composite: bloom thresholds **unpremultiplied ink luminance** (paper has no path into bloom), tone becomes the **alpha-anchored affine** curve with alpha passing through untouched (no paper fog at zero coverage). Composite runs last, sampling the Post output over the paper color — the exported image and final pane come from this new composite path. The old background composite pass and canvas variant of the final pass are retired; the worker frame carries the Post output (transparent, premultiplied) instead of the background bitmap. Existing Snapshot looks change — accepted, no legacy path (spec §1, ticket 01). Follows spec §3 (pass chain, BRIGHT/FINAL/COMPOSITE WGSL, params, slots, canvases), §4 (protocol/worker), §5 (intermediates, ViewerView, EditorView post/background drawers + paper fill), §7 (bloom suite must stay green).

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Editor open: Post pane shows the Post FX output (ink, transparent) drawn over a fill of the live paper color; Background pane shows the final composite — same pixels as Image
- [x] `toneContrast = 1` is still the identity under the alpha-anchored curve; zero-coverage paper is byte-exact background color (no bloom energy, no fog)
- [x] Export renders through the new composite pass onto the per-call COPY_SRC texture; exported PNG is opaque with paper color where ink coverage is zero
- [x] Worker frame transfers the Post bitmap; the `"background"` render output is retired end-to-end (protocol, worker, ViewerView, intermediates)
- [x] Paper color used for pane fills matches the GPU composite's paper (shared constant/helper, spec §5)
- [x] Bloom e2e spec + harness pass unchanged; render/preview/app e2e suites green

## Comments

- Implemented 2026-08-16. Deviation from spec §3 mechanics: the Post pane canvas is filled by a trivial exact-texel `blit` pass (FS_VERT + textureLoad), not `copyTextureToTexture` — Chrome's canvas textures don't guarantee `COPY_DST` (verified `GPUValidationError` kills the whole command buffer). FINAL still only ever writes the rgba8unorm post texture; the blit is a separate module. Tickets 08–10 should reuse `pipelines.blit` for the dither pane canvas.
- `paperColor(hue, lightness)` + `PAPER_SATURATION = 30` live in `src/lib/color.ts` (shared by GPU `writeParams` and the editor pane fill) rather than being exported from renderer.ts, so the main thread never imports the GPU module.
- `e2e/render.spec.ts` "5K export completes within 1s" fails identically on a clean tree (Playwright-runner + headed-Chrome download-event issue on this machine; the config marks render.spec a manual, never-in-CI gate). Export path verified working via app.spec export test, og.spec, and three manual headed probes (178–299 ms click→download).
