/** hsl(h s% l%) → 0–1 rgb. */
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

export function parseColor(color: string | undefined): [number, number, number] {
  const m = color?.match(/^hsl\(([-\d.]+)\s+([-\d.]+)%\s+([-\d.]+)%\)$/);
  if (!m) return [1, 1, 1];
  return hslToRgb(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
}

/** Paper saturation is fixed; hue + lightness are the knobs. */
export const PAPER_SATURATION = 30;

/** Paper color the composite lays ink over — GPU and editor panes share this. */
export function paperColor(hue: number, lightness: number): [number, number, number] {
  return hslToRgb(hue, PAPER_SATURATION, lightness);
}
