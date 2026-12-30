/**
 * What a simmed season teaches the men you moved (pure). A man at a new position learns it by playing there
 * (`fit` familiarity: 600 snaps), and only games you played on the field used to count: ten simmed seasons taught him
 * nothing. When the year ends, his snaps in its simmed games are added, read off the season's own film of who played
 * where (`Tape.usage`: real snaps, not a share of the chart's). Games you played credit theirs as they end and are not
 * on that film, so nothing counts twice. The film is the regular season's.
 */
import { depthDataOf, recordSnaps, repsOf } from '../franchise/chart/chart';
import { CHART_SLOTS, isRoleSlot, type ChartSlot } from '../franchise/chart/config';
import { DEFAULT_FIT_CONFIG, homePosition, learnOutlook } from '../franchise/fit';
import { roleOf, type Moment } from '../franchise/career/record';
import { pinTable } from '../franchise/pins';
import type { Position } from '../franchise/positions';
import type { FranchiseState, PlayerId } from '../franchise/types';
import type { LeagueSeason } from './season';
import { checkpointIn } from './store/rewind';
import { useKeyOf, type UsageTape } from './usage/record';

export interface MovedSnapsConfig {
  /**
   * Every man in the league learns a position his staff plays him at, not only the men you moved (`learningThere`). It changes how those
   * men play in later seasons, so it moves league results: off (docs/decisions/move_to_position.md).
   */
  everyone: boolean;
}
export const DEFAULT_MOVED_SNAPS: MovedSnapsConfig = { everyone: false };

export interface MovedSnaps { id: PlayerId; position: Position; snaps: number }

/**
 * Is he learning this position by your doing: listed away from where he learned the game, pinned there, on a chart you
 * saved there, or with snaps there already (your chart is built anew every offseason; what he began goes on). Only games you play
 * and this rule write snaps, so in a league nobody touched it is never true; a game you play starts both teams' men.
 */
export function learningThere(state: FranchiseState, id: PlayerId, pos: Position): boolean {
  if (state.players[id]?.trainedAt !== undefined || (repsOf(state, id)[pos] ?? 0) > 0) return true;
  const at = (s: ChartSlot): boolean => !!CHART_SLOTS[s] && !isRoleSlot(s) && CHART_SLOTS[s].position === pos;
  if (Object.values(pinTable(state)).some((pins) => pins.some((p) => p.id === id && at(p.slot)))) return true;
  return Object.values(depthDataOf(state).teams).some((t) => Object.values(t.packages).some((pc) =>
    (Object.entries(pc) as [ChartSlot, PlayerId[]][]).some(([s, ids]) => at(s) && ids.includes(id))));
}

/** The snaps on this film of men away from their own position, by man and position (whole order: id, then position). */
export function movedSnaps(state: FranchiseState, film: UsageTape | undefined, cfg: MovedSnapsConfig = DEFAULT_MOVED_SNAPS): MovedSnaps[] {
  const sum = new Map<string, MovedSnaps>();
  for (const [k, [n]] of Object.entries(film?.p ?? {})) {
    const { id, slot } = useKeyOf(k), p = state.players[id], spec = CHART_SLOTS[slot as ChartSlot];
    if (!p || !spec || !(n > 0) || spec.position === homePosition(p)) continue;
    const key = `${id}|${spec.position}`, cur = sum.get(key);
    if (cur) cur.snaps += n; else sum.set(key, { id, position: spec.position, snaps: n });
  }
  return [...sum.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, m]) => m).filter((m) => cfg.everyone || learningThere(state, m.id, m.position));
}

/** The franchise with a finished season's simmed snaps learned, and a "learned it" moment for each man who got there. */
export function learnMoved(state: FranchiseState, season: Pick<LeagueSeason, 'tape' | 'year'>, cfg: MovedSnapsConfig = DEFAULT_MOVED_SNAPS): { state: FranchiseState; moments: [PlayerId, Moment][] } {
  const snaps = movedSnaps(state, season.tape.usage, cfg);
  if (!snaps.length) return { state, moments: [] };
  const next = recordSnaps(state, snaps), moments: [PlayerId, Moment][] = [];
  for (const s of snaps) {
    const p = state.players[s.id]!, left = (f: FranchiseState) => learnOutlook(p, s.position, { reps: repsOf(f, s.id) }), now = left(next);
    if (left(state).repsLeft > 0 && now.repsLeft <= 0) moments.push([s.id, { k: 'learned', y: season.year, pos: s.position, ovr: now.now }]);
  }
  return { state: next, moments };
}

/** How far he is at a position: snaps that count, of how many, and this season's simmed ones, which count when it ends. */
export interface MoveProgress { position: Position; snaps: number; of: number; soon: number }

/** His progress at a position away from his own; null at his own, once he has learned it, or when his snaps there don't count (a man only his staff moved). */
export function moveProgress(state: FranchiseState, id: PlayerId, pos: Position): MoveProgress | null {
  const p = state.players[id], of = DEFAULT_FIT_CONFIG.familiarity.repsToLearn;
  if (!p || homePosition(p) === pos || !learningThere(state, id, pos)) return null;
  const snaps = Math.round(repsOf(state, id)[pos] ?? 0);
  if (snaps >= of) return null;
  const cp = checkpointIn(state), film = cp && cp.year === state.clock.year ? cp.season.tape.usage : undefined;
  const soon = movedSnaps(state, film).find((m) => m.id === id && m.position === pos)?.snaps ?? 0;
  return { position: pos, snaps, of, soon };
}

/** "240 of 600 snaps at RB (+44 when the season ends)": and what this season's simmed games will add. */
export function progressWords(m: MoveProgress): string {
  const base = `${m.snaps} of ${m.of} snaps at ${m.position}`;
  return m.soon ? `${base} (+${m.soon} when the season ends)` : base;
}

/**
 * The line for his card and his page: where he stands at the position he is moved to (where his team plays him, else
 * where he is listed). Null as `moveProgress`.
 */
export function learningLine(state: FranchiseState, id: PlayerId): string | null {
  const p = state.players[id];
  if (!p) return null;
  const role = roleOf(state, id)?.pos, pos = role && role !== homePosition(p) ? role : p.position, m = moveProgress(state, id, pos);
  return m ? progressWords(m) : null;
}
