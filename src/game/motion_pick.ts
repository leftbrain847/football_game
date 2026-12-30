/**
 * Which 3d_engine motion action each player plays (kits/football/motions.js `FOOTBALL_ACTIONS`), from the engine's view
 * of him (his action, speed, the ball) and this tick's events. Pure and presentation-only: the sim never reads it.
 *
 * Events start one-shots that hold for their clip's length (a juke, a handoff, a wrap, a fall, a celebration); a
 * carrier's move is retimed so the clip lasts as long as the move does in the sim. Between one-shots, the player's
 * state picks a loop (a stance, the run blend, a pass set, a block, lying down).
 */
import { ownShare } from './passer_facing';
import { DEFAULT_CONTACT_NEXT, type ContactNextConfig } from './contact_next_config';
import { DEFAULT_MOVES, type DiskRole, type MoveKind, type PlayerAction, type SimEvent, type Vec } from '../../engine/src';

export interface MotionPickConfig {
  /** Seconds each one-shot clip lasts at rate 1 (from the kit's motions.json; tests use their own). */
  clipSec: Record<string, number>;
  /** How long each carrier move lasts in the sim, ms (engine `config.moves.moves[kind].durationMs`). */
  moveMs: Partial<Record<MoveKind, number>>;
  /** A retimed move plays between these rates (too fast reads as a glitch, too slow as a float). */
  rate: [number, number];
  /**
   * Moves whose clip plays at its own pace instead of being squeezed into the sim's move: the truck's shoulder lands at
   * the hit (about 0.3 s after the flick) and he drives through; the stiff-arm's arm locks out as the man arrives; the
   * slide sits down feet first, unhurried (the whistle doesn't stop it). Rate 1 = the clip as captured.
   */
  moveRate: Partial<Record<MoveKind, number>>;
  /**
   * Where each move's clip starts (s in). The juke from late in its plant: the captured juke pushes off one foot at
   * 0.313 s and lands on the other at 0.469 s (its `contact` marks), so at rate 1 its flight spans about 0.04–0.2 s
   * after the move, the bulk of the engine's lateral hop (`MoveSpec.hopFromMs` 50 + `hopMs` 200, eased).
   */
  moveFrom: Partial<Record<string, number>>;
  /** A catch made at more than this ground speed is caught over the shoulder, on the run (m/s). */
  catchOnRunMps: number;
  /** Moving backward (velocity against facing) faster than this is a backpedal (m/s). */
  backpedalMps: number;
  /** After the whistle, a runner slower than this (m/s) stands (the view stops; his legs shouldn't run on in place). */
  standMps: number;
  /** Before the snap a man moving faster than this, m/s, is drawn running to his new spot (slower, he holds his stance). */
  shiftMps: number;
  /** The ball changes arms (a mirrored move tucks it in the right, `ballSideOf`) over about this long, s (eased). */
  ballSwapS: number;
  /**
   * A catch or an interception (J, 2026-12-06: "players should tuck the ball after catching"): the catch clip holds only
   * this long, s, by the action it plays, then he runs with it tucked (`carry`). 3d_engine's clips mark the ball secure at
   * 0.5 s (`catch`) and 0.55 s (`catch_over`); the catch starts `catchFrom` in, so it ends at that mark.
   */
  catchHoldS: Record<string, number>;
  /** Where the catch clip starts, s in, by action: the hands are out at the ball (its reach peaks at 0.22 s). One-shots only (3d_engine has no `from` for an upper layer, so `catch_over` plays from its top). */
  catchFrom: Partial<Record<string, number>>;
  /** When the hands are at the ball in each clip a man reaches with, s in (the engine's `handsOut`, feature `ct`): a late reach starts further in. */
  reachAtS: Partial<Record<string, number>>;
  /**
   * The reach before the catch (the graphics pass, 2026-12-25: he stood arms down until the ball hit him, then the catch
   * clip popped in hands-out): the throw names its receiver and when it arrives, so this long before, s, he starts the
   * catch clip from its top, slowed so it is `catchFrom` in when the ball gets there (where the catch itself takes it up).
   * Only a receiver slower than `catchOnRunMps` (the plain `catch`: a running one's catch is arms over his stride). 0: no reach.
   */
  catchReadyS: number;
  /** A man standing idle plays the stand at his own rate between these two (`ownShare` of his id), so a row of them doesn't breathe as one. */
  idleRate: [number, number];
  /** The reach lets go this long after the ball was due, s, if no catch came (broken up, picked off, dropped). */
  catchReadyGraceS: number;
  /** The drawn ball goes from his hands to the tuck over this, s (eased), as the carry's arm tucks it. */
  catchTuckS: number;
  /** A pump fake: the throw's clip at this rate, cut off after `sec` (before its release), back to the ball at his chest. */
  pump: { rate: number; sec: number };
  /** Hands up at the line: the clip stops this far in (s), hands overhead, until they come down. */
  handsHoldS: number;
  /**
   * Where the ball meets him (A2): at or above this height, yds off the turf, the catch is high (`catch_high`). Default
   * 1.6 yd (4.8 ft): about the top of the shoulders on a 6-foot player.
   */
  catchHighYds: number;
  /**
   * The throw (J, 2026-12-24): the ball leaves as the sim's throw happens, so the clip starts `throwFrom` s in, cocked,
   * just short of its release (3d_engine's `throw` lets go at 0.65 s), and plays out its follow-through as a one-shot.
   * Before, it started from its wind-up after the ball had gone and was cut off 0.3 s in (the view's throw pose).
   */
  throwFrom: number;
  throwRate: number;
  /** How long a passer who took a knee stays down over the ball, s. */
  kneelS: number;
  /**
   * The wind-up, where the throw is known ahead (a replay: `MotionInput.throwDueMs`): this long before the ball leaves, s,
   * the passer starts the throw clip timed so its release (`throwReleaseS` in, 3d_engine's mark) lands on the throw; the
   * throw event then lets it play on. Live, nobody knows a throw is coming: the clip starts at `throwFrom` as before.
   */
  throwReadyS: number;
  throwReleaseS: number;
  /** Below this height, yds, the catch is low (`catch_low`): under the waist. Default 1.0 yd (3 ft). */
  catchLowYds: number;
  /**
   * The ball this far, yds, behind him along his facing counts as from behind: caught over the shoulder (`catch_over`).
   * Default 0.5 yd.
   */
  catchBehindYds: number;
}

/**
 * Where the ball is at a catch or an interception, against the man who takes it: `height` yds off the turf, `behind`
 * yds back of him along his facing (negative: in front). Absent (the event has no position): the speed rule alone.
 */
export interface CatchAt { height: number; behind: number }

export const DEFAULT_MOTION_PICK: MotionPickConfig = {
  clipSec: {},
  moveMs: {},
  rate: [0.8, 2.6],
  moveRate: { truck: 1.25, stiffArm: 1, slide: 1.3, juke: 1 },
  moveFrom: { juke: 0.27, juke_r: 0.27 },
  catchOnRunMps: 4,
  backpedalMps: 1.2,
  standMps: 0.6,
  shiftMps: 0.35,
  ballSwapS: 0.08,
  // catch_high and catch_low hold to their clips' secure marks (0.42 s and 0.45 s, the kit's `events.secure`).
  catchHoldS: { catch: 0.3, catch_over: 0.35, catch_high: 0.42, catch_low: 0.45 },
  catchFrom: { catch: 0.2 },
  handsHoldS: 0.3,
  reachAtS: { catch: 0.2, catch_high: 0.4, catch_low: 0.35 },
  idleRate: [0.8, 1.25],
  catchReadyS: 0.32,
  catchReadyGraceS: 0.12,
  catchTuckS: 0.15,
  // The clip lets the ball go at 0.65 s: 0.45 s at 1.15 stops the arm at 0.52, elbow up and coming.
  pump: { rate: 1.15, sec: 0.45 },
  throwFrom: 0.55,
  throwRate: 1,
  kneelS: 2.5,
  throwReadyS: 0.45,
  throwReleaseS: 0.65,
  catchHighYds: 1.6,
  catchLowYds: 1.0,
  catchBehindYds: 0.5,
};

