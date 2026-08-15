/**
 * Linear width taper over a polyline: maxWidth at the seed vertex,
 * 0 at both ends, each half normalized to its own length.
 */
export function taperWidths(n: number, seedIdx: number, maxWidth: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const dist = Math.abs(i - seedIdx);
    const halfLen = i < seedIdx ? seedIdx : n - 1 - seedIdx;
    return maxWidth * (1 - dist / Math.max(halfLen, 1));
  });
}
