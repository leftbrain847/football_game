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

/*
 * Light and dark kits, and the matchup (J, 2026-12-11: "Every team has light and dark colors. They should have two of
 * each and then any matchup could have two light jerseys vs a dark background or like this or flipped."). Every team's
 * four paint colors come from its own palette by one rule (`DEFAULT_TEAM_PALETTE`); `matchupPaint` picks each side's
 * color and the board under them (`DEFAULT_MATCHUP`). Same math as above: WCAG luminance and contrast, OKLCH lightness
 * moved with the hue held, OKLab distance for "apart".
 */

/** A team's palette as the kits read it: primary and secondary, and the optional accent, light and dark. */
export type TeamPaletteIn = TeamColors & Partial<Record<'accent' | 'light' | 'dark', string>>;
export type PaletteKey = keyof TeamPaletteIn;

export interface TeamPaletteConfig {
  /** The least WCAG relative luminance a light kit color has (0.4: reads as light on any dark board, ~8:1 on the black one). */
  lightMin: number;
  /**
   * The band a dark kit color's luminance is moved into. The top keeps it plainly darker than any light (a light is at
   * least ~2:1 brighter); the bottom keeps it visible on the dark board (3:1 on #0d0f12), so light v dark still reads.
   */
  darkBand: readonly [number, number];
  /** The least OKLab distance between a team's two lights (or two darks) to count as two colors. */
  apart: number;
  /** The palette colors each kit is made from, in order of preference (the first is the team's main kit). */
  sources: readonly PaletteKey[];
  /** Used when the palette gives only one usable light (or dark): moved into range the same way. */
  fallbacks: { light: readonly string[]; dark: readonly string[] };
  /** Bisection steps (enough for 1/255). */
  steps: number;
}

export const DEFAULT_TEAM_PALETTE: TeamPaletteConfig = {
  lightMin: 0.4,
  darkBand: [0.12, 0.18],
  apart: 0.08,
  sources: ['primary', 'secondary', 'accent', 'light', 'dark'],
  fallbacks: { light: ['#f2f2ee', '#c9ced8'], dark: ['#4a5160', '#6a4a3a'] },
  steps: 24,
};

export interface TeamKits {
  /** Two light colors: [main, second]. */
  lights: readonly [string, string];
  /** Two dark colors: [main, second]. */
  darks: readonly [string, string];
}

/**
 * The color moved to the nearest OKLCH lightness whose luminance is in [lo, hi] (hue held, chroma cut only for the
 * gamut). A color already in the band comes back as it is.
 */
export function shadeInto(color: string, lo: number, hi: number, steps = DEFAULT_TEAM_PALETTE.steps): string {
  const c = HEX.test(color) ? color.toLowerCase() : '#808080';
  const y = luminance(c);
  if (y >= lo && y <= hi) return c;
  const [L0, C, h] = oklch(c);
  const at = (L: number) => fromOklch(L, C, h, steps);
  const up = y < lo;
  // Bisect for the lightness at the band's near edge, then nudge past 8-bit rounding.
  let a = up ? L0 : 0;
  let b = up ? 1 : L0;
  for (let i = 0; i < steps; i++) {
    const mid = (a + b) / 2;
    const ym = luminance(at(mid));
    if (up ? ym >= lo : ym > hi) b = mid;
    else a = mid;
  }
  let L = up ? b : a;
  let out = at(L);
  for (let i = 0; i < 200 && (up ? luminance(out) < lo : luminance(out) > hi); i++) {
    L = Math.min(1, Math.max(0, L + (up ? 0.002 : -0.002)));
    out = at(L);
  }
  return out;
}

/** Pick the first candidate, then the first after it at least `apart` from it (else the farthest one). */
function pickTwo(cands: readonly string[], apart: number): [string, string] {
  const first = cands[0] ?? '#808080';
  const rest = cands.slice(1).filter((c) => c !== first);
  const second = rest.find((c) => separation(first, c) >= apart) ?? rest.reduce((m, c) => (separation(first, c) > separation(first, m) ? c : m), rest[0] ?? first);
  return [first, second];
}

/** A team's two light and two dark kit colors, from its palette by one rule (pure, the same every time). */
export function teamKits(pal: TeamPaletteIn, cfg: TeamPaletteConfig = DEFAULT_TEAM_PALETTE): TeamKits {
  const from = cfg.sources.map((k) => pal[k]).filter((c): c is string => typeof c === 'string' && HEX.test(c));
  const [lo, hi] = cfg.darkBand;
  const lights = [...from, ...cfg.fallbacks.light].map((c) => shadeInto(c, cfg.lightMin, 1, cfg.steps));
  const darks = [...from, ...cfg.fallbacks.dark].map((c) => shadeInto(c, lo, hi, cfg.steps));
  return { lights: pickTwo(lights, cfg.apart), darks: pickTwo(darks, cfg.apart) };
}

