import { parseColor } from "../lib/color";
import { forEachSegment } from "../lib/stroke";
import type { Line } from "../lib/types";
import type { ReflowAttractor } from "./schemas";
import type { FieldGrid } from "./field-grid";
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
    const [cr, cg, cb] = parseColor(line.color);
    const glow = opts.color ? undefined : line.glow;
    forEachSegment(line, target, (x0, y0, x1, y1, w, i) => {
      if (glow) {
        const k = 1 + (glow[i] + glow[i + 1]) / 2;
        const to255 = (c: number) => Math.min(255, Math.round(c * k * 255));
        ctx.strokeStyle = `rgb(${to255(cr)} ${to255(cg)} ${to255(cb)})`;
      } else if (opts.color) {
        ctx.strokeStyle = opts.color;
      } else {
        ctx.strokeStyle = line.color ?? "#ffffff";
      }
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
  grid: FieldGrid,
  target: Dims,
): void {
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, target.width, target.height);
  const stepX = target.width / grid.cols;
  const stepY = target.height / grid.rows;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = Math.max(1.5, target.width / 800);
  const headR = Math.max(2.5, Math.min(stepX, stepY) * 0.14);
  for (let gy = 0; gy < grid.rows; gy++) {
    for (let gx = 0; gx < grid.cols; gx++) {
      const a = grid.angles[gy * grid.cols + gx];
      const px = (gx + 0.5) * stepX;
      const py = (gy + 0.5) * stepY;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const l = Math.min(stepX, stepY) * 0.42;
      ctx.beginPath();
      ctx.moveTo(px - dx * l, py - dy * l);
      ctx.lineTo(px + dx * l, py + dy * l);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px + dx * l, py + dy * l, headR, 0, 7);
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
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  const r = Math.max(2, target.width / 700);
  for (const p of points) {
    ctx.beginPath();
    ctx.arc(p.x * target.width, p.y * target.height, r, 0, 7);
    ctx.fill();
  }
}

/**
 * Re-flow Stage overlay: each attractor as a dashed influence circle plus a
 * filled center dot — the selected one in the accent color, the rest muted.
 * Radii are fractions of the canvas min dimension (true circles).
 */
export function drawAttractors(
  ctx: CanvasRenderingContext2D,
  attractors: ReflowAttractor[],
  selected: number | null,
  target: Dims,
): void {
  const min = Math.min(target.width, target.height);
  const dotR = Math.max(3, target.width / 600);
  for (let i = 0; i < attractors.length; i++) {
    const a = attractors[i]!;
    const sel = i === selected;
    const cx = a.x * target.width;
    const cy = a.y * target.height;
    ctx.strokeStyle = sel ? "#8bf" : "rgba(255,255,255,0.35)";
    ctx.fillStyle = sel ? "#8bf" : "rgba(255,255,255,0.45)";
    ctx.lineWidth = Math.max(1.5, target.width / 900);
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, a.radius * min, 0, 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx, cy, dotR, 0, 7);
    ctx.fill();
  }
}
