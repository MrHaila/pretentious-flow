import type { PostConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const post: PostConfig = {
  lineOpacity: 0.7,
  bloomIntensity: 0.5,
  bloomRadius: 8,
  bloomThreshold: 0.58,
  toneContrast: 1.25,
  tonePivot: 0.5,
};

acceptSlice(import.meta.hot, "post", (mod) => mod.post as PostConfig);
