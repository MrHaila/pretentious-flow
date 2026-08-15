import { fbm, makePerlin, makeValueNoise } from "../../lib/noise";
import type { Rng } from "../../lib/rng";
import type { FlowFieldConfig } from "../schemas";

/** Flow Field Stage: seeded noise → sampler `(x, y) → angle` in radians. */
export function flowFieldStage(cfg: FlowFieldConfig, rng: Rng): (x: number, y: number) => number {
  const base = cfg.noise === "perlin" ? makePerlin(rng) : makeValueNoise(rng);
  const offset = (cfg.angleOffsetDeg * Math.PI) / 180;
  return (x, y) => fbm(base, x, y, cfg) * cfg.bend * Math.PI + offset;
}
