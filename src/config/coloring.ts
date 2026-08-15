import type { ColoringConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const coloring: ColoringConfig = {
  hueBase: 210,
  hueRange: 120,
  mapScale: 2,
  saturation: 70,
  lightness: 60,
};

acceptSlice(import.meta.hot, "coloring", (mod) => mod.coloring as ColoringConfig);
