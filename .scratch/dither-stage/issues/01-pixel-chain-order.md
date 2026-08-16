# 01 — Pixel-chain order: dither after Post, composite last?

Type: grilling
Status: resolved

## Question

Should the pixel chain reorder from Coloring → Background → Post to **Coloring → Post FX → Dither → Background** (composite last, so the background is never dithered), or keep the current order and dither only line pixels via a line-coverage mask?

Resolve within this:
- Unconditional reorder vs dither-conditional (two pipeline shapes vs one).
- What happens to the Background intermediate and the final `image` intermediate when Background runs last.
- Snapshot-look implications: Post (bloom/tone) currently runs on the composited image — existing saved looks change when it moves earlier. Acceptable?
- If reorder rejected: how the mask alternative preserves the "background not dithered" goal.

## Answer

Decided (grilling, 2026-08-16):

- **Scope confirmed: clean paper.** The background is never dithered — flat paper, dithered ink. Full-frame dither (halftone-everything) was considered and rejected: it would have dissolved this ticket but contradicts the look charting pointed at (calm field, busy ink).
- **Reorder, unconditionally.** Pixel chain becomes **Coloring → Post FX → Dither → Background** (composite last), as a single pipeline shape: the dither pass is merely skipped when dither is off. No dither-conditional second shape — one chain to test, and a dither toggle must not silently change what Post does to the paper.
- **Coverage-mask alternative rejected.** It duplicates truth the composite already encodes (which pixels are ink), and drags in a policy decision for partial-coverage edge pixels. The reorder matches the print metaphor: dither the ink plate, then lay it on paper.
- **Snapshot look change accepted.** Existing Snapshots change appearance even with dither off — tone curve stops shaping the paper, bloom stops glowing light backgrounds (bloom currently thresholds composited luminance, so a light background fires bloom image-wide; that reads as a bug wearing a feature's clothes). Accepted consciously; no legacy path.
- **Intermediates:** the `background` intermediate becomes the final composite (Background pane previews the finished Image). Post and Dither panes preview their transparent-backed outputs composited over the **live Background color** — one rule for both. `image` intermediate unchanged.
- Consequence: ticket 03 (alpha-aware Post FX on transparent-backed lines) is live, not moot — it inherits the premultiplied-lines semantics settled here.
- Cost noted: `fg` persists per-dims (renderer.ts DimsSlot), so Post-on-lines and the dither pass operate on a premultiplied transparent texture; texture `comp` slot and the Background canvas copy semantics get reworked in the spec (ticket 06's business).
