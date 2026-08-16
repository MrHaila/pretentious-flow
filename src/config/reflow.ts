import { DEFAULT_ATTRACTOR, type ReflowConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const reflow: ReflowConfig = {
  attractors: [{ ...DEFAULT_ATTRACTOR }],
};

acceptSlice(import.meta.hot, "reflow", (mod) => mod.reflow as ReflowConfig);
