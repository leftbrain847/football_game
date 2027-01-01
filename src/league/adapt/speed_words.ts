/**
 * Adaptation speed in words (./speed.ts, docs/decisions/adaptation_speed.md): what each choice does, for the rules
 * screen, and what a season was played at, for its record and the trends. Every size said here is the one the code
 * uses (`DEFAULT_SPEED_CONFIG`; test/client/speed_screen.test.ts). Pure.
 */
import { ADAPT_SIDES, PLAYOFFS, trimSpeed, type AdaptSide, type AdaptSpeed, type LeagueSpeed, type SpeedStamp } from './speed';

export const SPEED_LABEL: Record<AdaptSpeed, string> = { off: 'Off', slow: 'Slow', normal: 'Normal', fast: 'Fast' };
export const SIDE_LABEL: Record<AdaptSide, string> = { offense: 'Offenses', defense: 'Defenses' };

/** What a choice does, one plain line (two at 390 px, so the Apply bar never sits on it). */
export const SPEED_SAYS: Record<AdaptSide, Record<AdaptSpeed, string>> = {
  offense: {
    off: 'No new plays, and no change in what they call, whatever works.',
    slow: 'Half the new plays and copying, and half as quick to follow what works.',
    normal: 'New plays every offseason, copying what works, and calling more of it.',
    fast: 'Twice the new plays, far more copying, and twice as quick to follow what works.',
  },
  defense: {
    off: 'Same schemes and calls, whatever beats them. New plays keep fooling them.',
    slow: 'Schemes move half as far each offseason. New plays fool them for longer.',
    normal: 'Schemes move toward what holds up, calls follow the film, and new plays stop fooling them.',
    fast: 'Schemes move twice as far each offseason. New plays fool them for less time.',
  },
};

/** When a change is felt. */
export const SPEED_WHEN = {
  league: 'Film counts this way from the next game. New plays and schemes change in the next offseason.',
  setup: 'From season 1.',
  /** Switched off with a season under way. */
  offNow: (side: AdaptSide): string => `${SIDE_LABEL[side]} switched off during a season go back to what they knew on opening day.`,
  always: 'At Off they still play, sub, draft and trade. Speed also sets how fast each side changes its mind about which players it wants.',
  dials: 'Speed is the whole league’s; these dials are each coach’s own. New plays, copying and scheme drift multiply with it: an invent rate of 1 in a league at Slow tries as many as 0.5 does at Normal.',
} as const;

/** The setting as a line for a list of what's bent: "Offenses adapt slowly". Normal says nothing. */
export function speedLines(s: LeagueSpeed | undefined): string[] {
  const t = trimSpeed(s);
  return ADAPT_SIDES.flatMap((side) => (t[side] === undefined ? [] : [`${SIDE_LABEL[side]} ${{ off: 'don’t adapt', slow: 'adapt slowly', normal: 'adapt as ever', fast: 'adapt fast' }[t[side]!]}`]));
}

export interface SpeedEdit { side: AdaptSide; label: string; before: string; after: string; week: number }

const NORMAL: readonly ['normal', 'normal'] = ['normal', 'normal'];
/** The speeds in force when a season ended. */
export const speedsAfter = (speeds: readonly SpeedStamp[] | undefined, before: readonly [AdaptSpeed, AdaptSpeed] = NORMAL): readonly [AdaptSpeed, AdaptSpeed] => {
  const last = speeds?.at(-1);
  return last ? [last[1], last[2]] : before;
};

/** Each change of speed in a season, against the season before (`before`: how that one ended), in the order they were made. A season with no record was Normal throughout. */
export function speedEdits(speeds: readonly SpeedStamp[] | undefined, before: readonly [AdaptSpeed, AdaptSpeed] = NORMAL): SpeedEdit[] {
  const out: SpeedEdit[] = [];
  let was = before;
  for (const [week, offense, defense] of speeds?.length && speeds[0]![0] <= 1 ? speeds : [[1, ...NORMAL] as SpeedStamp, ...(speeds ?? [])]) {
    const now = [offense, defense] as const;
    ADAPT_SIDES.forEach((side, i) => { if (now[i] !== was[i]) out.push({ side, label: `${SIDE_LABEL[side]} adapt`, before: SPEED_LABEL[was[i]!], after: SPEED_LABEL[now[i]!], week }); });
    was = now;
  }
  return out;
}
/** When in a season a change was made: "from week 5", "in the playoffs". */
export const weekFrom = (week: number): string => (week >= PLAYOFFS ? 'in the playoffs' : `from week ${week}`);
/** "Slow", or "Slow from week 5". */
export const speedEditAfter = (e: Pick<SpeedEdit, 'after' | 'week'>): string => (e.week > 1 ? `${e.after} ${weekFrom(e.week)}` : e.after);
