import type { Rng } from "../../lib/rng";
import { taperWidths } from "../../lib/taper";
import type { Line, Pt } from "../../lib/types";
import type { PathTracingConfig } from "../schemas";

export const TRACE_STEP = 0.0015;
export const TRACE_MAX_STEPS = 200;

/**
 * Path Tracing Stage: bi-directional trace through the Flow Field from each
 * seed point. Both halves follow the same field line through the seed —
 * direction flips travel, never the field vector.
 */
export function pathTracingStage(
  field: (x: number, y: number) => number,
  points: Pt[],
  cfg: PathTracingConfig,
  _rng: Rng,
): Line[] {
  const lines: Line[] = [];
  for (const seed of points) {
    const forward: Pt[] = [{ ...seed }];
    const backward: Pt[] = [];
    for (const dir of [1, -1] as const) {
      let x = seed.x;
      let y = seed.y;
      const pts = dir === 1 ? forward : backward;
      for (let i = 0; i < TRACE_MAX_STEPS; i++) {
        const angle = field(x, y);
        x += Math.cos(angle) * TRACE_STEP * dir;
        y += Math.sin(angle) * TRACE_STEP * dir;
        if (x < 0 || x > 1 || y < 0 || y > 1) break;
        pts.push({ x, y });
      }
    }
    backward.reverse();
    const pts = backward.concat(forward);
    const n = pts.length;
    if (n < 3) continue;
    const seedIdx = backward.length;
    lines.push({
      pts,
      widths: taperWidths(n, seedIdx, cfg.maxWidth),
      seedIdx,
      index: lines.length,
      start: pts[0],
    });
  }
  return lines;
}
