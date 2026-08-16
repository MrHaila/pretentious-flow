// Dither correctness harness: renders ONE thick interior-opaque stroke at a
// known normalized position through the real GpuRenderer pass chain — bayer
// (quantization ladder + paper purity), a second grid size (slot recreate,
// uneven cells), blue noise (fsBlue ladder + threshold-pattern difference
// vs bayer), and "none" (exact pass-through of the Post output). Both
// algorithms must also land the interior on the stroke's adjacent ladder
// pair {85, 170} — full-range threshold spread, not flat posterize.
// Exposed as window.__ditherRun() for e2e/dither.spec.ts.

import type { Line } from "../../src/lib/types";
import { paperColor } from "../../src/lib/color";
import { GpuRenderer, type RenderRequest } from "../../src/pipeline/gpu/renderer";
import type { DitherConfig, Dims } from "../../src/pipeline/schemas";

const DIMS: Dims = { width: 512, height: 288 };
/** Horizontal stroke, normalized: ~40px thick at harness res, many 4px cells. */
const STROKE = { x0: 0.3, x1: 0.7, y: 0.5 };
/** hsl(0 0% 51%) → 0.51 → byte 130 after the rgba8unorm round trip. */
const STROKE_BYTE = 130;
/** grid 0.25 → Gw=128, Gh=72 → 4px cells. */
const BAYER: DitherConfig = { algorithm: "bayer", grid: 0.25, levels: 4 };
/** levels = 4 → every channel quantizes onto 255·k/3. */
const LEVEL_BYTES = new Set([0, 85, 170, 255]);
/** Interior probe: deep enough inside the stroke that every averaged cell is fully covered. */
const INTERIOR = { x0: 180, x1: 330, y0: 132, y1: 156 };
/** Stroke region (bbox + margin for the cap/AA fringe and edge cells). */
const REGION = { x0: 128, x1: 384, y0: 118, y1: 170 };
const PAPER = paperColor(240, 8).map((c) => Math.round(c * 255));

function req(dither: DitherConfig): RenderRequest {
  const line: Line = {
    pts: [
      { x: STROKE.x0, y: STROKE.y },
      { x: STROKE.x1, y: STROKE.y },
    ],
    widths: [400, 400], // px @5K → 40px at 512 wide
    seedIdx: 0,
    index: 0,
    start: { x: STROKE.x0, y: STROKE.y },
    color: "hsl(0 0% 51%)",
  };
  return {
    lines: [line],
    bg: { hue: 240, lightness: 8 },
    post: {
      bloomIntensity: 0, // no halo: paper and pass-through checks stay byte-exact
      bloomRadius: 8,
      bloomThreshold: 0.58,
      toneContrast: 1, // identity tone
      tonePivot: 0.5,
    },
    dither,
    target: DIMS,
  };
}

