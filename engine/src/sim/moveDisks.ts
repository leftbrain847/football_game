import type { ResolvedConfig } from '../config/game';
import { distance } from '../math/vec';
import { afterCatchPolicy, defensePolicy } from '../policies/registry';
import { advanceDisk } from './advanceDisk';
import type { PlayState, Stone } from './state';
import { speedScale } from './yac';
import { isHolding } from './next/tk_grip';
import { lineCommands, runAim } from './trenches';
import { stalkCommands } from './next/ru_second_level';
import { rfSafeties } from './next/rf_fits';
import { moveSteer, paceFactor } from './moves';
import { paceSpeed } from './next/bc_chain';
import { reachOf } from './next/bc_reach';
import { graspSpeed, isGrasping } from './next/tk_sack';
import { stumbleSpeed, stumbleTurn } from './next/bc_stumble';
import { sidelineCommand } from './next/mq_legs';
import { spyCommand } from './next/mq_spy';
import { humanCommand } from './human';
import { duTurn } from './next/du_ball';
import { looseCommands, looseDown } from './next/bl_loose';
import { trackCommand } from './next/ct_contest';
import { pocketCommand } from './pocket';
import { optionCommands } from './next/pb_option';
import { toBall } from './next/qb_placement';
import { screenCommands } from './next/pb_screen';
import { shotCommands } from './next/pb_shot';
import { wideCommands, wideSpeed } from './next/pb_wide';
import { jumping } from './next/ps_line';
import { overTheTop } from './next/pu_air';
import { chasersOf, pursuitPlan } from './next/pu_pursuit';
import { rubFactor } from './next/mn_rubs';
import { recoverFactor } from './next/mn_recover';
import { mindCommand } from './minds_tick';
import { breakdownCommand, countRun, fatigueFactor } from './realism';

