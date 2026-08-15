# Grilling: acceptance criteria

Status: resolved
Type: grilling
Blocked by: (none)

## Question

Pin the acceptance bar the final pipeline must clear: responsiveness budgets (never-freeze floor, drag-latency, commit→preview), the side-by-side protocol for judging preview ≡ export ("almost identical" made concrete), and export-time ceiling.

## Comments

- From ticket 02: automated side-by-side comparison must run headed Chrome — headless `drawImage` from a webgpu canvas returns transparent black (`toDataURL` works). Factor into the referee protocol.

## Answer

Acceptance bar for the new pipeline (locked with Teemu, 2026-08-15):

1. **Freeze floor**: max inter-input gap ≤ 80 ms during a 30 ms-cadence scripted drag (Playwright harness from the spikes; today's main-thread render measures 229 ms, worker 37 ms).
2. **Draft latency**: input → draft preview on screen ≤ 50 ms p95.
3. **Commit→full preview** (2560×1440): ≤ 100 ms.
4. **Side-by-side referee** (headed Chrome, node-side PNG decode): mean channel Δ ≤ 0.2/255, ≤ 1% pixels >1/255, no max cap; at preview + export dims; snapshots: `first-light` + two new authored referee snapshots (`referee-light` light-bg, `referee-bloom` high-bloom). Referee harness is throwaway scaffolding — **delete after implementation lands**.
5. **Export ceiling** (5120×2880, click→PNG file): ≤ **1 s** end-to-end.
6. **Run-once assertion**: zero rAF callbacks and no `onSubmittedWorkDone` resolution in the 2 s after a render settles + audit gate: no `requestAnimationFrame` in the production render path.
7. **No Canvas2D fallback**: WebGPU replaces it outright; missing capability = front-page warning (ticket 07).
8. Referee snapshots: author the two extras in the Stage Editor.
9. Referee + freeze harness = manual pre-release gate script (`pnpm test:render`), not CI — runners lack reliable WebGPU.
