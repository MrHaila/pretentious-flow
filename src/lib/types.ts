export interface Pt {
  x: number;
  y: number;
}

export interface Line {
  pts: Pt[];
  widths: number[];
  seedIdx: number;
  index: number;
  start: Pt;
  color?: string;
  /** Per-vertex lightness boost [0,1] from the Coloring Stage; absent = none. */
  glow?: number[];
}
