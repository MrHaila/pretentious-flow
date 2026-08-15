# Map: Render faster, more consistent quality

Label: wayfinder:map

## Destination

A set of throwaway spike experiments that prove a workable render Pipeline — non-blocking, game-engine-class speed (frame under ~33 ms), run-once-then-static for battery — with side-by-side output nearly identical to today's. The map ends with locked architecture decisions plus execution tickets for the real integration.

## Notes

- Domain: see root CONTEXT.md. Keep the 7-Stage Pipeline, Intermediates/cache contract, and current controls/usability — everything else (Canvas2D, main thread, resolution strategy) is replaceable.
- Latest-Chrome features welcome (WebGPU etc.), no fallbacks — but require feature detection + a front-page warning on missing capability.
- Battery constraint: render once, then show a static image; no continuous rAF loop for a static picture.
- Preview ≡ export: technique doesn't matter, side-by-side almost-identical is the referee.
- Prototypes are throwaway spikes on `research/*` or spike branches — never merged, no mid-map refactors.
- Skills: /grilling + /domain-modeling for decisions; /prototype for spikes; /research for docs.

## Decisions so far

<!-- one line per closed ticket -->

- [Research: GPU line rendering techniques](issues/01-research-gpu-line-rendering.md) — spike on instanced per-segment capsule quads + SDF analytic coverage in a Worker OffscreenCanvas (WebGPU), present once, encode via convertToBlob.
- [Prototype: GPU line renderer spike](issues/02-prototype-gpu-lines.md) — proven on `#/spike/gpu-lines` (research branch): gpu 9.4 ms @5K, diff vs Canvas2D mean 0.064 / 0.10% pixels >1; WGSL alignment + pass y-flip + headless webgpu-readback gotchas recorded.
- [Prototype: GPU post pipeline spike](issues/03-prototype-gpu-post.md) — full GPU pipeline (lines + bg + bloom + tone) warm 12.8 ms vs Canvas2D ~212 ms; diff mean 0.069 / 0.63% >1. Recipe + gotchas (shader-compile first-submit cost, per-pass uniform buffers) in ticket.
- [Prototype: non-blocking scheduling spike](issues/04-prototype-nonblocking-scheduling.md) — Worker owns persistent device + pipelines + geometry cache; drafts coalesced one-in-flight during drag, full render on commit; input gap 37 ms vs today's 229 ms; commit→preview 5–10 ms; 5K export fully in worker. transferToImageBitmap on webgpu-context works.
- [Grilling: acceptance criteria](issues/05-grilling-acceptance-criteria.md) — locked: input-gap ≤80 ms, draft ≤50 ms p95, commit ≤100 ms, export ≤1 s, run-once assertion, no Canvas2D fallback, manual gate. (Side-by-side referee later dropped — see integration plan.)
- [Grilling: integration plan](issues/06-grilling-integration-plan.md) — worker runs all stages (geometry cache lives there), background/image intermediates become transferred ImageBitmaps, outputs field, draft/commit policy per interaction, warmup at app start, no migration referee, layout `src/pipeline/gpu/*` + `client.ts`; spawned execution tickets 08–10.
- [Grilling: feature detection + front-page warning](issues/07-grilling-feature-detection.md) — 4-step detection at mount (secure context → navigator.gpu → adapter → worker ready handshake), static warning card, one adapter retry, device loss = reload prompt.
- [Task: promote GPU renderer into src/pipeline/gpu/](issues/08-task-promote-renderer.md) — `gpu/renderer.ts` (persistent device/pipelines, resource pools, outputs, device-loss) + `gpu/worker.ts` (serial queue, geometry cache) + `client.ts` (versioning, draft coalescing, HMR recreate) + `field-grid.ts`; TDD'd client + grid seams.
- [Task: wire views to render client, delete Canvas2D stages](issues/09-task-wire-views.md) — Viewer/Editor/Thumbs on the render client, Intermediates as ImageBitmaps/FieldGrid, draft→commit policy, capability gate + warning card, device-loss overlay; backgroundStage/postStage/runPipeline/src/spike/ + `#/spike/*` deleted.
- [Task: pnpm test:render perf gate](issues/10-task-perf-gate.md) — headed-Chrome gate asserting ticket-05 budgets against the shipped app; also flushed out + fixed the bg-canvas pipeline-format bug and per-draft full-pane redraws.

## Not yet specified

- Thumbnail strategy for the Gallery — decide during ticket 09 execution (persist PNG cache vs re-render in the now-cheap worker); too small to pre-chart.

## Out of scope

<!-- nothing ruled out beyond the destination -->
