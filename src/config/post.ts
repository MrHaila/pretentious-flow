import type { PostConfig } from "../pipeline/schemas";
import { emitConfigSliceChanged } from "./hmr";

export const post: PostConfig = {
  background: "#0a0a10",
  bloomIntensity: 0.5,
  bloomRadius: 8,
  bloomThreshold: 0.58,
  toneContrast: 1.25,
  tonePivot: 0.5,
};

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    if (mod?.post) emitConfigSliceChanged({ slice: "post", value: mod.post });
  });
}
