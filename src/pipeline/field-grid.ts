/**
 * Clonable snapshot of the Flow Field: the field Stage's output is a closure,
 * which cannot cross the worker boundary — sample it into a fixed 16:9 grid of
 * angles the main thread can draw arrow panes from.
 */
export const FIELD_GRID_COLS = 48;

export interface FieldGrid {
  cols: number;
  rows: number;
  /** Row-major angle (radians) at each cell center, normalized [0,1]² coords. */
  angles: Float32Array;
}

export function sampleFieldGrid(field: (x: number, y: number) => number): FieldGrid {
  const cols = FIELD_GRID_COLS;
  const rows = Math.round((cols * 9) / 16);
  const angles = new Float32Array(cols * rows);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      angles[gy * cols + gx] = field((gx + 0.5) / cols, (gy + 0.5) / rows);
    }
  }
  return { cols, rows, angles };
}
