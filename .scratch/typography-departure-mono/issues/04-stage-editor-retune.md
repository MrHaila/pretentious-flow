# 04 — Stage Editor retune

**Parent:** [Spec](../spec.md)

**What to build:** The Stage Editor is legible and intentional at small pixel-font sizes: stage headers and active states express hierarchy through ALL CAPS plus real bold/letter-spacing/size (not generic weights and title casing); control labels, numeric inputs, and randomize buttons are readable without squinting; spacing around controls adjusted where the new font metrics require. Numeric inputs inherit the font cleanly so Config value editing matches surrounding text.

**Blocked by:** 01 — Vendor Departure Mono + global font foundation.

**Status:** ready-for-human

## Comments

Done. Stage headers → 16.5px (1.5× grid) ALL CAPS + spacing, `font-weight: normal`; control labels + hint uppercase; numeric outputs/selects inherit Departure Mono (verified computed font). No overflow regressions. e2e passes.

- [x] Stage headers and emphasis use ALL CAPS + real bold/spacing, no faux-bold weights
- [x] Control labels and numeric inputs legible at small tuned sizes; inputs inherit the font
- [x] Active/hover states clearly distinguishable
- [x] No layout regressions across stage panes and controls
- [x] e2e suite passes (behavior-based selectors unbroken by spacing changes)
