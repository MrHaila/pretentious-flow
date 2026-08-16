# Pretentious Flow

A generative-art app producing deterministic 5K desktop-background images: flow-field line drawings rendered through a pipeline of swappable, hot-reloadable stages.

## Language

**Pipeline**:
The ordered sequence of Stages that turns a Config into an Image.
_Avoid_: renderer (that's one stage), graph

**Stage**:
One discrete, independently swappable step of the Pipeline (e.g. flow field, path tracing, coloring, masking, background, post-processing).
_Avoid_: step, pass, effect

**Config**:
The complete set of values — fixed or randomized — that deterministically determines the Image. Lives in hot-reloading TS modules; editable in the Stage Editor.
_Avoid_: settings, params

**Seed**:
The single value all randomized Config values derive from. One image seed; per-category sub-seeds derived from it. A Snapshot's name is its Seed.
_Avoid_: random seed (redundant), nonce

**Snapshot**:
A saved Config (including its Seed), browsable in the Gallery. Dev builds store Snapshots as JSON files on disk via the dev server; production builds store them in the visitor's browser (localStorage), merged with the bundled defaults that ship in every build. A Snapshot's config can also travel compressed inside a deep link (`?c=`), unsaved, until the recipient saves it under a minted name. Every save mints a fresh pretentious two-word name, which becomes the Snapshot's Seed. Snapshots cannot be renamed — save again instead.
_Avoid_: preset, bookmark

**Gallery**:
The landing view rendering thumbnails of all Snapshots: the bundled defaults plus the active storage's list (dev server or browser localStorage), deduped by name.

**Stage Editor**:
The fullscreen editing view: one row per Stage — preview pane plus config controls and a randomize button — over a shared zoom/pan viewport (true 1:1 pixel mode).
_Avoid_: dev menu (former name)

**Flow Field**:
A 2D vector field derived from Perlin-like noise; the direction source for path tracing.

**Seed Points**:
The Stage that produces the set of normalized starting points Path Tracing traces from.

**Path Tracing**:
Bi-directional tracing of curves through the Flow Field from sampled seed points, producing Lines.
_Avoid_: ray tracing

**Line**:
One traced curve: a joined polyline of normalized points with per-vertex widths, seed point, and stable index.

**Mask**:
The Stage that terminates Lines near the image edges (per-line thresholds, origin culling). Never thins widths.
_Avoid_: thinking of it as a width multiplier

**Background**:
The Stage that paints the background color (hue + lightness) and composites the colored Lines onto it. Runs as a GPU pass inside the render worker.
_Avoid_: renderer (that's one stage), graph

**Compositor**:
The alpha-blend of fully-opaque stroked Lines over the background color, done inside Background.

**Dither**:
The Stage that quantizes line colors to coarse per-channel levels through an ordered threshold pattern (bayer or blue noise) on a grid sized as a fraction of image width. Coverage passes through untouched; the paper is never dithered.
_Avoid_: halftone, pixelate

**Intermediates**:
The named, stored outputs of every Stage in a Pipeline run; inspectable for debugging and reused across reruns. Geometry Stages run in the render worker and cross to the main thread structured-cloned (the Flow Field as a sampled angle grid); the pixel outputs arrive as transferred ImageBitmaps.

**Image**:
The final raster at a target resolution (5120×2880 for export; 0.5 for preview). The same picture at any scale: geometry is computed in normalized coordinates.
_Avoid_: canvas (implementation detail)
