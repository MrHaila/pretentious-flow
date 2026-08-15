import type { SeedPointsConfig } from "../pipeline/schemas";
import { emitConfigSliceChanged } from "./hmr";

export const seedPoints: SeedPointsConfig = {
  count: 400,
};

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    if (mod?.seedPoints) emitConfigSliceChanged({ slice: "seedPoints", value: mod.seedPoints });
  });
}
