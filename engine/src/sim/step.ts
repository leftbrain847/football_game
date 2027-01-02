import type { ResolvedConfig } from '../config/game';
import { arriveBall } from './ballFlight';
import { lateral } from './lateral';
import { aiLateralTick } from '../rules/aiLateral';
import type { PlayerInput, StepInput } from './inputs';
import { moveDisks } from './moveDisks';
import { observe } from './observe';
import { applyPresnapInputs } from './presnap';
import { qbTick, scrambleNow, startScramble } from './qbTick';
import { snap } from './snap';
import { throwAway, throwTo, throwToSpot } from './throwBall';
import { yacTick } from './yac';
import { looseTick, pressLoose } from './next/bl_loose';
import { drillTick } from './drill';
import { moveTick, setPace, startMove } from './moves';
import { rhythmTick } from './next/bc_chain';
import { aiReach, reachTick, startReach } from './next/bc_reach';
import { stumbleTick } from './next/bc_stumble';
import { legsTick } from './next/mq_legs';
import { answerTick, spyRushTick } from './next/mq_spy';
import { aiMoveTick } from './aiMoves';
import { noteSoFar } from './moveRules';
import { sack, startLine, trenchTick } from './trenches';
import { rushTick } from './next/ol_rush';
import { graspThrow, graspTick } from './next/tk_sack';
import { separate } from './collide';
import { releaseTick } from './release';
import { lineTick } from './next/ps_line';
import { pressTick } from './next/mn_press';
import { rubTick } from './next/mn_rubs';
import { adjustRoutesTick } from './next/mn_adjust';
import { handoffTick, rereadLane } from './run';
import type { PlayState } from './state';
import { callCatch } from './next/ct_catch';
import { noPitch, noThrow, optionTick, riding } from './next/pb_option';
import { screenTick, setting } from './next/pb_screen';
import { noWidePitch, wideTick } from './next/pb_wide';
import { timeUpTick } from './timeUp';
import { clockPlayTick } from './clockPlay';
import { applyHumanInputs, joinRush } from './human';
import { duCatchTick, duFeetTick, duHitTick } from './next/du_ball';
import { duRushTick } from './next/du_rush';
import { duAiCatchTick, duAiTick } from './next/du_ai';
import { mindInputs, mindSnap, mindsCatchTick, mindsHitTick, mindsJoinRush, mindsRushTick, seatConfig } from './minds_tick';
import { pocketCross, setQbMove } from './pocket';
import { startPump } from './next/qb_pump';

/**
 * Advance the play by `dt` ms (default one tick), as whole fixed ticks so the
 * same seed and events always give the same play. Pure: never mutates `state`.
 * Events apply on the first tick; `state.events` holds what this call emitted.
 *
 * - presnap: apply inputs, move disks (motions, defensive alignment), and snap
 *   at the end of the tick if a `hike` input arrived.
 * - live: a player `throw`, a carrier's `move` (sim/moves.ts; an engine-run carrier's from sim/aiMoves.ts), else the QB policy's decision (may throw), move players, the trenches
 *   (blocks, pass rush, sacks), resolve the catch when the
 *   ball arrives, end the play at `maxPlayDurationMs` (a ball in the air or a carry goes on, to `playCapMs` at the latest).
 * Every unresolved tick ends by recording what the defense can observe.
 * - resolved: terminal, returns `state` unchanged.
 */
export function step(state: PlayState, inputs: readonly StepInput[], config: ResolvedConfig, dt: number = config.sim.tickMs): PlayState {
  const ticks = dt / config.sim.tickMs;
  if (!Number.isInteger(ticks) || ticks < 1) {
    throw new Error(`dt ${dt} must be a positive whole number of ticks (${config.sim.tickMs} ms)`);
  }
  if (state.phase === 'resolved') return state.events.length === 0 ? state : { ...state, events: [] };
  let s: PlayState = state.events.length === 0 ? state : { ...state, events: [] };
  for (let i = 0; i < ticks && s.phase !== 'resolved'; i++) s = stepTick(s, i === 0 ? inputs : [], config);
  return s;
}

