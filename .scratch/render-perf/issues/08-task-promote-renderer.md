# Task: promote GPU renderer into src/pipeline/gpu/

Status: resolved
Type: task
Blocked by: (none)

## Question

Execution (not a decision). Promote spike `src/spike/renderer.ts` + `render-worker.ts` into `src/pipeline/gpu/renderer.ts` + `worker.ts` per ticket 06's locked decisions: persistent device/pipelines, `outputs` field (image / background+image), worker owns geometry PipelineCache, export via texture readback + convertToBlob, warmup-capable client `src/pipeline/client.ts` (boot, request versioning, one-in-flight draft coalescing, worker recreation on stage-module HMR). Throwaway spike concessions get hardened: error handling, device-loss handling (`device.lost`), buffer reuse where cheap. No view wiring yet.

## Answer

Promoted into production paths, no view wiring yet:

- `src/pipeline/gpu/renderer.ts` — persistent device/pipelines; grow-only instance buffer; six per-pass param buffers (last-write-wins gotcha); per-dims texture/canvas pool (LRU, 3 slots); `renderToCanvases(req, outputs)` renders the Background composite and/or the Image from one GPU frame (extra composite pass into a second output canvas); `renderToTexture` + `readPixels` for deterministic export readback; `device.lost` flips a `lost` flag and reports via callback; `uncapturederror` logged.
- `src/pipeline/gpu/worker.ts` — owns `GpuRenderer` + geometry `PipelineCache`; messages `warmup | render | export | stats` handled through a strict serial queue (renderer reuses resources across renders); frames carry transferred `ImageBitmap`s, optional `GeometryPayload` (field sampled to a clonable grid), stats; `device-lost` reported, no auto-restart; `submits` counter for the run-once assertion.
- `src/pipeline/client.ts` (`createRenderClient`) — boot + ready handshake w/ timeout, monotonic request versioning with stale-frame bitmap closing, one-in-flight draft coalescing (latest pending wins, fulls supersede pending drafts), `exportPng`, `stats`, `onFrame/onLost/onError`, worker recreation on stage/lib HMR (`vite:afterUpdate`) with last-full resend, bounded render-event log for the perf gate.
- `src/pipeline/gpu/protocol.ts` — shared wire types. `src/pipeline/field-grid.ts` — clonable Flow Field intermediate (TDD).

Unit-tested seams: field-grid sampling, client scheduling/coalescing/lifecycle (`client.test.ts`, fake transport). GPU code is covered by the e2e/perf gates (tickets 09/10).
