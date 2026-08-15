import type { SeedPointsConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const seedPoints: SeedPointsConfig = {
  count: 400,
};

acceptSlice(import.meta.hot, "seedPoints", (mod) => mod.seedPoints as SeedPointsConfig);
