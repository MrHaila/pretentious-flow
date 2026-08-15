import { maskFactor } from "../../lib/mask";
import type { Rng } from "../../lib/rng";
import { taperWidths } from "../../lib/taper";
import type { Line } from "../../lib/types";
import type { MaskConfig } from "../schemas";

/**
 * Mask Stage — termination, not thinning. Lines whose origin mask factor falls
 * below the origin cull are dropped; each surviving line ends at the first
 * vertex (walking outward from the origin) where the mask factor drops below
 * its per-line threshold. Widths are a pure linear taper re-normalized over
 * the surviving segment.
 */
export function maskStage(lines: Line[], cfg: MaskConfig, rng: Rng): Line[] {
  const out: Line[] = [];
  for (const line of lines) {
    const origin = line.pts[line.seedIdx];
    if (maskFactor(cfg, origin.x, origin.y) < cfg.originCull) continue;
    const threshold = rng() * cfg.endVariance;
    let lo = line.seedIdx;
    let hi = line.seedIdx;
    while (lo > 0 && maskFactor(cfg, line.pts[lo - 1].x, line.pts[lo - 1].y) >= threshold) lo--;
    while (
      hi < line.pts.length - 1 &&
      maskFactor(cfg, line.pts[hi + 1].x, line.pts[hi + 1].y) >= threshold
    )
      hi++;
    const pts = line.pts.slice(lo, hi + 1);
    const n = pts.length;
    if (n < 3) continue;
    const seedIdx = line.seedIdx - lo;
    const maxWidth = line.widths[line.seedIdx];
    out.push({
      pts,
      widths: taperWidths(n, seedIdx, maxWidth),
      seedIdx,
      index: line.index,
      start: pts[0],
    });
  }
  return out;
}
