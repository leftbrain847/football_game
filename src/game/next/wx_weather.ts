/**
 * Weather on the game screen (lane WX; the engine side is engine/src/sim/next/wx_weather.ts): one sky a game, from the
 * game's seed, its words, and where every drop or flake is at a moment. Pure: the screen passes the time in.
 */
import type { DeepPartial, GameConfig, LayeredConfig } from '../../../engine/src';
import type { WeatherDid } from '../../../engine/src/config/next/wx_weather';
import { CLEAR_SKY, gameSky, weatherLayer, type GameSky } from '../../../engine/src/sim/next/wx_weather';

export type { GameSky };
export { CLEAR_SKY };

/** This game's sky: clear with the feature (or weather's own switch) off. The same all game, and again on a replay. */
export const skyFor = (on: boolean, seed: number, base: Pick<GameConfig, 'next'>): GameSky =>
  on && base.next.wx.weather.on ? gameSky(seed, base.next.wx.weather) : CLEAR_SKY;

/** The weather's layer on a snap, as a list (none when it does nothing). */
export function skyLayers(sky: GameSky, offense: 0 | 1, base: GameConfig): DeepPartial<LayeredConfig>[] {
  const l = weatherLayer(sky, offense, base);
  return Object.keys(l).length ? [l] : [];
}

export const WEATHER_WORDS = {
  /** Miles an hour in a yard a second. */
  mphPerYdS: 2.045,
  /** Below this a breeze isn't worth a word. */
  sayWindMph: 8,
  sky: {
    clear: '',
    rain: 'Rain: wet ball, slippery cuts',
    snow: 'Snow: slow feet, slow cuts',
    wind: 'Windy: long throws drift',
    heat: 'Hot day: sweaty hands',
  },
  /** The sky in a word or two: the line over the picker once the drive's first hike has had the full one. */
  short: { clear: '', rain: 'Rain', snow: 'Snow', wind: 'Windy', heat: 'Hot day' },
  // Clockwise from downfield, a quarter turn each.
  wind: ['with the throw', 'left to right', 'into the throw', 'right to left'],
  /**
   * What the weather did to a play, in its result's words, only when the engine counted that it decided it
   * (`PlayResult.weather`): a catch the same roll makes with dry hands, a fumble the same roll holds on to with a dry
   * ball, a throw that lands in its man's reach in still air. An empty string says nothing.
   */
  did: {
    hands: { clear: '', rain: 'Dropped: wet ball', snow: 'Dropped: wet ball', wind: '', heat: 'Dropped: sweaty hands' },
    grip: { clear: '', rain: 'Wet ball slipped out', snow: 'Wet ball slipped out', wind: '', heat: 'Sweaty hands lost it' },
    wind: 'Throw drifted in the wind',
  },
} as const;

/**
 * The weather's part in a play's result, in a few words ("Dropped: wet ball"), or '' when it had none: no mark from the
 * engine (a clear day, or the weather's share did not decide the roll), or a wind under the breeze worth a word
 * (`sayWindMph`, the same line the picker's words use).
 */
export function weatherBlurb(did: WeatherDid | undefined): string {
  if (!did || did.sky === 'clear') return '';
  const W = WEATHER_WORDS;
  if (did.cause === 'wind') return Math.round((did.windYdsPerS ?? 0) * W.mphPerYdS) >= W.sayWindMph ? W.did.wind : '';
  return W.did[did.cause][did.sky];
}

/**
 * The weather in one line for a snap by team `offense` ("Rain: wet ball, slippery cuts"; "Windy: long throws drift ·
 * 19 mph into the throw"). Directions are the passer's. Empty on a clear day. The wind is the weather's own: a league
 * whose rules set theirs keeps it, so nothing is said of it here. `short`: the sky in a word ("Rain"; "Windy · 19 mph
 * into the throw"), for every snap after the drive's first.
 */