/** The actions that hold the ball out in his hands (a catch, an interception), before he tucks it. */
export const CATCH_ACTIONS: readonly string[] = ['catch', 'catch_over', 'catch_high', 'catch_low'];
/** The clip for hands put out before the ball gets there (the engine's `handsOut` event). */
const REACH_ACTIONS = { high: 'catch_high', low: 'catch_low', level: 'catch' } as const;

/**
 * The passer's pocket actions (the graphics pass, 2026-12-25): he holds the ball in both hands at his chest through his
 * stance and drop, so it is drawn there, not at the carry's hip spot. Running with it (a scramble), he tucks it.
 */
export const POCKET_ACTIONS: readonly string[] = ['qb_drop', 'stance_qb_gun'];

/**
 * How tucked the drawn ball is, one frame on: 0 in his hands (the catch's clip is playing: it goes there at once, the
 * ball arrived there; or he is the passer in the pocket), else eased toward 1 (the tuck) over `tuckS`.
 */
export const tuckStep = (share: number, action: string, dtS: number, tuckS: number): number =>
  CATCH_ACTIONS.includes(action) || POCKET_ACTIONS.includes(action) ? 0 : tuckS > 0 ? Math.min(1, share + dtS / tuckS) : 1;

/**
 * How fast a body a contact is moving is shown going, m/s: what he covered this frame, capped at `maxMps` (a one-frame
 * jump is not a sprint). A frame with no time in it (the replay paused) keeps the speed he had: he used to drop to a
 * stand mid-stride for as long as it was paused (the graphics pass, 2026-12-25).
 */
export const heldSpeed = (movedM: number, dtS: number, wasMps: number, maxMps: number): number => (dtS > 0 ? Math.min(maxMps, movedM / dtS) : wasMps);

/**
 * A ball changing hands with no flight (a handoff; the graphics pass, 2026-12-25: it used to jump the yard between them
 * in one frame): how far it is from the giver's hand (0) to the taker's carry (1) at `nowMs`, eased, for `overMs` after
 * the change at `atMs`. Null outside that (before it: a replay wound back; after: he has it).
 */
export const handOver = (nowMs: number, atMs: number, overMs: number): number | null => {
  if (!(overMs > 0) || nowMs < atMs || nowMs >= atMs + overMs) return null;
  return tuckEase((nowMs - atMs) / overMs);
};

/**
 * A thrown ball leaving the hand (J, 2026-12-25: "the ball should come out of his hand naturally"; it used to jump from
 * his chest to the flight's start the tick he threw, the arm coming through a tenth of a second after it had gone):
 * how far the drawn ball is from his throwing hand (0) to where the game has it (1), `sinceMs` after the throw. It
 * stays in the hand for `lagMs` (until the clip's release; 0 where the wind-up was timed to the throw), then eases
 * onto its flight over `outMs`. Null once it is on its flight (or before the throw). The game's ball is untouched.
 */
export const ballOut = (sinceMs: number, lagMs: number, outMs: number): number | null => {
  if (sinceMs < 0 || !(outMs > 0) || sinceMs >= lagMs + outMs) return null;
  return sinceMs <= lagMs ? 0 : tuckEase((sinceMs - lagMs) / outMs);
};

/** How long after a throw nobody saw coming the clip's hand lets go, ms: it starts `throwFrom` in and releases at `throwReleaseS`. */
export const throwLagMs = (c: Pick<MotionPickConfig, 'throwFrom' | 'throwReleaseS' | 'throwRate'> = DEFAULT_MOTION_PICK): number =>
  Math.max(0, ((c.throwReleaseS - c.throwFrom) * 1000) / Math.max(1e-6, c.throwRate));

/** A tucked share as drawn: eased in and out (smoothstep). */
export const tuckEase = (share: number): number => share * share * (3 - 2 * share);

/** The kit's action for each carrier move (burst stays a loop: it changes the stride, not a one-shot). */
export const MOVE_ACTION: Partial<Record<MoveKind, string>> = {
  juke: 'juke', spin: 'spin', truck: 'truck', hurdle: 'hurdle', stiffArm: 'stiff_arm', protect: 'protect', slide: 'slide',
};

/**
 * The moves that go a way, each as 3d_engine has it and its mirror for the other way (the engine's `dir`: +1 his right,
 * −1 his left, 0 none asked for → the clip as it is). The captured juke plants the right foot and breaks to his left, so
 * a juke to his right plays `juke_r`; a spin to his left plays the captured spin and a spin to his right `spin_l` (J,
 * 2026-12-06: the sides read backwards the other way round, so the clips were swapped); the
 * stiff-arm is the right arm (the ball in the left), so his left arm plays `stiff_arm_l` (the ball in the right). The
 * view flip keeps the sides (`hitAngleOf`), so the engine's right is the figure's right.
 */
export const MOVE_MIRRORS: Partial<Record<MoveKind, { side: -1 | 1; mirror: string }>> = {
  juke: { side: -1, mirror: 'juke_r' },
  spin: { side: -1, mirror: 'spin_l' },
  stiffArm: { side: 1, mirror: 'stiff_arm_l' },
};

/** A move's action, by the way it goes (`MOVE_MIRRORS`). */
export const moveAction = (move: MoveKind, dir: -1 | 0 | 1): string | undefined => {
  const m = MOVE_MIRRORS[move];
  return m && dir !== 0 && dir !== m.side ? m.mirror : MOVE_ACTION[move];
};

/**
 * The arm with the ball (+1 his left, −1 his right) for the hand his action tucks it in (3d_engine's
 * `FOOTBALL_BALL_HAND`: 'right' for the mirrored moves); an action that says nothing keeps the arm it had.
 */
export const ballSideOf = (hand: 'left' | 'right' | undefined, was: number): number => (hand === 'right' ? -1 : hand === 'left' ? 1 : was);

/** The ball's side one frame on toward `to`, eased over `swapS` (it crosses in front of him). */
export const ballSideStep = (side: number, to: number, dtS: number, swapS: number): number => (swapS > 0 ? side + (to - side) * Math.min(1, dtS / swapS) : to);

/** The one-shot clip each cue action plays (for its length); actions not here hold for `fallbackSec`. */
const CLIP_OF: Record<string, string> = {
  stiff_arm: 'stiff_arm', stiff_arm_l: 'stiff_arm_l', protect: 'protect', handoff_take: 'handoff_take', catch_over: 'catch_over', tackle_wrap: 'wrap',
  rush_swim: 'rush_swim', rush_rip: 'rush_rip', rush_rip_l: 'rush_rip_l', block_engage: 'engage', tackle_dive: 'dive',
};
const fallbackSec = 0.8;

/** A chosen rush move's clip (`next.du`): the rip has a side; a bull locks up; a spin plays the swim until there is a rusher's spin. */
export const rushAction = (move: string, dir?: -1 | 1): 'rush_rip' | 'rush_rip_l' | 'rush_swim' | 'block_engage' => (move === 'rip' ? (dir === -1 ? 'rush_rip_l' : 'rush_rip') : move === 'bull' ? 'block_engage' : 'rush_swim');

