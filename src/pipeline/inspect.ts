import { forEachSegment } from "../lib/stroke";
import type { Line } from "../lib/types";
import type { Dims } from "./schemas";

/** Debug rendering of Line intermediates (dev overview) — plain source-over. */
export function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: Line[],
  target: Dims,
  opts: { color?: string; opacity?: number } = {},
): void {
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.globalAlpha = opts.opacity ?? 1;
  ctx.lineCap = "round";
  for (const line of lines) {
    ctx.strokeStyle = opts.color ?? line.color ?? "#ffffff";
    forEachSegment(line, target, (x0, y0, x1, y1, w) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    });
  }
  ctx.globalAlpha = 1;
}
