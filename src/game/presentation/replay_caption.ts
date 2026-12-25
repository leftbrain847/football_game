/**
 * What a quick replay says under the picture: the man it follows, what the play was, and up to two facts counted from
 * the snap itself (yards after the catch, men beaten, his top speed as the sim moved him). Nothing estimated. Pure.
 */
import type { PlayState, SeriesOutcome, SimEvent } from '../../../engine/src';
import { beatenMen } from './quick_replay';

export interface ReplayCaptionConfig {
  /** Facts shown at most. */
  facts: number;
  /** Fewest yards after the catch, and in the air, worth a word. */
  minAfterCatch: number;
  minAir: number;
  /** His top speed is told from this many mph. It is held over `speedMs` of sim time, so one odd tick isn't a record. */
  minMph: number;
  speedMs: number;
  words: { beat: readonly [string, string]; afterCatch: string; air: string; mph: string };
}

export const DEFAULT_REPLAY_CAPTION: ReplayCaptionConfig = {
  facts: 2, minAfterCatch: 8, minAir: 20, minMph: 18, speedMs: 300,
  words: { beat: ['beat 1 man', 'beat {n} men'], afterCatch: '{n} yards after the catch', air: '{n} yards in the air', mph: '{n} mph' },
};

export interface ReplayCaptionFacts {
  /** The man followed: his spot, and his name when the snap knows him. */
  id: string;
  name: string | null;
  /** The result in the banner's words. */
  headline: string;
  outcome: SeriesOutcome;
  yards: number;
  events: readonly SimEvent[];
  states: readonly PlayState[];
}
export interface ReplayCaption { name: string | null; headline: string; facts: string[] }

const MPH_PER_YDS = 3600 / 1760;

/** The fastest `id` went, held over `ms` (mph), or 0. */
export function topMph(states: readonly PlayState[], id: string, ms: number): number {
  const at = states.map((s) => ({ t: s.timeMs, p: s.phase === 'live' ? s.disks.find((d) => d.id === id)?.pos : undefined }));
  let best = 0, from = 0;
  for (let i = 0; i < at.length; i++) {
    if (!at[i]!.p) { from = i + 1; continue; }
    while (from < i && at[i]!.t - at[from + 1]!.t >= ms) from++;
    const dt = at[i]!.t - (at[from]?.t ?? 0);
    if (dt < ms || !at[from]!.p) continue;
    best = Math.max(best, Math.hypot(at[i]!.p!.x - at[from]!.p!.x, at[i]!.p!.y - at[from]!.p!.y) / (dt / 1000));
  }
  return best * MPH_PER_YDS;
}

export function replayCaption(f: ReplayCaptionFacts, c: ReplayCaptionConfig = DEFAULT_REPLAY_CAPTION): ReplayCaption {
  const facts: string[] = [], W = c.words, say = (t: string, n: number): string => t.replace('{n}', String(n));
  // His facts only when he had the ball: a pick, a sack or a lost ball is its headline.
  const his = !['interception', 'fumbleLost'].includes(f.outcome) && !f.events.some((e) => e.type === 'sack' || e.type === 'incomplete');
  if (his) {
    const own = f.events.filter((e) => e.type !== 'move' || e.carrierId === f.id), pitched = f.events.some((e) => e.type === 'lateral');
    const men = pitched ? 0 : beatenMen(own);
    if (men > 0) facts.push(men === 1 ? W.beat[0] : say(W.beat[1], men));
    const caught = [...f.events].reverse().find((e): e is Extract<SimEvent, { type: 'catch' }> => e.type === 'catch' && e.receiverId === f.id);
    if (caught && !pitched) {
      // Where he was down, not the gain as ruled: a house rule can score a catch from anywhere.
      const ran = f.states[f.states.length - 1]?.result?.yards ?? f.yards;
      const after = Math.round(ran) - Math.round(caught.yards);
      if (after >= c.minAfterCatch) facts.push(say(W.afterCatch, after));
      else if (caught.yards >= c.minAir) facts.push(say(W.air, Math.round(caught.yards)));
    }
    const mph = topMph(f.states, f.id, c.speedMs);
    if (mph >= c.minMph) facts.push(say(W.mph, Math.round(mph * 10) / 10));
  }
  return { name: f.name, headline: f.headline, facts: facts.slice(0, c.facts) };
}
