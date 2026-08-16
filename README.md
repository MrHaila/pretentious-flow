# Pretentious Flow

Generative flow-field line art for deterministic 5K desktop backgrounds. Runs entirely in the browser — deployable as a static site.

- **Gallery** (`/#/`): thumbnails of every Snapshot in `snapshots/`, rendered deterministically from each Snapshot's Config.
- **Viewer** (`/#/view/:name`): 2560×1440 preview of the same picture, per-category reroll (flow / color / post), snapshot save, 5120×2880 PNG export, and a **stage editor**: every Stage as a large preview pane with its config controls and a randomize button beside it, and a synced zoom/pan viewport (drag to pan, zoom buttons with a true 1:1 pixel mode) across all panes. Slider edits recompute on release; the page scrollbar is never captured by panes.
- **Snapshots are named by their seed** — every save mints a fresh pretentious two-word name (`lambent-velleity`), which becomes the snapshot's seed. No renaming; save again instead.

## Pipeline

Seven Stages — Flow Field → Seed Points → Path Tracing → Mask → Coloring → Post FX → Background — each a pure function; a run produces named Intermediates with downstream-only reruns. Geometry is normalized (`[0,1]²`) and runs inside a **render worker** (`src/pipeline/gpu/`), which also owns the persistent WebGPU device: Post (bloom + tone, on the transparent ink plate) and Background (composite over the paper) are GPU passes fed from the traced lines, and frames arrive on the main thread as transferred ImageBitmaps. Config lives in hot-reloading TS modules under `src/config/`; the client (`src/pipeline/client.ts`) coalesces slider-drag drafts one-in-flight (512×288) and re-renders full previews on release. WebGPU is required — a front-page warning names the missing capability; there is no Canvas2D fallback. Legacy snapshots are upgraded on read (retired fields stripped, missing knobs backfilled).

## Commands

```sh
pnpm install
pnpm dev          # dev server (auto-seeds snapshots/first-light.json on first run)
pnpm check        # format + lint + typecheck
pnpm test         # unit tests (lib + pipeline + editor + snapshots)
pnpm test:e2e     # Playwright, installed Chrome (~3s): gallery, viewer, save name minting, 5120×2880 PNG export
pnpm test:e2e:preview  # preview-mode smoke: prod build via preview server — storage switch, bundled defaults, deep links
pnpm test:render  # manual pre-release perf gate (headed Chrome): freeze floor, draft/commit latency, export ceiling, run-once assertion
pnpm og [name]    # regenerate public/og-image.png (1200×630) from a Snapshot via the full-res export path
```

## Deploy

`pnpm build` produces a self-contained static bundle in `dist/` — upload it to any static host at a subdomain root (e.g. `https://flow.haila.fi/`). Constraints and behaviors:

- **HTTPS is mandatory** — WebGPU requires a secure context (the capability gate explains this to visitors on insecure origins).
- **No rewrite rules** — routing is hash-based, so deep URLs (`/#/view/...`) are served by `index.html` as-is.
- **Storage split is build-time** — dev builds save Snapshots through the dev server (`/api/snapshots`); prod builds persist to the visitor's localStorage under one versioned key. A prod bundle never calls the server.
- **Gallery is never empty** — the curated Snapshots bundled in `src/snapshots/defaults/` ship with every build and merge with the visitor's saved work. Curation = adding/removing JSON files there.
- **Sharing is link-based** — the Viewer's Export popover copies a `?c=` deep link carrying the whole config; recipients can save it under their own minted name.
- **Social cards** — OG/Twitter metadata lives in `index.html` (one clearly-marked absolute-URL block; edit it when the domain changes). After re-curating, run `pnpm og` and commit the refreshed image.

See `CONTEXT.md` for domain vocabulary and `.scratch/deploy-ready/spec.md` for the full spec.