export interface MotionInput {
  id: string;
  role: DiskRole;
  side: 'offense' | 'defense';
  action: PlayerAction;
  playType: 'run' | 'pass';
  /** Sim time of the view, ms. */
  timeMs: number;
  /** View tick: events are read once per tick. */
  tick: number;
  speedMps: number;
  /** Moving against the way he faces (a backpedal, a QB's drop). */
  backward: boolean;
  carrying: boolean;
  /** This tick's events. */
  events: readonly SimEvent[];
  /** Where the ball meets him, for a catch or an interception (`CatchAt`); absent: the speed rule alone. */
  catchAt?: CatchAt;
  /** When this passer's next throw leaves his hand (sim ms), where it is known ahead (a replay). */
  throwDueMs?: number | null;
  /** The whistle has gone (the play is over; the caller winds his speed down). */
  dead?: boolean;
  /** Before the snap and on the move (a man in motion, a defender shifting with him): faster than `shiftMps` he runs. */
  shifting?: boolean;
}

export interface MotionPick {
  action: string;
  speed: number;
  rate: number;
  /** The frame a one-shot starts: play it from the top even if the same action is on (a second juke). */
  restart?: boolean;
  /** …starting this far into its clip, s. */
  from?: number;
  /** Hands up at the line: played over the block's own pose (`BLOCK_POSES`), or nobody would see them. */
  overBlock?: boolean;
}

/** Hands up at the line: the high catch's reach, held at the top (`handsHoldS`). */
export const HANDS_UP = 'catch_high';

/** What a pair locked in a block plays (3d_engine's `block` contact). */
export const BLOCK_POSES: readonly string[] = ['block_lock'];

/** A player's picker state: the one-shot holding, the last tick whose events were read, and whether he slid (he lies on his back once the play is dead). */
export interface PickState {
  /** `reachMs`: he put his hands out for a pass then (`handsOut`), and this is that clip. */
  cue: { action: string; untilMs: number; rate: number; from?: number; reachMs?: number; /** Hands up at the line: held overhead from here (ms) until `untilMs`. */ holdFromMs?: number; /** A wind-up before the throw: the throw takes it up. */ ready?: boolean } | null;
  tick: number;
  slid?: boolean;
  /** Went down on his own, out of a stumble or a dive for the line (nobody may have the tackle): he stays on his front. */
  tripped?: boolean;
  /** The ball is on its way to him: when his reach starts and when the ball is due (sim ms). */
  ready?: { atMs: number; dueMs: number };
}

export const newPickState = (): PickState => ({ cue: null, tick: -1 });

const clamp = (x: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, x));

/** Whether this carrier went down on his own this tick, out of a stumble: the man credited with the tackle isn't on him. */
const stumbleFall = (events: readonly SimEvent[], carrierId: string | null): boolean => events.some((e) => e.type === 'stumble' && e.phase === 'fall' && e.carrierId === carrierId);

/** The catch he makes by where the ball meets him (`catchAt`): high, low, then on the run or from behind over the shoulder, else at the ball. */
export function catchAction(i: MotionInput, c: MotionPickConfig): string {
  const at = i.catchAt;
  return at && at.height >= c.catchHighYds ? 'catch_high'
    : at && at.height < c.catchLowYds ? 'catch_low'
    : i.speedMps > c.catchOnRunMps || (at && at.behind >= c.catchBehindYds) ? 'catch_over'
    : 'catch';
}

/** The one-shot this player's events start, if any (the last that applies wins). */
export function cueOf(i: MotionInput, c: MotionPickConfig): { action: string; rate: number; from?: number; holds?: boolean; forS?: number; reach?: boolean } | null {
  let cue: { action: string; rate: number; from?: number; holds?: boolean; forS?: number; reach?: boolean } | null = null;
  const set = (action: string, rate = 1, from?: number, holds?: boolean, forS?: number) => {
    cue = { action, rate, ...(from ? { from } : {}), ...(holds ? { holds } : {}), ...(forS ? { forS } : {}) };
  };
  const setCatch = () => {
    const a = catchAction(i, c);
    set(a, 1, c.catchFrom[a], true);
  };
  // A man this tick's move beat (a juke or a hurdle) keeps his reaction: a broken tackle on him in the same tick doesn't drop him.
  const beaten = i.events.some((x) => x.type === 'move' && x.defenderId === i.id && x.outcome === 'beat');
  const tripped = stumbleFall(i.events, i.id);
  for (const e of i.events) {
    switch (e.type) {
      case 'pumpFake': if (i.role === 'QB' && i.side === 'offense') set('throw', c.pump.rate, 0, false, c.pump.sec); break; // the throw, stopped before the ball would go
      // The passer (the view shows his throw on the tick the ball leaves): the whip and the follow-through.
      case 'throw': if (i.role === 'QB' && i.side === 'offense' && i.action === 'throw') set('throw', c.throwRate, c.throwFrom); break;
      // A kneel: down low over the ball as the whistle goes, and he stays there a beat. A spike: the throw, straight down.
      case 'kneel': if (e.qbId === i.id) set('catch_low', 1, 0, false, c.kneelS); break;
      case 'spike': if (e.qbId === i.id) set('throw', c.throwRate, c.throwFrom); break;
      case 'handoff': if (e.fromId === i.id) set('handoff'); else if (e.toId === i.id) set('handoff_take'); break;
      case 'catch': if (e.receiverId === i.id) setCatch(); break;
      case 'interception': if (e.defenderId === i.id) setCatch(); break;
      // Hands out before the ball gets there (feature `ct`): the clip runs on through the catch, or through the miss.
      // A chest-high ball on the run keeps the runner's legs: that clip is the catch's own.
      case 'handsOut': if (e.playerId === i.id && !(e.how === 'level' && i.speedMps > c.catchOnRunMps)) {
        const a = REACH_ACTIONS[e.how], late = Math.max(0, (c.reachAtS[a] ?? 0) - e.leftMs / 1000);
        cue = { action: a, rate: 1, reach: true, ...(late > 0 ? { from: late } : {}) };
      } break;
      case 'jump': if (e.defenderId === i.id) set('catch_high'); break; // a jump isn't a catch: no hold
      // The defender the incomplete names broke the pass up (A4): the high reaction until a real swat clip (Lane C). No hold.
      case 'incomplete': if (e.defenderId === i.id && !i.events.some((x) => x.type === 'bat' && x.defenderId === i.id)) set('catch_high'); break;
      case 'engage': if (e.blockerId === i.id) set('block_engage'); break;
      // A shed by his own rush move keeps that move's clip (below).
      case 'shed': if (e.rusherId === i.id && !i.events.some((x) => x.type === 'rushMove' && x.move !== undefined && x.defenderId === i.id)) set('rush_rip'); break;
      // Hands at the line (`next.mn.press`): a jam or a draw locks both up for a beat; a receiver who slips it swims past the strike.
      case 'press':
        if (e.defenderId === i.id) set('block_engage');
        else if (e.receiverId === i.id) set(e.outcome === 'beaten' ? 'rush_swim' : 'block_engage');
        break;
      case 'rushMove': if (e.defenderId === i.id) set(e.move !== undefined ? rushAction(e.move, e.dir) : e.made ? 'rush_swim' : 'rush_rip'); break;
      // The hit that jars it loose (`next.bl`) is the tackle to show, not the one told once the offense has it back.
      case 'looseBall': if (e.tacklerId === i.id) set('tackle_wrap'); else if (e.carrierId === i.id) set('fall'); break;
      case 'tackle': if (stumbleFall(i.events, e.carrierId) || i.events.some((x) => x.type === 'fumble' && x.live)) break; if (e.tacklerId === i.id) set('tackle_wrap'); else if (e.carrierId === i.id) set('fall'); break;
      case 'sack': if (e.rusherId === i.id) set('tackle_wrap'); else if (e.qbId === i.id) set('fall'); break;
      case 'dive': if (e.defenderId === i.id) set(e.how && e.made ? 'tackle_wrap' : 'tackle_dive'); break;
      case 'bat': if (e.defenderId === i.id) set('catch_high'); break;
      // Next gameplay: hands up in the throwing lane.
      case 'handsUp': if (e.defenderId === i.id) set(HANDS_UP); break;
      case 'brokenTackle': if (e.defenderId === i.id && !beaten) set('fall'); break;
      // A rusher the passer shook off goes down (`next.tk.sack`).
      case 'shakeOff': if (e.defenderId === i.id) set('fall'); break;
      case 'touchdown': if (e.scorerId === i.id && !tripped) set('celebrate'); break;
      // Next gameplay: a change of pace froze him: he plants, caught flat-footed.
      case 'hesitate': if (e.defenderId === i.id && e.froze) set('cut'); break;
      // Next gameplay: laid out with the ball for the line.
      case 'reach': if (e.carrierId === i.id) set('tackle_dive'); break;
      // Next gameplay: knocked off balance he staggers to that side; going down on his own he falls on his front.
      case 'stumble': if (e.carrierId === i.id && e.phase !== 'recover') set(e.phase === 'fall' ? 'fall_forward' : e.side > 0 ? 'stumble' : 'stumble_l'); break;
      case 'move': {
        if (e.carrierId !== i.id) break;
        const a = moveAction(e.move, e.dir);
        if (!a) break;
        const from = c.moveFrom[a] ?? 0;
        const clip = (c.clipSec[CLIP_OF[a] ?? a] ?? fallbackSec) - from, ms = c.moveMs[e.move], own = c.moveRate[e.move];
        // Retimed to the sim (the clip lasts as long as the move does), unless the move plays at its own pace.
        set(a, own ?? (ms ? clamp(clip / (ms / 1000), c.rate) : 1), from);
        break;
      }
      default: break;
    }
  }
  return cue;
}

