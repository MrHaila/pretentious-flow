# Spec: Pretentious Flow

**Status: complete — ready for implementation.** Bar: any competent agent could build the working app from this document without asking anything.

## 1. Destination

A **working local-only dev tool**: a Gallery of Snapshots → fullscreen viewer → on-demand 5120×2880 PNG export. Images are generative flow-field line art, built from a Pipeline of seven swappable, hot-reloadable Stages, each carrying a real initial implementation.

## 2. Settled platform decisions (do not relitigate)

- **Tooling**: Vite + TypeScript + Vue, scaffolded via https://viteplus.dev/ with lint + typecheck.
- **Testing**: Playwright e2e, minimal — gallery loads, snapshot opens fullscreen, export yields 5120×2880 PNG. Unit tests for librarified utils only, no coverage thresholds.
- **Local-only** dev tool, no deployment.
- **Determinism**: same Config → same Image, same machine + browser. Seed-derived RNG everywhere (`mulberry32` from hashed string seeds, as prototyped).
- **Geometry is normalized**: all coordinates in [0,1]²; pixel dims enter only at Rasterize. Preview at 0.5 resolution is the *same picture*.
- **Config** is hot-reloading TS modules, one file per Stage (see §5).
- **Rendering**: Canvas2D only, no WebGL. Static image; no real-time concerns. Perf validated: full chain ≈ 200 ms at 2560×1440 on a dev laptop.
- **Snapshots**: JSON files on disk via small Vite dev-server middleware writing to `snapshots/`. Thumbnails rendered deterministically from the Snapshot's Config.
- **Re-randomize**: one image Seed; per-category sub-seeds (flow/color/post); reroll buttons per category.

## 3. Pipeline architecture

Fixed order, v1 — Stages never reorder. Every Stage is a pure function:

```
run(input, configSlice, rng) → output
```

- `rng = deriveRng(subSeed, stageName)` — per-Stage derivation from the category sub-seed and a stable Stage name. Order-insensitive; swapping a Stage's internals never reshuffles other Stages' randomness.
- **Sub-seed categories**: `flow` = Stages 1–4, `color` = Stage 5, `post` = Stage 7. Rasterize is deterministic, no sub-seed.
- **Pipeline run returns named Intermediates** — `{ field, seedPoints, lines, maskedLines, coloredLines, raster, image }` keyed by Stage — not just the final Image. Every intermediate is stored and inspectable.
- **Rerun semantics**: cache every intermediate; on reroll or config hot-reload, recompute only the Stages downstream of what changed.
- **Export is app-level, not a Stage**: run the pipeline with target dims 5120×2880, encode PNG.

### Stage list

| # | Stage | Input → Output |
|---|-------|----------------|
| 1 | Flow Field | `()` → sampler `field(x, y) → angle` (radians) |
| 2 | Seed Points | `()` → `{x, y}[]` in [0,1]², uniform random |
| 3 | Path Tracing | field + points → `Line[]` (polylines + per-vertex widths) |
| 4 | Mask | `Line[]` → `Line[]` (terminated/trimmed) |
| 5 | Coloring | `Line[]` → `Line[]` (each gains `color`) |
| 6 | Rasterize | `Line[]` + target dims → foreground raster (canvas) |
| 7 | Post | raster → final Image (composite → bloom → tone) |

### Data shapes

```ts
interface Pt { x: number; y: number }          // normalized [0,1]
interface Line {
  pts: Pt[];            // joined polyline; seed vertex at seedIdx
  widths: number[];     // per-vertex, px @5K; linear taper mid→ends
  seedIdx: number;      // origin vertex index
  index: number;        // stable index for determinism/logging
  start: Pt;            // first vertex (color sample point)
  color?: string;       // hsl string, assigned by Coloring
}
```

## 4. Stage implementations (validated in prototypes)

Prototypes live in `.scratch/pretentious-flow/prototypes/` — reference implementations, throwaway status, but algorithms validated.

### 4.1 Flow Field

- **Value noise** (not perlin — validated choice), seeded 256×256 lattice, smoothstep interpolation. Noise type stays a Config knob.
- 2 octaves fBm, persistence 0.65 default. Output angle = `fBm(x,y) × bend × π`.
- **Config knobs**: noise type (value|perlin), scale 2–5 (default 3), bend 0.4–2 (default 1), octaves 1–4 (default 2), persistence 0.4–0.9 (default 0.65), angle offset (default 0).

### 4.2 Seed Points

- **Uniform random** distribution (validated over poisson/grid).
- **Config knobs**: count 50–800 (default 400 at tracing; effective count lower after Mask culling).

### 4.3 Path Tracing

- Bi-directional from each seed point: **both halves follow the same field line** through the seed — direction flips *travel*, never the field vector (a vector flip kinks the join). Forward: `pos += dir(angle) × step`; backward: `pos -= dir(angle) × step`.
- Fixed step length **0.0015** (normalized); max **200 steps** per direction; termination = out of bounds or max steps.
- Line assembly: `halfBackward.reverse() ++ halfForward`, seed vertex mid-sequence. Per-vertex width: **linear taper** — `maxWidth × (1 − t)` where t = normalized distance from seedIdx (0 at origin, 1 at each end), end width 0.
- **Config knobs**: line count 50–800 (default ~200–400), max width 8–20 px@5K (default 12). Step/max-steps are constants, not knobs.

