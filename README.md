# Pretentious Flow

Generative flow-field line art for deterministic 5K desktop backgrounds. Local-only dev tool.

- **Gallery** (`/#/`): thumbnails of every Snapshot in `snapshots/`, rendered deterministically from each Snapshot's Config.
- **Viewer** (`/#/view/:name`): 2560×1440 preview of the same picture, per-category reroll (flow / color / post), snapshot save, 5120×2880 PNG export, and a **stage editor**: every Stage as a large preview pane with its config controls and a randomize button beside it, and a synced zoom/pan viewport (drag to pan, zoom buttons with a true 1:1 pixel mode) across all panes.
- **Snapshots are named by their seed** — renaming a Snapshot in the Gallery renames its seed (the picture itself is untouched).

## Pipeline

Seven Stages — Flow Field → Seed Points → Path Tracing → Mask → Coloring → Background → Post — each a pure function; a run produces named Intermediates with downstream-only reruns. Geometry is normalized (`[0,1]²`); pixel dims enter only at Background/Post, so preview and export are the same picture. Config lives in hot-reloading TS modules under `src/config/`.

## Commands

```sh
pnpm install
pnpm dev          # dev server (auto-seeds snapshots/first-light.json on first run)
pnpm check        # format + lint + typecheck
pnpm test         # unit tests (lib + pipeline)
pnpm test:e2e     # Playwright: gallery, viewer, 5120×2880 PNG export
```

See `CONTEXT.md` for domain vocabulary and `.scratch/pretentious-flow/spec.md` for the full spec.
