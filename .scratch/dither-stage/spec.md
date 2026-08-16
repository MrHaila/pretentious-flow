# Dither Stage — implementation-ready spec

**Status: removed.** Implemented 2026-08-16 (commit 92c3f40), removed 2026-08-17 after playtesting — the dithered look was good on black & white but the color versions did not look good enough. The composite-last chain and Post FX semantics shipped in the same commit were kept (docs/adr/0002). Nothing in the app references this stage. Kept as a record; do not implement as-is.

Assembled from tickets 01–06 (+ research/blue-noise-gpu.md, prototypes/palette.html).
Ratified with the user 2026-08-16. Hand to `/implement`.

## 1. Summary

New Dither Stage inserted into the pixel chain, which reorders to
**Coloring → Post FX → Dither → Background** — composite runs last, so the paper is
never dithered. One pipeline shape, unconditionally: when `algorithm: "none"` the
dither pass is skipped and composite samples the Post output directly. Post FX moves
onto the transparent-backed, premultiplied lines (fg) with alpha-aware semantics
(ticket 03). Existing Snapshot looks change even with dither off — accepted, no
legacy path (ticket 01).

Grid is **proportional per raster**: `Gw = round(f × rasterWidth)`,
`Gh = round(f × rasterHeight)` where `f = grid` (fraction of width). Every raster
(export 5120×2880, preview 2560×1440, draft 512×288, thumb 640×360) gets its own
grid at the same normalized cell size — dots are crisp squares everywhere, no
minification, drafts and thumbs faithful by construction. Both threshold patterns
(bayer 8×8, blue noise 128×128) tile by mod/mask at any grid size, so nothing else
depends on the grid being canonical.

Dither is **opt-in**: shipped default `algorithm: "none"`, legacy-Snapshot backfill
`"none"`.

## 2. Config

### schemas.ts

```ts
export interface DitherConfig {
  algorithm: "none" | "bayer" | "blueNoise"; // "none" = off; select-as-toggle
  grid: number;    // fraction of raster width; 0.05–1.0, step 0.05, default 0.5
  levels: number;  // quantization levels per channel; 2–16, step 1, default 6
}
```

`Config` gains `dither: DitherConfig`, placed between `post` and `background`.

### src/config/dither.ts (new)

```ts
import type { DitherConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const dither: DitherConfig = { algorithm: "none", grid: 0.5, levels: 6 };

acceptSlice(import.meta.hot, "dither", (mod) => mod.dither as DitherConfig);
```

### Store (state/store.ts)

- `defaultConfig()`: `dither: { ...dither.dither }` between `post` and `background`.
- `categorySlices.post: ["post", "dither"]` — Dither rerolls with Post FX; no new
  sub-seed. ⟳ randomizes all three fields via existing `randomizeSlice` (select
  picks any option incl. "none" — ~1/3 of rerolls disable the stage; accepted).

### Editor controls (components/editor/controls.ts)

Insert after Post, renumber Background last:

```ts
{
  slice: "dither",
  title: "7 Dither",
  controls: [
    { type: "select", key: "algorithm", label: "algorithm", options: ["none", "bayer", "blueNoise"] },
    { type: "range", key: "grid", label: "grid", min: 0.05, max: 1, step: 0.05 },
    { type: "range", key: "levels", label: "levels", min: 2, max: 16, step: 1 },
  ],
},
```

Post row retitles `"7 Post"` → `"6 Post FX"`; Background becomes `"8 Background"`.
`formatValue` needs no change (grid → 2dp, levels → integer). Grid/levels controls
stay enabled when `"none"` — no dimming machinery.

## 3. Renderer (src/pipeline/gpu/renderer.ts)

### RenderRequest

```ts
export interface RenderRequest {
  lines: Line[];
  bg: BackgroundConfig;
  post: PostConfig;
  dither: DitherConfig;
  target: Dims;
}
```

### Pass chain (submit order)

1. line → `fg` (raster res, premultiplied transparent) — unchanged
2. bright: `fg` → `bright` (half res) — **changed: reads fg, unpremultiply-guarded**
3. blurH: `bright` → `blurA` — unchanged
4. blurV: `blurA` → `blurB` — unchanged
5. final: `fg` + `blurB` → `post` (raster res, premult transparent) — **changed**
6. dither (skipped when `algorithm: "none"`): `post` → `ditherTex` (Gw×Gh,
   premult transparent, continuous alpha) — **new**