/** Both light on the dark board; one light and one dark on the dark board; both dark on the light board (flipped). */
export type MatchupMode = 'lightOnDark' | 'lightVsDark' | 'darkOnLight';
export type Kit = 'light' | 'dark';

export interface MatchupConfig {
  /** The two boards (turf colors). */
  boards: { dark: string; light: string };
  /** Floor: each side's WCAG contrast against the board. */
  boardMin: number;
  /** Floor: OKLab distance between the two sides' colors. */
  apart: number;
  /** The modes tried. */
  modes: readonly MatchupMode[];
  /**
   * Added to a mode's score (a score is how far over both floors the weaker one is, as a ratio): light on dark is the
   * look J led with, so it wins unless another reads clearly better.
   */
  bias: Record<MatchupMode, number>;
  /** Taken off the score for each side in its second color (a team wears its main kit when that reads). */
  secondCost: number;
  palette: TeamPaletteConfig;
}

export const DEFAULT_MATCHUP: MatchupConfig = {
  boards: { dark: '#0d0f12', light: '#dcd8cc' },
  boardMin: 3,
  apart: 0.12,
  modes: ['lightOnDark', 'lightVsDark', 'darkOnLight'],
  bias: { lightOnDark: 0.35, lightVsDark: 0, darkOnLight: 0 },
  secondCost: 0.15,
  palette: DEFAULT_TEAM_PALETTE,
};

export interface Matchup {
  mode: MatchupMode;
  board: 'dark' | 'light';
  /** The board's turf color. */
  turf: string;
  home: string;
  away: string;
  kits: { home: Kit; away: Kit };
  /** Both floors met (the tests hold every league pairing to it). */
  ok: boolean;
  score: number;
}

const KITS_OF: Record<MatchupMode, { board: 'dark' | 'light'; pairs: readonly [Kit, Kit][] }> = {
  lightOnDark: { board: 'dark', pairs: [['light', 'light']] },
  // The home side in its dark first (the old home-dark custom), then the other way round.
  lightVsDark: { board: 'dark', pairs: [['dark', 'light'], ['light', 'dark']] },
  darkOnLight: { board: 'light', pairs: [['dark', 'dark']] },
};

/**
 * Each side's paint and the board for a game: every allowed mode, kit and color (main or second) scored by the weaker of
 * its two floors (contrast to the board, distance between the sides), plus the mode's bias, less the second-color cost.
 * The best that meets both floors wins (ties: the first tried); if none does, the best of all (`ok` false).
 */
export function matchupPaint(home: TeamPaletteIn, away: TeamPaletteIn, cfg: MatchupConfig = DEFAULT_MATCHUP, modes: readonly MatchupMode[] = cfg.modes): Matchup {
  return matchupOfKits(teamKits(home, cfg.palette), teamKits(away, cfg.palette), cfg, modes);
}

/** `matchupPaint` from kits already made (`teamKits`). */
export function matchupOfKits(kh: TeamKits, ka: TeamKits, cfg: MatchupConfig = DEFAULT_MATCHUP, modes: readonly MatchupMode[] = cfg.modes): Matchup {
  const of = (k: TeamKits, kit: Kit) => (kit === 'light' ? k.lights : k.darks);
  let best: Matchup | null = null;
  let bestOk: Matchup | null = null;
  for (const mode of modes) {
    const { board, pairs } = KITS_OF[mode];
    const turf = cfg.boards[board];
    for (const [hk, ak] of pairs)
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          const h = of(kh, hk)[i]!;
          const a = of(ka, ak)[j]!;
          const read = Math.min(contrast(h, turf), contrast(a, turf)) / cfg.boardMin;
          const sep = separation(h, a) / cfg.apart;
          const ok = read >= 1 && sep >= 1;
          const score = Math.min(read, sep) + cfg.bias[mode] - cfg.secondCost * (i + j);
          const m: Matchup = { mode, board, turf, home: h, away: a, kits: { home: hk, away: ak }, ok, score };
          if (!best || score > best.score) best = m;
          if (ok && (!bestOk || score > bestOk.score)) bestOk = m;
        }
  }
  return bestOk ?? best!;
}