/** The loop for his state when no one-shot holds. */
export function loopOf(i: MotionInput, c: MotionPickConfig): MotionPick {
  const speed = i.speedMps, at = (action: string) => ({ action, speed, rate: action === 'idle' ? c.idleRate[0] + (c.idleRate[1] - c.idleRate[0]) * ownShare(i.id) : 1 });
  if (i.dead && speed < c.standMps && (i.action === 'run' || i.action === 'carry' || i.action === 'catch')) return at('idle');
  switch (i.action) {
    case 'stance':
      // Lined up but on the move (a man in motion, a defender shifting with him): he runs there, he doesn't slide in his stance.
      if (i.shifting && speed > c.shiftMps) return at(i.backward && speed > c.backpedalMps ? 'backpedal' : 'run');
      return at(i.role === 'QB' ? 'stance_qb_gun' : i.role === 'OL' || i.role === 'DL' ? 'stance3' : 'stance2');
    case 'down':
      return at('down');
    case 'tackle':
    case 'idle':
      return at('idle');
    case 'throw':
      return at('throw');
    case 'catch':
      // The catch clip is the event's one-shot (`catchHoldS`); once it's done he has it tucked, whatever the view says.
      return at('carry');
    case 'engaged':
      return at(i.side === 'defense' ? 'bull_rush' : i.playType === 'run' ? 'block_drive' : 'block');
    case 'block':
      return at(i.playType === 'pass' ? 'pass_set' : 'block_drive');
    case 'carry':
      // A QB holding it in the pocket drops back with it at his chest; anyone else runs with it tucked.
      if (i.role === 'QB' && i.playType === 'pass' && (i.backward || speed < 1)) return at('qb_drop');
      return at('carry');
    case 'run':
    default:
      return at(i.backward && speed > c.backpedalMps ? 'backpedal' : 'run');
  }
}

/** One frame: read new events (once per tick), keep a holding one-shot, else the loop. */
export function pickMotion(st: PickState, i: MotionInput, c: MotionPickConfig = DEFAULT_MOTION_PICK): { state: PickState; pick: MotionPick } {
  let cue = st.cue, fresh = false, slid = st.slid ?? false;
  let tripped = (st.tripped ?? false) || (i.tick !== st.tick && (stumbleFall(i.events, i.id) || i.events.some((e) => e.type === 'reach' && e.carrierId === i.id)));
  if (i.tick !== st.tick) {
    // He has his feet again: the stagger ends there and he runs on.
    if (cue && i.events.some((e) => e.type === 'stumble' && e.phase === 'recover' && e.carrierId === i.id)) cue = null;
    // A ball he bats finds his hands up already.
    const n = cue?.holdFromMs !== undefined && i.events.some((e) => e.type === 'bat' && e.defenderId === i.id) ? null : cueOf(i, c);
    // Hands up, then told to take it on the run: they come down and his legs carry on.
    if (cue?.reachMs !== undefined && i.speedMps > c.catchOnRunMps && i.events.some((e) => e.type === 'handsOut' && e.playerId === i.id && e.how === 'level')) cue = null;
    // Already reaching for it: the same clip goes on, to the mark where the ball is secure if it is his.
    if (n && cue?.reachMs !== undefined && CATCH_ACTIONS.includes(n.action) && (!n.reach || n.action === cue.action)) {
      if (n.holds) cue = { ...cue, untilMs: Math.max(i.timeMs + c.catchTuckS * 1000, cue.reachMs! + (c.catchHoldS[cue.action] ?? 0) * 1000) };
    // Laid out over the goal line he doesn't leap up to celebrate.
    } else if (n && !(tripped && n.action === 'celebrate')) {
      const from = n.from ?? 0, hold = n.holds ? c.catchHoldS[n.action] : undefined;
      const lenS = n.forS ?? hold ?? ((c.clipSec[CLIP_OF[n.action] ?? n.action] ?? fallbackSec) - from) / n.rate;
      // His wind-up is already this throw: it plays on through the release (a restart would snap his arm back).
      const on = !!cue?.ready && cue.action === n.action;
      cue = { action: n.action, rate: n.rate, untilMs: i.timeMs + lenS * 1000, ...(from && !on ? { from } : {}), ...(n.reach ? { reachMs: i.timeMs - from * 1000 } : {}) };
      const up = i.events.find((e) => e.type === 'handsUp' && e.defenderId === i.id);
      if (up?.type === 'handsUp' && n.action === HANDS_UP) cue = { ...cue, untilMs: up.untilMs, holdFromMs: i.timeMs + c.handsHoldS * 1000 };
      fresh = !on;
      slid = n.action === 'slide';
    }
  }
  // The ball is thrown to him: his reach waits for it (`catchReadyS`).
  let ready = st.ready;
  if (i.tick !== st.tick && c.catchReadyS > 0) for (const e of i.events) if (e.type === 'throw' && e.receiverId === i.id) ready = { atMs: e.arriveMs - c.catchReadyS * 1000, dueMs: e.arriveMs };
  if (ready && (fresh || i.action === 'stance' || i.dead || i.timeMs >= ready.dueMs)) ready = undefined;
  if (ready && !cue && i.timeMs >= ready.atMs) {
    // Standing or drifting only: on the run the catch is the arms-only one over his stride, from its top. The ball is still
    // up in its arc, so where it will meet him is not known yet: the plain catch's reach, which any catch takes up.
    const a = 'catch', from = c.catchFrom[a];
    if (from && i.speedMps <= c.catchOnRunMps) {
      cue = { action: a, rate: from / c.catchReadyS, untilMs: ready.dueMs + c.catchReadyGraceS * 1000 };
      fresh = true;
    }
    ready = undefined;
  }
  // A throw known ahead: he winds up so the release lands on it.
  const due = i.throwDueMs;
  if (due !== undefined && due !== null && !cue && c.throwReadyS > 0 && i.role === 'QB' && i.side === 'offense' && i.carrying && i.timeMs < due && i.timeMs >= due - c.throwReadyS * 1000) {
    const from = Math.max(0, c.throwReleaseS - (due - i.timeMs) / 1000);
    cue = { action: 'throw', rate: 1, untilMs: due + c.catchReadyGraceS * 1000, ready: true, ...(from ? { from } : {}) };
    fresh = true;
  }
  // A one-shot holds until its clip is done; a new play (presnap) clears it.
  if (cue && (i.timeMs >= cue.untilMs || i.action === 'stance')) cue = null;
  if (i.action === 'stance') slid = tripped = false;
  let pick: MotionPick;
  if (cue) {
    pick = { action: cue.action, speed: i.speedMps, rate: cue.holdFromMs !== undefined && i.timeMs >= cue.holdFromMs && !i.dead ? 0 : cue.rate, ...(cue.holdFromMs !== undefined ? { overBlock: true } : {}) };
    if (fresh) {
      pick.restart = true;
      if (cue.from) pick.from = cue.from;
    }
  } else if (slid && i.dead) pick = { action: 'down_back', speed: 0, rate: 1 }; // he gave himself up: he stays down
  else if (tripped && i.dead) pick = { action: 'down', speed: 0, rate: 1 };
  else pick = loopOf(i, c);
  return { state: { cue, tick: i.tick, ...(slid ? { slid } : {}), ...(tripped ? { tripped } : {}), ...(ready ? { ready } : {}) }, pick };
}

