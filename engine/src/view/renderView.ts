import type { DiskRole } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import type { Vec } from '../math/vec';
import { looseDown, looseHeight } from '../sim/next/bl_loose';
import { ballPosition } from '../sim/ballFlight';
import { goalLineY } from '../sim/field';
import { isHolding } from '../sim/next/tk_grip';
import { isGrasping } from '../sim/next/tk_sack';
import { engagementOf, lineActive } from '../sim/trenches';
import { diskOf, passerOf, type Phase, type PlayState, type SimEvent, type Side, type Stone } from '../sim/state';
import { tallness } from '../sim/next/bz_size';
import { drawnBallPos, drawnMeetYds } from '../sim/next/ct_catch';

export const PLAYER_ACTIONS = ['stance', 'idle', 'run', 'block', 'engaged', 'throw', 'catch', 'carry', 'tackle', 'down'] as const;
/**
 * What a player is doing, for the renderer's animation:
 * `stance` before the snap; `idle` standing; `run` moving; `block` a blocker
 * moving to his man; `engaged` locked in a block (either side); `throw` the
 * passer letting it go; `catch` a receiver hauling it in; `carry` the ball
 * carrier; `tackle` the man who made the tackle or sack; `down` the man brought down.
 */
export type PlayerAction = (typeof PLAYER_ACTIONS)[number];

export interface PlayerView {
  id: string;
  side: Side;
  role: DiskRole;
  /** Field yards: `x` across from the offense's left sideline, `y` downfield from the offense's own end line. */
  pos: Vec;
  /** yd/s. */
  vel: Vec;
  /** Radians: 0 = toward the right sideline, π/2 = downfield (the offense's attacking direction). */
  facing: number;
  action: PlayerAction;
}

export interface BallView {
  status: 'held' | 'inFlight' | 'dead';
  /** On the ground plane, in field yards. */
  pos: Vec;
  /** Above the ground, in yards. */
  height: number;
  carrierId: string | null;
  /** A live loose ball (`next.bl`), or one just won: drawn where it is, never in the tackled man's hand. The two in the hit that jarred it out. */
  loose?: { carrierId: string; tacklerId: string };
  /** An incomplete pass that just landed (`next.bl`): draw it hopping and rolling on. */
  lively?: true;
}

/** Everything a renderer reads for one frame. Plain JSON. */
export interface RenderView {
  tick: number;
  timeMs: number;
  phase: Phase;
  playType: 'run' | 'pass';
  /** The playbook play called, if any. */
  playId: string | null;
  losY: number;
  /** The line to gain (the goal line when it's goal to go). */
  firstDownY: number;
  spotX: number;
  players: PlayerView[];
  ball: BallView;
  /** Someone is running with the ball (after a handoff, a catch, a direct snap, or a QB who tucked it and ran). */
  carry: boolean;
  /** What happened on the last step: snap, handoff, throw, catch, tackle, sack, touchdown… */
  events: SimEvent[];
}

const recent = (sinceMs: number | null | undefined, now: number, windowMs: number): boolean => sinceMs !== null && sinceMs !== undefined && now - sinceMs <= windowMs;

function actionOf(d: Stone, state: PlayState, config: ResolvedConfig): PlayerAction {
  const v = config.view;
  const now = state.timeMs;
  const r = state.result;
  // A waiting drill tackler (`config/drill.ts`) stays in his stance until he wakes.
  if (state.phase === 'presnap' || (d.dormant && !d.beaten)) return 'stance';
  if (r) {
    if (state.loose?.recovery?.playerId === d.id) return state.loose.recovery.how === 'scoop' ? 'carry' : 'down';
    if (r.tacklerId === d.id) return 'tackle';
    if (r.tacklerId && (r.winnerId === d.id || (r.reason === 'sack' && state.ball.status === 'dead' && d.role === 'QB'))) return 'down';
  }
  const ball = state.ball;
  // A live loose ball: the two in the hit are down with it, and nobody is throwing.
  const L = state.loose;
  if (L && looseDown(L, d.id)) return d.id === L.carrierId ? 'down' : 'tackle';
  if (ball.status === 'held' && ball.carrierId === d.id) {
    if (state.yac?.kind === 'catch' && recent(state.yac.catchMs, now, v.catchPoseMs)) return 'catch';
    return 'carry';
  }
  if (ball.status === 'inFlight' && !ball.lateral && !L && !ball.tip && d.role === 'QB' && recent(ball.launchMs, now, v.throwPoseMs)) return 'throw';
  if (lineActive(state) && engagementOf(state.line, d.id)) return 'engaged';
  if (d.block && d.block.untilMs > now) return 'engaged';
  // Hanging on the carrier (`next.tk`): pushing at him, body to body.
  if (isHolding(state.yac, d.id) || isGrasping(state, d.id)) return 'engaged';
  const speed = Math.abs(d.vel.x) + Math.abs(d.vel.y);
  const blocking = lineActive(state) && state.line?.assignments[d.id] !== undefined;
  if (blocking) return 'block';
  return speed >= v.standingSpeedYdsPerS ? 'run' : 'idle';
}

