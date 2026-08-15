import type { ColoringConfig } from "../pipeline/schemas";
import { emitConfigSliceChanged } from "./hmr";

export const coloring: ColoringConfig = {
  hueBase: 210,
  hueRange: 120,
  mapScale: 2,
  saturation: 70,
  lightness: 60,
};

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    console.log("[hmr] accept fired, mod:", !!mod, mod && Object.keys(mod));
    if (mod?.coloring) emitConfigSliceChanged({ slice: "coloring", value: mod.coloring });
  });
}
