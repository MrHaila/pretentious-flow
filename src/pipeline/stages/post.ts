import type { Dims, PostConfig } from "../schemas";
import { makeCanvas } from "./rasterize";

/**
 * Post Stage: compositor (background + foreground) → bloom (half-res, hard
 * luminance threshold, canvas-filter blur, additive) → tone curve
 * (contrast around pivot, per-pixel).
 */
export function postStage(
  raster: HTMLCanvasElement,
  cfg: PostConfig,
  target: Dims,
): HTMLCanvasElement {
  const out = makeCanvas(target.width, target.height);
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("no 2d context");

  // compositor
  ctx.fillStyle = cfg.background;
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.drawImage(raster, 0, 0);

  // bloom
  if (cfg.bloomIntensity > 0.01) {
    const bw = Math.max(1, Math.round(target.width / 2));
    const bh = Math.max(1, Math.round(target.height / 2));
    const bright = makeCanvas(bw, bh);
    const bc = bright.getContext("2d");
    if (!bc) throw new Error("no 2d context");
    bc.drawImage(raster, 0, 0, bw, bh);
    const img = bc.getImageData(0, 0, bw, bh);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      const k = l > cfg.bloomThreshold ? 1 : 0;
      d[i] *= k;
      d[i + 1] *= k;
      d[i + 2] *= k;
      d[i + 3] = k ? Math.round(l * 255) : 0;
    }
    bc.putImageData(img, 0, 0);
    const blurred = makeCanvas(bw, bh);
    const blc = blurred.getContext("2d");
    if (!blc) throw new Error("no 2d context");
    blc.filter = `blur(${cfg.bloomRadius / 2}px)`;
    blc.drawImage(bright, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = cfg.bloomIntensity;
    ctx.drawImage(blurred, 0, 0, target.width, target.height);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  // tone curve
  if (cfg.toneContrast !== 1) {
    const img = ctx.getImageData(0, 0, target.width, target.height);
    const d = img.data;
    const c = cfg.toneContrast;
    const p = cfg.tonePivot;
    for (let i = 0; i < d.length; i += 4) {
      for (const ch of [0, 1, 2]) {
        const v = d[i + ch] / 255;
        d[i + ch] = Math.round(Math.min(1, Math.max(0, p + (v - p) * c)) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  return out;
}
