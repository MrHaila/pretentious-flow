import type { RasterizeConfig } from "../pipeline/schemas";
import { emitConfigSliceChanged } from "./hmr";

export const rasterize: RasterizeConfig = {
  opacity: 0.7,
};

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    if (mod?.rasterize) emitConfigSliceChanged({ slice: "rasterize", value: mod.rasterize });
  });
}
