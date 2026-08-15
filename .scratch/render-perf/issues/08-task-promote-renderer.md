# Task: promote GPU renderer into src/pipeline/gpu/

Status: open
Type: task
Blocked by: (none)

## Question

Execution (not a decision). Promote spike `src/spike/renderer.ts` + `render-worker.ts` into `src/pipeline/gpu/renderer.ts` + `worker.ts` per ticket 06's locked decisions: persistent device/pipelines, `outputs` field (image / background+image), worker owns geometry PipelineCache, export via texture readback + convertToBlob, warmup-capable client `src/pipeline/client.ts` (boot, request versioning, one-in-flight draft coalescing, worker recreation on stage-module HMR). Throwaway spike concessions get hardened: error handling, device-loss handling (`device.lost`), buffer reuse where cheap. No view wiring yet.
