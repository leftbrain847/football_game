/**
 * Weather (lane WX): the sky over one game. It changes how men stand up (footing), hold the ball (grip) and how the
 * ball flies. Every number is the loss at full strength (`strength` 1); a game's sky scales it. Same for both teams.
 */
import type { WindKickConfig } from '../qb';

export const SKIES = ['clear', 'rain', 'snow', 'wind', 'heat'] as const;
export type Sky = (typeof SKIES)[number];

/**
 * What the weather decided on a play, when it did: `hands` a catch the same roll makes with dry hands, `grip` a fumble
 * the same roll holds on to with a dry ball, `wind` a throw that lands in its man's reach in still air and out of it in
 * this wind. Counted at the roll, never guessed; absent on a clear day and whenever the weather's share changed nothing.
 */
export type WeatherCause = 'hands' | 'grip' | 'wind';
export interface WeatherDid {
  cause: WeatherCause;
  sky: Sky;
  /** `wind` only: how hard it blew, yd/s. */
  windYdsPerS?: number;
}

/** What one kind of sky does at full strength. */
export interface SkyEffect {
  /** Footing: shares of acceleration, turning and top speed lost. */
  accel: number;
  turn: number;
  speed: number;
  /** Grip: taken off every man's hands and coverage in a contested catch (0 to 1 scale), and extra fumble chance (share). */
  hands: number;
  fumble: number;
  /** Flight: share of the spiral lost (a wet ball sprays and drifts), and of the air's drag lost (hot air is thin). */
  spiral: number;
  thinAir: number;
  /** Wind, yd/s (15 is a gale; 1 yd/s is about 2 mph). */
  windYdsPerS: number;
}

export interface NextWeatherConfig {
  /** Weather's own switch, inside the slot's. */
  on: boolean;
  /** This game's sky and how hard it is at it (0 to 1). The game screen sets both once a game. */
  sky: Sky;
  strength: number;
  effects: Record<Sky, SkyEffect>;
  /** How often a game gets each sky (weights; clear is most games). */
  odds: Record<Sky, number>;
  /** The least a game's sky does when it isn't clear (the rest of the way to 1 is rolled). */
  minStrength: number;
  /**
   * The wind's push on a pass (share of its speed, while the ball is up) and how much each throw's push varies; `kick`:
   * what it does to a kick (`WindKickConfig`: yards a tailwind carries it and how much a crosswind widens the miss, per
   * yd/s). Absent, the sandbox's `DEFAULT_WIND_KICK`.
   */
  wind: { pushShare: number; gustShare: number; kick?: WindKickConfig };
}

/**
 * Tuned on paired league games (2026-12-26, docs/decisions/next_gameplay.md): the same 60 full-length games under each
 * sky at full strength. Footing is kept small on purpose. Every man loses the same share, and that favours the side that
 * knows where it is going: with nothing else changed, 20% off acceleration added 9 points a game and 20% off turning
 * 3.5 (and 0.4 yards a carry), while 8% off top speed took 2.4 of 4.5 sacks away. Grip and flight are what make bad
 * weather cost an offense, as on a real field: at these values (160 games) full rain or snow costs about a yard a pass
 * attempt and a tenth off the completion rate (three and a half points a game in rain, two in snow), and a full wind (15 yd/s,
 * about 30 mph) 0.9 yards an attempt and four points.
 */
const NONE: SkyEffect = { accel: 0, turn: 0, speed: 0, hands: 0, fumble: 0, spiral: 0, thinAir: 0, windYdsPerS: 0 };

export const DEFAULT_NEXT_WEATHER: NextWeatherConfig = {
  on: true,
  sky: 'clear',
  strength: 0,
  effects: {
    clear: NONE,
    rain: { accel: 0.03, turn: 0.08, speed: 0.02, hands: 0.18, fumble: 0.9, spiral: 0.2, thinAir: 0, windYdsPerS: 3 },
    snow: { accel: 0.03, turn: 0.12, speed: 0.03, hands: 0.18, fumble: 0.6, spiral: 0.2, thinAir: 0, windYdsPerS: 3 },
    wind: { ...NONE, windYdsPerS: 15 },
    heat: { ...NONE, hands: 0.06, fumble: 0.35, thinAir: 0.08 },
  },
  odds: { clear: 62, rain: 13, snow: 6, wind: 11, heat: 8 },
  minStrength: 0.45,
  // The weather's own kick numbers: the sandbox's (1.2 yards a yd/s) made a tailwind worth more than a crosswind cost,
  // so a windy league game scored 3.1 ± 1.1 points more than a clear one (160 paired games).
  wind: { pushShare: 0.15, gustShare: 0.35, kick: { carryPerYdS: 0.5, missPerYdS: 0.1 } },
};
