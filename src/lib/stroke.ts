import type { Dims } from "../pipeline/schemas";
import type { Line } from "./types";

export const REFERENCE_WIDTH = 5120;

/** Widths are specified in px @5K; scale to the target raster resolution. */
export const widthScale = (target: Dims): number => target.width / REFERENCE_WIDTH;

/**
 * Iterate a Line's drawable segments with their strokable widths (averaged per
 * segment, scaled to target dims). Skips sub-pixel segments. Shared by the Background
 * Stage and the editor inspector.
 */
export function forEachSegment(
  line: Line,
  target: Dims,
  draw: (x0: number, y0: number, x1: number, y1: number, width: number, i: number) => void,
): void {
  const scaleX = widthScale(target);
  for (let i = 0; i < line.pts.length - 1; i++) {
    const w = ((line.widths[i] + line.widths[i + 1]) / 2) * scaleX;
    if (w <= 0.05) continue;
    draw(
      line.pts[i].x * target.width,
      line.pts[i].y * target.height,
      line.pts[i + 1].x * target.width,
      line.pts[i + 1].y * target.height,
      w,
      i,
    );
  }
}
