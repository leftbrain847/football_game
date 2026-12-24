/**
 * The drive story: two between-plays cards on the game screen. When a drive ends, a strip sums it up (`driveCard`);
 * before a snap that matters (3rd or 4th down, goal to go, the first snap in the red zone) a strip says what's at
 * stake with one counted fact (`downCard`). Every number is counted from the snaps folded in with `addDriveSnap`:
 * nothing is estimated or invented.
 *
 * Pure: no DOM, no clock, no random. The screen folds each scrimmage snap in at the whistle (never a try's snap: it
 * isn't a drive's play), asks `driveCard` when a drive may have ended, then calls `closeDrive` after a kick or at the
 * half, and asks `downCard` before the next snap.
 *
 * To turn it off: don't call it. It reads the game and changes nothing in it.
 */
import type { SeriesOutcome, Team } from '../../../engine/src';
import { downAndDistance } from '../frame';

/** The game clock at a moment: the quarter (overtime periods count on past regulation) and the seconds left in it. */
export interface DriveClock {
  quarter: number;
  secondsLeft: number;
}

export type SnapKind = 'run' | 'pass';

/** What one scrimmage snap adds to a drive. */
export interface DriveSnap {
  /** Who had the ball (0: you). */
  offense: Team;
  /** Down, distance and yards to the goal line before the snap. */
  down: number;
  distance: number;
  yardsToGoal: number;
  /** Yards the play made. */
  yards: number;
  outcome: SeriesOutcome;
  kind: SnapKind;
  /** The clock when the play began and after it (null: a game without a clock). */
  start: DriveClock | null;
  after: DriveClock | null;
}

export interface Drive {
  offense: Team;
  snaps: readonly DriveSnap[];
  /** Ended from outside (`closeDrive`: a kick, a half): the next snap starts a new drive, whoever takes it. */
  closed: boolean;
}

/** [converted, tried]. */
export type Conversions = readonly [number, number];
export interface DownTally { third: Conversions; fourth: Conversions }

/** Plain JSON: the drive under way and each team's money downs so far this game (by team): the last down (`fourth`) and the one before it (`third`). */
export interface DriveStory {
  drive: Drive | null;
  downs: readonly [DownTally, DownTally];
}

/** How a drive ended. */
export type DriveResult = 'touchdown' | 'fieldGoal' | 'missedFieldGoal' | 'punt' | 'interception' | 'fumble' | 'downs' | 'safety' | 'half' | 'regulation' | 'game' | 'blockedPunt' | 'blockedFieldGoal';

/** What the screen knows about a drive's end that its last snap doesn't say. */
export interface DriveEnd {
  /** A kick or a whistle that ended the drive. Ignored when the last snap itself ended it (a score or a turnover). */
  by?: 'fieldGoal' | 'missedFieldGoal' | 'blockedFieldGoal' | 'punt' | 'blockedPunt' | 'half' | 'regulation' | 'game';
  /** Whose drive ended: given, a drive of the other team's gets no card. */
  offense?: Team;
  /** The clock after the kick or at the whistle, for time of possession. */
  clock?: DriveClock | null;
}

/** The snap coming up. */
export interface NextSnap {
  offense: Team;
  down: number;
  distance: number;
  yardsToGoal: number;
  /** The clock, when there is one: a drive from before the half isn't counted as this one. */
  clock?: DriveClock | null;
}

export interface DriveStoryWords {
  /** By team: whose drive. */
  drive: readonly [string, string];
  results: Record<DriveResult, string>;
  /** [one, many]. */
  plays: readonly [string, string];
  yards: readonly [string, string];
  runs: readonly [string, string];
  passes: readonly [string, string];
  firstDowns: readonly [string, string];
  possession: string;
  /** "{yards}-yd {kind}". */
  biggest: string;
  kinds: Record<SnapKind, string>;
  /** "{Down} down" for the money downs, by the down's own number (a league can play five). */
  downs: readonly string[];
  kickers: { money: string; goal: string; close: string };
  /** By team, "{made} of {tried}" on "{down}". */
  conversions: readonly [string, string];
  /** "{plays} {playWord}, {yards} {yardWord} this drive". */
  soFar: string;
}

