# Pretentious Flow

Generative flow-field line art for deterministic 5K desktop backgrounds. Local-only dev tool.

- **Gallery** (`/#/`): thumbnails of every Snapshot in `snapshots/`, rendered deterministically from each Snapshot's Config.
- **Viewer** (`/#/view/:name`): 2560×1440 preview of the same picture, per-category reroll (flow / color / post), snapshot save, 5120×2880 PNG export, and a **stage editor**: every Stage as a large preview pane with its config controls and a randomize button beside it, and a synced zoom/pan viewport (drag to pan, zoom buttons with a true 1:1 pixel mode) across all panes. Slider edits recompute on release; the page scrollbar is never captured by panes.
- **Snapshots are named by their seed** — every save mints a fresh pretentious two-word name (`lambent-velleity`), which becomes the snapshot's seed. No renaming; save again instead.

## Pipeline

Seven Stages — Flow Field → Seed Points → Path Tracing → Mask → Coloring → Background → Post — each a pure function; a run produces named Intermediates with downstream-only reruns. Geometry is normalized (`[0,1]²`) and runs inside a **render worker** (`src/pipeline/gpu/`), which also owns the persistent WebGPU device: Background (composite) and Post (bloom + tone) are GPU passes fed from the traced lines, and frames arrive on the main thread as transferred ImageBitmaps. Config lives in hot-reloading TS modules under `src/config/`; the client (`src/pipeline/client.ts`) coalesces slider-drag drafts one-in-flight (512×288) and re-renders full previews on release. WebGPU is required — a front-page warning names the missing capability; there is no Canvas2D fallback. Legacy snapshots are upgraded on read (retired fields stripped, missing knobs backfilled).

## Commands

```sh
pnpm install
pnpm dev          # dev server (auto-seeds snapshots/first-light.json on first run)
pnpm check        # format + lint + typecheck
pnpm test         # unit tests (lib + pipeline + editor)
pnpm test:e2e     # Playwright, installed Chrome (~3s): gallery, viewer, save name minting, 5120×2880 PNG export
pnpm test:render  # manual pre-release perf gate (headed Chrome): freeze floor, draft/commit latency, export ceiling, run-once assertion
```

See `CONTEXT.md` for domain vocabulary and `.scratch/pretentious-flow/spec.md` for the full spec.
