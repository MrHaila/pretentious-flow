# Task: pnpm test:render perf gate

Status: resolved
Type: task
Blocked by: 09

## Question

Execution. Convert the spike Playwright harness into `pnpm test:render` (manual pre-release gate, headed Chrome): scripted-drag max inter-input gap ≤80 ms, draft ≤50 ms p95, commit→full-preview ≤100 ms, 5K export ≤1 s, run-once assertion (zero rAF + no GPU work 2 s after settle). Asserts the shipped app, not a comparison. Includes authoring referee snapshots only if useful as render subjects (`first-light` suffices otherwise — no side-by-side referee per ticket 05/06).

## Answer

`pnpm test:render` → `playwright.render.config.ts` (headed installed Chrome, single worker, manual pre-release gate — never CI) + `e2e/render.spec.ts`, asserting the shipped app against the ticket-05 budgets. No side-by-side referee (per tickets 05/06); `first-light` is the render subject. All four pass locally:

- scripted 30 ms-cadence drag on `post.lineOpacity` (editor open): max inter-input gap ≤ 80 ms (measured ~40), draft latency p95 ≤ 50 ms (measured ~4), commit→full-preview ≤ 100 ms.
- 5K export click→download ≤ 1 s (measured ~0.66 s incl. Playwright overhead).
- run-once: worker `submits` count and a wrapped `requestAnimationFrame` counter both unchanged across 2 s after settle, plus a static audit that no `requestAnimationFrame` appears anywhere in `src/`.
- Page-side instrumentation: `window.__pf` bridge installed in `main.ts` exposes `renderClient.renderEvents()` (bounded request/frame log with dims + staleness) and worker `stats()`; input timing + rAF counter come from a Playwright init script.

Bugs the gate flushed out (fixed): the Background output pass used the rgba8 composite pipeline against the bgra canvas texture (GPUValidationError → blank panes) — added a `compCanvas` pipeline variant; and pane draw closures lost identity on every Intermediates swap, redrawing all 7 panes per draft (~325 ms main-thread block) — EditorView now memoizes each pane's draw fn on its Intermediate's identity (max gap 708→40 ms).