export interface DriveStoryConfig {
  /** Regulation quarters (the league's `clock.quarters`): the half and overtime are read from it. */
  quarters: number;
  /** A drive of fewer snaps than this gets no card, unless points were scored on it. */
  minPlays: number;
  /** A touchdown counts as a first down, as the pro box score counts it. */
  touchdownIsFirstDown: boolean;
  /** The downs in a series (`sport.series.downsPerSeries`): the last two are the money downs. */
  lastDown: number;
  /** The red zone: this many yards from the goal line or nearer. */
  closeYds: number;
  /** A conversion count is shown once the team has tried this many this game (this one not counted). */
  minAttempts: { third: number; fourth: number };
  /** "This drive" is shown (goal to go, red zone) once the drive has this many snaps. */
  minSoFarPlays: number;
  words: DriveStoryWords;
}

export const DEFAULT_DRIVE_STORY: DriveStoryConfig = {
  quarters: 4,
  minPlays: 3,
  touchdownIsFirstDown: true,
  lastDown: 4,
  closeYds: 20,
  minAttempts: { third: 2, fourth: 1 },
  minSoFarPlays: 2,
  words: {
    drive: ['Your drive', 'Their drive'],
    results: {
      touchdown: 'Touchdown',
      fieldGoal: 'Field goal',
      missedFieldGoal: 'Missed field goal',
      punt: 'Punt',
      interception: 'Interception',
      fumble: 'Fumble',
      downs: 'Turnover on downs',
      safety: 'Safety',
      half: 'End of half',
      regulation: 'End of regulation',
      blockedPunt: 'Blocked punt',
      blockedFieldGoal: 'Blocked field goal',
      game: 'End of game',
    },
    plays: ['play', 'plays'],
    yards: ['yard', 'yards'],
    runs: ['run', 'runs'],
    passes: ['pass', 'passes'],
    firstDowns: ['first down', 'first downs'],
    possession: 'time',
    biggest: 'Longest: {yards}-yd {kind}',
    kinds: { run: 'run', pass: 'pass' },
    downs: ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'],
    kickers: { money: '{down} down', goal: 'Goal to go', close: 'Inside the {yds}' },
    conversions: ['{made} of {tried} on {down} down today', 'They are {made} of {tried} on {down} down today'],
    soFar: '{plays} {playWord}, {yards} {yardWord} this drive',
  },
};

const noDowns = (): DownTally => ({ third: [0, 0], fourth: [0, 0] });
export const newDriveStory = (): DriveStory => ({ drive: null, downs: [noDowns(), noDowns()] });

/** The snap's outcome when it ends the possession, as a drive result (null: the drive goes on). */
const ENDS: Record<SeriesOutcome, DriveResult | null> = {
  continue: null,
  firstDown: null,
  touchdown: 'touchdown',
  safety: 'safety',
  turnoverOnDowns: 'downs',
  interception: 'interception',
  fumbleLost: 'fumble',
};

/** 1: first half, 2: second half, 3: overtime. A drive never runs from one into the next. */
const segment = (quarter: number, quarters: number): number => (quarter > quarters ? 3 : quarter > Math.ceil(quarters / 2) ? 2 : 1);

/** Whether `drive` is still the one `offense` has going at `clock`. */
function underWay(drive: Drive | null, offense: Team, clock: DriveClock | null, c: DriveStoryConfig): drive is Drive {
  const last = drive?.snaps[drive.snaps.length - 1];
  if (!drive || !last || drive.closed || drive.offense !== offense || ENDS[last.outcome]) return false;
  return !clock || !last.start || segment(clock.quarter, c.quarters) === segment(last.start.quarter, c.quarters);
}

