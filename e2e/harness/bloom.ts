// Bloom alignment harness (bug: post-stage bloom rendered at wrong scale).
// Renders ONE bright line segment at a known normalized position through the
// real GpuRenderer pass chain, twice: with bloom and without. The positive
// luminance difference is the pure bloom halo; its centroid must sit on the
// line. Exposed as window.__bloomRun() for e2e/bloom.spec.ts.

import type { Line, Pt } from "../../src/lib/types";
import { GpuRenderer, type RenderRequest } from "../../src/pipeline/gpu/renderer";
import type { Dims } from "../../src/pipeline/schemas";

const DIMS: Dims = { width: 512, height: 288 };
/** Where the bright line sits, normalized. */
const BLOB: Pt = { x: 0.3, y: 0.25 };

function req(bloomIntensity: number): RenderRequest {
  const len = 0.02;
  const line: Line = {
    pts: [
      { x: BLOB.x - len / 2, y: BLOB.y },
      { x: BLOB.x + len / 2, y: BLOB.y },
    ],
    widths: [60, 60], // px @5K → ~6px stroke at 512 wide
    seedIdx: 0,
    index: 0,
    start: { x: BLOB.x - len / 2, y: BLOB.y },
    color: "hsl(0 0% 100%)",
  };
  return {
    lines: [line],
    bg: { hue: 240, lightness: 8 },
    post: {
      bloomIntensity,
      bloomRadius: 8,
      bloomThreshold: 0.58,
      toneContrast: 1, // identity tone: final = comp + bloom exactly
      tonePivot: 0.5,
    },
    dither: { algorithm: "none", grid: 0.5, levels: 6 },
    target: DIMS,
  };
}

async function pixels(r: GpuRenderer, bloomIntensity: number): Promise<Uint8ClampedArray> {
  const { image, done } = r.renderToCanvases(req(bloomIntensity), ["image"]);
  await done;
  const bmp = image.transferToImageBitmap();
  const c = new OffscreenCanvas(DIMS.width, DIMS.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, DIMS.width, DIMS.height).data;
}

export interface BloomResult {
  error?: string;
  /** Luminance-weighted centroid of the bloom halo, normalized. */
  cx?: number;
  cy?: number;
  /** Total positive luminance mass (sanity: bloom must be nonzero). */
  mass?: number;
}

async function run(): Promise<BloomResult> {
  if (!navigator.gpu) return { error: "WebGPU unavailable" };
  const r = await GpuRenderer.create(() => {});
  const withBloom = await pixels(r, 1);
  const without = await pixels(r, 0);
  let sum = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = 0; y < DIMS.height; y++) {
    for (let x = 0; x < DIMS.width; x++) {
      const i = (y * DIMS.width + x) * 4;
      const d =
        0.3 * (withBloom[i] - without[i]) +
        0.59 * (withBloom[i + 1] - without[i + 1]) +
        0.11 * (withBloom[i + 2] - without[i + 2]);
      if (d <= 0) continue;
      sum += d;
      sumX += d * x;
      sumY += d * y;
    }
  }
  if (sum <= 0) return { error: "no bloom mass" };
  return { cx: sumX / sum / DIMS.width, cy: sumY / sum / DIMS.height, mass: sum };
}

declare global {
  interface Window {
    __bloomRun: () => Promise<BloomResult>;
  }
}

window.__bloomRun = run;
