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

/** Debug rendering of the Flow Field as an arrow grid (dev/editor pane). */
export function drawFieldArrows(
  ctx: CanvasRenderingContext2D,
  field: (x: number, y: number) => number,
  target: Dims,
): void {
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, target.width, target.height);
  const step = Math.max(18, Math.round(Math.sqrt((target.width * target.height) / 1400)));
  ctx.strokeStyle = "rgba(140,160,190,0.55)";
  ctx.fillStyle = "rgba(140,160,190,0.55)";
  ctx.lineWidth = 1;
  for (let px = step / 2; px < target.width; px += step) {
    for (let py = step / 2; py < target.height; py += step) {
      const a = field(px / target.width, py / target.height);
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const l = step * 0.42;
      ctx.beginPath();
      ctx.moveTo(px - dx * l, py - dy * l);
      ctx.lineTo(px + dx * l, py + dy * l);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px + dx * l, py + dy * l, 1.2, 0, 7);
      ctx.fill();
    }
  }
}

/** Debug rendering of Seed Points (dev/editor pane). */
export function drawSeedPoints(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[],
  target: Dims,
): void {
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.fillStyle = "#5af";
  const r = Math.max(1, target.width / 2000);
  for (const p of points) {
    ctx.beginPath();
    ctx.arc(p.x * target.width, p.y * target.height, r, 0, 7);
    ctx.fill();
  }
}
