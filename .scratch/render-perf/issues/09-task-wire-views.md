# Task: wire views to render client, delete Canvas2D stages

Status: open
Type: task
Blocked by: 07, 08

## Question

Execution. Swap ViewerView + EditorView/StagePane to `src/pipeline/client.ts`: `Intermediates.background`/`.image` become `ImageBitmap`s, editor requests both outputs, viewer/export request `image`; draft/commit policy per ticket 06 Q4 (continuous controls draft at 512×288, discrete straight to full, zoom/pan CSS-only); export button goes through worker path. Delete `backgroundStage`/`postStage` + spike routes/files/routes (`#/spike/*`) + `src/spike/` in the same PR. Feature-detection warning per ticket 07's decisions gates entry.
