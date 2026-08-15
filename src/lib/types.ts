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
}
