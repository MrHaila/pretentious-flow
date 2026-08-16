# 05 — Dither config surface

Type: grilling
Status: resolved
Blocked by: 01, 02

## Question

The exact Dither config slice and Stage Editor controls:

- Toggle (on/off) representation in the slice.
- Grid fraction: control range, default, and slider granularity.
- Algo select: bayer vs blue noise.
- Palette-mode params: depends on ticket 02's winner — ink/paper color controls if paired; quantization levels if keep-colors.
- Randomize: does Dither join `categorySlices`, and what does its randomize mean (algo? grid? palette?).
- Stage Editor row: placement and numbering relative to Background/Post rows.

## Answer

Resolved by grilling, 2026-08-16. Config slice (plain TS interface, no new control machinery):

```ts
export interface DitherConfig {
  algorithm: "none" | "bayer" | "blueNoise"; // "none" = off; single-select toggle per noise:"value"|"perlin" precedent
  grid: number;    // fraction of image width; range 0.05–1.0, step 0.05, default 0.5
  levels: number;  // quantization levels per channel; range 2–16, step 1, default 6
}
```

- **Toggle**: `algorithm: "none"` — no boolean field, no new toggle ControlDef type. Grid/levels controls stay enabled when "none" (no dimming machinery); dither pass skipped per ticket 01.
- **Randomize**: Dither joins `categorySlices.post` (pixel-look kinship with Post FX). ⟳ randomizes all three fields via existing `randomizeSlice` (select picks any option incl. "none" — ~1/3 of rerolls disable the stage; accepted, bloom-to-0 precedent). No new sub-seed category.
- **Editor row**: chain-ordered — … 5 Coloring, 6 Post FX, **7 Dither**, **8 Background** (renumbered last). Drawer binds a new dithered intermediate; `controls.test.ts` order assertion update is ticket 06 spec-assembly detail.
