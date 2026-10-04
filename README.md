# Pretentious Flow

Generative flow-field line art for deterministic 5K desktop backgrounds. Everything renders live in your browser with WebGPU.

**[Live demo](https://flow.haila.fi/)**

![Gallery](docs/screenshots/gallery.png)

## What you can do

- **Browse the gallery** of saved snapshots. Every thumbnail is rendered deterministically from its saved config.
- **Open one in the viewer**: 2560×1440 preview, per-category reroll (flow / lines / color / FX), 5120×2880 PNG export.
- **Tweak it stage by stage** in the editor. Every stage gets a preview pane with its config controls. Previews zoom/pan in sync (true 1:1 pixel mode).
- **Save your own** snapshots into local storage and/or export as images.
- **Share as a link** — a `?c=` deep link carries the whole config.

![Stage editor — mannerist-mist](docs/screenshots/editor.png)

## Pipeline

A picture is produced by seven Stages, in order:

1. **Flow Field** — a vector field derived from Perlin-like noise.
2. **Seed Points** — the starting points to trace from.
3. **Path Tracing** — bi-directional curves traced through the field.
4. **Mask** — trims lines near the image edges.
5. **Coloring** — colors the traced lines.
6. **Post FX** — bloom + tone mapping.
7. **Background** — composites the final result on a toned background.

You can monkey with any of the stages individually for wildly different artistic results. I had other stages and configs but threw them away as not particularly interesting.

How it runs:

- Every run stores each Stage's output as a named intermediate — changing one stage only reruns the stages downstream of it.
- Geometry is normalized (`[0,1]²`), so the same picture renders at any resolution — 512×288 while dragging, 5120×2880 on export.
- All rendering happens inside a [Web Worker](src/pipeline/gpu/) that owns the persistent WebGPU device; frames arrive on the main thread as transferred ImageBitmaps.
- Slider drags send cheap one-in-flight draft renders; the full preview recomputes on release ([client.ts](src/pipeline/client.ts)).

## Any learnings?

I happen to like TS+Vue and wanted to try the new-as-of-this-writing GLM-5.3 model with OpenCode and Matt's skills. Happily enough, the model was able to really productively work on this stack other than previewing rendering results.

High test coverage and no manual code review. Only constant manual smoke testing.

As I write this:

- Sessions: 55
- Prompts: 168
- Tokens: 5.45M input, 646K output, 211.5M cache read

5/5 would vibe like this again but with more interactive prompting and less loooong planning loops.

## Make it yours

Point your favourite agents at the project and they'll figure out my documentation.

1. Fork it
2. Rewrite it in Rust
3. Make it real-time with animations
4. ???
5. Profit!

## Commands

```sh
bun install
bun run dev          # dev server (auto-seeds snapshots/first-light.json on first run)
bun run check        # format + lint + typecheck
bun run test         # unit tests (lib + pipeline + editor + snapshots)
bun run test:e2e     # Playwright, installed Chrome (~3s): gallery, viewer, save name minting, 5120×2880 PNG export
bun run test:e2e:preview  # preview-mode smoke: prod build via preview server — storage switch, bundled defaults, deep links
bun run test:render  # manual pre-release perf gate (headed Chrome): freeze floor, draft/commit latency, export ceiling, run-once assertion
bun run og [name]    # regenerate public/og-image.png (1200×630) from a Snapshot via the full-res export path
```

## Deploy

`bun run build` produces a self-contained static bundle in `dist/` — upload it to any static host at a subdomain root.

## License

MIT for my original work. Font is the excellent [Departure Mono](https://github.com/rektdeckard/departure-mono).
