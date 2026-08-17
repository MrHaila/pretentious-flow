import { emitConfigSliceChanged } from "./hmr";

/** The image Seed. Sub-seeds (flow/color/post) derive from it. */
export const seed = "mannerist-mist";

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    const value = (mod as Record<string, unknown> | undefined)?.seed;
    if (typeof value === "string") emitConfigSliceChanged({ slice: "seed", value });
  });
}
