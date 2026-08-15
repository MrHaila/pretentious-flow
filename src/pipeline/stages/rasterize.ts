import { forEachSegment } from "../../lib/stroke";
import type { Line } from "../../lib/types";
import type { Dims, RasterizeConfig } from "../schemas";

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Rasterize Stage: strokes each Line's segments on a transparent canvas at
 * target dims with additive blending and round caps.
 */
export function rasterizeStage(
  lines: Line[],
  cfg: RasterizeConfig,
  target: Dims,
): HTMLCanvasElement {
  const canvas = makeCanvas(target.width, target.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = cfg.opacity;
  ctx.lineCap = "round";
  for (const line of lines) {
    ctx.strokeStyle = line.color ?? "#ffffff";
    forEachSegment(line, target, (x0, y0, x1, y1, w) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    });
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  return canvas;
}
