# 12 — Grid control restricted to power-of-two fractions

**What to build:** Non-power-of-two grid fractions (e.g. 0.3, 0.45) produce visually uneven dither cells; only power-of-two divisions of the raster width look good. The grid control changes from a range slider to a select offering exactly: 1, 1/2, 1/4, 1/8, 1/16 (i.e. 1, 0.5, 0.25, 0.125, 0.0625). Default stays 0.5. `DitherConfig.grid` remains a number (fraction of raster width) — only the control surface restricts choices, so ⟳ randomization picks among these values via the existing select randomization, and proportional-grid rendering is unchanged. Amend spec §2 to record the closed value set.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] Editor Dither row shows grid as a select with 1, 1/2, 1/4, 1/8, 1/16 (displayed however sibling selects display raw values, unless a formatter precedent exists)
- [ ] ⟳ randomization lands on one of the five values only
- [ ] Default config and snapshot backfill unchanged (0.5)
- [ ] Unit tests updated (controls: select def + options; store: reroll within set) and green
- [ ] Spec §2 amended with the closed value set
