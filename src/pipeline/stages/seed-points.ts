import type { Pt } from "../../lib/types";
import type { Rng } from "../../lib/rng";
import type { SeedPointsConfig } from "../schemas";

/** Seed Points Stage: uniform random points in [0,1]². */
export function seedPointsStage(cfg: SeedPointsConfig, rng: Rng): Pt[] {
  return Array.from({ length: cfg.count }, () => ({ x: rng(), y: rng() }));
}
