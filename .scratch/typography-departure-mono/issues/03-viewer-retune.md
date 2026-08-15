# 03 — Viewer retune

**Parent:** [Spec](../spec.md)

**What to build:** Viewer chrome — buttons, labels, any metadata — styled to match the pixel font's character: sizes tuned to the font's native grid, ALL CAPS on labels/headers via CSS, and emphasis expressed through case, letter-spacing, or the font's real bold rather than faux `font-weight: 600`. Hover and disabled button states stay clearly distinguishable with the new styling.

**Blocked by:** 01 — Vendor Departure Mono + global font foundation.

**Status:** ready-for-human

## Comments

Done. All app buttons (global rule) ALL CAPS + letter-spacing; GpuWarning headers uppercase, explicit `font-weight: normal` (no faux bold — single-weight font). Hover/disabled states unchanged (background/opacity) and still distinct. e2e passes.

- [x] Buttons and labels crisp at tuned sizes; no faux-bold weights
- [x] Display-only labels/headers in ALL CAPS via `text-transform`
- [x] Hover and disabled states remain visually distinct
- [x] No layout regressions in the Viewer
- [x] e2e suite passes
