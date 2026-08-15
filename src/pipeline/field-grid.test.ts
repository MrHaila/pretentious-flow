import { describe, expect, it } from "vitest";
import { FIELD_GRID_COLS, sampleFieldGrid } from "./field-grid";

describe("sampleFieldGrid", () => {
  it("samples the field at cell centers on a 16:9 grid", () => {
    // field encoding angle = x + y — deterministic, easy to assert positionally
    const grid = sampleFieldGrid((x, y) => x + y);
    expect(grid.cols).toBe(FIELD_GRID_COLS);
    expect(grid.rows).toBe(Math.round((FIELD_GRID_COLS * 9) / 16));
    expect(grid.angles.length).toBe(grid.cols * grid.rows);
    // first cell center: (0.5/cols, 0.5/rows); Float32 storage → 5 decimals
    expect(grid.angles[0]).toBeCloseTo(0.5 / grid.cols + 0.5 / grid.rows, 5);
    // last cell center
    const last = grid.angles[grid.angles.length - 1];
    expect(last).toBeCloseTo((grid.cols - 0.5) / grid.cols + (grid.rows - 0.5) / grid.rows, 5);
  });

  it("is row-major: index = y * cols + x", () => {
    const grid = sampleFieldGrid((x) => x);
    const y2x3 = grid.angles[2 * grid.cols + 3];
    expect(y2x3).toBeCloseTo(3.5 / grid.cols, 5);
  });

  it("is deterministic for the same field", () => {
    const field = (x: number, y: number) => x * y;
    expect(sampleFieldGrid(field)).toEqual(sampleFieldGrid(field));
  });
});
