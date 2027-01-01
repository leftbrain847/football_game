/**
 * What your coach takes from a game you played (docs/decisions/hidden_parts.md, "Exhibitions change how your team is
 * coached"): your snaps are his film (src/league/livefilm.ts), so he calls more of what worked. This is his own chooser
 * (`playWeights`) before that film and after it, and the calls it moved most. Pure; it changes nothing.
 */
import { ratesOf } from '../league/adapt/speed';
import { DEFAULT_GAME_CONFIG, deepMerge, type GameConfig } from '../../engine/src';
import type { FranchiseState, TeamId } from '../franchise/types';
import { filmNow } from '../league/myseason/played';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../league/config';
import { leagueOf } from '../league/saved';
import { ruledOf } from '../league/world';
import { situationOf } from '../league/adapt/epa';
import { staffBefore, withSeasonFilm } from '../league/adapt/learn';
import { programLegal } from '../league/adapt/legality/view';
import { playWeights, type Belief, type Situation, type TeamStaff } from '../league/adapt/staff';
import { liveFilmsOf, untaped, withLiveFilm, type LiveFilm } from '../league/livefilm';
import { situationWords } from './coach_suggest';
import { liveStaffOf } from './staff_calls';

export const LEARNED = {
  /** Lines told, the biggest first. */
  max: 3,
  /** A call that moved by less than this share isn't told. */
  least: 0.03,
};

/** One call he will make more (or less) of in a situation: its share of his calls there, before and after. */
export interface LearnedCall { play: string; name: string; where: string; was: number; now: number }

/** Every situation his film keeps apart, each as one spot in it. */
function situations(base: GameConfig): Map<string, Situation> {
  const out = new Map<string, Situation>(), c = base.defenseCaller;
  for (let down = 1; down <= base.sport.series.downsPerSeries; down++) for (const distance of [c.shortYardageYds, (c.shortYardageYds + c.longYardageYds) / 2, c.longYardageYds]) {
    const sit = { down, distance, yardsToGoal: 50 }, k = situationOf(sit, base);
    if (!out.has(k)) out.set(k, sit);
  }
  return out;
}

/** The calls that moved between two states of one staff's film, the biggest first; a play's biggest only. */
export function callsMoved(before: TeamStaff, after: TeamStaff, base: GameConfig, cfg = LEARNED): LearnedCall[] {
  const all: LearnedCall[] = [];
  for (const [k, sit] of situations(base)) {
    const a = playWeights(before, sit, base), b = playWeights(after, sit, base);
    after.book.forEach((e, i) => { if (programLegal(e.program, base)) all.push({ play: e.program.id, name: e.program.name || e.program.id, where: situationWords(k, base), was: a[i] ?? 0, now: b[i] ?? 0 }); });
  }
  const seen = new Set<string>();
  return all.filter((x) => Math.abs(x.now - x.was) >= cfg.least).sort((x, y) => Math.abs(y.now - y.was) - Math.abs(x.now - x.was) || (x.play < y.play ? -1 : 1))
    .filter((x) => !seen.has(x.play) && !!seen.add(x.play)).slice(0, cfg.max);
}

type Films = Readonly<Record<string, LiveFilm>>;
/** Your team's film of games you played, by year. */
export const yourFilm = (state: FranchiseState, me: TeamId): Films | undefined => liveFilmsOf(state)?.[me];

/** This year's games in it: a card about them goes when the year does. */
export const gamesIn = (f: Films | undefined, year: number): number => f?.[String(year)]?.games ?? 0;

/** The rules his calls are made under in the league's own games: the sim's settings with the league's rules on top. */
export const simRules = (state: FranchiseState): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, ruledOf({ rules: leagueOf(state)?.rules ?? {} }, DEFAULT_LEAGUE_SIM_CONFIG).game.engine as GameConfig);

/** What `state`'s film taught your coach since `before`, everything else as it stands; none in a league without staffs. */
export function coachLearned(state: FranchiseState, me: TeamId, before: Films | undefined): LearnedCall[] {
  const s = liveStaffOf(state, me, me)?.staff, tape = filmNow(state), year = state.clock.year, now = yourFilm(state, me);
  if (!s) return [];
  // Everything he knows today, a season game once: it is on the league's tape and in your film both.
  const after = withLiveFilm(tape ? (s.learning ? staffBefore(s, tape, undefined, ratesOf(state)) : withSeasonFilm(s, tape, undefined, ratesOf(state))) : s, untaped(now), year);
  return callsMoved(withoutFilm(after, since(before, now)), after, simRules(state));
}

/** The film `now` has over `before`, year by year. */
function since(before: Films | undefined, now: Films | undefined): Pick<LiveFilm, 'plays' | 'defense'>[] {
  const less = (a: Readonly<Record<string, Belief>>, b: Readonly<Record<string, Belief>> = {}): Record<string, Belief> => Object.fromEntries(Object.entries(a).map(([k, v]): [string, Belief] => [k, [v[0] - (b[k]?.[0] ?? 0), v[1] - (b[k]?.[1] ?? 0)]]));
  return Object.entries(now ?? {}).map(([y, f]) => ({ plays: less(f.plays, before?.[y]?.plays), defense: less(f.defense, before?.[y]?.defense) }));
}
/** A staff as it was without that film. */
function withoutFilm(staff: TeamStaff, films: readonly Pick<LiveFilm, 'plays' | 'defense'>[]): TeamStaff {
  const beliefs = { ...staff.beliefs }, defense = { ...staff.defense };
  for (const f of films) for (const [to, from] of [[beliefs, f.plays], [defense, f.defense]] as const) for (const [k, v] of Object.entries(from)) if (v[0]) { const o = to[k] ?? [0, 0]; to[k] = [Math.max(0, o[0] - v[0]), o[1] - v[1]]; }
  return { ...staff, beliefs, defense };
}
