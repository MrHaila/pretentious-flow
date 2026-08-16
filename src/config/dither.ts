import type { DitherConfig } from "../pipeline/schemas";
import { acceptSlice } from "./hmr";

export const dither: DitherConfig = { algorithm: "none", grid: 0.5, levels: 6 };

acceptSlice(import.meta.hot, "dither", (mod) => mod.dither as DitherConfig);
