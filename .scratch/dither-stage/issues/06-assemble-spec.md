# 06 — Assemble and ratify the Dither stage spec

Type: grilling
Status: resolved
Blocked by: 01, 02, 03, 04, 05

## Question

Assemble `.scratch/dither-stage/spec.md` from the resolved tickets — pixel-chain wiring (run.ts, renderer.ts pass chain, worker protocol), WGSL pass plan, config schema (`schemas.ts`), defaults + HMR (`src/config/dither.ts`), store wiring, controls, `normalize.ts` backfill, and testing approach — then ratify it with the user until it's implementation-ready.

Also the moment to add the Dither term to root `CONTEXT.md` and record an ADR if the reorder is the kind that's hard to reverse.

## Answer

Resolved 2026-08-16 (grilling; spec written and ratified over one Q&A round). Spec: [spec.md](../spec.md). Domain docs landed: CONTEXT.md **Dither** entry + [ADR 0001](../../../../docs/adr/0001-composite-last-pixel-chain.md) (composite-last reorder).

Ratified decisions made during assembly (all others flowed from tickets 01–05 as written):

- **Grid is proportional per raster** (`Gw = round(f × rasterWidth)`), not canonical-export-res: a canonical 2560-wide grid would minify below 512-wide drafts and 640-wide thumbs (nearest sampling can't minify — moire/mush). Proportional gives every raster its own grid at identical normalized cell size: crisp square dots at draft/preview/thumb/export, faithful drafts, no special-casing. Bayer mod-8 / blue-noise mod-128 tiling works at any grid size, so nothing else depended on canonicity.
- **Dither is opt-in**: shipped default `algorithm: "none"` (extra feature, not the new house look) and legacy-Snapshot backfill `"none"` (saved looks keep clean ink).
- **`"background"` worker output retired**: under composite-last it duplicated the image. New outputs `"post"` / `"dither"` (premultiplied transparent bitmaps); Background pane draws the image; Post/Dither panes fill the live paper color client-side then draw their bitmap (Dither falls back to post when off). One fewer GPU pass.
- **Testing**: `e2e/harness/dither.ts` driving the real GpuRenderer — (a) interior stroke pixels byte-quantized to the level set, (b) paper pixels byte-exact background (pins never-dither-coverage), (c) `"none"` = exact pass-through, (d) bayer ≠ blueNoise; plus unit updates (normalize backfill, controls order/titles, store categorySlices, randomizeSlice). Bloom harness unaffected (contrast=1 still identity under the alpha-anchored curve).

Spec covers: DitherConfig schema, `src/config/dither.ts` + HMR, store wiring (`categorySlices.post: ["post","dither"]`), editor row `7 Dither` (Post → `6 Post FX`, Background → `8`), full WGSL for BRIGHT/FINAL rewrites + new DITHER (exact box-average downsample, premult-rgb quantization, alpha passthrough) + scaled-textureLoad COMPOSITE, DimsSlot changes (post/dither textures + premultiplied canvases, grid-dims recreate), params buffers, blue-noise texture lifecycle per ticket 04, protocol/FrameMsg changes, ViewerView/EditorView plumbing, normalize backfill, file-by-file change list.
