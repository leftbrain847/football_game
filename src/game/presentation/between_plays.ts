/**
 * Which cards go up between plays (docs/decisions/next_gameplay.md, lane PT): the drive that just ended, the two men to
 * watch as a drive starts, or what's at stake on a money down. Ordinary snaps get none, so the rhythm holds.
 *
 * It follows the game from its own record (`GameState.log`): snaps played on the screen are folded in with their down
 * and distance (`noteSnap`); a snap simmed past it (Sim drive) shows up in the log unfolded, and from then on nothing
 * is said that would need it ("2 of 5 on third down today"). Pure: no DOM, no clock.
 */
import type { TeamLineup } from '../../franchise/bridge';
import { isReturnRecord, RETURN_PLAY_ID } from '../next/ki_return_game';
import type { GameState, PlayRecord } from '../session';
import { addDriveSnap, closeDrive, DEFAULT_DRIVE_STORY, downCard, driveCard, newDriveStory, type DownCard, type DriveCard, type DriveClock, type DriveEnd, type DriveSnap, type DriveStory, type DriveStoryConfig } from './drive_story';
import { DEFAULT_MATCHUP, keyMatchup, type MatchupCard, type MatchupConfig } from './matchup';

export interface BetweenPlaysConfig {
  /** How long each card stays up unless the next play is called first (real ms). */
  ms: { drive: number; matchup: number; down: number };
  story: DriveStoryConfig;
  matchup: MatchupConfig;
}

export const DEFAULT_BETWEEN_PLAYS: BetweenPlaysConfig = {
  ms: { drive: 4200, matchup: 5200, down: 3200 },
  story: DEFAULT_DRIVE_STORY,
  matchup: DEFAULT_MATCHUP,
};

export interface BetweenPlays {
  story: DriveStory;
  /** Scrimmage snaps of the log accounted for. */
  snaps: number;
  /** Every scrimmage snap of the game was folded in: the counts are the game's. */
  whole: boolean;
  /** The drive under way was joined after it began (watched, simmed or picked up part-way): it gets no summary. */
  joined: boolean;
  /** Matchups shown this game. */
  shown: readonly string[];
  /** The moment the cards were last picked for: the same line-up again (Change play, a timeout) shows nothing new. */
  at: string;
}

const KICKS = ['punt', 'fieldGoal', 'extraPoint', 'kickoff'];
const isTry = (r: PlayRecord): boolean => r.headline.startsWith('Try ');
/** A snap from scrimmage: not a kick, not a kick run back, not a try. */
const isSnap = (r: PlayRecord): boolean => !KICKS.includes(r.playId) && !isReturnRecord(r) && !isTry(r);
const snapsIn = (log: readonly PlayRecord[]): number => log.reduce((n, r) => n + (isSnap(r) ? 1 : 0), 0);

/** From the game as it stands. `plays`: how many it has run, in the log or not (a game picked up part-way is not counted whole). */
export function startBetween(log: readonly PlayRecord[] = [], plays = 0): BetweenPlays {
  const snaps = snapsIn(log);
  return { story: newDriveStory(), snaps, whole: snaps === 0 && plays === 0, joined: false, shown: [], at: '' };
}

/** Snaps the log has that were never folded in (simmed past): the drive under way isn't known whole any more. */
function caughtUp(b: BetweenPlays, snaps: number): BetweenPlays {
  return snaps === b.snaps ? b : { ...b, story: { ...b.story, drive: null }, snaps, whole: false };
}

/**
 * A scrimmage snap played on the screen, over: `log` is the game's record with it in; `opens`: it was its drive's first.
 * A try's snap is not passed.
 */
