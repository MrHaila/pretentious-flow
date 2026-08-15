# Grilling: integration plan

Status: resolved
Type: grilling
Blocked by: (none)

## Question

How does the proven GPU renderer (tickets 02–04: worker-owned device, draft→commit scheduling, worker export) plug into the real app? Pin: the Stage-contract changes (Background/Post become GPU passes fed by the worker — what happens to their Canvas2D implementations and the Intermediates/cache contract), where the worker lives in the module structure, how config edits travel (main→worker messages vs config-in-worker), warmup timing (shader precompile at app idle), and the draft/commit policy per editor interaction. Ends in execution tickets.

## Answer

Locked with Teemu, 2026-08-15:

1. **Worker runs everything** — geometry (Stages 1–5, persistent `PipelineCache`) + GPU pixels. Main thread holds config, receives transferred `ImageBitmap`s.
2. **Intermediates**: `background` + `image` become transferred `ImageBitmap`s (StagePane's 2D `drawImage` accepts them). `backgroundStage`/`postStage` deleted; the 7-stage model survives in Config + cache keys. Geometry intermediates unchanged (still drawn by `inspect.ts` main-thread).
3. **Render request gains `outputs: ["image"] | ["background", "image"]`** — editor wants both; viewer/export want `image`. Both come from one GPU frame.
4. **Draft/commit**: continuous controls → 512×288 draft + full on release; discrete controls/randomize/reroll → straight full; zoom/pan → CSS only, never re-render.
5. **Warmup at app start**: render client boots worker on GalleryView mount, idle, no UI.
6. **No referee at migration** — spike proofs (tickets 02/03) suffice; nothing Canvas2D kept alive; final PR deletes stages + spike code together.
7. **HMR of stage modules** (dev-only): render client recreates worker on stage-module HMR event; production unaffected.
8. **Layout**: `src/pipeline/gpu/renderer.ts`, `src/pipeline/gpu/worker.ts`, `src/pipeline/client.ts` (boot, coalescing, versioning). Spike routes/files deleted in final PR.
9. **`pnpm test:render` keeps perf/freeze assertions only** (input-gap ≤80 ms, draft ≤50 ms p95, commit ≤100 ms, export ≤1 s, run-once assertion) — no side-by-side comparison.

Execution tickets spawned: 08 (promote renderer), 09 (wire views, delete Canvas2D stages), 10 (perf gate script).
