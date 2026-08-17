import { describe, expect, it } from "vitest";
import { defaultConfig } from "../state/store";
import {
  geometryPanes,
  stageRegistry,
  stageSlices,
  slicesByCategory,
  type RandomizeCategory,
} from "./registry";

describe("stage registry", () => {
  it("declares exactly the Config's stage slices — every one, each exactly once", () => {
    // defaultConfig() is built from the per-slice config modules — an
    // independent source of which slices exist (type-level exactly-once is
    // enforced in registry.ts: _EveryStageSliceDeclared/_NoStageSliceDeclaredTwice)
    const configSlices = Object.keys(defaultConfig()).filter(
      (k) => k !== "seed" && k !== "subSeeds",
    );
    expect(stageSlices.slice().sort()).toEqual(configSlices.sort());
    expect(new Set(stageSlices).size).toBe(stageSlices.length);
  });

  it("has a title and pane binding for every Stage", () => {
    for (const stage of stageRegistry) {
      expect(stage.title.length).toBeGreaterThan(0);
      expect(stage.pane.length).toBeGreaterThan(0);
    }
  });

  it("maps every sub-seed category to at least one Stage, partitioning the registry", () => {
    const by = slicesByCategory();
    const categories = Object.keys(defaultConfig().subSeeds) as RandomizeCategory[];
    for (const category of categories) {
      expect(by[category].length, `${category} maps to no Stage`).toBeGreaterThan(0);
    }
    // categories partition the registry exactly — no slice in two categories
    const grouped = categories.flatMap((category) => by[category]);
    expect(grouped.sort()).toEqual([...stageSlices].sort());
  });

  it("declares where every Stage runs, geometry Stages leading the Pipeline", () => {
    // geometry Stages run first (runGeometry), pixel Stages after them as GPU
    // passes — the payload/Intermediates derivations assume this shape
    const kinds = stageRegistry.map((stage) => stage.kind);
    expect(new Set(kinds)).toEqual(new Set(["geometry", "pixel"]));
    expect(kinds.lastIndexOf("geometry")).toBeLessThan(kinds.indexOf("pixel"));
  });

  it("derives the geometry panes — the payload/Intermediates key set — in Pipeline order", () => {
    expect(geometryPanes).toEqual(
      stageRegistry.filter((stage) => stage.kind === "geometry").map((stage) => stage.pane),
    );
  });
});
