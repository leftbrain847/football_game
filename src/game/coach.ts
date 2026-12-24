/**
 * The coaching note: one line after a snap on what your move or your throw did, computed from the engine's events
 * and a few facts the screen takes as the play runs (how soon the man was going to reach you as you made your move,
 * how open the receiver had been and was at the release, where the ball arrived against him and the coverage). Shown
 * in the tutorial, and (`inGames`) as a quiet line after your snaps in practice and quick play.
 *
 * Pure: no DOM, no clock. Every fact comes from the engine's state and events; nothing is guessed.
 */
import { headingOf, threatOf, type MoveKind, type MovesConfig, type PlayState, type ResolvedConfig, type SimEvent } from '../../engine/src';
import type { CatchDot } from './controls';

/** What the screen notes as the play runs (in play order). */
export type CoachInput =
  /** Your carrier's move as the engine played it: how long until the man reached him at that moment (null: nobody
   *  close enough), and the carrier's yards from the line of scrimmage then. */
  | { kind: 'move'; move: MoveKind; timeMs: number; contactMs: number | null; ydsAt: number }
  /** You asked for a move (gesture or key) at this play time, whether or not the engine could still play it; `ready`:
   *  no earlier move was still cooling down then. */
  | { kind: 'press'; move: MoveKind; timeMs: number; ready: boolean }
  /** The release: how open the target was then (0–1), and the most open he had been, and when. */
  | { kind: 'release'; receiverId: string; timeMs: number; open: number; peakOpen: number; peakAtMs: number }
  /** The ball arriving: how far it landed behind the receiver along his run (negative: out in front of him), and the
   *  nearest defender to where it landed, yards. `offYds`: how far from him it landed, any way. */
  | { kind: 'arrive'; receiverId: string; behindYds: number; coverYds: number; offYds?: number };

export interface CoachConfig {
  /** Show the note after your snaps outside the tutorial too (practice, quick play), as a quiet line. */
  inGames: boolean;
  /** How long the quiet line stays up in a game, ms. */
  gameMs: number;
  /** A press the engine never played (no move event within `matchMs` after it) with the tackle within `lateMs` of
   *  it: he already had you, too late. */
  press: { matchMs: number; lateMs: number; heldMs: number };
  /** Late: the receiver had been at least `openAtLeast` open, was under `closedBelow` at the release, and his best
   *  moment was at least `minMs` before it. */
  late: { openAtLeast: number; closedBelow: number; minMs: number };
  /** A defender this close to where the ball landed: into coverage, yards. */
  coverYds: number;
  /** The ball landed at least this far behind the receiver (along his run): behind him, yards. */
  behindYds: number;
  /** …or this far out in front of him: overthrown, yards. */
  aheadYds: number;
  /** A touch ball caught at least this far downfield: over the top, yards. */
  overTopYds: number;
  /** A bullet caught with a defender this close to where it landed: a tight window, yards. */
  tightYds: number;
  /** The words. In `gain`, `{beat}` is the move's word and `{yds}` the yards gained after it (shown when 1 or more). */
  words: {
    beat: Partial<Record<MoveKind, string>>;
    gain: string;
    late: Partial<Record<MoveKind, string>>;
    lateAny: string;
    early: string;
    nobody: string;
    cooldown: string;
    wonAnyway: string;
    picked: string;
    lateThrow: string;
    coverage: string;
    behind: string;
    ahead: string;
    dropped: string;
    batted: string;
    overTop: string;
    tight: string;
    caughtLate: string;
    caughtBehind: string;
    onTarget: string;
  };
}