### 4.4 Mask — termination, not thinning

- **Mask factor** f ∈ [0,1]: normalized distance to a centered **oval** (aspect 1.15, size 0.45), smoothstep falloff feathered by softness. Masked-in only; no center offsets, no rotation, no masked-out mode.
- **Origin cull** (0.97): lines whose origin has f < cull are dropped → lines cluster centrally.
- **Termination pressure**: each Line gets a per-line threshold = `rng × endVariance` (0.35), seeded from its own `:mask` RNG stream. Walking outward from the origin, the line ends at the first vertex where f < threshold. Ends vary, but every line confidently stops.
- Widths: **pure linear taper re-normalized over the surviving segment** — the Mask never thins widths.
- **Config knobs**: shape (oval|circle), size (default 0.45), aspect (default 1.15), falloff curve (smoothstep|linear|gaussian; default smoothstep), softness (default 0.5), end variance (default 0.35), origin cull (default 0.97).

### 4.5 Coloring — per-line, start-sampled

- Each Line gets **one uniform color**, sampled from a 2D hue map at the line's **start position** (validated over per-vertex/mid/end sampling).
- Color map = its own value-noise field (sub-seed `:color`, `color` category), not the flow field.
- **Config knobs**: hue base (default 210), hue range (default 120), map scale (default 2), saturation (default 70%), lightness (default 60%).

### 4.6 Rasterize

- Strokes each Line's segments on a transparent canvas at target dims (`scaleX = targetW / 5120`): `lineWidth = avg(widths[i], widths[i+1]) × scaleX`, `strokeStyle = line.color`, `lineCap = round`.
- **Additive blending**: `globalCompositeOperation = 'lighter'`; `globalAlpha = opacity` (default 0.7).
- **Config knobs**: opacity.

### 4.7 Post — compositor → bloom → tone

- **Compositor**: fill background color (default `#0a0a10`), then draw foreground raster.
- **Bloom** (half-res buffer): downscale fg → hard luminance threshold (`k = l > thr ? 1 : 0`) → `ctx.filter = blur(radius/2 px)` → composite back with `lighter` at `globalAlpha = intensity`. Do **not** substitute soft-knee thresholds or separable box blurs — tried and rejected (deadened controls; quarter-res caused hot spots).
- **Tone curve** (per-pixel): `v = clamp(pivot + (v − pivot) × contrast)`.
- **Config knobs**: bloom intensity (default 0.5), bloom radius 2–20 px@full-res (default 8), bloom threshold (default 0.58), tone contrast (default 1.25), tone pivot (default 0.5), background color.

## 5. Config modules

- One hot-reloading TS module per Stage: `config/flow-field.ts`, `config/seed-points.ts`, `config/path-tracing.ts`, `config/mask.ts`, `config/coloring.ts`, `config/rasterize.ts`, `config/post.ts`, plus `config/seed.ts` (image Seed + sub-seed derivation).
- Schema types librarified (shared type definitions for each Config slice).
- Hot-reload = Vite HMR on those modules; on change, recompute downstream Stages only.

## 6. Seed & reroll semantics

- One image **Seed** (string) per Snapshot; sub-seeds derived: `flow`, `color`, `post`.
- Per-Stage RNG: `deriveRng(subSeed, stageName)` (e.g. `mulberry32(hash(seed + ':field'))` pattern as prototyped — distinct RNG streams per stage via name suffixes `:field`, `:seeds`, `:mask`, `:color`).
- Reroll buttons per category: reroll `flow` / `color` / `post` sub-seed → only that category's Stages recompute.

## 7. App views

### Gallery (landing)

- Grid of thumbnails of all Snapshots in `snapshots/`; thumbnails rendered deterministically from each Snapshot's Config (pipeline at small target dims).
- Click a Snapshot → fullscreen viewer.

### Fullscreen viewer

- Image rendered at 0.5 preview (2560×1440), display-scaled to viewport.
- Reroll buttons (flow / color / post), export button (5120×2880 PNG download).
- **Developer overview** behind a button: fullscreen dev view showing every Stage + its Intermediates (render each intermediate — field as arrow grid or streamlines, points, lines, masked lines, colored lines, raster, image). Small scope; the named-Intermediates contract makes this cheap.

### Snapshot persistence

- Save current Config (+ Seed) as JSON to `snapshots/` via Vite dev-server middleware (small plugin writing files to disk).
- Snapshot JSON = the eight Config modules' values + seed. Loading a Snapshot = replaying those values through the pipeline.

## 8. Testing

- **Playwright e2e (3 cases)**: gallery loads with ≥1 Snapshot present; clicking a Snapshot opens fullscreen; export click yields a 5120×2880 PNG download.
- **Unit tests** for librarified utils: noise, RNG derivation/determinism, mask factor, width taper — plain functions, plain asserts.

## 9. Explicit non-goals (this effort)

- Background noise layer (tinted Perlin gradient + film grain) — future effort.
- WebGL/GPU backend — Canvas2D only; Stage modularity keeps the door open.
- Real-time/animated rendering.