// ---------------------------------------------------------------------------------------------------------------------
// Contact: which collisions play 3d_engine's paired clips (kits/football/contact.js `pairedContact`), between whom, from
// which angle, and what each body does once his half is over. Pure: the client places the pair (`placeAt`) and plays it.

/**
 * A collision as 3d_engine's `pairedContact` takes it: a is the tackler (the trucked or missing defender, a blocker), b
 * the carrier (the rusher). The carrier's moves add three a plays on his own, where he is (no pair to stand in): 'miss'
 * (juked or spun: he lunges at the line the carrier left and goes down), 'shoved' (stiff-armed: he stumbles off the arm,
 * shoved aside) and 'ripped' (a stiff-arm that failed: he rips through the arm, on his sim spot).
 */
export type ContactKind = 'tackle' | 'truck' | 'broken' | 'block' | 'miss' | 'shoved' | 'ripped' | 'drag';

/**
 * When a move's contact starts. `passed`: also once the two open up past their closest (the sim's shove landed); the
 * juke's cut opens them up long before the beaten man is beside the carrier, so his lunge waits for `m` or `waitS`.
 */
export interface Meet { m: number; waitS: number; passed: boolean }

export interface Contact {
  kind: ContactKind;
  aId: string;
  bId: string;
  /** Where the hit comes from on b: radians from b's facing toward his left (0 head-on, ±π/2 his left/right, ±π behind). */
  angle: number;
  /** The head-on cone for this hit (radians): wider than `angle` → the side or behind variant. A sack narrows it. */
  frontRad: number;
  /** A shoestring dive at his feet. */
  dive: boolean;
  sack: boolean;
  /** b's speed into the hit, m/s (the pile's momentum). */
  speedMps: number;
  /**
   * Who the pair takes off the sim while it plays: 'both' (the whistle went: a tackle or a sack), 'a' (the carrier runs
   * on and the sim keeps him: a truck, a broken tackle), 'none' (a block: both stay where the sim has them, squared up).
   */
  holds: 'both' | 'a' | 'none';
  /**
   * A carrier's move goes in before the two meet (its window is the 0.3 s or so before contact): the pair waits until the
   * bodies as shown come within `m` metres, or (`passed`) have passed their closest, or `waitS` has passed. Absent: it
   * starts at once.
   */
  meet?: Meet;
  /** How long the sim keeps a beaten man out of the play from the move (ms): he stays down that long before he gets up. */
  downMs?: number;
  /** Sim ms of the event that made it. */
  atMs?: number;
  /**
   * A stiff-arm's ('shoved', 'ripped') arm: the carrier's +1 right, −1 left (the engine's `dir`; none asked for is the
   * right, the clip as 3d_engine has it). A man who rips through it rips with the arm on that side (kit_contact.ts `soloClip`).
   */
  arm?: -1 | 1;
  /** Lane AN: which block pair (3d_engine's 'block' options); absent: locked up. */
  variant?: { drive?: boolean; shed?: 'l' | 'r'; pancake?: boolean };
  /** Lane AN (`contact_next.ts`, only with `ContactPickConfig.next.enabled`): a big hit, the men who join, the men who fall on the pile. */
  hit?: boolean;
  join?: { id: string; angle: number }[];
  pile?: { id: string; angle: number }[];
}

export interface ContactPickConfig {
  /** Lane AN: big hits, drags and gang tackles; off by default (`contact_next_config.ts`). */
  next?: ContactNextConfig;
  /** Metres per yard. */
  yardM: number;
  /** 3d_engine's head-on cone (`CONTACT.front`): within it a tackle is head-on. */
  frontRad: number;
  /** A sack is head-on only inside this narrower cone; otherwise the side or behind tackle (a rusher off the edge, the blind side). */
  sackFrontRad: number;
  /** 3d_engine's behind cone (`CONTACT.behind`): past it the hit comes from behind. */
  behindRad: number;
  /** A tackle this soon (ms) after the tackler's dive is the shoestring. */
  diveWindowMs: number;
  /** A tackle from behind on a carrier outrunning the tackler by this much (m/s) is a shoestring dive too; null: never. */
  chaseDiveMps: number | null;
  /** The carrier moves whose beaten defender plays the missed tackle (the truck and the stiff-arm have their own). */
  missMoves: readonly MoveKind[];
  /** When each move's contact starts: the shown bodies this close (m; the truck's pair stands 0.92 m apart, an arm's length for the stiff-arm), or at most this long after the move. */
  meet: Partial<Record<ContactKind, Meet>>;
  /** How long the sim keeps each beaten man out (engine `moves.moves[kind].beatMs`), where the move's event does not say (`outMs`: with `moves.contact` it is the man's own). */
  beatMs: Partial<Record<MoveKind, number>>;
  /** A whistle with no tackle (forward progress stopped, the clock on his carry ran out): the nearest defender within this (yd) takes him down. */
  whistleReachYds: number;
  /**
   * A touchdown on forward progress (J, 2026-12-06): the engine spots the ball over the plane while his body is short of
   * it, with no tackle event. When the spot is more than `aheadYds` ahead of his body (and no catch made it), the nearest
   * defender within `reachYds` takes him down, so the pile is drawn (and slid onto the spot) instead of a man stopping short.
   */
  progressTd: { aheadYds: number; reachYds: number };
}

