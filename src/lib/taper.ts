/**
 * Linear width taper over a polyline: maxWidth at the seed vertex, 0 at the
 * longer end, normalized by the longer half — matching the validated prototype
 * (`t = |i − seedIdx| / max(seedIdx, n − 1 − seedIdx)`).
 */
export function taperWidths(n: number, seedIdx: number, maxWidth: number): number[] {
  const denom = Math.max(seedIdx, n - 1 - seedIdx, 1);
  return Array.from({ length: n }, (_, i) => maxWidth * (1 - Math.abs(i - seedIdx) / denom));
}
