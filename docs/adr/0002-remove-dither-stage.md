# Remove the Dither stage

Implemented in 92c3f40, removed after playtesting: the dithered look was
good on black & white, but color versions did not look good enough to justify
the feature. The dither GPU pass, config slice, editor row, e2e gate, and the
blue-noise asset were deleted outright; deep links minted during the dither
era may still carry a stray `dither` key in their payload, which is ignored.

The composite-last chain and the premultiplied Post FX semantics it shipped
with (ADR 0001) were kept on their own merits — one pipeline shape, tone and
bloom acting on ink rather than paper.
