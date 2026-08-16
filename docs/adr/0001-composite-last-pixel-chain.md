# Composite last: the pixel chain is Coloring → Post FX → Dither → Background

> The Dither stage was later removed (ADR 0002). Composite-last and the
> premultiplied Post FX semantics below were retained.

Post FX used to run on the finished composite, which meant bloom thresholds and
the tone curve shaped the paper, and any dither stage would have dotted the
background. We reordered unconditionally to composite-last — one pipeline shape,
dither pass merely skipped when off — matching the print metaphor: effects and
dither act on the transparent ink plate, then it's laid on paper. The
line-coverage-mask alternative (keep old order, dither only ink pixels) was
rejected for duplicating truth the composite already encodes and forcing a
partial-coverage policy. Existing Snapshots change appearance even with dither
off (tone stops shaping the paper, bloom stops glowing light backgrounds) —
accepted consciously, no legacy path.
