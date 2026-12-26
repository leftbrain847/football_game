/**
 * Weather (lane WX): the sky over one game. It changes how men stand up (footing), hold the ball (grip) and how the
 * ball flies. Every number is the loss at full strength (`strength` 1); a game's sky scales it. Same for both teams.
 */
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
  /** The wind's push on a pass (share of its speed, while the ball is up) and how much each throw's push varies. */
  wind: { pushShare: number; gustShare: number };
}

const NONE: SkyEffect = { accel: 0, turn: 0, speed: 0, hands: 0, fumble: 0, spiral: 0, thinAir: 0, windYdsPerS: 0 };

export const DEFAULT_NEXT_WEATHER: NextWeatherConfig = {
  on: true,
  sky: 'clear',
  strength: 0,
  effects: {
    clear: NONE,
    rain: { accel: 0.1, turn: 0.16, speed: 0.02, hands: 0.12, fumble: 0.6, spiral: 0.1, thinAir: 0, windYdsPerS: 3 },
    snow: { accel: 0.18, turn: 0.24, speed: 0.05, hands: 0.07, fumble: 0.4, spiral: 0.06, thinAir: 0, windYdsPerS: 3 },
    wind: { ...NONE, windYdsPerS: 11 },
    heat: { ...NONE, hands: 0.02, fumble: 0.2, thinAir: 0.08 },
  },
  odds: { clear: 62, rain: 13, snow: 6, wind: 11, heat: 8 },
  minStrength: 0.45,
  wind: { pushShare: 0.15, gustShare: 0.35 },
};