export const DEFAULT_COACH: CoachConfig = {
  inGames: true,
  gameMs: 2400,
  press: { matchMs: 120, lateMs: 400, heldMs: 320 },
  late: { openAtLeast: 0.6, closedBelow: 0.35, minMs: 250 },
  coverYds: 1.6,
  behindYds: 1.2,
  aheadYds: 2,
  overTopYds: 15,
  tightYds: 2.2,
  words: {
    beat: { juke: 'Juke beat him', truck: 'Trucked him', spin: 'Spun free', stiffArm: 'Stiff-arm beat him', hurdle: 'Over the top of him' },
    gain: '{beat}: +{yds} yd',
    late: {
      truck: "Trucked too late: he'd already wrapped you",
      juke: 'Juked too late: he was already on you',
      spin: 'Spun too late: he was already on you',
      stiffArm: 'Stiff-arm too late: he was already on you',
      hurdle: 'Hurdled too late: he was already on you',
    },
    lateAny: 'Too late: he was already on you',
    early: 'Too early: flick when the cue lights',
    nobody: 'Nobody close enough: wait for the cue',
    cooldown: 'Still on your last move: one move, then wait for the cue',
    wonAnyway: 'Well timed: he won that one anyway',
    picked: 'Into coverage: picked off',
    lateThrow: 'Late: the window closed',
    coverage: 'Into coverage',
    behind: 'Behind him',
    ahead: 'Overthrown: out in front of him',
    dropped: 'On him, but it didn’t stick',
    batted: 'Batted down: throw past raised hands, or over them',
    overTop: 'Touch over the top: nice',
    tight: 'Bullet into a tight window: nice',
    caughtLate: 'Caught, but late: let it go sooner',
    caughtBehind: 'Caught, but behind him: lead him',
    onTarget: 'On time, on target',
  },
};

/** Which note it is (the words' key in `CoachConfig.words`), so a quarter's notes can be counted (src/game/quarter_report.ts). */
export type CoachKey = Exclude<keyof CoachConfig['words'], 'gain' | 'lateAny'>;

export interface CoachNote {
  text: string;
  tone: 'good' | 'bad' | 'plain';
  /** Which note it is (`late` covers a move made after the man had him). */
  key?: CoachKey;
  /** The move the note is about (move notes only). */
  move?: MoveKind;
}

type Ev<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;
type In<K extends CoachInput['kind']> = Extract<CoachInput, { kind: K }>;

/** A move's timing window (null for the moves that need no man: burst, protect, slide). */
const windowOf = (moves: Pick<MovesConfig, 'moves'>, m: MoveKind) => moves.moves[m]?.window ?? null;
const lastOf = <T>(xs: readonly T[], f: (x: T) => boolean): T | undefined => {
  for (let i = xs.length - 1; i >= 0; i--) if (f(xs[i]!)) return xs[i];
  return undefined;
};

/**
 * The note for one finished snap: `events` is every event of the play (in order), `inputs` the facts the screen took
 * (`coachFacts` each tick). The last thing you did speaks: a move after the catch over the throw before it. Null when
 * there is nothing to say (no throw, no move on a man).
 */
