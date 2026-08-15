# Prototype: non-blocking scheduling spike

Status: claimed
Type: prototype
Blocked by: 02, 03

## Question

What architecture keeps the UI freeze-free end to end? Spike a Worker + OffscreenCanvas pipeline that runs once and blits a static bitmap; include a draft-preview strategy for live slider dragging (low-res draft during drag, full quality on commit). Measure: input latency during render, commit→full-preview time, and confirm no continuous rAF loop after render.
