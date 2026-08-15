import { describe, expect, it } from "vitest";
import { taperWidths } from "./taper";

describe("taperWidths", () => {
  it("peaks at maxWidth at the seed vertex", () => {
    const w = taperWidths(21, 10, 12);
    expect(w[10]).toBe(12);
  });

  it("tapers linearly to 0 at both ends", () => {
    const w = taperWidths(21, 10, 12);
    expect(w[0]).toBeCloseTo(0, 10);
    expect(w[20]).toBeCloseTo(0, 10);
  });

  it("is symmetric when the seed is centered", () => {
    const w = taperWidths(21, 10, 12);
    for (let i = 0; i <= 10; i++) {
      expect(w[10 - i]).toBeCloseTo(w[10 + i], 10);
    }
  });

  it("reaches 0 at the longer end; shorter end stays above 0 (prototype normalization)", () => {
    const w = taperWidths(10, 2, 8);
    expect(w).toHaveLength(10);
    expect(w[2]).toBe(8);
    // both halves normalized by the LONGER half (7 steps), per the validated prototype
    expect(w[9]).toBeCloseTo(0, 10);
    expect(w[0]).toBeCloseTo(8 * (1 - 2 / 7), 10);
    expect(w[1]).toBeCloseTo(8 * (1 - 1 / 7), 10);
    expect(w[3]).toBeCloseTo(8 * (1 - 1 / 7), 10);
  });

  it("handles a seed at an endpoint", () => {
    const w = taperWidths(5, 0, 10);
    expect(w[0]).toBe(10);
    expect(w[4]).toBeCloseTo(0, 10);
  });
});