export const DEFAULT_CONTACT_PICK: ContactPickConfig = {
  next: DEFAULT_CONTACT_NEXT,
  yardM: 0.9144,
  frontRad: (50 * Math.PI) / 180,
  sackFrontRad: (20 * Math.PI) / 180,
  behindRad: (125 * Math.PI) / 180,
  diveWindowMs: 700,
  chaseDiveMps: 1.5,
  missMoves: ['juke', 'spin', 'hurdle'],
  meet: { truck: { m: 1.05, waitS: 0.6, passed: true }, shoved: { m: 1.15, waitS: 0.6, passed: true }, ripped: { m: 1.1, waitS: 0.6, passed: true }, miss: { m: 1.7, waitS: 0.7, passed: false } },
  beatMs: Object.fromEntries(Object.entries(DEFAULT_MOVES.moves).map(([k, m]) => [k, m.beatMs])),
  whistleReachYds: 1.8,
  progressTd: { aheadYds: 0.25, reachYds: 3.5 },
};

/** What a contact reads of a player: the engine's view of him (field yards, yd/s, facing in radians). */
export interface ContactBody {
  id: string;
  side?: 'offense' | 'defense';
  pos: Vec;
  vel: Vec;
  facing: number;
  action?: PlayerAction;
}

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/**
 * The angle of a hit from `from` on `on`, in the engine's frame (x toward the right sideline, y downfield; facing 0 =
 * right sideline): radians from his facing toward his left. The engine's frame is right-handed seen from above, so +90°
 * from his facing is his left, as in 3d_engine's `hitAngle` on the world (the view flip keeps the sides).
 */
export function hitAngleOf(from: Vec, on: { pos: Vec; facing: number }): number {
  const dx = from.x - on.pos.x, dy = from.y - on.pos.y, c = Math.cos(on.facing), s = Math.sin(on.facing);
  return Math.atan2(-s * dx + c * dy, c * dx + s * dy);
}

/** The side a hit comes from, as 3d_engine's `hitSide` (with this contact's head-on cone). */
export function sideOf(angle: number, frontRad: number, behindRad: number): 'front' | 'left' | 'right' | 'behind' {
  const a = wrapPi(angle);
  if (Math.abs(a) < frontRad) return 'front';
  if (Math.abs(a) > behindRad) return 'behind';
  return a > 0 ? 'left' : 'right';
}

/** The memory's mark that a loose ball's hit has been drawn. */
const LOOSE = 'loose ball';

/** Recent dives (defender id → sim ms), carried tick to tick, so a tackle that follows a dive plays the shoestring. */
export type ContactMemory = Record<string, number>;

const speedOf = (p: ContactBody | undefined, yardM: number) => (p ? Math.hypot(p.vel.x, p.vel.y) * yardM : 0);
const rankOf = (k: Contact) => (k.holds === 'both' ? 3 : k.holds === 'a' ? 2 : 1);

/**
 * This tick's contacts, from the engine's events and the two players' positions, headings and speeds. One per player:
 * a stronger one (a tackle over a block) wins. `memory` (recent dives) is returned updated.
 */
export function contactsOf(
  view: { timeMs: number; players: readonly ContactBody[]; events: readonly SimEvent[]; ball: { carrierId: string | null; status?: string; pos?: Vec; loose?: { carrierId: string; tacklerId: string } } },
  memory: ContactMemory,
  c: ContactPickConfig = DEFAULT_CONTACT_PICK,
): { contacts: Contact[]; memory: ContactMemory } {
  const by = new Map(view.players.map((p) => [p.id, p]));
  const mem: ContactMemory = {};
  for (const [id, t] of Object.entries(memory)) if (id === LOOSE ? view.ball.loose : view.timeMs - t <= c.diveWindowMs) mem[id] = t;
  const out: Contact[] = [];
  const beatKind = (e: Extract<SimEvent, { type: 'move' }>): ContactKind | null =>
    e.move === 'truck' ? 'truck' : e.move === 'stiffArm' ? 'shoved' : c.missMoves.includes(e.move) ? 'miss' : null;
  // A man a move beat this tick (any beat, contact or not: J 2026-12-17) keeps his move reaction: a same-tick
  // brokenTackle on him adds no 'broken' contact, whichever order the tick lists them in.
  const beatenByMove = new Set<string>();
  for (const e of view.events) {
    if (e.type === 'move' && e.outcome === 'beat' && e.defenderId) beatenByMove.add(e.defenderId);
  }
  const add = (kind: ContactKind, aId: string, bId: string | null, o: { sack?: boolean; dive?: boolean; holds: Contact['holds']; meet?: Contact['meet']; downMs?: number; arm?: -1 | 1 }) => {
    const a = by.get(aId), b = bId ? by.get(bId) : undefined;
    if (!a || !b || a.id === b.id) return;
    const angle = hitAngleOf(a.pos, b);
    const sack = !!o.sack;
    const frontRad = sack ? c.sackFrontRad : c.frontRad;
    let dive = !!o.dive;
    // A tackler chasing a faster carrier from behind leaves his feet for the shoestring.
    if (kind === 'tackle' && !sack && c.chaseDiveMps !== null && sideOf(angle, frontRad, c.behindRad) === 'behind' && speedOf(b, c.yardM) - speedOf(a, c.yardM) >= c.chaseDiveMps) dive = true;
    const contact: Contact = { kind, aId, bId: b.id, angle, frontRad, dive, sack, speedMps: speedOf(b, c.yardM), holds: o.holds, atMs: view.timeMs, ...(o.meet ? { meet: o.meet } : {}), ...(o.downMs ? { downMs: o.downMs } : {}), ...(o.arm ? { arm: o.arm } : {}) };
    for (let i = out.length - 1; i >= 0; i--) {
      const k = out[i]!;
      if (k.aId === aId || k.bId === aId || k.aId === b.id || k.bId === b.id) {
        if (rankOf(k) > rankOf(contact)) return;
        out.splice(i, 1);
      }
    }
    out.push(contact);
  };
  for (const e of view.events) {
    switch (e.type) {
      case 'dive':
        mem[e.defenderId] = e.timeMs;
        break;
      case 'engage':
        add('block', e.blockerId, e.rusherId, { holds: 'none' });
        break;
      case 'block':
        add('block', e.blockerId, e.defenderId, { holds: 'none' });
        break;
      case 'brokenTackle':
        if (!beatenByMove.has(e.defenderId)) add('broken', e.defenderId, view.ball.carrierId, { holds: 'a' });
        break;
      case 'move': {
        // The move goes in as the man closes; its contact waits for the two to meet (`meet`).
        if (!e.defenderId) break;
        const kind: ContactKind | null =
          e.outcome === 'beat' ? beatKind(e) : e.outcome === 'held' && e.move === 'stiffArm' ? 'ripped' : null;
        const arm = e.move === 'stiffArm' ? { arm: (e.dir < 0 ? -1 : 1) as -1 | 1 } : {};
        if (kind) add(kind, e.defenderId, e.carrierId, { holds: 'a', meet: c.meet[kind], ...(e.outcome === 'beat' ? { downMs: e.outMs ?? c.beatMs[e.move] } : {}), ...arm });
        break;
      }
      case 'tackle':
        if (view.ball.loose || stumbleFall(view.events, e.carrierId)) break;
        add('tackle', e.tacklerId, e.carrierId, { dive: e.tacklerId in mem, holds: 'both' });
        break;
      case 'sack':
        add('tackle', e.rusherId, e.qbId, { sack: true, holds: 'both' });
        break;
      case 'ball_down': {
        // Forward progress: the man on him when the whistle went brings him down.
        const cid = view.ball.carrierId ?? e.result.winnerId ?? e.result.targetId;
        const car = cid ? by.get(cid) : undefined;
        if (!car || out.some((k) => k.bId === car.id) || stumbleFall(view.events, car.id)) break;
        // A touchdown spotted ahead of his body (forward progress over the plane) is a tackle too; one he ran or caught in isn't.
        const progress = e.result.reason === 'touchdown' && view.ball.status === 'dead' && !!view.ball.pos && view.ball.pos.y - car.pos.y > c.progressTd.aheadYds && !view.events.some((x) => x.type === 'catch' && x.timeMs === e.timeMs);
        if (e.result.reason !== 'whistle' && !progress) break;
        let best: ContactBody | null = null, bd = progress ? c.progressTd.reachYds : c.whistleReachYds;
        for (const p of view.players) {
          const d = Math.hypot(p.pos.x - car.pos.x, p.pos.y - car.pos.y);
          if (p.side === 'defense' && d <= bd) {
            best = p;
            bd = d;
          }
        }
        if (best) add('tackle', best.id, car.id, { holds: 'both' });
        break;
      }
      default:
        break;
    }
  }
  // The hit that jars a ball loose (`next.bl`) is the tackle to draw; the `tackle` event once the offense has it back isn't
  // another. Read off the ball, not the event: a slow frame can play several ticks and show only the last one's events.
  const L = view.ball.loose;
  if (L && mem[LOOSE] === undefined) {
    mem[LOOSE] = view.timeMs;
    add('tackle', L.tacklerId, L.carrierId, { dive: L.tacklerId in mem, holds: 'both' });
  }
  return { contacts: out, memory: mem };
}

