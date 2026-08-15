import type { Line } from "../lib/types";
import type { Dims } from "./schemas";

/** Debug rendering of Line intermediates (dev overview) — plain source-over. */
export function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: Line[],
  target: Dims,
  opts: { color?: string; opacity?: number; scaleByReference?: boolean } = {},
): void {
  const scaleX = target.width / 5120;
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.globalAlpha = opts.opacity ?? 1;
  ctx.lineCap = "round";
  for (const line of lines) {
    ctx.strokeStyle = opts.color ?? line.color ?? "#ffffff";
    for (let i = 0; i < line.pts.length - 1; i++) {
      const w = ((line.widths[i] + line.widths[i + 1]) / 2) * scaleX;
      if (w <= 0.05) continue;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(line.pts[i].x * target.width, line.pts[i].y * target.height);
      ctx.lineTo(line.pts[i + 1].x * target.width, line.pts[i + 1].y * target.height);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
