import { describe, expect, it } from "vitest";
import { maskFactor, type MaskShapeConfig } from "./mask";

const oval: MaskShapeConfig = {
  shape: "oval",
  size: 0.45,
  aspect: 1.15,
  falloff: "smoothstep",
  softness: 0.5,
};

describe("maskFactor", () => {
  it("is 1 at the image center", () => {
    expect(maskFactor(oval, 0.5, 0.5)).toBeCloseTo(1, 5);
  });

  it("decays toward 0 far outside the shape", () => {
    expect(maskFactor(oval, 0, 0)).toBeCloseTo(0, 5);
    expect(maskFactor(oval, 1, 1)).toBeCloseTo(0, 5);
    expect(maskFactor(oval, 0.5, 0)).toBeCloseTo(0, 5);
  });

  it("stays within [0,1] everywhere", () => {
    for (let x = 0; x <= 1.0001; x += 0.02) {
      for (let y = 0; y <= 1.0001; y += 0.02) {
        const f = maskFactor(oval, x, y);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThanOrEqual(1);
      }
    }
  });

  it("is monotonic along a ray from center", () => {
    let prev = 1;
    for (let d = 0; d <= 0.5; d += 0.01) {
      const f = maskFactor(oval, 0.5 + d, 0.5);
      expect(f).toBeLessThanOrEqual(prev + 1e-9);
      prev = f;
    }
  });

  it("respects aspect: oval decays faster along x than y (normalized space)", () => {
    const fx = maskFactor(oval, 0.75, 0.5);
    const fy = maskFactor(oval, 0.5, 0.75);
    expect(fx).toBeLessThan(fy);
  });

  it("circle (16:9 pixel-isotropic) decays even faster along x than the oval", () => {
    const circle = { ...oval, shape: "circle" as const };
    const fxOval = maskFactor(oval, 0.75, 0.5);
    const fxCircle = maskFactor(circle, 0.75, 0.5);
    expect(fxCircle).toBeLessThan(fxOval);
  });

  it("supports linear and gaussian falloff curves", () => {
    // x chosen so the falloff parameter t = 0.25 along the x axis
    const x = 0.5 + (0.625 * oval.size) / oval.aspect;
    const linear = maskFactor({ ...oval, falloff: "linear" }, x, 0.5);
    const gauss = maskFactor({ ...oval, falloff: "gaussian" }, x, 0.5);
    const smooth = maskFactor({ ...oval, falloff: "smoothstep" }, x, 0.5);
    expect(linear).toBeCloseTo(0.75, 5);
    expect(smooth).toBeCloseTo(0.84375, 5);
    expect(gauss).toBeCloseTo(Math.exp(-0.1875), 5);
  });
});
