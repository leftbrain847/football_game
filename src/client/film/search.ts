/**
 * One snap search with two views (docs/decisions/film_room.md): Count (Explore's groups and measures) and Watch (the
 * Film Room's list) filter the same snaps from one state, so flipping the switch keeps the filters. A filter only one
 * view has is kept in the state, shown greyed on the other and named there, never silently dropped. Pure.
 */
import type { Dictionary, ListSort, Measure, QueryColumn, ResultKind } from '../../league/warehouse';
import type { ExploreState } from '../insight/explore';
import type { FilmState } from '../insight/filmroom';

export type SearchMode = 'count' | 'watch';

export interface SearchState {
  from: number | null;
  to: number | null;
  /** A team's key and its side of the ball; `vs`: the team on the other side (Count, with a side picked). */
  team: string | null;
  side: 'off' | 'def' | 'either';
  vs: string | null;
  /** Concept and defensive call, by their dictionary keys. */
  family: string | null;
  call: string | null;
  type: number | null;
  down: number | null;
  dist: number | null;
  zone: number | null;
  body: number | null;
  move: number | null;
  result: ResultKind | null;
  area: string | null;
  pkg: string | null;
  sort: ListSort;
  group: QueryColumn;
  bySeason: boolean;
  measure: Measure;
  count: 'plays' | 'moves';
}

export const freshSearch = (): SearchState => ({
  from: null, to: null, team: null, side: 'either', vs: null, family: null, call: null, type: null, down: null, dist: null, zone: null, body: null, move: null,
  result: null, area: null, pkg: null, sort: 'grade', group: 'family', bySeason: false, measure: 'epaPerPlay', count: 'plays',
});

export const SEARCH_WORDS = {
  count: 'Count',
  watch: 'Watch',
  watchOnly: 'Watch only',
  countOnly: 'Count only',
  otherView: (m: SearchMode, n: number): string => `${n} more filter${n === 1 ? '' : 's'} in ${m === 'count' ? 'Watch' : 'Count'}`,
  oneTeam: 'Watch filters one team',
  pickSide: 'Count needs Offense or Defense',
  noMoveResult: 'Not when counting carrier moves',
  notApplied: (names: string[]): string => `Set but not applied here: ${names.join(', ')}. Reset clears them.`,
  latest: (n: number): string => `With no range picked, Watch reads the latest ${n} seasons; Count reads them all.`,
};

export type FilterKey = 'team' | 'vs' | 'call' | 'type' | 'zone' | 'body' | 'move' | 'result' | 'area' | 'pkg';

const NAMES: Record<FilterKey, string> = {
  team: 'team (either side)', vs: 'opponent', call: 'defensive call', type: 'run or pass', zone: 'field zone', body: 'ball carrier', move: 'carrier\'s move',
  result: 'result', area: 'where they lined up', pkg: 'package',
};

/** Why a view can't apply a filter (whether or not it is set), or null when it can. */
export function unsupported(k: FilterKey, mode: SearchMode, s: Pick<SearchState, 'side' | 'count'>): string | null {
  if (mode === 'watch') {
    if (k === 'vs') return SEARCH_WORDS.oneTeam;
    return k === 'call' || k === 'type' || k === 'zone' || k === 'body' || k === 'move' ? SEARCH_WORDS.countOnly : null;
  }
  if (k === 'team') return s.side === 'either' ? SEARCH_WORDS.pickSide : null;
  if (k === 'result') return s.count === 'moves' ? SEARCH_WORDS.noMoveResult : null;
  return k === 'area' || k === 'pkg' ? SEARCH_WORDS.watchOnly : null;
}

/** The set filters this view leaves out, in words. */
export function notApplied(s: SearchState, mode: SearchMode): string[] {
  return (Object.keys(NAMES) as FilterKey[])
    .filter((k) => s[k] !== null && unsupported(k, mode, s) !== null && !(k === 'vs' && (s.team === null || s.side === 'either')))
    .map((k) => NAMES[k]);
}

/** The Watch list's state. */
export const toFilm = (s: SearchState): FilmState => ({
  from: s.from, to: s.to, team: s.team, side: s.side, down: s.down, dist: s.dist, family: s.family, result: s.result, area: s.area, pkg: s.pkg, sort: s.sort,
});

/** A Film Room state (or a link's part of one) over a fresh search. */
export function fromFilm(f: Partial<FilmState>, under: SearchState = freshSearch()): SearchState {
  return { ...under, ...f };
}

const at = (list: readonly string[], key: string | null): number | null => { const i = key === null ? -1 : list.indexOf(key); return i < 0 ? null : i; };

/** The Count question's state. */
export function toExplore(s: SearchState, dict: Pick<Dictionary, 'teams' | 'families' | 'calls'>): ExploreState {
  const team = s.side === 'either' ? null : at(dict.teams, s.team), vs = s.team === null || s.side === 'either' ? null : at(dict.teams, s.vs);
  return {
    from: s.from, to: s.to, type: s.type, down: s.down, dist: s.dist, zone: s.zone,
    off: s.side === 'off' ? team : s.side === 'def' ? vs : null,
    def: s.side === 'def' ? team : s.side === 'off' ? vs : null,
    family: at(dict.families, s.family), call: at(dict.calls, s.call), body: s.body, move: s.move,
    result: s.count === 'moves' ? null : s.result,
    group: s.group, bySeason: s.bySeason, measure: s.measure, count: s.count,
  };
}

/** A Count question as the search (what the Watch view can't filter stays in it). */
export function fromExplore(e: ExploreState, dict: Pick<Dictionary, 'teams' | 'families' | 'calls'>, under: SearchState = freshSearch()): SearchState {
  const key = (list: readonly string[], i: number | null): string | null => (i === null ? null : list[i] ?? null);
  const off = key(dict.teams, e.off), def = key(dict.teams, e.def);
  return {
    ...under,
    from: e.from, to: e.to, type: e.type, down: e.down, dist: e.dist, zone: e.zone, body: e.body, move: e.move ?? null,
    team: off ?? def, side: off !== null ? 'off' : def !== null ? 'def' : 'either', vs: off !== null ? def : null,
    family: key(dict.families, e.family), call: key(dict.calls, e.call), result: e.result ?? null,
    group: e.group, bySeason: e.bySeason, measure: e.measure, count: e.count ?? 'plays',
  };
}
