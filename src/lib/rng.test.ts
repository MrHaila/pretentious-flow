import { describe, expect, it } from "vitest";
import { hashString, mulberry32, deriveRng, subSeed } from "./rng";

describe("hashString", () => {
  it("is deterministic", () => {
    expect(hashString("pretentious")).toBe(hashString("pretentious"));
  });

  it("returns a uint32", () => {
    for (const s of ["", "a", "pretentious", "seed:flow:field"]) {
      const h = hashString(s);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(0xffffffff);
      expect(Number.isInteger(h)).toBe(true);
    }
  });

  it("differs across strings", () => {
    expect(hashString("a")).not.toBe(hashString("b"));
  });
});

describe("mulberry32", () => {
  it("is deterministic for the same seed", () => {
    const a = mulberry32(123).collect(5);
    const b = mulberry32(123).collect(5);
    expect(a).toEqual(b);
  });

  it("yields values in [0,1)", () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("differs across seeds", () => {
    const a = mulberry32(1).collect(5);
    const b = mulberry32(2).collect(5);
    expect(a).not.toEqual(b);
  });
});

describe("deriveRng", () => {
  it("is deterministic from (subSeed, stageName)", () => {
    const a = deriveRng("img:flow", "field").collect(5);
    const b = deriveRng("img:flow", "field").collect(5);
    expect(a).toEqual(b);
  });

  it("gives distinct streams per stage name", () => {
    const field = deriveRng("img:flow", "field").collect(8);
    const seeds = deriveRng("img:flow", "seeds").collect(8);
    const mask = deriveRng("img:flow", "mask").collect(8);
    expect(field).not.toEqual(seeds);
    expect(field).not.toEqual(mask);
    expect(seeds).not.toEqual(mask);
  });

  it("is order-insensitive: consuming one stream never affects another", () => {
    const first = deriveRng("img:flow", "mask").collect(10);
    deriveRng("img:flow", "field").collect(50); // burn another stream
    const second = deriveRng("img:flow", "mask").collect(10);
    expect(first).toEqual(second);
  });
});

describe("subSeed", () => {
  it("derives per-category sub-seeds from the image seed", () => {
    expect(subSeed("img", "flow")).toBe("img:flow");
    expect(subSeed("img", "color")).toBe("img:color");
    expect(subSeed("img", "post")).toBe("img:post");
  });

  it("feeds deriveRng deterministically", () => {
    const a = deriveRng(subSeed("img", "color"), "color").collect(3);
    const b = deriveRng(subSeed("img", "color"), "color").collect(3);
    expect(a).toEqual(b);
  });
});
