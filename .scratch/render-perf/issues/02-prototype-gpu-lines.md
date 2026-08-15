# Prototype: GPU line renderer spike

Status: claimed
Type: prototype
Blocked by: 01

## Question

Does a WebGPU stroke renderer reproduce today's Line output quality (tapered widths, round caps, AA) at interactive speed? Spike renders Lines from a real Snapshot at 5K; judged by side-by-side against the current Canvas2D render and by wall-clock time.
