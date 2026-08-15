import { makeValueNoise } from "../../lib/noise";
import type { Rng } from "../../lib/rng";
import type { Line } from "../../lib/types";
import type { ColoringConfig } from "../schemas";

/**
 * Coloring Stage: each Line gains one uniform color sampled from a 2D hue map
 * (its own value-noise field, `color` sub-seed) at the line's start position.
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
    };
  });
}