/** Fold one scrimmage snap in (a new story; the one given is untouched). */
export function addDriveSnap(story: DriveStory, snap: DriveSnap, c: DriveStoryConfig = DEFAULT_DRIVE_STORY): DriveStory {
  const drive: Drive = underWay(story.drive, snap.offense, snap.start, c)
    ? { ...story.drive, snaps: [...story.drive.snaps, snap] }
    : { offense: snap.offense, snaps: [snap], closed: false };
  const which = snap.down === c.lastDown - 1 ? 'third' : snap.down === c.lastDown ? 'fourth' : null;
  if (!which) return { ...story, drive };
  // Converted: the line to gain was reached. (A house rule that replays the down still counts as a try.)
  const made = snap.outcome === 'firstDown' || snap.outcome === 'touchdown' ? 1 : 0;
  const downs: [DownTally, DownTally] = [story.downs[0], story.downs[1]];
  const was = downs[snap.offense][which];
  downs[snap.offense] = { ...downs[snap.offense], [which]: [was[0] + made, was[1] + 1] };
  return { drive, downs };
}

/** End the drive under way from outside (after its card: a punt, a field goal, the half). */
export function closeDrive(story: DriveStory): DriveStory {
  return story.drive && !story.drive.closed ? { ...story, drive: { ...story.drive, closed: true } } : story;
}

/**
 * Game seconds from `a` to `b`. A later quarter means `a`'s ran out, and the new one starts with the clock stopped, so
 * only what was left of `a`'s counts.
 */
const elapsed = (a: DriveClock, b: DriveClock): number => (b.quarter === a.quarter ? Math.max(0, a.secondsLeft - b.secondsLeft) : b.quarter > a.quarter ? a.secondsLeft : 0);

/** Time of possession in seconds, the gaps between snaps included; null when any snap has no clock. */
function possessionSeconds(snaps: readonly DriveSnap[], end: DriveClock | null): number | null {
  let total = 0;
  let prev: DriveClock | null = null;
  for (const s of snaps) {
    if (!s.start || !s.after) return null;
    total += (prev ? elapsed(prev, s.start) : 0) + elapsed(s.start, s.after);
    prev = s.after;
  }
  return prev && end ? total + elapsed(prev, end) : total;
}