/** A block's pair lasts while both are still engaged in the engine's view. */
export const blockHolds = (a: ContactBody | undefined, b: ContactBody | undefined): boolean => a?.action === 'engaged' && b?.action === 'engaged';

export interface ContactTimingConfig {
  /** A body the sim still plays (a trucked or missed defender) lies this long before he gets up, s. */
  lieS: number;
  /** He gets up this much faster than the captured get-up (the sim wants him back in the play)… */
  getUpRate: number;
  /** …and in no more than this, s (the captured get-up from his back is a slow 4.4 s). */
  getUpMaxS: number;
  /** Back to where the sim has him: at least this long, s… */
  releaseMinS: number;
  /** …and no faster than this, m/s (a long way back is a run, not a slide). */
  catchUpMps: number;
  /** Squaring two blockers up eases in and out over this long, s. */
  lockEaseS: number;
  /** Two blockers moving slower than this (m/s) lock up (the paired loop); faster, they keep the drive or the bull rush. */
  lockMaxMps: number;
  /** Bodies on the ground after a whistle keep everyone else this far (m) from their roots and hips… */
  clearM: number;
  /** …eased in over this long (s), so nobody stands inside the pile. */
  clearEaseS: number;
  /** A beaten man the sim keeps out (`Contact.downMs`) lies at least this long, and until he's back in the play. */
  minLieS: number;
  /**
   * A man run over or stiff-armed is knocked off the carrier's line, since the carrier runs on with the sim: back along
   * the carrier's heading (`backPerMps` × his speed, m) and `sideM` to the side he was on, eased out over `s`. The
   * carrier passes beside him, never through him.
   */
  knock: Partial<Record<ContactKind, { backPerMps: number; sideM: number; s: number }>>;
  /**
   * Near the goal line the pile is kept on the right side of it (J, 2026-12-19 01:30: "Keep no-slide everywhere; on plays
   * spotted inside about the 6, blend the correction into the fall so nobody lies in the end zone without a TD"). Only a
   * whistle pile whose dead ball is spotted within `zoneYds` of the goal line the carrier attacks is moved, and only along
   * the field, as little as it takes: on a play the engine did not score, so the carrier's root, hips and ball hand
   * (`handReachM` × his body scale around them) end `clearM` short of the line; on a touchdown, so they end `clearM` over it. The move is
   * eased in over the first `share` of the tackle clip (it rides the fall) and holds after: nothing moves once he lands.
   * Everywhere else nothing slides the pile.
   */
  goalLine: GoalLineConfig;
  /**
   * A beaten man the sim already has back in the play (a missed tackle is out 0.4 s, his clip and get-up take 2 s or
   * more) is let go once the sim has him this far (m) from where he's drawn: he gets up at once (or, still in his clip,
   * runs) and catches up, so nobody is drawn lying 20 yards from where the sim plays him.
   */
  leashM: number;
  /** A man the sim puts this far (m) from where it had him a frame before was lined up somewhere new (a drill tackler): his contact ends at once, no catching up. */
  teleportM: number;
  /** Let go on the leash while lying, he's up in at most this long (s): the sim already has him running. */
  leashGetUpS: number;
  /**
   * The tackler's lunge (J, 2026-12-06: the start-of-hit slide): a tackle fires with the two up to about a yard apart
   * (a dive about 2.2), so the tackler runs the gap to his place in the pair at this speed (m/s; 3d_engine's
   * `CONTACT.lunge`, intercepting the carrier's run) before his clip starts, instead of sliding there.
   */
  lungeMps: number;
  /**
   * The lunge's longest lead (s; 3d_engine's `CONTACT.lunge.maxS` is 0.35): a longer gap is run faster, never slower
   * (J, 2026-12-07: "too much of a gap at times" between the tackle and the drawn hit).
   */
  lungeMaxS: number;
  /**
   * Pairs whose a isn't carried on with the carrier's run (3d_engine's `CONTACT.carry` 'b': the missed tackler of a broken
   * tackle, the man trucked): a keeps his place on the carrier, moving with him, until the clips' hands land
   * (`ContactPair.contactS`), so the hit connects instead of grabbing where the carrier was when it fired.
   */
  track: ContactKind[];
  /**
   * The reach before the hit (J, 2026-12-07: the sim tackles at reach, both bodies + its arm, about 1.65–1.9 yd center to
   * center, so the drawn tackler was still apart when it fired): a defender closing on the ball carrier is drawn leaning
   * in toward him, `maxYds` at `toYds` center to center (about the sim's reach), nothing from `fromYds` out, eased
   * between, × how fast he closes (full at `fullClosingYps`, yd/s), never nearer than `spacingYds` (a tackle pair's own
   * spacing). Live and only on a held ball; a man in a contact or locked in a block never leans. The drawn lean moves at
   * most `rateYps` (yd/s) toward that, so it eases in and back out (the whistle, a man running by). `leanOf`.
   */
  lean: LeanConfig;
  /** What each runs before his half starts (a's lunge, b on into the hit), at the speed he's drawn moving: FOOTBALL_ACTIONS. */
  leadAction: { a: string; b: string };
}

export const DEFAULT_CONTACT_TIMING: ContactTimingConfig = {
  lieS: 0.5, getUpRate: 2.2, getUpMaxS: 1.3, releaseMinS: 0.3, catchUpMps: 7, lockEaseS: 0.18, lockMaxMps: 2.2, clearM: 0.7, clearEaseS: 0.35, minLieS: 0.25,
  knock: { truck: { backPerMps: 0.12, sideM: 0.95, s: 0.32 }, shoved: { backPerMps: 0.04, sideM: 1.0, s: 0.35 } },
  goalLine: { zoneYds: 6, edgeYds: 0.01, share: 0.8, handReachM: 1.1, clearM: 0.05, settleS: 2 },
  leashM: 3,
  teleportM: 5,
  leashGetUpS: 0.4,
  lungeMps: 6.5,
  lungeMaxS: 0.15,
  track: ['broken', 'truck'],
  lean: { fromYds: 3.2, toYds: 1.8, maxYds: 0.75, spacingYds: 1.1, fullClosingYps: 2, rateYps: 6 },
  leadAction: { a: 'run', b: 'carry' },
};