7. composite: ink texture (`ditherTex` when on, else `post`) → image canvas /
   export COPY_SRC texture — **changed: samples ink via scaled `textureLoad`,
   opaque output**

The extra `compCanvas` pass that produced the old `"background"` output is retired.
`FINAL_WGSL`'s canvas variant pipeline is retired (FINAL only ever writes the
rgba8unorm `post` texture).

### WGSL changes

BRIGHT — threshold unpremultiplied ink luminance; energy stays coverage-weighted:

```wgsl
let c = textureSampleLevel(fgTex, samp, uv, 0.0); // premult, transparent-backed
let l = select(0.0, dot(c.rgb / c.a, vec3f(0.3, 0.59, 0.11)), c.a > 0.0);
let k = select(0.0, 1.0, l > params.x);
return vec4f(c.rgb * k, 1.0);
```

FINAL — alpha-anchored affine tone; alpha passes through untouched:

```wgsl
let fg = textureLoad(fgTex, vec2i(pos.xy), 0);
let bloom = textureSampleLevel(bloomTex, samp, uv, 0.0).rgb;
let rgb = clamp(fg.rgb + bloom * params.x, vec3f(0.0), vec3f(1.0));
let anchor = vec3f(params.z * fg.a);
let toned = clamp(anchor + (rgb - anchor) * vec3f(params.y), vec3f(0.0), vec3f(1.0));
return vec4f(toned, fg.a);
```

DITHER (new module, two fragment entry points → two pipelines `ditherBayer` /
`ditherBlueNoise`; params = `(Gw, Gh, levels, 0)`; exact box-average downsample —
every source texel lands in exactly one cell, so aggregate cost ≈ one load per
raster texel):

```wgsl
@group(0) @binding(0) var srcTex: texture_2d<f32>; // post output, raster res
@group(0) @binding(1) var bnTex: texture_2d<f32>;  // blueNoise entry only, 128×128
@group(0) @binding(2) var<uniform> params: vec4f;  // x=Gw, y=Gh, z=levels

fn boxAvg(g: vec2i) -> vec4f {
  let src = vec2i(textureDimensions(srcTex));
  let grid = vec2i(params.xy);
  let x0 = (g.x * src.x) / grid.x;
  let x1 = max(x0 + 1, ((g.x + 1) * src.x) / grid.x);
  let y0 = (g.y * src.y) / grid.y;
  let y1 = max(y0 + 1, ((g.y + 1) * src.y) / grid.y);
  var sum = vec4f(0.0);
  for (var y = y0; y < y1; y++) {
    for (var x = x0; x < x1; x++) {
      sum += textureLoad(srcTex, vec2i(x, y), 0);
    }
  }
  return sum / f32((x1 - x0) * (y1 - y0));
}

const BAYER = array<u32, 64>( /* standard 8×8 matrix, row-major */
  0,32,8,40,2,34,10,42,  48,16,56,24,50,18,58,26,
  12,44,4,36,14,46,6,38, 60,28,52,20,62,30,54,22,
  3,35,11,43,1,33,9,41,  51,19,59,27,49,17,57,25,
  15,47,7,39,13,45,5,37, 63,31,55,23,61,29,53,21);

fn quantize(avg: vec4f, t: f32) -> vec4f {
  let k = params.z - 1.0;
  let q = min(vec3f(k), floor(avg.rgb * k + vec3f(t))) / k;
  return vec4f(q, avg.a); // alpha continuous from box average — NEVER dithered
}

@fragment
fn fsBayer(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = vec2i(pos.xy);
  return quantize(boxAvg(g), (f32(BAYER[(g.x & 7) + (g.y & 7) * 8]) + 0.5) / 64.0);
}

@fragment
fn fsBlue(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = vec2i(pos.xy);
  return quantize(boxAvg(g), (textureLoad(bnTex, g & vec2i(127), 0).r * 255.0 + 0.5) / 256.0);
}
```

