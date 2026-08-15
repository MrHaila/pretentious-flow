# Task: pnpm test:render perf gate

Status: open
Type: task
Blocked by: 09

## Question

Execution. Convert the spike Playwright harness into `pnpm test:render` (manual pre-release gate, headed Chrome): scripted-drag max inter-input gap ≤80 ms, draft ≤50 ms p95, commit→full-preview ≤100 ms, 5K export ≤1 s, run-once assertion (zero rAF + no GPU work 2 s after settle). Asserts the shipped app, not a comparison. Includes authoring referee snapshots only if useful as render subjects (`first-light` suffices otherwise — no side-by-side referee per ticket 05/06).
