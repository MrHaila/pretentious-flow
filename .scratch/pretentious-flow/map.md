# Wayfinder map: Pretentious Flow

Label: `wayfinder:map`

## Destination

A **working app**: gallery of Snapshots → fullscreen viewer → on-demand 5120×2880 PNG export, built from a Pipeline of swappable Stages each carrying a real initial implementation — spec'd so completely that any competent agent could build it without asking anything. The final ticket writes that spec.

## Notes

- Domain: generative 2D art (Perlin flow fields, bi-directional path tracing, additive blending, post effects). Read `CONTEXT.md` for vocabulary — use those terms.
- Skills every session should consult: `/grilling` + `/domain-modeling` for grilling tickets; `/prototype` for prototype tickets.
- **Settled at charting time** (do not relitigate):
  - Tooling fixed: Vite + TS + Vue, scaffolded via https://viteplus.dev/ with lint + typecheck. Playwright e2e (minimal: gallery loads, snapshot opens fullscreen, export yields 5120×2880 PNG). Unit tests for librarified utils only, no coverage thresholds.
  - Local-only dev tool, no deployment.
  - Determinism: same Config → same Image, same machine + browser suffices. Seed-derived RNG everywhere.
  - Preview at 0.5 resolution is the **same picture**: all geometry in normalized coordinates; pixel dims enter only at rasterization.
  - Config is hot-reloading **TS modules**, one file per concern, schema types librarified.
  - Snapshots stored as JSON files on disk via a small Vite dev-server middleware writing to `snapshots/`. Thumbnails rendered deterministically from the Snapshot's Config.
  - Re-randomize: single image Seed, per-category sub-seeds (flow/color/post); reroll buttons per category.
  - Rendering starts **Canvas2D-only**, no WebGL — static image, no real-time concerns. Stages stay modular so a GPU swap is possible later.
  - Export is on-demand; interactive preview at 0.5.
  - Map is plan-don't-do: prototype tickets produce real code per Stage ("motivated by real need"); app assembly happens post-map from the spec.

## Decisions so far

<!-- one line per closed ticket: gist + link -->

- [Pipeline decomposition](issues/01-pipeline-decomposition.md) — 7 fixed stages (Flow Field, Seed Points, Path Tracing, Mask, Coloring, Rasterize, Post); pure per-stage `run(input, configSlice, rng)`, named inspectable intermediates with downstream-only reruns, per-stage config modules, `deriveRng(subSeed, stageName)`; export app-level; Post owns compositor (flat bg v1).
- [Flow Field prototype](issues/02-flow-field-prototype.md) — value noise wins (type stays a knob), 2 octaves default, scale 2–5, bend 0.4–2, persistence high-biased; Seed Points = uniform random, count judged again at Path Rendering. Prototype: [flow-field.html](../prototypes/flow-field.html).
- [Path rendering prototype](issues/03-path-rendering-prototype.md) — bi-directional trace follows same field line both dirs (tangential join at seed); step fixed 0.0015, max steps 200, line count knob 50–800 default ~400; width = linear taper, max 8–20px@5K default 12, end width 0; additive blend + opacity ~0.1–0.2. 225 lines ≈ 22ms preview. Prototype: [path-rendering.html](../prototypes/path-rendering.html).
- [Coloring prototype](issues/04-coloring-prototype.md) — per-line uniform color sampled at START position; post-pass over Lines (Line gains `color` field), no per-vertex colors, no raster input. Color map = own noise, sub-seed `:color`; knobs: hue base/range, map scale, sat, light. Prototype: [coloring.html](../prototypes/coloring.html).
- [Mask prototype](issues/05-mask-prototype.md) — mask *terminates* lines, doesn't thin them: oval shape (aspect 1.15, size 0.45, centered, masked-in only), per-line seeded threshold (variance 0.35) ends lines near the edge, origin cull 0.97 clusters lines centrally; widths stay pure taper over surviving segments. Prototype: [mask.html](../prototypes/mask.html).
- [Post-processing prototype](issues/06-post-processing-prototype.md) — Post = compositor (flat bg) → bloom (half-res, hard threshold, canvas-filter blur; intensity 0.5, radius 8 range 2–20, threshold 0.58) → tone curve (contrast 1.25 around pivot); full chain ≈203ms preview → Canvas2D fine, no GPU seam v1. Prototype: [post.html](../prototypes/post.html).
- [Write the spec](issues/07-write-the-spec.md) — [spec.md](spec.md) assembled: architecture, all Stage implementations + knobs, config/seed/reroll semantics, views, testing. Destination reached.

## Not yet specified

<!-- see "Fog of war" — none. Map complete: every fog patch graduated and resolved. -->

## Out of scope

- **Background noise layer** (tinted Perlin gradient + film grain behind the line art) — a future effort, separate map. Link back here when it starts.
- **WebGL/GPU rendering backend** — Canvas2D-only for this effort; modular seams keep the door open.
- Real-time/animated rendering of any kind.
