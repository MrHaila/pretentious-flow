import { describe, expect, it } from "vitest";
import { defaultSnapshots, mergeSnapshotNames } from "./defaults";

describe("bundled defaults", () => {
  it("bundles all curated snapshots, named by their file, sorted", () => {
    expect(defaultSnapshots.map((s) => s.name)).toEqual([
      "auroral-impromptu",
      "first-light",
      "gleaming-mist",
      "glimmering-ouroboros",
      "scintillating-estuary",
      "supreme-enjambment",
      "tortuous-leitmotif",
    ]);
  });

  it("each bundled snapshot carries a config whose seed is its name", () => {
    for (const snapshot of defaultSnapshots) {
      expect(snapshot.config.seed).toBe(snapshot.name);
    }
  });
});

describe("mergeSnapshotNames", () => {
  it("empty backend list yields the defaults", () => {
    expect(mergeSnapshotNames(["a", "b"], [])).toEqual(["a", "b"]);
  });

  it("dedupes by name — backend items win ties, defaults lose", () => {
    expect(mergeSnapshotNames(["a", "b"], ["b", "c"])).toEqual(["a", "b", "c"]);
  });

  it("disjoint names concatenate: defaults first, then backend extras", () => {
    expect(mergeSnapshotNames(["a"], ["x", "y"])).toEqual(["a", "x", "y"]);
  });
});