function ballView(state: PlayState, config: ResolvedConfig): BallView {
  const b = config.view.ball;
  const ball = state.ball;
  // Loose, or just won: where it really is (the dead ball's own spot is the tackle's).
  const L = state.loose;
  if (L && ball.status !== 'held') {
    const at = L.recovery?.at ?? ballPosition(state) ?? L.spot;
    return { status: L.recovery ? 'dead' : 'inFlight', pos: { ...at }, height: b.groundYds + looseHeight(state, config), carrierId: null, loose: { carrierId: L.carrierId, tacklerId: L.tacklerId } };
  }
  const pos = ballPosition(state) ?? { x: state.spotX, y: state.losY };
  if (ball.status === 'held') return { status: 'held', pos: { ...pos }, height: b.carryYds, carrierId: ball.carrierId };
  const r = state.result;
  const lively = config.next.bl.enabled && r?.reason === 'arrival' && (r.kind === 'noContest' || r.kind === 'tipped');
  if (ball.status === 'dead') return { status: 'dead', pos: { ...drawnBallPos(state, pos) }, height: b.groundYds, carrierId: null, ...(lively ? { lively } : {}) };
  // A pass: a parabola from the hand to the catch point, peaking at g·T²/8 over the straight line.
  const flightS = Math.max(1e-6, (ball.arriveMs - ball.launchMs) / 1000);
  const t = Math.min(1, Math.max(0, (state.timeMs - ball.launchMs) / (ball.arriveMs - ball.launchMs)));
  const apex = (b.gravityYdsPerS2 * flightS * flightS) / 8;
  const place = (ball.tip ? undefined : ball.place?.height) ?? 'chest';
  const catchYds = place === 'chest' ? b.catchYds : config.next.qb.placement.height.drawnYds[place];
  // It leaves the thrower's hand and comes down at the target's, however tall they are (`next.bz`; 1 for ordinary men).
  const thrower = ball.lateral ? diskOf(state.disks, ball.lateral.fromId) : passerOf(state);
  // A tip (`next.ct.tip`) goes up from where it was hit, not from a passer's hand.
  const from = ball.tip ? (state.catchDraw?.tipYds ?? b.catchYds) : b.releaseYds * tallness(thrower, config);
  // Catch types (`next.ct`): the arc ends where he means to take it.
  const end = drawnMeetYds(state) ?? catchYds * tallness(diskOf(state.disks, ball.targetId), config);
  const height = from + (end - from) * t + 4 * apex * t * (1 - t);
  return { status: 'inFlight', pos: { ...drawnBallPos(state, pos) }, height, carrierId: null };
}

/** The renderer's view of a play state: per-player pose and action, the ball in 3D, the play type and this step's events. */
export function renderView(state: PlayState, config: ResolvedConfig): RenderView {
  const goal = goalLineY(config.sport);
  return {
    tick: state.tick,
    timeMs: state.timeMs,
    phase: state.phase,
    playType: state.call.type,
    playId: state.playId,
    losY: state.losY,
    firstDownY: Math.min(goal, state.losY + state.situation.distance),
    spotX: state.spotX,
    players: state.disks.map((d) => ({ id: d.id, side: d.side, role: d.role, pos: { ...d.pos }, vel: { ...d.vel }, facing: d.facing, action: actionOf(d, state, config) })),
    ball: ballView(state, config),
    carry: state.yac !== null && state.ball.status === 'held',
    events: state.events,
  };
}