export function coachNote(events: readonly SimEvent[], inputs: readonly CoachInput[], moves: Pick<MovesConfig, 'moves'>, c: CoachConfig = DEFAULT_COACH): CoachNote | null {
  const W = c.words;
  // A dive for the line (next gameplay) ends the run: the last thing he did, with no note of its own.
  if (events.some((e) => e.type === 'reach')) return null;
  // The last move that met a man speaks; a whiff at nobody only when no move did.
  const onMan = (e: SimEvent) => e.type === 'move' && windowOf(moves, e.move) !== null && (e.outcome === 'beat' || e.outcome === 'held');
  const move = (lastOf(events, onMan) ?? lastOf(events, (e) => e.type === 'move' && windowOf(moves, e.move) !== null && e.outcome === 'whiff')) as Ev<'move'> | undefined;
  // A press the engine never played, with the tackle right on it: he already had you. (A chained move may wait `heldMs`
  // for the one before it: engine/src/config/next/bc.ts `chain.bufferMs`.)
  const lost = lastOf(inputs, (i) => i.kind === 'press' && windowOf(moves, i.move) !== null
    && !events.some((e) => e.type === 'move' && e.timeMs >= i.timeMs && e.timeMs <= i.timeMs + (e.chain && e.move === i.move ? c.press.heldMs : c.press.matchMs))) as In<'press'> | undefined;
  if (lost && (!move || lost.timeMs > move.timeMs) && events.some((e) => e.type === 'tackle' && Math.abs(e.timeMs - lost.timeMs) <= c.press.lateMs))
    return lost.ready ? { text: W.late[lost.move] ?? W.lateAny, tone: 'bad', key: 'late', move: lost.move } : { text: W.cooldown, tone: 'bad', key: 'cooldown', move: lost.move };
  if (move) {
    const fact = lastOf(inputs, (i) => i.kind === 'move' && i.move === move.move && i.timeMs === move.timeMs) as In<'move'> | undefined;
    if (move.outcome === 'beat') {
      const beat = W.beat[move.move] ?? '';
      const down = lastOf(events, (e) => e.type === 'ball_down') as Ev<'ball_down'> | undefined;
      const gain = fact && down ? Math.round(down.result.yards - fact.ydsAt) : 0;
      return { text: gain >= 1 ? W.gain.replace('{beat}', beat).replace('{yds}', String(gain)) : beat, tone: 'good', key: 'beat', move: move.move };
    }
    const w = windowOf(moves, move.move)!;
    const contact = fact?.contactMs ?? null;
    if (contact === null || !Number.isFinite(contact)) return { text: W.nobody, tone: 'bad', key: 'nobody', move: move.move };
    if (contact < w.fromMs) return { text: W.late[move.move] ?? W.lateAny, tone: 'bad', key: 'late', move: move.move };
    if (contact > w.toMs) return { text: W.early, tone: 'bad', key: 'early', move: move.move };
    return { text: W.wonAnyway, tone: 'plain', key: 'wonAnyway', move: move.move };
  }
  const thrown = lastOf(events, (e) => e.type === 'throw') as Ev<'throw'> | undefined;
  if (!thrown) return null;
  const after = events.slice(events.lastIndexOf(thrown) + 1);
  const rel = lastOf(inputs, (i) => i.kind === 'release' && i.timeMs === thrown.timeMs) as In<'release'> | undefined;
  const arr = lastOf(inputs, (i) => i.kind === 'arrive' && i.receiverId === thrown.receiverId) as In<'arrive'> | undefined;
  const late = !!rel && rel.peakOpen >= c.late.openAtLeast && rel.open < c.late.closedBelow && rel.timeMs - rel.peakAtMs >= c.late.minMs;
  const covered = !!arr && arr.coverYds <= c.coverYds;
  const behind = !!arr && arr.behindYds >= c.behindYds;
  if (after.some((e) => e.type === 'interception')) return { text: W.picked, tone: 'bad', key: 'picked' };
  const caught = after.find((e) => e.type === 'catch') as Ev<'catch'> | undefined;
  if (!caught) {
    if (after.some((e) => e.type === 'bat')) return { text: W.batted, tone: 'bad', key: 'batted' };
    if (late) return { text: W.lateThrow, tone: 'bad', key: 'lateThrow' };
    if (covered) return { text: W.coverage, tone: 'bad', key: 'coverage' };
    if (behind) return { text: W.behind, tone: 'bad', key: 'behind' };
    if (arr && arr.behindYds <= -c.aheadYds) return { text: W.ahead, tone: 'bad', key: 'ahead' };
    return after.some((e) => e.type === 'incomplete') ? { text: W.dropped, tone: 'plain', key: 'dropped' } : null;
  }
  if (thrown.style === 'touch' && caught.yards >= c.overTopYds) return { text: W.overTop, tone: 'good', key: 'overTop' };
  if (thrown.style === 'bullet' && arr && arr.coverYds <= c.tightYds) return { text: W.tight, tone: 'good', key: 'tight' };
  if (late) return { text: W.caughtLate, tone: 'plain', key: 'caughtLate' };
  if (behind) return { text: W.caughtBehind, tone: 'plain', key: 'caughtBehind' };
  return { text: W.onTarget, tone: 'good', key: 'onTarget' };
}

