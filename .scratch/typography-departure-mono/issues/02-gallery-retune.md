# 02 — Gallery retune

**Parent:** [Spec](../spec.md)

**What to build:** Gallery cards read as crafted, scannable typography: Snapshot names, counts/metadata, and any card chrome set in Departure Mono at sizes re-derived from the root size with relative units, staying on the font's pixel grid. Display-only labels and muted metadata switch to ALL CAPS via CSS `text-transform` — Snapshot names (which are Seeds) keep their exact source casing. The rename input uses the same font, size, and spacing as the display text so committing a rename doesn't make the text jump. Card spacing (padding, alignment) adjusted where the new metrics need it, with no wrap/overflow regressions.

**Blocked by:** 01 — Vendor Departure Mono + global font foundation.

**Status:** ready-for-human

## Comments

Done. Gallery h1 → 22px (2× native grid) ALL CAPS + letter-spacing, weight 400. Snapshot names keep exact casing, same font/size as rename input (verified computed styles match — no jump on commit). No overflow regressions. e2e passes.

- [x] Snapshot names and metadata crisp at tuned pixel-grid sizes (relative units from root)
- [x] ALL CAPS applied via `text-transform` to display-only labels; Seed/Snapshot name casing untouched in data
- [x] Rename input matches display text styling — no jump on commit
- [x] Cards keep current wrap/overflow/alignment behavior
- [x] e2e suite passes
