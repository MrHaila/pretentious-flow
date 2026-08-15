import { makeValueNoise } from "../../lib/noise";
import type { Rng } from "../../lib/rng";
import type { Line } from "../../lib/types";
import type { ColoringConfig } from "../schemas";

/**
 * Per-vertex lightness boost [0,1] for one Line, from two terms:
 * - width: vertex width relative to the line's own max width (0 at hairline
 *   tips, 1 at the fat middle)
 * - turn: absolute heading change between the prev and next segment at each
 *   interior vertex (normalized by π, then amplified by the sharpness gain —
 *   flow lines bend shallowly, so gain ≥ 1 is what makes the effect visible)
 * Both scale with their knob/100 and sum, so each knob alone reaches full
 * boost. Undefined when both knobs are 0 (render treats absent = flat).
 */
function computeGlow(
  line: Line,
  widthBoost: number,
  turnBoost: number,
  turnSharpness: number,
): number[] | undefined {
  const n = line.pts.length;
  const w = widthBoost / 100;
  const t = turnBoost / 100;
  if (w <= 0 && t <= 0) return undefined;
  let maxW = 0;
  for (const width of line.widths) if (width > maxW) maxW = width;
  const glow = Array.from<number, number>({ length: n }, () => 0);
  for (let i = 0; i < n; i++) {
    let g = w * (maxW > 0 ? line.widths[i] / maxW : 0);
    if (t > 0 && i > 0 && i < n - 1) {
      const a1 = Math.atan2(line.pts[i].y - line.pts[i - 1].y, line.pts[i].x - line.pts[i - 1].x);
      const a2 = Math.atan2(line.pts[i + 1].y - line.pts[i].y, line.pts[i + 1].x - line.pts[i].x);
      let d = Math.abs(a2 - a1);
      if (d > Math.PI) d = 2 * Math.PI - d;
      g += t * Math.min(1, (d / Math.PI) * turnSharpness);
    }
    glow[i] = Math.min(1, g);
  }
  return glow;
}

/**
 * Coloring Stage: each Line gains one uniform color sampled from a 2D hue map
 * (its own value-noise field, `color` sub-seed) at the line's start position,
 * plus an optional per-vertex glow (width/turn lightness boost).
 */
export function coloringStage(lines: Line[], cfg: ColoringConfig, rng: Rng): Line[] {
  const noise = makeValueNoise(rng);
  const hueAt = (x: number, y: number): number => {
    const v = (noise(x * cfg.mapScale, y * cfg.mapScale) + 1) / 2;
    return (cfg.hueBase + v * cfg.hueRange) % 360;
  };
  return lines.map((line) => {
    const hue = hueAt(line.start.x, line.start.y);
    return {
      ...line,
      color: `hsl(${hue} ${cfg.saturation}% ${cfg.lightness}%)`,
      glow: computeGlow(line, cfg.widthBoost, cfg.turnBoost, cfg.turnSharpness),
    };
  });
}