Notes: `q` quantizes **premultiplied** rgb (matches prototype semantics; composite
is premult-over so no unpremultiply is ever needed). Near-zero-premult-energy
pixels quantize to 0 unless above threshold — no stray dots on paper (ticket 02).
`fsBayer`'s auto layout won't include `bnTex`; bind groups are built per pipeline.
fsBlue's threshold: `textureLoad` on `rgba8unorm` returns channels normalized
to [0,1], so the raw byte scale is restored (`·255`) before the same
`(v + 0.5) / N` bin-midpoint convention fsBayer uses — a raw `.r` threshold
tops out at exactly 1.0 and dots zero-coverage paper at every byte-255 texel,
while skipping the `·255` collapses the pattern to ~0 (no dithering).

COMPOSITE — samples the ink texture (grid or raster res) via scaled exact
`textureLoad` (no sampler); opaque:

```wgsl
@group(0) @binding(0) var inkTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> paper: vec4f;   // rgb = background color
@group(0) @binding(2) var<uniform> inkScale: vec4f; // xy = ink dims / raster dims

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ink = textureLoad(inkTex, vec2i(pos.xy * inkScale.xy), 0);
  return vec4f(ink.rgb + paper.rgb * (1.0 - ink.a), 1.0);
}
```

Fragment-center `(x+0.5)·Gw/W` truncates to the correct nearest cell. When
dither is off, `inkScale = (1,1)` and `inkTex = post` — identical code path.
Pipelines: `compCanvas` (canvas format → image canvas) and `compRgba`
(rgba8unorm → export texture), both from the composite module.

### Params buffers

`params` record gains `"dither"` (Gw, Gh, levels, 0) and `"inkScale"`
(Gw/W, Gh/H, 0, 0 — or (1,1) when off). Existing six unchanged. `bg` buffer
keeps feeding `paper`.

### DimsSlot

```ts
interface DimsSlot {
  fg: GPUTexture;      // raster res
  post: GPUTexture;    // raster res, premult transparent (replaces comp)
  dither: GPUTexture;  // Gw×Gh, premult transparent
  bright/blurA/blurB;  // unchanged
  imageCanvas/imageCtx;        // unchanged
  postCanvas/postCtx;          // new: raster res, alphaMode "premultiplied"
  ditherCanvas/ditherCtx;      // new: Gw×Gh, alphaMode "premultiplied"
}
```

Slot key stays `${w}x${h}`. On render, if `dither` texture/canvas dims ≠ current
(Gw, Gh), destroy + recreate them (grid-slider changes are rare, textures tiny).
`destroySlot` destroys `dither` too. `MAX_SLOTS = 3` unchanged.

### Blue-noise texture (per research/blue-noise-gpu.md)

In `GpuRenderer.create()`: static `import blueNoiseUrl from "../../assets/blue-noise-128.png"`
→ `fetch` → `blob` → `createImageBitmap(blob, { colorSpaceConversion: "none",
premultiplyAlpha: "none" })` → persistent 128×128 `rgba8unorm` texture
(`TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT`) via one
`queue.copyExternalImageToTexture`, then `bitmap.close()`. Store texture + cached
view beside `this.sampler`; never in a DimsSlot; no destroy path (dies with the
device). Fetch/decode failure throws into the existing worker error path.

`env.d.ts` gains `declare module "*.png" { const src: string; export default src; }`.

### renderToCanvases

`outputs: ("post" | "dither" | "image")[]`. Post/dither panes need their canvases
resized per current grid before submit. Returns `{ image, post, dither, stats, done }`
with `dither: null` when `algorithm === "none"`. `renderToTexture` (export)
unchanged except the new chain — composite targets the per-call COPY_SRC texture
via `compRgba`.

## 4. Protocol & worker (src/pipeline/gpu/)

- `RenderOutput = "post" | "dither" | "image"` (`"background"` retired).
- `FrameMsg`: `background` field removed; gains `post: ImageBitmap | null` and
  `dither: ImageBitmap | null`, transferred alongside `image`.
- worker `geoRequest`: `req` gains `dither: config.dither`. `handleRender`
  transfers post/dither bitmaps when requested. Export path untouched.

## 5. Main thread

### intermediates.ts

```ts
export type StageName = ... | "post" | "dither" | "background" | "image";

export interface Intermediates {
  field; seedPoints; lines; maskedLines; coloredLines;
  post: ImageBitmap | null;      // transparent, premult
  dither: ImageBitmap | null;    // null when off
  background: ImageBitmap;       // final composite (same pixels as image)
  image: ImageBitmap;
}
```

