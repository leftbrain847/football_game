/**
 * Weather (lane WX, `next.wx.weather`): the sky a game is played under, and what it does to men and the ball. Pure and
 * seeded by the game: one sky from the first snap to the last, the same for both teams. With `next.wx.enabled` or
 * `next.wx.weather.on` false, or a clear sky, every function here hands back exactly what it was given.
 */
import type { DiskParams } from '../../config/disk';
import type { GameConfig, LayeredConfig, ResolvedConfig } from '../../config/game';
import { SKIES, type NextWeatherConfig, type Sky, type SkyEffect, type WeatherCause, type WeatherDid } from '../../config/next/wx_weather';
import type { DeepPartial } from '../../math/merge';
import { drawer } from '../../math/rng';

/** A game's weather: the sky, how hard (0 to 1), and where the wind blows, degrees in team 0's frame (0 = the way team 0 attacks, 90 = its right). */
export interface GameSky { sky: Sky; strength: number; towardDeg: number }

export const CLEAR_SKY: GameSky = { sky: 'clear', strength: 0, towardDeg: 0 };

/** Keeps the weather's rolls apart from every other use of the game's seed. */
const SALT = 0x57ea7e12;

/** The weather of the game with this seed: always the same one. */
export function gameSky(seed: number, W: NextWeatherConfig): GameSky {
  const draw = drawer((seed ^ SALT) >>> 0);
  const total = SKIES.reduce((n, s) => n + Math.max(0, W.odds[s]), 0);
  let at = draw() * total;
  const sky = SKIES.find((s) => (at -= Math.max(0, W.odds[s])) < 0) ?? 'clear';
  if (sky === 'clear') return CLEAR_SKY;
  const strength = W.minStrength + (1 - W.minStrength) * draw();
  return { sky, strength, towardDeg: Math.floor(draw() * 360) };
}

/**
 * The engine layer for a snap in this weather with team `offense` on the ball (it always attacks +y, so the wind turns
 * round for team 1). Wind and flight go through the engine's own dials (`qb.wind`, `qb.flight`), so a
 * league whose rules already set those keeps its own. A league game's field goals, extra points and punts are kicked
 * under it too (src/league/match.ts); the quick game's kicks between snaps are not yet. Clear: an empty layer.
 */
export function weatherLayer(g: GameSky, offense: 0 | 1, base: Pick<GameConfig, 'qb' | 'next'>): DeepPartial<LayeredConfig> {
  const W = base.next.wx.weather;
  if (!W.on || g.sky === 'clear' || g.strength <= 0) return {};
  const e = W.effects[g.sky], k = g.strength;
  const windy = e.windYdsPerS * k > 0 && !base.qb.wind;
  const wet = (e.spiral > 0 || e.thinAir > 0) && !base.qb.flight;
  return {
    // The sky's own numbers ride on the layer (as its wind and flight do below), so a saved snap plays again as it was
    // played after the defaults are tuned: its footing, grip and fumble are the row's, not the day's.
    next: { wx: { weather: { sky: g.sky, strength: k, effects: { [g.sky]: { ...e } } } } },
    ...(windy || wet ? {
      qb: {
        ...(windy ? { wind: { speedYdsPerS: e.windYdsPerS * k, towardDeg: (g.towardDeg + (offense === 1 ? 180 : 0)) % 360, ...W.wind } } : {}),
        ...(wet ? { flight: { spiral: 1 - e.spiral * k, air: 1 - e.thinAir * k } } : {}),
      },
    } : {}),
  };
}

/** What the weather in force does, or null (off, or a clear sky). */
function effectOf(config: ResolvedConfig): { e: SkyEffect; k: number } | null {
  // A config saved before this slot existed has no `next`: no weather.
  const X = config.next?.wx;
  if (!X?.enabled || !X.weather?.on || X.weather.sky === 'clear' || X.weather.strength <= 0) return null;
  return { e: X.weather.effects[X.weather.sky], k: X.weather.strength };
}

/** A man's params on this footing with these hands (`p` itself when the weather does nothing). */
export function weatheredParams(p: DiskParams, config: ResolvedConfig): DiskParams {
  const w = effectOf(config);
  if (!w) return p;
  const { e, k } = w;
  return {
    ...p,
    maxSpeed: p.maxSpeed * (1 - e.speed * k),
    accel: p.accel * (1 - e.accel * k),
    turnRate: p.turnRate * (1 - e.turn * k),
    contestAttribute: p.contestAttribute - e.hands * k,
  };
}

/** A wet (or sweaty) ball's fumble chance against a dry one's: 1 when the weather does nothing. */
export function wetBallFactor(config: ResolvedConfig): number {
  const w = effectOf(config);
  return w ? 1 + w.e.fumble * w.k : 1;
}

/** What the weather takes off every man's hands at the catch (0 when it does nothing): the term a dry catch has back. */
export function handsLost(config: ResolvedConfig): number {
  const w = effectOf(config);
  return w ? w.e.hands * w.k : 0;
}

/**
 * The mark for a play this weather decided (`PlayResult.weather`), or undefined with no weather in force: a clear day,
 * or the slot off, never blames the sky. The caller has already counted that the weather's share was what decided it.
 * Only ever read for words: nothing in the simulation looks at it.
 */
export function weatherDid(config: ResolvedConfig, cause: WeatherCause): WeatherDid | undefined {
  const X = config.next?.wx;
  if (!effectOf(config) || !X) return undefined;
  const wind = cause === 'wind' ? config.qb.wind?.speedYdsPerS : undefined;
  return { cause, sky: X.weather.sky, ...(wind !== undefined ? { windYdsPerS: wind } : {}) };
}
