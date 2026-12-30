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
import { weekGames } from '../../franchise/season';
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
    // Weeks of football left for his team, the next one included (in the playoffs, the rounds after its last).
    const played = (team: TeamId): number => Math.max(0, ...(cp.bracket?.games ?? []).filter((g) => g.home === team || g.away === team).map((g) => g.round));
    const left = (team: TeamId): number => (next ? s.rounds - played(team) : s.schedule.weeks - s.week + s.rounds);
    const latest = new Map<PlayerId, SeasonInjury>();
    for (const i of next?.injuries ?? s.injuries) latest.set(i.id, i);
    for (const [id, i] of latest) if (isOut(i) && state.players[id]) out.set(id, { id, what: injuryWords(i.kind), weeks: i.left, season: i.left >= left(i.team) });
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
   * The man on the field in his place, in the first group he starts in: whoever joins the eleven with every hurt man out
   * of it, wherever the others shift, each named once. Absent when that depends on who is lined up first (then the game
   * settles it), and in a week with no game.
   */
  by?: PlayerId;
}

/** Who a group sends out: each spot in turn takes its first listed man who isn't out or taken, as a game fills them (`personnelFor`). */
function onField(lists: readonly (readonly PlayerId[])[], out: ReadonlySet<PlayerId>): PlayerId[] {
  const used = new Set<PlayerId>();
  for (const l of lists) { const id = l.find((x) => !out.has(x) && !used.has(x)); if (id) used.add(id); }
  return [...used].sort();
}

/** Who joins a group's eleven with these men out of it; null when it isn't the same whichever spot is filled first. */
function joining(lists: readonly (readonly PlayerId[])[], out: ReadonlySet<PlayerId>): PlayerId[] | null {
  const heads = new Set(onField(lists, new Set())), back = [...lists].reverse();
  let first: PlayerId[] | null = null;
  for (let k = 0; k < lists.length; k++) for (const l of [lists, back]) {
    const got = onField([...l.slice(k), ...l.slice(0, k)], out).filter((id) => !heads.has(id));
    if (first && first.join() !== got.join()) return null;
    first = got;
  }
  return first;
}

/** Does the team play in the season's next week? True with no season under way. In the playoffs: whether the next game is its own. */
export function playsNext(state: FranchiseState, team: TeamId): boolean {
  const cp = checkpointIn(state);
  if (!cp || cp.year !== state.clock.year) return true;
  const s = cp.season, next = cp.bracket?.next;
  if (next) return next.home === team || next.away === team;
  return s.week >= s.schedule.weeks || weekGames(s.schedule, s.week + 1).some((g) => g.home === team || g.away === team);
}

/** A team's hurt men, starters first, then the better man. The chart is the one the team plays now. */
export function teamHurt(state: FranchiseState, team: TeamId): TeamHurt[] {
  const hurt = hurtNow(state), roster = state.rosters[team];
  const mine = roster && hurt.size ? roster.active.filter((id) => hurt.has(id)) : [];
  if (!mine.length) return [];
  const cp = checkpointIn(state), season = cp && cp.year === state.clock.year ? cp.season.charts?.[team] : undefined;
  const chart = teamChart(season ? withCharts(state, { [team]: season }) : state, team), out = new Set(hurt.keys());
  const listsOf = (pkg: PackageId): readonly PlayerId[][] => PACKAGES[pkg].slots.map((s) => [...(chart.packages[pkg][s] ?? [])]);
  const worth = (id: PlayerId): number => overall(state.players[id]!), pos = (id: PlayerId): string => state.players[id]?.position ?? '';
  const rows = mine.map((id): TeamHurt & { pkg?: PackageId } => {
    const pkg = STARTS_IN.find((p) => listsOf(p).some((l) => l[0] === id));
    return { ...hurt.get(id)!, starter: !!pkg, ...(pkg ? { pkg } : {}) };
  }).sort((a, b) => Number(b.starter) - Number(a.starter) || worth(b.id) - worth(a.id) || (a.id < b.id ? -1 : 1));
  const named = new Set<PlayerId>();
  if (playsNext(state, team)) for (const pkg of STARTS_IN) {
    const here = rows.filter((r) => r.pkg === pkg);
    if (!here.length) continue;
    const lists = listsOf(pkg), free = joining(lists, out)?.filter((id) => !named.has(id));
    // Each man who comes in goes to one hurt man whose spot lists him, his own position first.
    for (const same of [true, false]) for (const r of here) {
      const by = r.by ? undefined : free?.find((id) => (pos(id) === pos(r.id)) === same && lists.some((l) => l[0] === r.id && l.includes(id)));
      if (by) { r.by = by; named.add(by); free!.splice(free!.indexOf(by), 1); }
    }
  }
  return rows.map(({ pkg: _pkg, ...r }) => r);
}

/**
 * The franchise with nobody hurt, for what a chart says about itself (its problems to fix): the hurt sit and the others
 * shift on their own, so an injury is no mistake in the chart, and the ones kept on the players are last year's.
 */
export function wellAgain(state: FranchiseState): FranchiseState {
  if (!Object.values(state.players).some((p) => p.injury)) return state;
  return { ...state, players: Object.fromEntries(Object.entries(state.players).map(([id, p]) => [id, p.injury ? { ...p, injury: null } : p])) };
}
