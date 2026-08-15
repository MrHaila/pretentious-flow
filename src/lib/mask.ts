export type MaskShape = "oval" | "circle";
export type MaskFalloff = "smoothstep" | "linear" | "gaussian";

export interface MaskShapeConfig {
  shape: MaskShape;
  size: number;
  aspect: number;
  falloff: MaskFalloff;
  softness: number;
}

/**
 * Mask factor f ∈ [0,1]: 1 inside the centered oval, feathered to 0 outside.
 * Circle = equal pixel radii on a 16:9 canvas, matching the prototype.
 */
export function maskFactor(cfg: MaskShapeConfig, x: number, y: number): number {
  const ax = cfg.shape === "oval" ? cfg.aspect : 16 / 9;
  const dx = (x - 0.5) * ax;
  const dy = y - 0.5;
  const d = Math.sqrt(dx * dx + dy * dy) / cfg.size;
  const t = (d - (1 - cfg.softness)) / cfg.softness;
  if (cfg.falloff === "linear") {
    return 1 - Math.min(Math.max(t, 0), 1);
  }
  if (cfg.falloff === "gaussian") {
    return Math.exp(-Math.pow(Math.max(t, 0), 2) * 3);
  }
  const u = Math.min(Math.max(t, 0), 1);
  return 1 - u * u * (3 - 2 * u);
}
