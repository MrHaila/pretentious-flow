import type { MaskConfig } from "../pipeline/schemas";
import { emitConfigSliceChanged } from "./hmr";

export const mask: MaskConfig = {
  shape: "oval",
  size: 0.45,
  aspect: 1.15,
  falloff: "smoothstep",
  softness: 0.5,
  endVariance: 0.35,
  originCull: 0.97,
};

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    if (mod?.mask) emitConfigSliceChanged({ slice: "mask", value: mod.mask });
  });
}
