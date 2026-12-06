/**
 * Team-color paint (J, 2026-12-06: "all teams should get a full paint job uni like that of just their primary color in
 * a shade bright beyond a minimum threshold vs the field"). On the field look's dark presets each side is painted solid
 * in its own team's primary color, lifted until it stands out against that look's turf, and kept apart from the other
 * side. Pure color math, all numbers in `DEFAULT_TEAM_PAINT`.
 *
 * - **Contrast against the turf** is the WCAG 2 contrast ratio of relative luminances ((L1 + 0.05) / (L2 + 0.05)).
 *   A color under `minContrast` is lifted in OKLCH: its lightness raised (hue held, chroma reduced only as far as
 *   the sRGB gamut needs) to the lowest lightness that reaches the ratio.
 * - **The two sides apart** is the Euclidean distance between the two lifted colors in OKLab (`minSeparation`). Too
 *   close: the away side takes its secondary color through the same lift; still too close, the first of `fallbacks`
 *   (lifted too) that is far enough from the home side.
 */

export interface TeamPaintConfig {
  /** The lowest WCAG contrast ratio a side's paint may have against the turf (4.5: WCAG AA for body text). */
  minContrast: number;
  /** The least OKLab distance between the two sides' paint (0.12: plainly different hues or shades at a glance). */
  minSeparation: number;
  /** Fixed colors for the away side when its primary and secondary are both too close to the home side's paint. */
  fallbacks: readonly string[];
  /** Steps of the lightness search (bisection), enough for 1/255 precision. */
  steps: number;
}

export const DEFAULT_TEAM_PAINT: TeamPaintConfig = {
  minContrast: 4.5,
  minSeparation: 0.12,
  fallbacks: ['#f2f2ee', '#ffd23c', '#5cc8ff', '#ff8a5c', '#7be08a'],
  steps: 24,
};

type Rgb = [number, number, number];
const HEX = /^#[0-9a-f]{6}$/i;

const toRgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
const toHex = (c: readonly number[]): string => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** WCAG relative luminance of a #rrggbb color. */
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map(lin) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two colors (1 to 21). */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** OKLab of a #rrggbb color. */
export function oklab(hex: string): Rgb {
  const [r, g, b] = toRgb(hex).map(lin) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Linear sRGB of an OKLab color (may fall outside 0-1). */
function linearOf([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** OKLCH: lightness, chroma, hue (radians). */
export function oklch(hex: string): Rgb {
  const [L, a, b] = oklab(hex);
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}

/** The color at OKLCH (L, C, h), its chroma reduced as far as the sRGB gamut needs (hue and lightness held). */
export function fromOklch(L: number, C: number, h: number, steps = DEFAULT_TEAM_PAINT.steps): string {
  const at = (c: number) => linearOf([L, c * Math.cos(h), c * Math.sin(h)]);
  const inGamut = (v: Rgb) => v.every((x) => x >= -1e-6 && x <= 1 + 1e-6);
  let c = C;
  if (!inGamut(at(c))) {
    let lo = 0;
    let hi = C;
    for (let i = 0; i < steps; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(at(mid))) lo = mid;
      else hi = mid;
    }
    c = lo;
  }
  return toHex(at(c).map((v) => gam(Math.min(1, Math.max(0, v)))));
}

/** OKLab distance between two colors. */
export function separation(a: string, b: string): number {
  const p = oklab(a);
  const q = oklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * The color lifted to reach `minContrast` against `turf` (a color already there is returned as it is): the lowest
 * OKLCH lightness at or above its own that reaches it, hue held. Assumes a dark turf (lifting is what helps).
 */
export function liftToContrast(color: string, turf: string, cfg: TeamPaintConfig = DEFAULT_TEAM_PAINT): string {
  const c = HEX.test(color) ? color.toLowerCase() : '#808080';
  if (contrast(c, turf) >= cfg.minContrast) return c;
  const [L0, C, h] = oklch(c);
  if (contrast(fromOklch(1, C, h, cfg.steps), turf) < cfg.minContrast) return '#ffffff';
  let lo = L0;
  let hi = 1;
  for (let i = 0; i < cfg.steps; i++) {
    const mid = (lo + hi) / 2;
    if (contrast(fromOklch(mid, C, h, cfg.steps), turf) >= cfg.minContrast) hi = mid;
    else lo = mid;
  }
  // Rounding to 8 bits can land a hair under: step up until the ratio holds.
  let L = hi;
  let out = fromOklch(L, C, h, cfg.steps);
  while (contrast(out, turf) < cfg.minContrast && L < 1) {
    L = Math.min(1, L + 0.002);
    out = fromOklch(L, C, h, cfg.steps);
  }
  return out;
}

export interface TeamColors {
  primary: string;
  secondary: string;
}

export interface SidePaint {
  home: string;
  away: string;
  /** What the away side wears: its primary, its secondary, or a fallback (both too close to the home side). */
  awayFrom: 'primary' | 'secondary' | 'fallback';
}

/**
 * Both sides' paint on a turf: each team's primary lifted against it; the away side's secondary (lifted) if the two
 * are too close, else the first fallback (lifted) far enough from the home side.
 */
export function teamPaint(home: TeamColors, away: TeamColors, turf: string, cfg: TeamPaintConfig = DEFAULT_TEAM_PAINT): SidePaint {
  const h = liftToContrast(home.primary, turf, cfg);
  const apart = (c: string) => separation(h, c) >= cfg.minSeparation;
  const p = liftToContrast(away.primary, turf, cfg);
  if (apart(p)) return { home: h, away: p, awayFrom: 'primary' };
  const s = liftToContrast(away.secondary, turf, cfg);
  if (apart(s)) return { home: h, away: s, awayFrom: 'secondary' };
  const lifted = cfg.fallbacks.map((f) => liftToContrast(f, turf, cfg));
  const best = lifted.find(apart) ?? lifted.reduce((a, b) => (separation(h, b) > separation(h, a) ? b : a), lifted[0] ?? '#ffffff');
  return { home: h, away: best, awayFrom: 'fallback' };
}
