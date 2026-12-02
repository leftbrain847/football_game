/**
 * Colour helpers for palettes: hex <-> rgb, mixing, and a contrast ratio. Plain arithmetic only (no Math.pow), so
 * the same seed gives the same palette in every JavaScript engine.
 */
export type Rgb = [number, number, number];

export const hexToRgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const rgbToHex = ([r, g, b]: Rgb): string =>
  `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;

/** a mixed toward b by t (0 = a, 1 = b). */
export const mix = (a: string, b: string, t: number): string => {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};

/** Relative luminance 0..1, with a gamma of 2 standing in for sRGB's curve (close enough to rank colours). */
export const luminance = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex).map((c) => (c / 255) * (c / 255)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast ratio 1..21 between two colours (WCAG's formula on the luminance above). */
export const contrast = (a: string, b: string): number => {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** Hue 0..360 (NaN for greys), for telling two team colours apart. */
export const hue = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex).map((c) => c / 255) as Rgb;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 0.08) return NaN;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
export const hueGap = (a: string, b: string): number => {
  const x = hue(a), y = hue(b);
  if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) && Number.isNaN(y) ? 0 : 180;
  const d = Math.abs(x - y) % 360;
  return d > 180 ? 360 - d : d;
};