async function pixels(r: GpuRenderer, dither: DitherConfig) {
  const {
    image,
    dither: pane,
    done,
  } = r.renderToCanvases(req(dither), ["post", "dither", "image"]);
  const gpuMs = await done;
  const bmp = image.transferToImageBitmap();
  const c = new OffscreenCanvas(DIMS.width, DIMS.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return {
    data: ctx.getImageData(0, 0, DIMS.width, DIMS.height).data,
    pane: pane !== null,
    ok: gpuMs >= 0,
  };
}

/**
 * Distinct interior per-channel bytes, sorted. The stroke color 130/255 with
 * levels = 4 (k = 3) gives 130/255·3 = 1.53 — ordered dithering must use
 * exactly the adjacent ladder pair {1, 2} → bytes {85, 170}: nothing darker
 * (black blotches), nothing brighter (stray white), and both levels present
 * (a single flat level means the threshold pattern collapsed — no dithering).
 */
function interiorLevels(data: Uint8ClampedArray): number[] {
  const seen = new Set<number>();
  for (let y = INTERIOR.y0; y <= INTERIOR.y1; y++) {
    for (let x = INTERIOR.x0; x <= INTERIOR.x1; x++) {
      const i = (y * DIMS.width + x) * 4;
      for (let c = 0; c < 3; c++) seen.add(data[i + c]);
    }
  }
  return [...seen].sort((a, b) => a - b);
}

/** Interior bytes off the levels ladder + off-region paper mismatches. */
function check(data: Uint8ClampedArray): { bad: number; offenders: Set<number> } {
  const offenders = new Set<number>();
  let bad = 0;
  for (let y = INTERIOR.y0; y <= INTERIOR.y1; y++) {
    for (let x = INTERIOR.x0; x <= INTERIOR.x1; x++) {
      const i = (y * DIMS.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = data[i + c];
        if (!LEVEL_BYTES.has(v)) {
          bad++;
          offenders.add(v);
        }
      }
    }
  }
  for (let y = 0; y < DIMS.height; y++) {
    for (let x = 0; x < DIMS.width; x++) {
      if (x >= REGION.x0 && x <= REGION.x1 && y >= REGION.y0 && y <= REGION.y1) continue;
      const i = (y * DIMS.width + x) * 4;
      if (data[i] !== PAPER[0] || data[i + 1] !== PAPER[1] || data[i + 2] !== PAPER[2]) bad++;
    }
  }
  return { bad, offenders };
}

export interface DitherResult {
  error?: string;
  /** Interior stroke pixels (bayer) with rgb bytes off the levels ladder, plus off-region paper mismatches. */
  bayerBad?: number;
  /** Same combined check after a grid change (slot recreate, uneven 512/205 cells). */
  gridChangeBad?: number;
  /** Same combined check for blue noise (fsBlue shares quantize/boxAvg). */
  blueBad?: number;
  /** First off-ladder byte values found (diagnostics). */
  offenders?: number[];
  /** Interior stroke pixels ("none") not byte-equal to the stroke color. */
  passThroughBad?: number;
  /** Interior stroke pixels where bayer and blueNoise outputs differ. */
  algoDiff?: number;
  /** Distinct interior per-channel bytes (bayer) — must be the adjacent ladder pair [85, 170]. */
  bayerLevels?: number[];
  /** Distinct interior per-channel bytes (blueNoise) — must be the adjacent ladder pair [85, 170]. */
  blueLevels?: number[];
  /** Dither pane present while an algorithm is on. */
  paneOn?: boolean;
  /** Dither pane null while off. */
  paneOff?: boolean;
}

async function run(): Promise<DitherResult> {
  if (!navigator.gpu) return { error: "WebGPU unavailable" };
  const r = await GpuRenderer.create(() => {});
  const bayer = await pixels(r, BAYER);
  const moved = await pixels(r, { ...BAYER, grid: 0.4 }); // Gw=205, Gh=115 — recreate
  const blue = await pixels(r, { ...BAYER, algorithm: "blueNoise" });
  const off = await pixels(r, { ...BAYER, algorithm: "none" });

  const first = check(bayer.data);
  const second = check(moved.data);
  const third = check(blue.data);
  const offenders = new Set([...first.offenders, ...second.offenders, ...third.offenders]);

  let algoDiff = 0;
  for (let y = INTERIOR.y0; y <= INTERIOR.y1; y++) {
    for (let x = INTERIOR.x0; x <= INTERIOR.x1; x++) {
      const i = (y * DIMS.width + x) * 4;
      if (
        bayer.data[i] !== blue.data[i] ||
        bayer.data[i + 1] !== blue.data[i + 1] ||
        bayer.data[i + 2] !== blue.data[i + 2]
      ) {
        algoDiff++;
      }
    }
  }

  let passThroughBad = 0;
  for (let y = INTERIOR.y0; y <= INTERIOR.y1; y++) {
    for (let x = INTERIOR.x0; x <= INTERIOR.x1; x++) {
      const i = (y * DIMS.width + x) * 4;
      if (
        off.data[i] !== STROKE_BYTE ||
        off.data[i + 1] !== STROKE_BYTE ||
        off.data[i + 2] !== STROKE_BYTE
      ) {
        passThroughBad++;
      }
    }
  }

  return {
    bayerBad: first.bad,
    gridChangeBad: second.bad,
    blueBad: third.bad,
    offenders: [...offenders].slice(0, 8),
    passThroughBad,
    algoDiff,
    bayerLevels: interiorLevels(bayer.data),
    blueLevels: interiorLevels(blue.data),
    paneOn: bayer.pane && moved.pane && blue.pane && bayer.ok && moved.ok && blue.ok,
    paneOff: !off.pane,
  };
}

declare global {
  interface Window {
    __ditherRun: () => Promise<DitherResult>;
  }
}

window.__ditherRun = run;
