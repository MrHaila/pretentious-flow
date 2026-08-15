import type { FlowFieldConfig } from "../pipeline/schemas";
import { emitConfigSliceChanged } from "./hmr";

export const flowField: FlowFieldConfig = {
  noise: "value",
  scale: 3,
  bend: 1,
  octaves: 2,
  persistence: 0.65,
  angleOffsetDeg: 0,
};

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    if (mod?.flowField) emitConfigSliceChanged({ slice: "flowField", value: mod.flowField });
  });
}