/** One fixed tick. */
function stepTick(state: PlayState, inputs: readonly StepInput[], config: ResolvedConfig): PlayState {
  // `moves.ai.ev`: what the play has done so far is kept for the carrier's choice (`sim/moveRules.ts`); off, untouched.
  return noteSoFar(tickOnce(state, inputs, config), state.events.length, config);
}

function tickOnce(state: PlayState, sent: readonly StepInput[], config: ResolvedConfig): PlayState {
  // The kneel and the spike (`sim/clockPlay.ts`): nobody contests them, so nothing below runs.
  if (config.clockPlays.call) return clockPlayTick(state, sent as readonly PlayerInput[], config.clockPlays.call, config);
  let s = state;
  let hike = false;
  let inputs = sent as readonly PlayerInput[];
  // Men driven from outside (`sim/minds.ts`): their orders first. Nobody driven and nobody asked for: nothing here runs.
  if (s.minds || sent.some((i) => i.type === 'mind' || i.type === 'mindOff')) {
    ({ state: s, inputs } = mindInputs(s, sent, config));
    if (s.phase === 'live' || inputs.some((i) => i.type === 'snap')) config = seatConfig(s, config);
  }
  // The person's defender: who, the dial, and the action press (live).
  if (inputs.length > 0) s = applyHumanInputs(s, inputs, config);
  if (s.phase === 'presnap') ({ state: s, hike } = applyPresnapInputs(s, inputs, config));
  if (s.phase === 'live') {
    // `qb.decision` records only what happened this tick.
    if (s.qb.decision !== null) s = { ...s, qb: { ...s.qb, decision: null } };
    for (const input of inputs) {
      const before = s;
      if (input.type === 'steer') s = { ...s, control: { x: input.x, y: input.y } };
      else if (input.type === 'lateral' && (noPitch(s, config) || noWidePitch(s, config))) continue;
      else if (input.type === 'lateral') s = lateral(s, input.receiverId, config);
      else if (input.type === 'move') s = s.loose ? pressLoose(s, config) : startMove(s, input.move, input.dir, config);
      else if (input.type === 'catchCall') s = callCatch(s, input.call, config);
      else if (input.type === 'pace') s = setPace(s, input.share);
      // A designed run has no throws (and no QB decisions); neither has a QB who tucked it and ran.
      else if (s.call.type === 'run' || s.yac) continue;
      else if (noThrow(s) && (input.type === 'throw' || input.type === 'throwAt' || input.type === 'throwAway')) continue;
      // A rusher has him (`next.tk.sack`): no running off.
      else if (s.grasp && input.type === 'scramble') continue;
      else if (input.type === 'throw') s = throwTo(s, input.receiverId, config, input.style, input.speedYdsPerS);
      else if (input.type === 'throwAt') s = throwToSpot(s, { x: input.x, y: input.y }, config, input.style, input.speedYdsPerS);
      else if (input.type === 'throwAway') s = throwAway(s, config);
      else if (input.type === 'scramble') s = startScramble(s, config);
      else if (input.type === 'pumpFake') s = startPump(s, input.x, input.y, config);
      else if (input.type === 'qbMove') s = setQbMove(s, input.x, input.y, config);
      // …and a throw that gets away with a man on him may not: his arm can be hit.
      if (before.grasp && s !== before) s = graspThrow(before, s, config, sack);
    }
    if (s.yac && config.yac.lateral.aiChancePerTick > 0) s = aiLateralTick(s, config);
    // Next gameplay: the quarterback's legs (`sim/next/mq_legs.ts`).
    if (config.next.mq.enabled && !riding(s) && !(s.screen && setting(s, config))) s = legsTick(spyRushTick(answerTick(s, config), config), config);
    // An engine-run carrier's own moves (`moves.ai`; never one a person drives).
    if (config.next.bc.enabled && s.yac && aiReach(s, config)) s = startReach(s, config);
    if (s.yac && s.phase === 'live') s = aiMoveTick(s, config);
    // Receivers who adjust (`next.mn.adjust`): before the QB looks (never during an option's ride or a screen).
    if (s.phase === 'live' && config.next.mn.enabled && config.next.mn.adjust.enabled && !s.screen && !riding(s)) s = adjustRoutesTick(s, config);
    // A read option or an RPO (`sim/next/pb_option.ts`): give, keep or pull; the QB's own reads wait for it.
    if (s.phase === 'live' && s.option) s = optionTick(s, config, { keep: scrambleNow, startLine });
    if (s.phase === 'live' && s.screen) s = screenTick(s, config, throwTo);
    if (s.phase === 'live' && s.call.type === 'pass' && !s.grasp && !riding(s) && !(s.screen && setting(s, config))) s = qbTick(s, config);
    if (s.phase === 'live') s = joinRush(s, config);
    if (s.phase === 'live' && s.minds) s = mindsJoinRush(s, config);
  }
  s = s.phase !== 'resolved' ? moveDisks(s, config, config.sim.tickMs) : { ...s, tick: s.tick + 1, timeMs: s.timeMs + config.sim.tickMs };
  // A person's QB moving in the pocket who crosses the line is a runner now (sim/pocket.ts).
  if (s.phase === 'live' && s.qb.move && !s.grasp) s = pocketCross(s);

  if (hike) s = mindSnap(snap(s, config));
  if (s.phase === 'live') s = rereadLane(s.wide ? wideTick(s, config) : handoffTick(s, config), config);
  // Rush moves, stunts and late blitzes (`next.ol.rush`).
  if (s.phase === 'live' && config.next.ol.enabled) s = rushTick(s, config);
  if (s.phase === 'live') s = duRushTick(trenchTick(s, config), config);
  if (s.phase === 'live' && s.minds) s = mindsRushTick(s, config);
  if (s.grasp) s = graspTick(s, config, sack);
  // Bodies don't overlap (`body.collision`): after everyone has moved and the blocks are placed.
  if (s.phase === 'live') s = separate(s, config);
  if (s.phase === 'live' && config.next.mn.enabled) s = rubTick(pressTick(s, config), config);
  if (s.phase === 'live') s = releaseTick(s, config);
  if (s.atLine && s.phase === 'live') s = lineTick(s, config);
  // Drill rows (`config/drill.ts`): wake, spawn and drop before the tackles are tried.
  if (s.phase === 'live' && s.drill) s = drillTick(s, config);
  if (s.phase === 'live') s = duHitTick(duFeetTick(s, config), config);
  if (s.phase === 'live' && s.minds) s = mindsHitTick(s, config);
  // Engine-run defenders go up for a ball in the air (`next.du.ai`), before it can come down.
  if (s.phase === 'live' && config.next.du.ai.enabled) s = duAiTick(s, config);
  if (s.phase === 'live') s = s.loose ? looseTick(s, config) : s.yac ? yacTick(s, config) : mindsCatchTick(s, duAiCatchTick(s, duCatchTick(s, arriveBall(s, config), config), config), config);
  const move = s.moves?.active ?? null;
  if (s.phase === 'live') {
    const before = s.disks;
    s = moveTick(s, config);
    // A juke's hop comes after the bodies were kept apart: he can land in a man, so they are again (`moves.contact`).
    if (config.moves.contact.enabled && move?.kind === 'juke' && s.phase === 'live' && s.disks !== before) s = separate(s, config);
  }
  // Next gameplay: the carrier's stumbles (`sim/next/bc_stumble.ts`).
  if (config.next.bc.enabled || s.stumble) s = stumbleTick(s, move, config);
  if (config.next.bc.enabled) s = rhythmTick(s, config);
  if (s.reach) s = reachTick(s, config);
  s = timeUpTick(s, config);
  return s.phase === 'resolved' ? s : observe(s, config);
}
