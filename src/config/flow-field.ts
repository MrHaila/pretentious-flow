import type { FlowFieldConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const flowField: FlowFieldConfig = {
  noise: "value",
  scale: 3,
  bend: 1,
  octaves: 2,
  persistence: 0.65,
  angleOffsetDeg: 0,
};

acceptSlice(import.meta.hot, "flowField", (mod) => mod.flowField as FlowFieldConfig);
