# Spec: Re-flow stage

**Status: removed.** Implemented 2026-08-16 (commits e1dfed7 + 9419cd0), reverted same day after playtesting — the vortex aesthetic didn't land. Reverted in 8fecf74; nothing in the app references this stage. Kept as a record; do not implement as-is.

**Status (at implementation time): complete — ready for implementation.** Bar: any competent agent could build this from the document without asking anything. Grilled 2026-08-16.

## 1. Destination

New pipeline stage **Re-flow** between Mask and Coloring. It bends already-traced, already-masked lines around user-placed **attractor vortices** — spiral wells that pull circulating lines toward them — by re-integrating each line through a modified direction field. Lengths are preserved exactly; only the shape moves.

## 2. Settled decisions (do not relitigate)

- **Mechanism: re-integration, not warping.** Each masked line is re-traced from its seed point (`pts[seedIdx]`), bi-directionally outward — the same anchor and direction convention as Path Tracing — through the modified field. Exact length preservation falls out for free; circulation is genuine; a stretch of line that never enters an influence circle re-integrates to itself exactly (locality). *(Amended 2026-08-16: the original "re-integrate from `pts[0]`" anchored at an endpoint, so field-resampling differences compounded and drifted every line ~10px @5K even far from attractors.)*
- **Slot**: `maskedLines → reflowedLines → coloring`. Coloring resamples colors at the *moved* `start` points. Joins the `flow` reroll category.
- **No global controls.** The stage config is the attractor list (+ nothing else). Empty list = identity passthrough.
- **Knots are the aesthetic.** No core handling; dense spiral tangles near strong attractors are accepted. Dial strength down if unwanted.
- **Out of bounds**: keep stepping. Re-integrated lines may leave [0,1]²; off-canvas segments don't rasterize (renderer clips). No clamping, no truncation.

## 3. Model

```ts
interface Attractor {
  x: number;        // normalized [0,1]
  y: number;
  radius: number;   // influence radius, fraction of canvas min dimension
  strength: number; // signed; negative = repel (outward spiral)
  swirl: number;    // [-1, 1]; |value| = tangential share, sign = chirality
}
```

Config slice: `{ attractors: Attractor[] }`. Default: one attractor at canvas center (radius 0.2, strength 1, swirl 0.6) so the stage demonstrates itself on first load. *(TODO confirm default in review if undesired.)*

## 4. Field math

Modified direction at (x, y):

```
dir = normalize( flowVec(x,y) + Σᵢ strengthᵢ · wᵢ(d) · vᵢ )
```

- `flowVec(x,y)` = unit vector of the flow-field angle from stage 1's sampler.
- `d` = distance to attractor center. `wᵢ(d) = smoothstep(edge0 = Rᵢ, edge1 = 0, d)` — 1 at center, 0 at the influence radius. **Strict cutoff**: no influence past `Rᵢ`.
- `vᵢ = normalize( (1 − |swirlᵢ|) · radialIn + swirlᵢ · tangential )` where `radialIn = −pos/|pos|` (toward center), `tangential = perp(pos/|pos|)`; swirl's sign selects CW vs CCW.
- Strength semantics: magnitude 1 = vortex matches the flow vector's magnitude at center (they sum as equals); >1 overpowers the flow near the core. Sign flips the entire vortex → repeller.
- Degenerate case `d = 0`: undefined direction; use `vᵢ = tangential` as fallback.

## 5. Stage implementation

`reflowStage(field, maskedLines, cfg) → Line[]` in `src/pipeline/stages/reflow.ts`:

- For each input Line: re-integrate from `pts[seedIdx]` (seed anchored), Euler, step `TRACE_STEP = 0.0015` — forward `n − 1 − seedIdx` steps and backward `seedIdx` steps → same point count, same total length, new shape. Direction convention matches Path Tracing: direction flips travel, never the field vector, so forward arms wind into vortices while backward arms follow their upstream streamline (diverging out).
- No termination conditions: no bounds check, no step cap beyond the fixed counts.
- Output line: new `pts`, recomputed `start = pts[0]`; `widths`, `seedIdx`, `index` passed through unchanged. New objects (never mutate input; cache identity depends on it).
- Empty attractor list: return lines unchanged (still copy defensively or return input — must not disturb pipeline cache keys; prefer returning new array of the same Line objects to signal no-op).
- Per the repo checklist, wire into: `schemas.ts` slice, `src/config/reflow.ts` defaults (+ `store.ts` defaultConfig, `default-snapshot.json`), `runGeometry` with cache-key chaining on `maskedK`, `StageName` in `intermediates.ts` (`reflowedLines`), `GeometryPayload` in `gpu/protocol.ts`, frame assembly in `gpu/worker.ts`, `Intermediates` consumer defaults in `ViewerView.vue`, `categorySlices` flow mapping in `store.ts`, `run.test.ts` dependency graph, `normalize.ts` (+ test).

## 6. Editor UI

### Sidebar (ControlPanel extension — new list control pattern)

- Section **"Attractors"**: one row per attractor, named `A1, A2…` (renumbered after delete), with per-row ✕ delete.
- Click row → selects it (two-way sync with pane highlight) and expands its three sliders:
  - strength: [−3, 3], step 0.05
  - swirl: [−1, 1], step 0.05
  - radius: [3%, 50%] of canvas min dimension, step 0.5% (stored normalized; displayed as %)
- Sliders reuse existing semantics: draft while dragging (draft render path), commit on release.
- **"+ Add"** button appends an attractor at canvas center (0.5, 0.5), selects it. No max count.
- Randomize ⟳ regenerates the whole list (see §7) — the list is not walked control-by-control like flat slices.

### Pane interaction (re-flow StagePane only)

- Overlay always drawn on the re-flow pane: each attractor = dashed influence circle + filled center dot; selected in accent color, others muted. Nothing on other panes or the viewer.
- Pointer-down hit-tests attractors first — grab anywhere inside an influence circle; if multiple overlap, the one with the smallest `d/R` ratio wins, selected one takes priority. Hit → drag the attractor (field coords = pointer pos ÷ pane transform). Miss → existing pan behavior.
- Needs a click→field-coordinate mapping on StagePane (doesn't exist yet; panes only pan/zoom today).

## 7. Randomization

Regenerates the entire list via `deriveRng(subSeeds.flow, 'reflow')`:

- Count: 0–4, with ~25% probability of zero (empty is a valid outcome).
- radius: [8%, 30%] of min dimension.
- strength: [0.3, 2.2] — attract-only in randomization; repel stays a hand-made mode.
- swirl: [−1, 1] — mixed chirality by design.
- Position: uniform over canvas with a small margin; **no overlap constraint** — overlapping influence is interference, not a bug.

## 8. Testing

- Unit: field math (falloff strict cutoff, swirl chirality, strength sign, d=0 fallback); length invariance (in/out point counts and Σ segment lengths equal for a line; only shape changes); empty-list passthrough; determinism (same config+seed → identical output); locality (a line that never enters an influence circle re-integrates to itself exactly; only the half crossing a vortex moves).
- Update `run.test.ts` dependency graph: reflow invalidates on mask config/sub-seed changes; downstream (coloring) invalidates on reflow config.
- e2e: default snapshot renders with reflow stage present; randomize flow produces stable, deterministic output for a fixed seed.

## 9. Explicit non-goals

- Per-attractor shape variety (all vortices share the radial+tangential recipe; only knobs differ).
- Animation/real-time simulation of attractors.
- Undo/redo for list edits.
- Master strength multiplier or bypass toggle (empty list covers bypass).