/** `M:SS`. */
const mmss = (seconds: number): string => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const fill = (t: string, v: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
const word = (n: number, forms: readonly [string, string]): string => (Math.abs(n) === 1 ? forms[0] : forms[1]);
const count = (n: number, forms: readonly [string, string]): string => `${n} ${word(n, forms)}`;

/** Yards as the result banners said them: each play rounded, an interception or lost fumble gaining the offense nothing. */
const gainOf = (s: DriveSnap): number => (s.outcome === 'interception' || s.outcome === 'fumbleLost' ? 0 : Math.round(s.yards));

export interface DriveStat {
  value: string;
  label: string;
}

export interface DriveCard {
  team: Team;
  result: DriveResult;
  /** "Your drive" / "Their drive". */
  label: string;
  /** The result in words. */
  title: string;
  plays: number;
  yards: number;
  /** Time of possession `m:ss` (null without a clock). */
  time: string | null;
  runs: number;
  passes: number;
  firstDowns: number;
  /** The longest gain (null: no play gained). */
  biggest: { yards: number; kind: SnapKind } | null;
  /** The big numbers: plays, yards, time (when there's a clock). */
  stats: DriveStat[];
  /** The small print: the run and pass split with the first downs, then the longest gain. */
  detail: string[];
}

/**
 * The summary of the drive that just ended: null while it goes on, once it's closed, when it's the other team's
 * (`end.offense`), or when it was shorter than `minPlays` and nobody scored on it.
 */
export function driveCard(story: DriveStory, end: DriveEnd = {}, c: DriveStoryConfig = DEFAULT_DRIVE_STORY): DriveCard | null {
  const drive = story.drive;
  const last = drive?.snaps[drive.snaps.length - 1];
  if (!drive || !last || drive.closed || (end.offense !== undefined && end.offense !== drive.offense)) return null;
  const result = ENDS[last.outcome] ?? end.by ?? null;
  if (!result) return null;
  const plays = drive.snaps.length;
  const scored = result === 'touchdown' || result === 'fieldGoal' || result === 'safety';
  if (plays < c.minPlays && !scored) return null;

  const W = c.words;
  let yards = 0, runs = 0, firstDowns = 0;
  let biggest: DriveCard['biggest'] = null;
  for (const s of drive.snaps) {
    const gain = gainOf(s);
    yards += gain;
    if (s.kind === 'run') runs += 1;
    if (s.outcome === 'firstDown' || (s.outcome === 'touchdown' && c.touchdownIsFirstDown)) firstDowns += 1;
    if (gain > 0 && gain > (biggest?.yards ?? 0)) biggest = { yards: gain, kind: s.kind };
  }
  const passes = plays - runs;
  const seconds = possessionSeconds(drive.snaps, end.clock ?? null);
  const time = seconds === null ? null : mmss(seconds);
  const stats: DriveStat[] = [
    { value: String(plays), label: word(plays, W.plays) },
    { value: String(yards), label: word(yards, W.yards) },
    ...(time === null ? [] : [{ value: time, label: W.possession }]),
  ];
  const detail = [
    // What there was none of is left out.
    ([[runs, W.runs], [passes, W.passes], [firstDowns, W.firstDowns]] as const).filter(([n]) => n > 0).map(([n, w]) => count(n, w)).join(' · '),
    ...(biggest ? [fill(W.biggest, { yards: biggest.yards, kind: W.kinds[biggest.kind] })] : []),
  ];
  return { team: drive.offense, result, label: W.drive[drive.offense], title: W.results[result], plays, yards, time, runs, passes, firstDowns, biggest, stats, detail };
}

export type DownStake = 'third' | 'fourth' | 'goal' | 'close';

export interface DownCard {
  team: Team;
  stake: DownStake;
  /** "Third down", "Inside the 20" … */
  kicker: string;
  /** "3rd & 7", "1st & Goal". */
  title: string;
  /** One counted fact, or null until there's enough to count. */
  fact: string | null;
}

/** The card for the snap coming up: only the last two downs (3rd and 4th), goal to go, or the drive's first snap in the red zone. */
export function downCard(story: DriveStory, next: NextSnap, c: DriveStoryConfig = DEFAULT_DRIVE_STORY): DownCard | null {
  const snaps = underWay(story.drive, next.offense, next.clock ?? null, c) ? story.drive.snaps : [];
  const money = next.down >= c.lastDown - 1;
  const goal = next.distance >= next.yardsToGoal;
  const gettingClose = next.yardsToGoal <= c.closeYds && !snaps.some((s) => s.yardsToGoal <= c.closeYds);
  if (!money && !goal && !gettingClose) return null;

  const stake: DownStake = next.down === c.lastDown ? 'fourth' : money ? 'third' : goal ? 'goal' : 'close';
  const W = c.words;
  const name = W.downs[next.down - 1] ?? `${next.down}th`;
  let fact: string | null = null;
  if (stake === 'third' || stake === 'fourth') {
    const [made, tried] = story.downs[next.offense][stake];
    if (tried >= c.minAttempts[stake]) fact = fill(W.conversions[next.offense], { made, tried, down: name.toLowerCase() });
  } else if (snaps.length >= c.minSoFarPlays) {
    const plays = snaps.length;
    const yards = snaps.reduce((n, s) => n + gainOf(s), 0);
    fact = fill(W.soFar, { plays, playWord: word(plays, W.plays), yards, yardWord: word(yards, W.yards) });
  }
  return { team: next.offense, stake, kicker: money ? fill(W.kickers.money, { down: name }) : stake === 'goal' ? W.kickers.goal : fill(W.kickers.close, { yds: c.closeYds }), title: downAndDistance(next.down, next.distance, next.yardsToGoal), fact };
}
