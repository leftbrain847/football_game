/**
 * Film Room deep links (#241 item 5b, docs/decisions/film_room.md): what a row elsewhere in the insight section names
 * (a team, a concept, a season range, a down, a distance) as the Film Room's filters, carried on its route
 * (`{ k: 'film', filter }`). Opened with `nav.go`, so it's a page of its own and Back returns to the row. Pure: no DOM,
 * no state; the Film Room applies the filter (src/client/insight/filmroom.ts).
 */
import type { Fact, Dictionary, QueryColumn } from '../../league/warehouse';
import type { Vocabulary } from '../../league/insight';
import type { ExploreState } from './explore';
import type { FilmState } from './filmroom';

/** A link's filters: any part of the Film Room's state (the rest as a fresh Film Room has it). */
export type FilmFilter = Partial<FilmState>;

/** Only run and pass concepts are in the Film Room's Concept list (kicks are never listed). */
const scrimmage = (v: Vocabulary, family: string): boolean => { const k = v.familyKind(family); return k === 'run' || k === 'pass'; };

/**
 * A fact's snaps: its seasons (a shift, the span it moved over; took over or appeared, from its season on; faded,
 * up to its season) and, for a concept's fact, the concept. One end of a range reads `FILM_UI.span` seasons from it.
 */
export function factFilm(f: Fact, v: Vocabulary): FilmFilter {
  const fromSeason = typeof f.evidence.fromSeason === 'number' ? f.evidence.fromSeason : null;
  const seasons: FilmFilter = f.kind === 'shifted' && fromSeason !== null ? { from: fromSeason, to: f.season } : f.kind === 'faded' ? { to: f.season } : { from: f.season };
  return { ...seasons, ...(f.influence === 'family' && scrimmage(v, f.subject) ? { family: f.subject } : {}) };
}

/** A team's snaps, either side of the ball; one season when the page is about one. */
export const teamFilm = (team: string, season?: number): FilmFilter => ({ team, side: 'either', ...(season !== undefined ? { from: season, to: season } : {}) });

/** A concept's snaps (null: not a run or pass concept, which the Film Room doesn't list). */
export const familyFilm = (family: string, v: Vocabulary): FilmFilter | null => (scrimmage(v, family) ? { family } : null);

/** Explore's filters the Film Room has no filter for, in words (the link says they're left out). */
const NOT_IN_FILM: [keyof ExploreState, string][] = [['type', 'run or pass'], ['zone', 'field zone'], ['call', 'defensive call'], ['body', 'ball carrier'], ['move', 'carrier\'s move']];

/**
 * An Explore question as the Film Room's filters: seasons, offense or defense (the Film Room takes one team: with
 * both, the offense), a run or pass concept, down, distance. `left`: what didn't carry, in words.
 */
export function exploreFilm(s: ExploreState, dict: Dictionary, v: Vocabulary): { filter: FilmFilter; left: string[] } {
  const left = NOT_IN_FILM.filter(([k]) => s[k] !== null && s[k] !== undefined).map(([, w]) => w);
  const off = s.off !== null ? dict.teams[s.off] ?? null : null, def = s.def !== null ? dict.teams[s.def] ?? null : null;
  if (off !== null && def !== null) left.push('defense');
  const fam = s.family !== null ? dict.families[s.family] ?? null : null;
  if (fam !== null && !scrimmage(v, fam)) left.push('concept');
  const filter: FilmFilter = {
    ...(s.from !== null ? { from: s.from } : {}),
    ...(s.to !== null ? { to: s.to } : {}),
    ...(off !== null ? { team: off, side: 'off' as const } : def !== null ? { team: def, side: 'def' as const } : {}),
    ...(fam !== null && scrimmage(v, fam) ? { family: fam } : {}),
    ...(s.down !== null ? { down: s.down } : {}),
    ...(s.dist !== null ? { dist: s.dist } : {}),
  };
  return { filter, left };
}

/**
 * One Explore row's snaps: the question's filters with the row's group set (a concept, a team on that side, a season,
 * a down, a distance). Null: the group isn't one the Film Room filters by.
 */
export function exploreRowFilm(base: FilmFilter, col: QueryColumn, key: number, dict: Dictionary, v: Vocabulary): FilmFilter | null {
  switch (col) {
    case 'family': { const f = dict.families[key]; return f !== undefined && scrimmage(v, f) ? { ...base, family: f } : null; }
    case 'off': case 'def': { const t = dict.teams[key]; return t !== undefined ? { ...base, team: t, side: col } : null; }
    case 'season': return { ...base, from: key, to: key };
    case 'down': return key > 0 ? { ...base, down: key } : null;
    case 'dist': return { ...base, dist: key };
    default: return null;
  }
}
