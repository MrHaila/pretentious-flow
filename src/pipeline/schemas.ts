import type { MaskShapeConfig } from "../lib/mask";

/** Config slice schemas — one per Stage. Plain, JSON-serializable. */

export interface FlowFieldConfig {
  noise: "value" | "perlin";
  scale: number; // 2–5
  bend: number; // 0.4–2
  octaves: number; // 1–4
  persistence: number; // 0.4–0.9
  angleOffsetDeg: number;
}

export interface SeedPointsConfig {
  count: number; // 50–800 seed points; effective line count after Mask culling
}

export interface PathTracingConfig {
  maxWidth: number; // px @5K, 8–20
}

export interface MaskConfig extends MaskShapeConfig {
  endVariance: number; // per-line termination threshold spread
  originCull: number; // drop lines whose origin mask factor falls below this
}

export interface ColoringConfig {
  hueBase: number; // degrees
  hueRange: number; // degrees
  mapScale: number;
  saturation: number; // %
  lightness: number; // %
  widthBoost: number; // % — glow strength from per-line relative width
  turnBoost: number; // % — glow strength from turn angle vs prev/next segment
  turnSharpness: number; // × — gain on turn angle; lets shallow bends reach full glow
}

export interface BackgroundConfig {
  hue: number; // degrees
  lightness: number; // % — kept low: dark backgrounds
}

export interface PostConfig {
  bloomIntensity: number;
  bloomRadius: number; // blur px @full res, 2–20
  bloomThreshold: number;
  toneContrast: number;
  tonePivot: number;
}

export interface DitherConfig {
  algorithm: "none" | "bayer" | "blueNoise"; // "none" = off; select-as-toggle
  grid: number; // fraction of raster width; 0.05–1.0, step 0.05, default 0.5
  levels: number; // quantization levels per channel; 2–16, step 1, default 6
}

/** The complete Config: everything that deterministically determines the Image. */
export interface Config {
  seed: string;
  subSeeds: {
    flow: string;
    color: string;
    post: string;
  };
  flowField: FlowFieldConfig;
  seedPoints: SeedPointsConfig;
  pathTracing: PathTracingConfig;
  mask: MaskConfig;
  coloring: ColoringConfig;
  post: PostConfig;
  dither: DitherConfig;
  background: BackgroundConfig;
}

export interface Dims {
  width: number;
  height: number;
}

/** Config slices owned by an editor Stage row (seed/sub-seeds excluded). */
export type StageSlice = Exclude<keyof Config, "seed" | "subSeeds">;

export const EXPORT_DIMS: Dims = { width: 5120, height: 2880 };
export const PREVIEW_DIMS: Dims = { width: 2560, height: 1440 };
export const THUMB_DIMS: Dims = { width: 640, height: 360 };
