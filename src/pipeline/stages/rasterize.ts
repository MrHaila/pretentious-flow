import type { Line } from "../../lib/types";
import type { Dims, RasterizeConfig } from "../schemas";

/** Widths are specified in px @5K; scale to the target raster resolution. */
export const REFERENCE_WIDTH = 5120;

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
  const scaleX = target.width / REFERENCE_WIDTH;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = cfg.opacity;
  ctx.lineCap = "round";
  for (const line of lines) {
    ctx.strokeStyle = line.color ?? "#ffffff";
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
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  return canvas;
}
