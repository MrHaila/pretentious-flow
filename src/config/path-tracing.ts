import type { PathTracingConfig } from "../pipeline/schemas";
import { emitConfigSliceChanged } from "./hmr";

export const pathTracing: PathTracingConfig = {
  maxWidth: 12,
};

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    if (mod?.pathTracing) emitConfigSliceChanged({ slice: "pathTracing", value: mod.pathTracing });
  });
}
