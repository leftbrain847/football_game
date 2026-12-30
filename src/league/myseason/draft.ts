/**
 * The draft room every offseason (J, 2026-12-06). A season-loop run stops when the season is over (`SeasonStop.draft`)
 * with the finished season as the file's checkpoint; the draft room is the offseason's draft as it opens
 * (`draftOpening`: the same class, order and AI boards the league would use), and the picks made there are kept in the
 * file (`extra.seasonDraft`). The offseason then runs with them (`YearJob.draft` → `afterSeason`): the person's picks as
 * made, the AI's for everyone else, and every pick still to make (Auto-draft for me) the AI's, the same draft the
 * league would have run. Pure.
 */
import { draftOf, isDraftDone, type DraftPick } from '../../franchise/draft';
import type { FranchiseState } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { withFedPicks } from '../offseason';
import { resumeYear } from '../runner';
import { checkpointIn, SEASON_DRAFT_KEY, yearWorld } from '../store/rewind';
import { draftOpening } from '../world';
import { summerOf } from './summer';

/** The draft room's picks for the offseason after season `year`; `done` once the room's last pick is in. */
export interface SeasonDraft { year: number; picks: DraftPick[]; done: boolean }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The draft room's picks for the offseason after `year` (null: none made). */
export function seasonDraftOf(state: FranchiseState, year: number): SeasonDraft | null {
  const v = state.extra?.[SEASON_DRAFT_KEY];
  return isObj(v) && v['year'] === year && Array.isArray(v['picks']) ? { year, picks: v['picks'] as DraftPick[], done: v['done'] === true } : null;
}

/** The franchise with the draft room's picks kept (null: none). */
export function withSeasonDraft(state: FranchiseState, d: SeasonDraft | null): FranchiseState {
  const extra = { ...state.extra };
  if (d) extra[SEASON_DRAFT_KEY] = d; else delete extra[SEASON_DRAFT_KEY];
  return { ...state, extra };
}

/** The season the file stands at the end of (its checkpoint has the champion crowned), or null. */
export function seasonOver(state: FranchiseState): number | null {
  const cp = checkpointIn(state);
  return cp && cp.year === state.clock.year && cp.season.champion !== null ? cp.year : null;
}

/**
 * The draft room for the offseason after the file's finished season: the draft as it opens, the picks made so far put
 * back, the person's team his. Throws when the season isn't over.
 */
export function draftRoomOf(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): FranchiseState {
  const cp = checkpointIn(state), year = seasonOver(state);
  if (!cp || year === null) throw new Error('the season isn’t over yet');
  const j = resumeYear(yearWorld(state), cfg, cp.season);
  const open = { ...draftOpening(j.start, j.season, j.ruled, j.cfg, undefined, undefined, summerOf(state, year) ?? undefined), userTeamId: state.userTeamId };
  const made = seasonDraftOf(state, year);
  return made?.picks.length ? withFedPicks(open, made.picks) : open;
}

/** The draft room's state as the file keeps it: its picks, and whether the last is in. */
export function seasonDraftFrom(room: FranchiseState, year: number): SeasonDraft {
  const d = draftOf(room);
  return { year, picks: d ? [...d.picks] : [], done: !!d && isDraftDone(d) };
}
