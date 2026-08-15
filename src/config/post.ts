import type { PostConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const post: PostConfig = {
  background: "#0a0a10",
  bloomIntensity: 0.5,
  bloomRadius: 8,
  bloomThreshold: 0.58,
  toneContrast: 1.25,
  tonePivot: 0.5,
};

acceptSlice(import.meta.hot, "post", (mod) => mod.post as PostConfig);
