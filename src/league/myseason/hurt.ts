/**
 * Who is hurt right now, for the screens (pure). In season the injuries live with the season (its ledger, in the file's
 * checkpoint), not on the players, so a screen that read `Player.injury` showed only what was left over from last year
 * while the games sat this week's hurt. Nothing here changes the franchise: a chart edit must not store them.
 */
import { teamChart } from '../../franchise/chart/chart';
import { PACKAGES, type PackageId } from '../../franchise/chart/config';
import { injuryWords } from '../../franchise/career/memory';
import { overall } from '../../franchise/player';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { isOut, type SeasonInjury } from '../injury';
import { PLAYOFF_WEEK } from '../season';
import { checkpointIn } from '../store/rewind';
import { withCharts } from '../usage/inseason';

export interface HurtNow {
  id: PlayerId;
  /** What it is, in words. */
  what: string;
  /** Weeks he still misses. */
  weeks: number;
  /** He misses everything left of the season, a playoff run included. */
  season: boolean;
}

/** Everyone out of the next game, by player. Between seasons: what the players carry into the next one. */
export function hurtNow(state: FranchiseState): ReadonlyMap<PlayerId, HurtNow> {
  const out = new Map<PlayerId, HurtNow>(), cp = checkpointIn(state);
  if (cp && cp.year === state.clock.year) {
    const s = cp.season, next = cp.bracket?.next;
    if (s.champion !== null) return out;
    // Weeks of football left, the next one included.
    const left = next ? s.rounds - ((next.week ?? PLAYOFF_WEEK + 1) - PLAYOFF_WEEK) + 1 : s.schedule.weeks - s.week + s.rounds;
    const latest = new Map<PlayerId, SeasonInjury>();
    for (const i of next?.injuries ?? s.injuries) latest.set(i.id, i);
    for (const [id, i] of latest) if (isOut(i) && state.players[id]) out.set(id, { id, what: injuryWords(i.kind), weeks: i.left, season: i.left >= left });
    return out;
  }
  for (const [id, p] of Object.entries(state.players)) if (p.injury && p.injury.weeksOut > 0) out.set(id, { id, what: injuryWords(p.injury.kind), weeks: p.injury.weeksOut, season: false });
  return out;
}

/** "out 3 weeks", "out for the season". */
export const outWords = (h: Pick<HurtNow, 'weeks' | 'season'>): string => (h.season ? 'out for the season' : `out ${h.weeks} week${h.weeks === 1 ? '' : 's'}`);

/** One man's, for his card and his page: "Out 3 weeks: hamstring strain". Null: he isn't hurt. */
export function hurtLine(state: FranchiseState, id: PlayerId): string | null {
  const h = hurtNow(state).get(id), w = h ? outWords(h) : '';
  return h ? `${w.charAt(0).toUpperCase()}${w.slice(1)}: ${h.what}` : null;
}

/** Groups a man starts in to be called a starter: not the ones on for a few snaps (goal line, short yardage, dime). */
const STARTS_IN: readonly PackageId[] = ['off_base', 'def_base', 'def_nickel', 'st_fg', 'st_punt', 'st_kr', 'st_pr'];

export interface TeamHurt extends HurtNow {
  /** He starts (`STARTS_IN`). */
  starter: boolean;
  /**
   * The man on the field in his place, in the first group he starts in: whoever joins the eleven once he is out of it,
   * wherever the others shift. Absent when that depends on who is lined up first (then the game settles it).
   */
  by?: PlayerId;
}

/** Who a group sends out: each spot in turn takes its first listed man who isn't out or taken, as a game fills them (`personnelFor`). */
function onField(lists: readonly (readonly PlayerId[])[], out: (id: PlayerId) => boolean): Set<PlayerId> {
  const used = new Set<PlayerId>();
  for (const l of lists) { const id = l.find((x) => !out(x) && !used.has(x)); if (id) used.add(id); }
  return used;
}

/** A team's hurt men, starters first, then the better man. The chart is the one the team plays now. */
export function teamHurt(state: FranchiseState, team: TeamId): TeamHurt[] {
  const hurt = hurtNow(state), roster = state.rosters[team];
  const mine = roster && hurt.size ? roster.active.filter((id) => hurt.has(id)) : [];
  if (!mine.length) return [];
  const cp = checkpointIn(state), season = cp && cp.year === state.clock.year ? cp.season.charts?.[team] : undefined;
  const chart = teamChart(season ? withCharts(state, { [team]: season }) : state, team);
  const listsOf = (pkg: PackageId): readonly PlayerId[][] => PACKAGES[pkg].slots.map((s) => [...(chart.packages[pkg][s] ?? [])]);
  const joins = (id: PlayerId, lists: readonly PlayerId[][]): PlayerId | null => {
    const before = onField(lists, (x) => x !== id && hurt.has(x)), after = [...onField(lists, (x) => hurt.has(x))].filter((x) => !before.has(x));
    return after.length === 1 ? after[0]! : null;
  };
  const worth = (id: PlayerId): number => overall(state.players[id]!);
  return mine.map((id): TeamHurt => {
    const pkg = STARTS_IN.find((p) => listsOf(p).some((l) => l[0] === id));
    if (!pkg) return { ...hurt.get(id)!, starter: false };
    const lists = listsOf(pkg), by = joins(id, lists), other = joins(id, [...lists].reverse());
    return { ...hurt.get(id)!, starter: true, ...(by && by === other ? { by } : {}) };
  }).sort((a, b) => Number(b.starter) - Number(a.starter) || worth(b.id) - worth(a.id) || (a.id < b.id ? -1 : 1));
}
