# Pipeline decomposition

Type: grilling
Status: resolved

## Question

What are the Pipeline's discrete Stages, and what is each Stage's interface (inputs, outputs, which Config slice it owns)? Candidate stages from the idea: noise → flow field → seed-point sampling → bi-directional path tracing → line width dynamics → coloring → mask falloff → composite/additive blend → post (bloom, tone curve) → rasterize/export. Grill to: exact stage list, data shapes passed between stages (normalized coordinates throughout), where the hot-reload seams sit, and how per-category sub-seeds attach to stages. Output feeds every prototype ticket — pin interfaces, leave internals free.

## Answer

Settled over 4 grilling rounds:

**Stage list (fixed order, v1)** — each Stage a pure `run(input, configSlice, rng) → output`:

1. **Flow Field** — output is a sampler function `field(x, y) → angle`. Noise (type, octaves, scale, bend strength) is an internal Config detail, not a Stage.
2. **Seed Points** — plain `{x, y}[]` in [0,1]², no derived data. Swappable distribution (grid/random/Poisson).
3. **Path Tracing** — `Line[]`: one joined polyline per line (seed vertex mid-sequence), per-vertex widths, normalized coords, plus seed point + stable index. Bi-directional; width profile computed here (it needs tracing-loop knowledge like field velocity at sample points).
4. **Mask** — `Line[]` in, `Line[]` out with rewritten per-vertex widths. Independent of tracing internals.
5. **Coloring** — slot pinned between Mask and Rasterize; inline vs post-pass placement decided by the Coloring prototype. Type must accept an optional raster input in case post-coloring wins.
6. **Rasterize** — Lines (+ colors) → raster at target dims. Owns additive blending + per-line opacity (rasterization behavior, no separate Composite Stage). Export is **app-level**, not a Stage: call the pipeline at 5120×2880, encode PNG.
7. **Post** — first step is a **compositor**: renders flat-color background + foreground raster together (v1 background = flat color owned by Post's Config; noise-background effort later swaps through this seam). Then bloom, tone curve.

**Cross-cutting decisions:**

- **Config modules**: one hot-reloading TS module per Stage; the Seed module derives category sub-seeds.
- **Sub-seed categories**: flow = Stages 1–4, color = Stage 5, post = Stage 7. Rasterize deterministic, no sub-seed.
- **RNG derivation**: `rng = deriveRng(subSeed, stageName)` — per-Stage, stable names, order-insensitive. Swapping a Stage's internals never reshuffles other Stages' randomness.
- **Intermediates & caching**: Pipeline caches every Stage's intermediate; `run` returns **named intermediates** (`{ field, seedPoints, lines, maskedLines, colored, raster, image }` keyed by Stage). Rerun (reroll or hot-reload) recomputes only downstream stages. Rationale: debuggability — every intermediate is stored and inspectable.
- **Developer overview** (new, surfaced during grilling): fullscreen dev view behind a button showing all Stages + their intermediates. Recorded in map fog; spec should pick it up.

Non-decisions deliberately left to prototypes: field parameter feel (Flow Field prototype), tracing algorithm + width dynamics flavor (Path Rendering prototype), coloring placement/content (Coloring prototype), mask shape/falloff (Mask prototype), post-effect set + Canvas2D perf headroom (Post prototype).