/** How open each receiver has been this snap: the latest value, and his best and when. */
export type OpenTrack = Readonly<Record<string, { last: number; peak: number; peakAtMs: number }>>;

/** Fold this tick's catch dots into the track (a new snap starts from `{}`). */
export function trackOpen(track: OpenTrack, dots: readonly Pick<CatchDot, 'receiverId' | 'open'>[], timeMs: number): OpenTrack {
  if (dots.length === 0) return track;
  const next: Record<string, { last: number; peak: number; peakAtMs: number }> = { ...track };
  for (const d of dots) {
    const was = next[d.receiverId];
    next[d.receiverId] = !was || d.open > was.peak ? { last: d.open, peak: d.open, peakAtMs: timeMs } : { ...was, last: d.open };
  }
  return next;
}

/** The release fact for a `throw` event, from the track as it stood before the ball left. */
export function releaseFacts(track: OpenTrack, thrown: Ev<'throw'>): In<'release'> {
  const t = track[thrown.receiverId];
  return { kind: 'release', receiverId: thrown.receiverId, timeMs: thrown.timeMs, open: t?.last ?? 0, peakOpen: t?.peak ?? 0, peakAtMs: t?.peakAtMs ?? thrown.timeMs };
}

/** The arrival fact: where the ball came down (`target`) against the receiver in `before` (the state just before it arrived). */
export function arrivalFacts(before: PlayState, receiverId: string, target: { x: number; y: number }): In<'arrive'> | null {
  const r = before.disks.find((d) => d.id === receiverId);
  if (!r) return null;
  const dir = headingOf(r);
  const behindYds = -((target.x - r.pos.x) * dir.x + (target.y - r.pos.y) * dir.y);
  let coverYds = Infinity;
  for (const d of before.disks) if (d.side === 'defense') coverYds = Math.min(coverYds, Math.hypot(d.pos.x - target.x, d.pos.y - target.y));
  return { kind: 'arrive', receiverId, behindYds, coverYds, offYds: Math.hypot(target.x - r.pos.x, target.y - r.pos.y) };
}

/** The move fact for a `move` event, from the state the engine played it on (`before`). */
export function moveFacts(before: PlayState, config: ResolvedConfig, e: Ev<'move'>): In<'move'> {
  const t = threatOf(before, config);
  const c = before.disks.find((d) => d.id === e.carrierId);
  return { kind: 'move', move: e.move, timeMs: e.timeMs, contactMs: t ? t.contactMs : null, ydsAt: c ? c.pos.y - before.losY : 0 };
}

/**
 * This tick's facts: `before` is the state the tick started from, `after` the one it produced, `track` how open the
 * receivers were up to `before`. `carrierId`: only that carrier's moves count (yours), null for any.
 */
export function coachFacts(before: PlayState, after: PlayState, config: ResolvedConfig, track: OpenTrack, carrierId: string | null = null): CoachInput[] {
  const out: CoachInput[] = [];
  for (const e of after.events) {
    if (e.type === 'move' && (carrierId === null || e.carrierId === carrierId)) out.push(moveFacts(before, config, e));
    else if (e.type === 'throw') out.push(releaseFacts(track, e));
    // Where the pass itself came down: a tip's second flight (`ball.tip`) is not the throw.
    else if ((e.type === 'catch' || e.type === 'incomplete' || e.type === 'interception' || e.type === 'tip') && before.ball.status === 'inFlight' && !before.ball.lateral && !before.ball.tip) {
      const f = arrivalFacts(before, before.ball.targetId, before.ball.to);
      if (f) out.push(f);
    }
  }
  return out;
}
