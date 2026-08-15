# 01 — Vendor Departure Mono + global font foundation

**Parent:** [Spec](../spec.md)

**What to build:** The whole app (Gallery, Viewer, Stage Editor) visibly renders its UI chrome in Departure Mono instead of the system monospace stack. The font is self-hosted — no network fetch — with the official license/attribution kept alongside the vendored files. A single global `@font-face` plus root-level font declaration means every component inherits the font with no per-component `font-family` declarations; form controls keep `font: inherit` so inputs and buttons match. Rendering is crisp: `font-synthesis: none` (no faked weights), the site's `"locl"` feature setting, and antialiasing tuned for pixel glyphs. Sizing at this stage only needs a sane root size near the font's native pixel grid (reference site uses 11px); per-surface retuning happens in later tickets.

**Blocked by:** None — can start immediately.

**Status:** ready-for-human

## Comments

Done. Vendored `DepartureMono-Regular.woff2`/`.woff` v1.500 (checksums verified against the official rektdeckard/departure-mono repo) into `public/fonts/` with `OFL.txt` + font `README.md`. Global `@font-face` in `src/style.css` with `font-feature-settings: "locl"`, `font-synthesis: none`, antialiasing, 11px root (font's native grid), `monospace` fallback. Served locally — no network fetch. Verified all three views render in Departure Mono (computed styles + screenshot run).

- [x] `DepartureMono-Regular.woff2` (plus bold if the official release ships one) vendored into public assets with license file
- [x] Global `@font-face` includes `font-feature-settings: "locl"` and `font-synthesis: none`
- [x] Departure Mono set once at root/body with `monospace` fallback; redundant per-component font declarations removed
- [x] No network request for the font in the dev server (works offline)
- [x] Manual check: all three views render in Departure Mono without layout breakage