/** See `ContactTimingConfig.goalLine`. */
export interface GoalLineConfig {
  /** Piles whose dead ball is spotted this close to the goal line the carrier attacks (yd; over it counts) are kept on the right side. */
  zoneYds: number;
  /** The zone's edge is inclusive by this much (yd), so a spot at exactly `zoneYds` is in whatever the float rounding. */
  edgeYds: number;
  /** The correction is eased in over this share of the tackle clip. */
  share: number;
  /**
   * The farthest a downed carrier's ball hand lies from his root or his hips (m, for a neutral body; times his body
   * scale): the hand is only known from the kit's bones once drawn, so the correction keeps this much room around both.
   * Measured on 3d_engine's fall-clip ends (review of #381): up to ~1.06 m from the hips (fall_back), 0.86–0.93 m
   * beyond (fall_forward); 1.1 m covers both.
   */
  handReachM: number;
  /** How far short of (or over) the line the carrier's root, hips and hand reach end, m. */
  clearM: number;
  /** The clip's skid and coast have stopped by this long after its end (s): where the carrier's root ends is read there. */
  settleS: number;
}

export interface LeanConfig {
  fromYds: number;
  toYds: number;
  maxYds: number;
  spacingYds: number;
  fullClosingYps: number;
  rateYps: number;
}

/**
 * How far (yd, along the line from him to the carrier) a defender is drawn leaning in: see `ContactTimingConfig.lean`.
 * `dYds`: the two as drawn, center to center; `closingYps`: how fast that closes (yd/s, `closingOf`). Pure.
 */
export function leanOf(dYds: number, closingYps: number, cfg: LeanConfig): number {
  if (!(dYds > 0) || dYds >= cfg.fromYds) return 0;
  const near = Math.min(1, Math.max(0, (cfg.fromYds - dYds) / Math.max(1e-6, cfg.fromYds - cfg.toYds)));
  const k = near * near * (3 - 2 * near) * Math.min(1, Math.max(0, closingYps / Math.max(1e-6, cfg.fullClosingYps)));
  return Math.min(cfg.maxYds * k, Math.max(0, dYds - cfg.spacingYds));
}

/** How fast `t` closes on `c` (yd/s; positions yd, velocities yd/s, any one frame): his speed toward him less the carrier's away. */
export function closingOf(t: { pos: { x: number; y: number }; vel: { x: number; y: number } }, c: { pos: { x: number; y: number }; vel: { x: number; y: number } }): number {
  const dx = c.pos.x - t.pos.x, dy = c.pos.y - t.pos.y, d = Math.hypot(dx, dy);
  return d > 1e-6 ? ((t.vel.x - c.vel.x) * dx + (t.vel.y - c.vel.y) * dy) / d : 0;
}

/** The knock at `t` s into a contact: the eased share (0–1) of its full offset. */
export const knockShare = (t: number, s: number): number => {
  const k = Math.min(1, Math.max(0, t / Math.max(1e-6, s)));
  return 1 - (1 - k) * (1 - k);
};

/** How fast a get-up `getUpS` long plays: `getUpRate`, faster if that would take more than `getUpMaxS`. */
export const getUpRateOf = (getUpS: number, c: ContactTimingConfig = DEFAULT_CONTACT_TIMING, cut = false): number => Math.max(c.getUpRate, getUpS / (cut ? Math.min(c.getUpMaxS, c.leashGetUpS) : c.getUpMaxS));

export type ContactStage = 'pair' | 'down' | 'getup' | 'release' | 'done';

/**
 * Where a held body is in his contact `t` s after it began: his half of the pair (`duration`); then, if the whistle has
 * gone, his clip's last frame for good; if the sim still plays him, down (the last frame) for `lieS`, up (`getUpS` at
 * `getUpRateOf`), and back to the sim over `releaseS` (`releaseSeconds`). `k`: how far through the stage (0–1).
 */
export function contactStage(t: number, s: { duration: number; lying: boolean; live: boolean; getUpS: number; releaseS: number; lieS?: number; cutS?: number | null }, c: ContactTimingConfig = DEFAULT_CONTACT_TIMING): { stage: ContactStage; k: number } {
  const k = (x: number, len: number) => (len > 0 ? Math.min(1, Math.max(0, x / len)) : 1);
  // Let go on the leash (`leashM`) at `cutS`: lying, he gets up at once (`leashGetUpS`); in his clip or already getting
  // up, he runs back to the sim.
  if (s.live && s.cutS !== undefined && s.cutS !== null && t >= s.cutS) {
    let u = t - s.cutS;
    if (contactStage(s.cutS, { ...s, cutS: null }, c).stage === 'down') {
      const up = s.getUpS / getUpRateOf(s.getUpS, c, true);
      if (u < up) return { stage: 'getup', k: k(u, up) };
      u -= up;
    }
    return u < s.releaseS ? { stage: 'release', k: k(u, s.releaseS) } : { stage: 'done', k: 1 };
  }
  if (t < s.duration) return { stage: 'pair', k: k(t, s.duration) };
  let u = t - s.duration;
  // The whistle went: each holds his clip's last frame (lying or not). Cross-fading into the get-up's first frame instead
  // twists the body through a pose neither clip has.
  if (!s.live) return { stage: 'pair', k: 1 };
  if (s.lying) {
    const lie = s.lieS ?? c.lieS;
    if (u < lie) return { stage: 'down', k: k(u, lie) };
    u -= lie;
    const up = s.getUpS / getUpRateOf(s.getUpS, c);
    if (u < up) return { stage: 'getup', k: k(u, up) };
    u -= up;
  }
  if (u < s.releaseS) return { stage: 'release', k: k(u, s.releaseS) };
  return { stage: 'done', k: 1 };
}

/** How long the way back to the sim takes for a body `distM` metres from where the sim has him. */
export const releaseSeconds = (distM: number, c: ContactTimingConfig = DEFAULT_CONTACT_TIMING): number => Math.max(c.releaseMinS, distM / c.catchUpMps);

/** A root on the turf (world metres; heading as three's rotation.y: +z turned toward +x). */
export interface Root2 {
  x: number;
  z: number;
  heading: number;
}

/**
 * Two blockers squared up for the lock loop: the pair's spacing (`align`: a's root in b's body space, as 3d_engine's
 * pairs) set about the middle of where the sim has them, b facing a, so neither leaves his sim spot by more than half the gap.
 */
export function lockPlace(a: { x: number; z: number }, b: { x: number; z: number }, align: { x: number; z: number; yaw: number }): { a: Root2; b: Root2 } {
  const h = Math.atan2(a.x - b.x, a.z - b.z), c = Math.cos(h), s = Math.sin(h);
  const ox = c * align.x + s * align.z, oz = -s * align.x + c * align.z;
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
  return { b: { x: mx - ox / 2, z: mz - oz / 2, heading: h }, a: { x: mx + ox / 2, z: mz + oz / 2, heading: wrapPi(h + align.yaw) } };
}

/**
 * A body standing inside the pile, moved out of it: the shortest way out of every circle (`clearM` about each downed
 * body's root and hips) by `w` (0–1, eased in by the caller). Presentation only: the sim's spot is unchanged.
 */
export function clearOf(p: { x: number; z: number }, circles: readonly { x: number; z: number }[], r: number, w: number): { x: number; z: number } {
  let x = p.x, z = p.z;
  for (const c of circles) {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
    x += ux * (r - d) * w;
    z += uz * (r - d) * w;
  }
  return { x, z };
}
