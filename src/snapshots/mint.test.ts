import { describe, expect, it } from "vitest";
import { mintName } from "./mint";

/** Deterministic roll source: replays the queue, then sticks on the last item. */
function rolls(...values: string[]): () => string {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

describe("mintName", () => {
  it("mints dictionary-shaped two-word names", () => {
    for (let i = 0; i < 25; i++) {
      expect(mintName({ isTaken: () => false })).toMatch(/^[a-z]+-[a-z]+$/);
    }
  });

  it("re-rolls past taken names — stored and reserved are both just taken", () => {
    const taken = new Set(["stored-name", "reserved-name"]);
    const name = mintName({
      isTaken: (candidate) => taken.has(candidate),
      roll: rolls("stored-name", "reserved-name", "free-name"),
    });
    expect(name).toBe("free-name");
  });

  it("never returns a reserved name even when every roll collides", () => {
    const name = mintName({
      isTaken: (candidate) => candidate === "reserved-name",
      roll: rolls("reserved-name"),
    });
    expect(name).not.toBe("reserved-name");
    expect(name).toBe("reserved-name-2");
  });

  it("suffixes past collisions that already carry a suffix", () => {
    const taken = new Set(["base", "base-2"]);
    const name = mintName({
      isTaken: (candidate) => taken.has(candidate),
      roll: rolls("base"),
    });
    expect(name).toBe("base-3");
  });

  it("returns the first free roll untouched", () => {
    const name = mintName({ isTaken: () => false, roll: rolls("free-name") });
    expect(name).toBe("free-name");
  });
});
