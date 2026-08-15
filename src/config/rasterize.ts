import type { RasterizeConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const rasterize: RasterizeConfig = {
  opacity: 0.7,
};

acceptSlice(import.meta.hot, "rasterize", (mod) => mod.rasterize as RasterizeConfig);
