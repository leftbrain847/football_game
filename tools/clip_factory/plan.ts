/**
 * The clip's cut: one play at full speed from the TV angle, then its moment again, close and slow, when there is room.
 * Pure: the page (page.ts) films it frame by frame, sound.mjs lays the sound to it.
 */
import type { ReplayReel } from '../../src/game/replay_reel';

export interface PlanConfig {
  fps: number;
  /** The clip's length, seconds: never under, never over. */
  minS: number;
  maxS: number;
  /** The formation before the snap, and the hold after the play ends, seconds. */
  leadS: number;
  holdS: number;
  /** The second look: its speed (a share of real time), seconds of play before and after the moment, the least worth showing (real seconds). */
  slow: number;
  beforeS: number;
  afterS: number;
  minSlowS: number;
  /** A play that ends as the ball is caught (within `caughtLastS`): cut away this soon after, and finish on a still of the catch this long. The ball is dead then and drops, which would look like a drop. */
  caughtLastS: number;
  caughtHoldS: number;
  stillS: number;
}

export const DEFAULT_PLAN: PlanConfig = { fps: 30, minS: 6, maxS: 15, leadS: 1.1, holdS: 1.2, slow: 0.4, beforeS: 1.3, afterS: 0.9, minSlowS: 2.5, caughtLastS: 0.4, caughtHoldS: 0.1, stillS: 1.2 };

/** A stretch of the play: sim ms from the lined-up state, at `speed`, from the TV angle or close on the star. */
export interface Shot { from: number; to: number; speed: number; view: 'tv' | 'close'; /** Seconds the last picture stays. */ still?: number }
export interface Plan { shots: Shot[]; seconds: number; /** The moment, and the end of the play: sim ms. */ momentMs: number; endMs: number }

export interface PlayEvent { ms: number; type: string; who: string | null }

/** Every event of the snap once, in order, in ms from the lined-up state. */
export function eventsOf(reel: Pick<ReplayReel, 'views' | 'start' | 'config'>): PlayEvent[] {
  const out: PlayEvent[] = [], seen = new Set<string>();
  reel.views.forEach((v, k) => {
    for (const e of v.events) {
      const x = e as unknown as Record<string, unknown>, key = `${e.type}@${e.timeMs}`;
      if (k < reel.start || seen.has(key)) continue;
      seen.add(key);
      const who = x['receiverId'] ?? x['carrierId'] ?? x['scorerId'] ?? x['defenderId'] ?? null;
      out.push({ ms: (k - reel.start) * reel.config.sim.tickMs, type: e.type, who: typeof who === 'string' ? who : null });
    }
  });
  return out;
}

/** The moment to look at again: the ball knocked loose or picked off, else the last man beaten, else the catch, else the end. */
export function momentOf(events: readonly PlayEvent[], endMs: number): number {
  const last = (...types: string[]): number | undefined => events.filter((e) => types.includes(e.type)).at(-1)?.ms;
  return last('looseBall') ?? last('interception', 'fumble') ?? last('brokenTackle') ?? last('catch') ?? last('touchdown', 'tackle') ?? endMs;
}

export function planOf(events: readonly PlayEvent[], endMs: number, cfg: PlanConfig = DEFAULT_PLAN): Plan {
  const momentMs = momentOf(events, endMs);
  const live: Shot = { from: -cfg.leadS * 1000, to: endMs + cfg.holdS * 1000, speed: 1, view: 'tv' };
  const caught = events.filter((e) => e.type === 'catch' || e.type === 'interception').at(-1), still = caught && endMs - caught.ms <= cfg.caughtLastS * 1000 ? cfg.stillS : 0;
  if (still) live.to = endMs + cfg.caughtHoldS * 1000;
  const liveS = (live.to - live.from) / 1000, room = cfg.maxS - liveS - still, shots = [live];
  const wantS = (cfg.beforeS + cfg.afterS) / cfg.slow, slowS = Math.min(wantS, room, endMs / 1000 / cfg.slow);
  let seconds = liveS;
  if (slowS >= cfg.minSlowS) {
    // Never past the end of the play: a touchdown catch ends it, and the ball he drops after would look like a drop.
    const k = slowS / wantS, playMs = slowS * cfg.slow * 1000;
    const from = Math.max(0, Math.min(momentMs - cfg.beforeS * 1000 * k, endMs - playMs));
    shots.push({ from, to: from + playMs, speed: cfg.slow, view: 'close', ...(still ? { still } : {}) });
    seconds += slowS + still;
  } else if (still) { live.to = endMs + cfg.holdS * 1000; seconds = (live.to - live.from) / 1000; }
  if (seconds < cfg.minS) { live.to += (cfg.minS - seconds) * 1000; seconds = cfg.minS; }
  return { shots, seconds, momentMs, endMs };
}

export const quarterWords = (q: number): string => (q > 4 ? (q === 5 ? 'OT' : `OT${q - 4}`) : `Q${q}`);

/** Whom the close look follows: the man it was knocked loose from (the hit is the story, not the man who fell on it), else the star. */
export const followOf = (events: readonly PlayEvent[], star: string | null): string | null => events.filter((e) => e.type === 'looseBall').at(-1)?.who ?? star;
