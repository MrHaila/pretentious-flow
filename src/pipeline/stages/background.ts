import { ctx2d, makeCanvas } from "../../lib/canvas";
import { forEachSegment } from "../../lib/stroke";
import type { Line } from "../../lib/types";
import type { Dims } from "../schemas";

/** Background saturation is fixed; hue + lightness are the knobs. */
export const BACKGROUND_SATURATION = 30;

export function backgroundColor(hue: number, lightness: number): string {
  return `hsl(${hue} ${BACKGROUND_SATURATION}% ${lightness}%)`;
}

/**
 * Background Stage: paints the background color, then the colored Lines.
 * Lines are stroked fully opaque on their own raster first and alpha-composited
 * in one pass — per-segment additive strokes would double-paint every round-cap
 * joint and turn smooth lines into dotted ones.
 */
export function backgroundStage(
  lines: Line[],
  cfg: { hue: number; lightness: number },
  lineOpacity: number,
  target: Dims,
): HTMLCanvasElement {
  const fg = makeCanvas(target.width, target.height);
  const fgc = ctx2d(fg);
  fgc.lineCap = "round";
  for (const line of lines) {
    fgc.strokeStyle = line.color ?? "#ffffff";
    forEachSegment(line, target, (x0, y0, x1, y1, w) => {
      fgc.lineWidth = w;
      fgc.beginPath();
      fgc.moveTo(x0, y0);
      fgc.lineTo(x1, y1);
      fgc.stroke();
    });
  }

  const out = makeCanvas(target.width, target.height);
  const ctx = ctx2d(out);
  ctx.fillStyle = backgroundColor(cfg.hue, cfg.lightness);
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.globalAlpha = lineOpacity;
  ctx.drawImage(fg, 0, 0);
  ctx.globalAlpha = 1;
  return out;
}
