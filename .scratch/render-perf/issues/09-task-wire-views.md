# Task: wire views to render client, delete Canvas2D stages

Status: resolved
Type: task
Blocked by: 07, 08

## Question

Execution. Swap ViewerView + EditorView/StagePane to `src/pipeline/client.ts`: `Intermediates.background`/`.image` become `ImageBitmap`s, editor requests both outputs, viewer/export request `image`; draft/commit policy per ticket 06 Q4 (continuous controls draft at 512×288, discrete straight to full, zoom/pan CSS-only); export button goes through worker path. Delete `backgroundStage`/`postStage` + spike routes/files/routes (`#/spike/*`) + `src/spike/` in the same PR. Feature-detection warning per ticket 07's decisions gates entry.

## Answer

Shipped in one PR together with the spike deletion:

- **Views on the render client**: ViewerView displays frames via a `bitmaprenderer` canvas (drafts included), export goes through `client.exportPng` (worker path), reroll/save unchanged (config watcher → full render). EditorView/StagePane consume the new `Intermediates` (`background`/`image` are `ImageBitmap`s — `drawImage` accepts them; the flow-field pane draws from a clonable `FieldGrid`). The viewer clones `frame.image` before its canvas transfer consumes it.
- **Draft/commit policy (ticket 06 Q4)**: ControlPanel emits merged slice drafts on slider `input` → 512×288 draft with both outputs (editor panes update live); `change` commits to the store → full preview. Selects/randomize/reroll go straight to full. Zoom/pan untouched (CSS-only).
- **Outputs**: viewer/export request `image`; opening the editor re-requests with `["background","image"]` + `geo:true`. Thumbnails request `image` at `THUMB_DIMS` with a `tag` echoed on frames so concurrent requesters claim their bitmaps.
- **Feature detection** (`src/pipeline/capabilities.ts`): secure context → `navigator.gpu` → adapter (one retry) → worker ready handshake at GalleryView mount; static "WebGPU required" card replaces the Gallery; device-loss overlay ("reload to retry") on both views; Gallery boots/warms the worker at mount (deep-linked viewers boot themselves).
- **Deleted**: `backgroundStage`/`postStage`, `runPipeline`, `lib/canvas.ts`, `pixels.test.ts`, all of `src/spike/`, `#/spike/*` routes. Thumbnails re-render in the worker (no PNG cache — renders are ~ms now).
- Gotchas fixed en route: Vue reactive proxies fail `postMessage` structured clone (client plain-copies configs); headless-Chrome GPU-canvas readback needs a 2D-canvas probe, and the painted assertion polls because frames land async. Playwright's bundled Chromium cannot get a WebGPU adapter — e2e runs installed Chrome (`channel: "chrome"`).