export function noteSnap(b: BetweenPlays, snap: DriveSnap, opens: boolean, log: readonly PlayRecord[], c: BetweenPlaysConfig = DEFAULT_BETWEEN_PLAYS): BetweenPlays {
  const now = snapsIn(log);
  // The log has no new snap (a league step that stood in for one the log refused was a kick): nothing to count.
  if (now === b.snaps) return b;
  const was = caughtUp(b, now - 1);
  const story = addDriveSnap(was.story, snap, c.story);
  return { ...was, story, snaps: now, joined: story.drive?.snaps.length === 1 ? !opens : was.joined };
}

export type BetweenCard = { kind: 'drive'; ms: number; card: DriveCard } | { kind: 'matchup'; ms: number; card: MatchupCard } | { kind: 'down'; ms: number; card: DownCard };

/** The kick that ended the drive: the last one since its last snap that wasn't a try or a kickoff. */
function kickOf(log: readonly PlayRecord[]): DriveEnd['by'] | null {
  for (let i = log.length - 1; i >= 0 && !isSnap(log[i]!); i--) {
    const { playId, headline } = log[i]!, blocked = log[i]!.blocked === true || headline.endsWith('blocked');
    // A punt run back on the screen is one record, the return's.
    if (playId === RETURN_PLAY_ID.punt) return 'punt';
    if (playId === 'punt') return blocked ? 'blockedPunt' : 'punt';
    if (playId === 'fieldGoal') return headline === 'Field goal good' ? 'fieldGoal' : blocked ? 'blockedFieldGoal' : 'missedFieldGoal';
  }
  return null;
}

const ENDED = ['touchdown', 'safety', 'turnoverOnDowns', 'interception', 'fumbleLost'];

/** The cards for the snap being called, in order, and the story after them. The same moment again: `b` itself back. */
export function betweenPlays(b: BetweenPlays, g: Pick<GameState, 'log' | 'series' | 'try' | 'box'> & { clock?: DriveClock | null }, lineups: readonly [TeamLineup, TeamLineup] | null, c: BetweenPlaysConfig = DEFAULT_BETWEEN_PLAYS): { next: BetweenPlays; cards: BetweenCard[] } {
  const at = `${g.log.length}|${g.try ? 'try' : ''}`;
  if (at === b.at) return { next: b, cards: [] };
  let next: BetweenPlays = { ...caughtUp(b, snapsIn(g.log)), at };
  const cards: BetweenCard[] = [];
  const clock = g.clock ? { quarter: g.clock.quarter, secondsLeft: g.clock.secondsLeft } : null;
  const drive = next.story.drive, last = drive?.snaps[drive.snaps.length - 1];
  if (drive && last && !drive.closed) {
    const half = Math.ceil(c.story.quarters / 2), was = last.start?.quarter ?? 0, now = clock?.quarter ?? 0;
    const by = kickOf(g.log) ?? (was <= half && now > half ? 'half' as const : was <= c.story.quarters && now > c.story.quarters ? 'regulation' as const : null);
    if (by || ENDED.includes(last.outcome)) {
      const card = driveCard(next.story, { ...(by ? { by } : {}) }, c.story);
      if (card && !next.joined) cards.push({ kind: 'drive', ms: c.ms.drive, card });
      next = { ...next, story: closeDrive(next.story) };
    }
  }
  if (g.try) return { next, cards };
  const d = g.series.drive;
  if (d.plays === 0 && lineups) {
    const card = keyMatchup({ lineups, offense: d.offense, box: g.box, shown: next.shown }, c.matchup);
    if (card) {
      cards.push({ kind: 'matchup', ms: c.ms.matchup, card });
      next = { ...next, shown: [...next.shown, card.key] };
    }
  }
  if (cards.length === 0) {
    const story = { ...c.story, ...(next.whole ? {} : { minAttempts: { third: Infinity, fourth: Infinity } }), ...(next.joined ? { minSoFarPlays: Infinity } : {}) };
    const card = downCard(next.story, { offense: d.offense, down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal, clock }, story);
    if (card) cards.push({ kind: 'down', ms: c.ms.down, card });
  }
  return { next, cards };
}