/** Steer every disk one tick: offense follows its path, defense its policy (which may update its memory). With `advanceMs`, the tick and the clock move on too. */
export function moveDisks(state: PlayState, config: ResolvedConfig, advanceMs = 0): PlayState {
  // While the passer holds the ball the trenches steer the protectors and the rushers.
  const trenches = lineCommands(state, config);
  // New plays (`sim/next/pb_*.ts`): an option's key, a reverse's two men, a screen's linemen have their own orders.
  const keyed = state.option ? optionCommands(state, config) : state.wide ? wideCommands(state, config) : state.screen ? screenCommands(state, config) : state.shot ? shotCommands(state, config) : null;
  const line = keyed ? { ...trenches, ...keyed } : trenches;
  // The person's defender, while he steers him (or after he went up for the ball); `null` leaves him to the AI.
  const human = humanCommand(state, config);
  const humanId = human ? state.human?.id : undefined;
  // The men driven from outside (`sim/minds.ts`): nobody else gives them an order. Until the snap they line up with everyone.
  const minds = state.phase === 'live' ? state.minds : undefined;
  // Team pursuit (`next.pu`): the free defenders share out the carrier; their commands win over the policy's and the line's.  A man with a new play's own order (a key who bit) isn't free.
  const chase = config.next.pu.enabled && state.yac ? pursuitPlan(state, chasersOf(state, config).filter((d) => !keyed?.[d.id] && !minds?.[d.id]), humanId, config) : null;
  if (chase) Object.assign(line, chase.commands);
  // The defense policy needn't steer the defenders the trenches, the chase or the person already do (their commands win below).
  const { commands, memory: policyMemory } = defensePolicy(config.defense.policy).commands(state, config, (id) => id === humanId || line[id] !== undefined || minds?.[id] !== undefined);
  // With a pass in the air, the men who can't get to it in time take their angle on the catch.
  if (config.next.pu.enabled && state.ball.status === 'inFlight') Object.assign(commands, overTheTop(state, commands, config));
  const memory = chase ? { ...policyMemory, pursuit: chase.jobs } : policyMemory;
  // After the catch (and while a lateral is in the air), the man with the ball and the blockers take orders; anyone not ordered keeps running the route.
  // A person moving his QB in the pocket (`qbMove`, sim/pocket.ts): his stick, not his drop.
  const pocket = state.qb.move ? pocketCommand(state, config) : null;
  // A pass put to a side of its man (`next.qb.placement`): he works to it.
  const placed = toBall(state, config);
  // A loose ball (`next.bl`): everyone's after it.
  const loose = state.loose ? looseCommands(state, config) : null;
  // The receiver goes to where the pass is really coming down (`next.ct.track`; null when off).
  const tracker = trackCommand(state, config);
  const lateralUp = state.ball.status === 'inFlight' && state.ball.lateral !== null;
  const offense = state.yac || lateralUp ? afterCatchPolicy(config.yac.policy).commands(state, config) : {};
  // Receivers blocking downfield on a run (`next.ru.stalk`), from the snap.  Not one about to get the ball (`state.wide`).
  const stalk = state.line?.ru ? stalkCommands(state, runAim(state, config), config) : null;
  // Safeties in the run fits (`next.rf`).
  const fill = state.line?.rf ? rfSafeties(state, config) : null;
  // Next gameplay: a quarterback steps out of bounds rather than take a hit (`sim/next/mq_legs.ts`).
  const out = config.next.mq.enabled ? sidelineCommand(state, config) : null;
  if (out) offense[out.id] = out.cmd;
  const spy = config.next.mq.enabled ? spyCommand(state, config) : null;
  if (spy) commands[spy.id] = spy.cmd;
  // Read once, not for each man: most plays have none of these (this is the engine's hottest loop).
  const recovers = config.next.mn.enabled, stumbles = !!state.stumble, reaches = !!state.reach, grasped = !!state.grasp, presnap = state.phase === 'presnap';
  // Defenders on a run, or on the man with the ball, plant on a reversal as he does (`defense.plantRun`).
  const plants = config.defense.plantRun && (state.yac !== null || state.call.type === 'run');
  const disks = state.disks.map((d): Stone => {
    // A carrier's move (sim/moves.ts) changes his speed and turn, and a juke steps him across.
    const mv = moveSteer(state, d, config);
    // A person's carrier at the pace he chose (`moves.pace`): 1 for anyone else, or during a move.
    // Making up ground in man coverage (`next.mn.recover`): 1 for everyone else.
    const lift = recovers ? recoverFactor(state, d, config) : 1;
    const slow = speedScale(d, state.timeMs, config, state.yac) * (mv?.speed ?? 1) * trafficFactor(state, d, config) * paceFactor(state, d, config) * (state.wide ? wideSpeed(state, d, config) : 1) * fatigueFactor(state, d, config) * (stumbles ? stumbleSpeed(state, d.id, config) : 1) * paceSpeed(state, d.id, config) * (grasped ? graspSpeed(state, d.id, config) : 1) * (state.mnRubs ? rubFactor(state, d, config) : 1) * lift;
    const mine = d.id === humanId && !(state.loose && looseDown(state.loose, d.id)) ? human : null;
    // An engine-run defender on the carrier breaks down as he closes (`defense.breakdown`; not one in the trenches).
    // A waiting drill tackler (`config/drill.ts`) stands until he wakes.
    const mind = minds?.[d.id] !== undefined && !(state.loose && looseDown(state.loose, d.id)) ? (mv?.cmd ?? mindCommand(state, d, config)) : null;
    const asked = loose?.[d.id] && !mind && !(mine && d.side === 'defense') ? loose[d.id] : reaches && reachOf(state, d.id) ? ({ type: 'coast' } as const) : d.dormant ? ({ type: 'stop' } as const) : isHolding(state.yac, d.id) || (grasped && isGrasping(state, d.id)) ? ({ type: 'coast' } as const) : mind ? mind : d.side === 'defense' ? (mine ?? line[d.id] ?? fill?.[d.id] ?? breakdownCommand(state, d, commands[d.id], config) ?? { type: 'stop' as const }) : (keyed?.[d.id] ?? (pocket?.id === d.id ? pocket.cmd : undefined) ?? (tracker?.id === d.id ? tracker.cmd : undefined) ?? mv?.cmd ?? (d.id === state.wide?.carrierId ? undefined : stalk?.[d.id]) ?? offense[d.id] ?? line[d.id] ?? (placed?.id === d.id ? placed.cmd : undefined));
    // A move that lifts his top speed (a burst) lifts the speed he's asked to run too, or the command would cap it.
    const lifted = asked?.type !== 'seek' ? asked : mv && mv.speed > 1 ? { ...asked, speed: asked.speed * mv.speed } : lift > 1 ? { ...asked, speed: asked.speed * lift } : asked;
    // The ball carrier plants and drives on a cut past 90° (`sim.turnCost.carrierPlant`), not during a move.
    const carrier = d.id === state.yac?.carrierId;
    const cmd = !mv && lifted?.type === 'seek' && carrier && config.sim.turnCost.enabled && config.sim.turnCost.carrierPlant ? { ...lifted, plant: true } : plants && d.side === 'defense' && !mine && !mind && lifted?.type === 'seek' ? { ...lifted, plant: true } : lifted;
    // A person steering the carrier (or a defender) gets a quicker turn, so what the keys say is what you see.
    const steered = d.id === state.yac?.carrierId && config.yac.carrier.control === 'player';
    const turn = (steered ? config.yac.carrier.steeredTurnFactor : mine ? config.defender.turnFactor * duTurn(state, config) : mind && d.side === 'defense' && state.yac ? config.defender.turnFactor : 1) * (mv?.turn ?? 1) * (stumbles ? stumbleTurn(state, d.id, config) : 1);
    return countRun(d, advanceDisk(d, config, presnap && jumping(state, d.id) ? 'live' : state.phase, state.losY, state.timeMs, cmd, slow, turn, carrier && mv ? 'exempt' : carrier), config);
  });
  // `advanceMs`: the step loop's clock moves on in the same copy of the state (one copy a tick fewer).
  return advanceMs ? { ...state, disks, defense: memory, tick: state.tick + 1, timeMs: state.timeMs + advanceMs } : { ...state, disks, defense: memory };
}

/** A run's carrier in traffic: within `run.traffic.radiusYds` of a block, he runs at `speedFactor` (bodies in the way). */
export function trafficFactor(state: PlayState, d: Stone, config: ResolvedConfig): number {
  if (state.yac?.kind !== 'run' || d.id !== state.yac.carrierId || !state.line) return 1;
  const T = config.run.traffic;
  return state.line.engagements.some((e) => distance(e.contact, d.pos) <= T.radiusYds) ? T.speedFactor : 1;
}
