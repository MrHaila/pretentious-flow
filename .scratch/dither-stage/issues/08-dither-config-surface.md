# 08 — Dither config surface

**What to build:** Dither becomes a configured stage — opt-in, off by default. `DitherConfig { algorithm: "none" | "bayer" | "blueNoise"; grid: number; levels: number }` (grid = fraction of raster width, 0.05–1.0 step 0.05, default 0.5; levels 2–16 step 1, default 6), placed between `post` and `background` in the Config schema. Defaults live in a new config slice with HMR accept, wired into the store's default config. Dither rerolls with Post FX (`categorySlices.post = ["post", "dither"]`, no new sub-seed; ⟳ randomizes all three fields including landing on `"none"` — accepted). Editor gains the "7 Dither" row (select-as-toggle algorithm + two ranges, no dimming when off) between retitled "6 Post FX" and renumbered "8 Background". Legacy snapshots backfill `algorithm: "none"` / 0.5 / 6 in normalization. The Dither pane appears in the editor and falls back to the Post output while dither is off or not yet rendering (spec §2, §5, §6).

**Blocked by:** 07 — Composite-last chain reorder (Post pane/paper-fill machinery and the post intermediate this builds on).

**Status:** resolved

- [x] Config schema carries `dither` between `post` and `background`; defaults `none` / 0.5 / 6 via new config slice with HMR accept
- [x] Store: `categorySlices.post = ["post", "dither"]`; `reroll("post")` randomizes dither fields, select may land on `"none"`
- [x] Editor: eight stage rows in pipeline order titled "6 Post FX", "7 Dither", "8 Background"; grid/levels controls stay enabled when algorithm is `"none"`
- [x] Dither pane renders in the editor, showing the Post output until a real dither output exists
- [x] Snapshot normalization: legacy snapshot without dither backfilled `"none"` / 0.5 / 6; snapshot with a dither slice untouched
- [x] Unit tests updated and green: controls (order + titles), store (category slice + reroll), normalize (backfill)

## Comments

- Implemented 2026-08-16. EditorView refactors 07's inline Post pane drawer into a shared `paperPane(ink, bg)` helper; `drawDither` memoizes on `dither ?? post` + live background so the fallback redraws exactly when the Post pane does. Tickets 09–10 should only need to swap the fallback for the real bitmap.
- `Intermediates.dither: ImageBitmap | null` carries forward in ViewerView (stays `null`, retired on replace) until the worker frame gains the dither output — no protocol change in this ticket, renderer ignores the config.
- Typed `Config` literals in run/client/link tests gained the dither slice (required field); link roundtrip would otherwise fail through normalize's backfill.
