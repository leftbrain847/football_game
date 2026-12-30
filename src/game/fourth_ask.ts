/**
 * Fourth down in a league game is yours to call (J, 2026-12-30): what your staff would do, the league's own win odds for
 * each choice, and Go / Field goal / Punt. The staff's say and the odds come from the run (`GameRun.fourthDown`, the numbers
 * the staff itself weighs); this turns them into words. Off as shipped: your staff decides and nothing says so, as before.
 * Computer teams, and your side while you watch or sim, are never asked. Pure.
 */
import type { FourthDownCall } from '../../engine/src';
import type { FourthAdvice } from '../league/match';

export interface FourthAskConfig {
  /** Ask you on your fourth downs in a league game. */
  enabled: boolean;
  words: {
    /** "{call}": what the staff would do. */
    staff: string;
    calls: Record<FourthDownCall | 'kneel', string>;
    /** The buttons' names. */
    buttons: Record<FourthDownCall, string>;
    /** Under a button: the chance to win after it. */
    odds: string;
    /** Under Field goal: how far, and its chance. */
    kick: string;
    /** Under a button when there are no odds. */
    plain: Record<'go' | 'punt', string>;
    /** The odds in a line. They are the league's: an average offense and kicker, where Field goal's own chance is your man's. */
    tossUp: string;
    best: string;
    names: Record<FourthDownCall, string>;
    /** No odds: overtime, or a league without the film for them. */
    overtime: string;
    noFilm: string;
  };
}

export const DEFAULT_FOURTH_ASK: FourthAskConfig = {
  enabled: false,
  words: {
    staff: 'Your staff would {call}',
    calls: { go: 'go for it', punt: 'punt', fieldGoal: 'kick the field goal', kneel: 'take a knee' },
    buttons: { go: 'Go for it', punt: 'Punt', fieldGoal: 'Field goal' },
    odds: '{n}% to win',
    kick: '{yds} yd · {n}% good',
    plain: { go: 'pick a play', punt: 'give it to them deep' },
    tossUp: 'For an average team it’s a toss-up: {a} or {b}',
    best: 'Best for an average team: {a}',
    names: { go: 'go', punt: 'punt', fieldGoal: 'kick' },
    overtime: 'No win odds in overtime',
    noFilm: 'No win odds yet in this league',
  },
};

export interface FourthButton {
  call: FourthDownCall;
  label: string;
  /** Lines under the name, in order. */
  lines: string[];
  /** What your staff would do. */
  staff: boolean;
}

export interface FourthAsk {
  staff: string;
  odds: string;
  buttons: FourthButton[];
}

const ORDER: readonly FourthDownCall[] = ['go', 'fieldGoal', 'punt'];
const fill = (t: string, v: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
/** A chance in whole percent; never a flat 0 or 100, which would say it is settled. */
const pct = (p: number): string => (p < 0.005 ? '<1' : p > 0.995 ? '>99' : String(Math.round(p * 100)));

/** The question for a fourth down of yours, or null when there is nothing to choose (one call on the menu). */
export function fourthAsk(f: FourthAdvice, overtime: boolean, c: FourthAskConfig = DEFAULT_FOURTH_ASK): FourthAsk | null {
  const W = c.words, menu = ORDER.filter((o) => f.allowed.includes(o));
  if (menu.length < 2) return null;
  const buttons = menu.map((call): FourthButton => ({
    call, label: W.buttons[call], staff: call === f.call,
    lines: [
      ...(f.odds ? [fill(W.odds, { n: pct(f.odds.wp[call]) })] : []),
      ...(call === 'fieldGoal' ? [fill(W.kick, { yds: Math.round(f.kick.yards), n: pct(f.kick.chance) })] : f.odds ? [] : [W.plain[call]]),
    ],
  }));
  const wp = f.odds?.wp, best = wp ? [...menu].sort((a, b) => wp[b] - wp[a]) : [];
  const odds = !f.odds ? (overtime ? W.overtime : W.noFilm) : fill(f.odds.tossUp ? W.tossUp : W.best, { a: W.names[best[0]!], b: W.names[best[1]!] });
  return { staff: fill(W.staff, { call: W.calls[f.kneel ? 'kneel' : f.call] }), odds, buttons };
}
