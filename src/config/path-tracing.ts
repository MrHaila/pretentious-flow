import type { PathTracingConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const pathTracing: PathTracingConfig = {
  maxWidth: 12,
};

acceptSlice(import.meta.hot, "pathTracing", (mod) => mod.pathTracing as PathTracingConfig);