export function skyWords(sky: GameSky, offense: 0 | 1, base: GameConfig, short = false): string {
  if (sky.sky === 'clear') return '';
  const W = WEATHER_WORDS, said = (short ? W.short : W.sky)[sky.sky], mph = base.qb.wind ? 0 : Math.round(base.next.wx.weather.effects[sky.sky].windYdsPerS * sky.strength * W.mphPerYdS);
  if (mph < W.sayWindMph) return said;
  const deg = (sky.towardDeg + (offense === 1 ? 180 : 0)) % 360;
  return `${said} · ${mph} mph ${W.wind[Math.round(deg / 90) % 4]}`;
}

/** How rain and snow look, by depth: the far layer first (small, faint, slow), so the near one passes in front. */
export interface PrecipLayer {
  /** Drops per 100,000 square px at full strength. */
  density: number;
  /** Fall, px a second; sway across it, px, and how often, Hz (snow). */
  fall: number;
  swayPx: number;
  swayHz: number;
  /** A drop's length along its fall, px (0: a round flake), and its width or radius. */
  length: number;
  width: number;
  alpha: number;
}

export const PRECIP: { rain: readonly PrecipLayer[]; snow: readonly PrecipLayer[]; slantMax: number; maxDrops: number; onDark: string; onLight: string } = {
  rain: [
    { density: 26, fall: 620, swayPx: 0, swayHz: 0, length: 9, width: 0.8, alpha: 0.2 },
    { density: 13, fall: 900, swayPx: 0, swayHz: 0, length: 16, width: 1, alpha: 0.26 },
    { density: 5, fall: 1250, swayPx: 0, swayHz: 0, length: 26, width: 1.3, alpha: 0.3 },
  ],
  snow: [
    { density: 26, fall: 46, swayPx: 8, swayHz: 0.22, length: 0, width: 1.1, alpha: 0.42 },
    { density: 11, fall: 74, swayPx: 14, swayHz: 0.17, length: 0, width: 1.8, alpha: 0.55 },
    { density: 3.5, fall: 118, swayPx: 22, swayHz: 0.13, length: 0, width: 2.8, alpha: 0.6 },
  ],
  /** The most the wind leans the rain: px across for each px down. */
  slantMax: 0.35,
  /** The most drops in one layer, on any screen. */
  maxDrops: 220,
  onDark: '#dfe7f2',
  onLight: '#5b6472',
};

/** A repeatable 0 to 1 for drop `i`, use `k`. */
const spread = (i: number, k: number): number => {
  const x = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b);
  const y = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  return ((y ^ (y >>> 13)) >>> 0) / 4294967296;
};
const wrap = (v: number, n: number): number => ((v % n) + n) % n;

/** How many drops a layer has on this screen. */
export const dropCount = (l: PrecipLayer, strength: number, w: number, h: number): number =>
  Math.min(PRECIP.maxDrops, Math.round((l.density * strength * w * h) / 100_000));

/** The rain's lean on the screen: the wind across it (the passer's right is the screen's right on your ball). */
export const slantOf = (sky: GameSky, offense: 0 | 1, base: Pick<GameConfig, 'qb'>): number =>
  base.qb.wind ? 0 : PRECIP.slantMax * sky.strength * Math.sin(((sky.towardDeg + (offense === 1 ? 180 : 0)) * Math.PI) / 180);

/** Where drop `i` of a layer is after `t` seconds on a `w` by `h` screen (its lower end). */
export function dropAt(l: PrecipLayer, layer: number, i: number, t: number, w: number, h: number, slant: number): { x: number; y: number } {
  // Room above and below the screen, so a drop is never seen to appear.
  const H = h + 2 * l.length + 2 * l.width, fallen = t * l.fall * (0.85 + 0.3 * spread(i, layer * 7 + 2));
  const y = wrap(spread(i, layer * 7) * H + fallen, H) - l.width;
  const sway = l.swayPx ? l.swayPx * Math.sin(2 * Math.PI * (l.swayHz * t + spread(i, layer * 7 + 3))) : 0;
  return { x: wrap(spread(i, layer * 7 + 1) * w + fallen * slant + sway, w), y };
}