### ViewerView.vue

- Editor open → `outputs: ["post", "dither", "image"]` (both call sites).
- `intermediates.value.post/dither` carry forward from previous frame like the
  others; retire replaced bitmaps.
- `background` = the `image` bitmap (clone or same reference; retire on replace).

### EditorView.vue

- `drawPost`: fill pane with live paper color, then `drawImage(post)` scaled to
  PREVIEW_DIMS (explicit target size — draft bitmaps are 512×288).
- `drawDither`: same, using `dither ?? post` (Dither pane falls back to the Post
  output when off).
- `drawBackground`/`drawImage`: image bitmap, unchanged behavior.
- Paper color: `hslToRgb(bg.hue, 30, bg.lightness)` from the live config — export
  the renderer's `BACKGROUND_SATURATION = 30` (or a `paperColor(bg)` helper) so
  main thread and GPU agree.
- Row order follows `stageControls` — no structural change.

## 6. Snapshot normalization (src/pipeline/normalize.ts)

```ts
const DEFAULT_DITHER = { algorithm: "none", grid: 0.5, levels: 6 };
// ...
if (!config.dither) config.dither = { ...DEFAULT_DITHER };
```

Saved looks keep clean ink; only the accepted Post-reorder look change applies.

## 7. Testing

### e2e (precedent: e2e/harness/bloom.ts + bloom.spec.ts)

`e2e/harness/dither.ts` exposed as `window.__ditherRun`, driving the real
GpuRenderer via `renderToCanvases` (one thick interior-opaque stroke at a known
position, dark paper):

- **(a) Quantization**: bayer, `levels = 4` → every interior stroke pixel has each
  rgb channel byte ∈ {0, 85, 170, 255}; nothing between levels.
- **(b) Paper purity**: every pixel outside the stroke region equals the exact
  background color, byte-for-byte — pins "coverage never dithered / no stray dots".
- **(c) Off = pass-through**: `algorithm: "none"` → interior stroke pixels equal
  the stroke color exactly (no quantization).
- **(d) Algorithms differ**: bayer vs blueNoise outputs differ within the stroke.

`e2e/dither.spec.ts` + `e2e/harness/dither-harness.html` mirror the bloom pair.

### Unit

- `normalize.test.ts`: legacy snapshot without `dither` → backfilled `"none"` /
  0.5 / 6; snapshot with a dither slice untouched.
- `controls.test.ts`: eight stages in pipeline order; titles `"6 Post FX"`,
  `"7 Dither"`, `"8 Background"`.
- `store.test.ts`: `categorySlices.post` = `["post", "dither"]`; `reroll("post")`
  randomizes dither fields (select may land on `"none"`).
- Bloom spec/harness continue to pass unchanged (`toneContrast: 1` is still the
  identity under the alpha-anchored curve; bloom centroid still aligns).

## 8. Domain docs (done at ratification)

- `CONTEXT.md` gains the **Dither** entry.
- `docs/adr/0001-composite-last-pixel-chain.md` records the reorder.

## 9. File-by-file change list

| File | Change |
|---|---|
| `src/pipeline/schemas.ts` | `DitherConfig`; `Config.dither` |
| `src/config/dither.ts` | new — defaults + HMR |
| `src/state/store.ts` | defaultConfig, `categorySlices.post` |
| `src/components/editor/controls.ts` | Dither row; retitle Post/Background |
| `src/pipeline/gpu/renderer.ts` | reorder, BRIGHT/FINAL rewrites, DITHER + COMPOSITE modules, slots, params, blue-noise texture |
| `src/pipeline/gpu/protocol.ts` | RenderOutput / FrameMsg |
| `src/pipeline/gpu/worker.ts` | req.dither, post/dither transfers |
| `src/pipeline/intermediates.ts` | post/dither/background |
| `src/views/ViewerView.vue` | outputs, intermediates plumbing |
| `src/components/editor/EditorView.vue` | post/dither pane drawers + paper fill |
| `src/pipeline/normalize.ts` (+test) | dither backfill |
| `src/env.d.ts` | `*.png` module |
| `src/components/editor/controls.test.ts`, `src/state/store.test.ts` | updates |
| `e2e/harness/dither.ts`, `e2e/harness/dither-harness.html`, `e2e/dither.spec.ts` | new |
