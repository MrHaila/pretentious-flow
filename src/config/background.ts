import type { BackgroundConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const background: BackgroundConfig = {
  hue: 230,
  lightness: 5.5,
};

acceptSlice(import.meta.hot, "background", (mod) => mod.background as BackgroundConfig);
