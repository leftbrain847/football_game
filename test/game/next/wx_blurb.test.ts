/** The weather in a play's result words (J, 2026-12-27): said only when the engine counted that it decided the play. */
import { describe, expect, it } from 'vitest';
import type { PlayResult } from '../../../engine/src';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { describePlay } from '../../../src/game/session';
import { skyWords, weatherBlurb, WEATHER_WORDS, type GameSky } from '../../../src/game/next/wx_weather';

const W = WEATHER_WORDS;
const base: PlayResult = { kind: 'noContest', outcome: 'incomplete', reason: 'arrival', points: 0, timeMs: 3000, yards: 0, yacYards: 0, targetId: 'o1', winnerId: null, tacklerId: null, odds: null, missYds: 0 };
/** The least wind worth a word, and one just under it, in yd/s. */
const breezy = (W.sayWindMph + 0.6) / W.mphPerYdS, calm = (W.sayWindMph - 0.6) / W.mphPerYdS;

describe('the weather in the result', () => {
  it('a drop the wet ball caused says so; the same drop without the mark does not', () => {
    expect(describePlay({ ...base, weather: { cause: 'hands', sky: 'rain' } }, 'continue', 0)).toEqual({ headline: 'Incomplete', detail: 'Dropped: wet ball' });
    expect(describePlay(base, 'continue', 0)).toEqual({ headline: 'Incomplete', detail: '' });
    expect(describePlay({ ...base, weather: { cause: 'hands', sky: 'heat' } }, 'continue', 0).detail).toBe('Dropped: sweaty hands');
    // On fourth down the turnover is the headline and the weather still gets its words.
    expect(describePlay({ ...base, weather: { cause: 'hands', sky: 'snow' } }, 'turnoverOnDowns', 0)).toEqual({ headline: 'Turnover on downs', detail: 'Incomplete · Dropped: wet ball' });
    expect(describePlay(base, 'turnoverOnDowns', 0).detail).toBe('Incomplete');
  });
  it('wind drift is said only at a wind worth a word', () => {
    expect(weatherBlurb({ cause: 'wind', sky: 'wind', windYdsPerS: breezy })).toBe(W.did.wind);
    expect(weatherBlurb({ cause: 'wind', sky: 'wind', windYdsPerS: calm })).toBe('');
    // Rain's own light wind (3 yd/s at its hardest) is under it.
    expect(weatherBlurb({ cause: 'wind', sky: 'rain', windYdsPerS: DEFAULT_GAME_CONFIG.next.wx.weather.effects.rain.windYdsPerS })).toBe('');
    expect(weatherBlurb({ cause: 'wind', sky: 'wind' })).toBe('');
    expect(describePlay({ ...base, missYds: 2, weather: { cause: 'wind', sky: 'wind', windYdsPerS: 11 } }, 'continue', 0).detail).toBe('Throw drifted in the wind');
    expect(describePlay({ ...base, missYds: 2, weather: { cause: 'wind', sky: 'wind', windYdsPerS: calm } }, 'continue', 0).detail).toBe('');
  });
  it('a fumble the wet ball caused says so ahead of who forced it', () => {
    const lost: PlayResult = { ...base, kind: 'fumbleLost', outcome: 'fumbleLost', reason: 'tackle', tacklerId: 'd4', winnerId: 'd4' };
    expect(describePlay({ ...lost, weather: { cause: 'grip', sky: 'rain' } }, 'fumbleLost', 3)).toEqual({ headline: 'Fumble lost', detail: 'Wet ball slipped out' });
    expect(describePlay({ ...lost, weather: { cause: 'grip', sky: 'rain' } }, 'fumbleLost', 3, { you: 'd4' }).detail).toBe('Wet ball slipped out · You forced it!');
    expect(describePlay(lost, 'fumbleLost', 3).detail).toBe('');
  });
  it('a clear day is never blamed, whatever the mark says', () => {
    for (const cause of ['hands', 'grip', 'wind'] as const) expect(weatherBlurb({ cause, sky: 'clear', windYdsPerS: 20 })).toBe('');
    expect(weatherBlurb(undefined)).toBe('');
    // A sky that does nothing to hands has no words for them.
    expect(weatherBlurb({ cause: 'hands', sky: 'wind' })).toBe('');
  });
  it('every word is short', () => {
    for (const t of [W.did.wind, ...Object.values(W.did.hands), ...Object.values(W.did.grip)]) expect(t.length).toBeLessThanOrEqual(28);
  });
});

describe('the sky over the picker after the first hike', () => {
  it('is a word, with the wind when it is worth one', () => {
    const rain: GameSky = { sky: 'rain', strength: 1, towardDeg: 0 }, wind: GameSky = { sky: 'wind', strength: 1, towardDeg: 0 };
    expect(skyWords(rain, 0, DEFAULT_GAME_CONFIG, true)).toBe('Rain');
    expect(skyWords(rain, 0, DEFAULT_GAME_CONFIG)).toBe(W.sky.rain);
    expect(skyWords(wind, 0, DEFAULT_GAME_CONFIG, true)).toMatch(/^Windy · \d+ mph with the throw$/);
    expect(skyWords({ sky: 'clear', strength: 0, towardDeg: 0 }, 0, DEFAULT_GAME_CONFIG, true)).toBe('');
  });
});
