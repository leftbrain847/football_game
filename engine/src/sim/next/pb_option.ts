/**
 * Option plays (lane PB: `config/next/pb.ts`): the read option and RPOs. The call is a pass (the QB has the ball and
 * may keep or throw it) that carries the run it may become; giving the ball turns the call into that run, and from
 * there the engine's own handoff, blocks and carry play it. Everything here is skipped unless the called play is one
 * of these, which takes `next.pb.enabled`.
 */
import { qbRunOf } from './mq_runs';
import type { ResolvedConfig } from '../../config/game';
import type { PbOptionConfig, PbPlayDef } from '../../config/next/pb';
import type { PlayDef, ReceiverSlot } from '../../config/plays';
import type { RunPlayDef } from '../../config/run';
import { clamp, distance, type Vec } from '../../math/vec';
import * as det from '../../math/det';
import { diskParams } from '../diskParams';
import type { PlayerInput } from '../inputs';
import { sideDraw } from '../learning';
import { ratingFactor } from '../ratings';
import { compareIds, diskOf, holder, isReceiver, type LineState, type PlayCall, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';

/** An option play's progress (`PlayState.option`; absent on every other play). */
export interface OptionState {
  kind: 'read' | 'rpo';
  /** The defender left alone (`null`: nobody fits, so the read is a plain give). */
  keyId: string | null;
  /** What the key chose at the snap. */
  plan: 'crash' | 'sit';
  /** Where a sitting key goes. */
  sitAt: Vec;
  /** `ride` until the ball is given, pulled or thrown. */
  stage: 'ride' | 'gave' | 'pulled';
  /** An engine-run QB's read, made at the snap: he'll pull it. */
  pulls: boolean;
  /** Where the key stood at the snap, and how long a person has steered him since: past `option.steeredMs` he is read by what he did. */
  from: Vec;
  steeredMs: number;
  /** When it left `ride`, ms. */
  decidedMs: number | null;
}

/** The added plays while the feature is on. */
export const pbEntries = (config: ResolvedConfig): PbPlayDef[] => (config.next.pb.enabled ? config.next.pb.entries : []);
/** The offense's book with the added plays. */
export const bookOf = (config: ResolvedConfig): PlayDef[] => (config.next.pb.enabled ? [...config.plays.entries, ...config.next.pb.entries] : config.plays.entries);
/** A run by id: the engine's, or (while on) one of the added plays'. */
export const runDefOf = (config: ResolvedConfig, runId: string): RunPlayDef | undefined =>
  config.run.plays.find((p) => p.id === runId) ?? (config.next.pb.enabled ? config.next.pb.runs.find((p) => p.id === runId) : undefined) ?? qbRunOf(config, runId);

/** The run an option entry may give, or `undefined` when it isn't one. */
export const optionRunOf = (def: PbPlayDef): string | undefined => (def.option ? (def.type === 'run' ? def.runId : def.optionRunId) : undefined);

/** An option play's expansion: its routes and the pass call that carries its run. `null` for any other play. */
export function expandOption(state: Pick<PlayState, 'disks'>, def: PlayDef, slots: Record<string, ReceiverSlot>, strong: 1 | -1): { inputs: PlayerInput[]; call: PlayCall } | null {
  const pb = def as PbPlayDef;
  const runId = optionRunOf(pb);
  if (!pb.option || !runId) return null;
  const dir = pb.type === 'run' && pb.side === 'weak' ? (strong === 1 ? -1 : 1) : strong;
  const inputs: PlayerInput[] = [{ type: 'setRun', runId: null }, { type: 'setQbSlide', slideId: null }];
  for (const d of state.disks.filter(isReceiver)) {
    const slot = slots[d.id];
    inputs.push({ type: 'setRoute', diskId: d.id, routeId: (pb.type === 'pass' && slot && pb.routes[slot]) || null });
  }
  const target = Object.entries(slots).find(([, s]) => s === pb.option!.target)?.[0];
  return { inputs, call: { type: 'pass', option: { kind: pb.option.kind, runId, dir, ...(target ? { targetId: target } : {}) } } };
}

/** The call's option, while it is still one (a give turns the call into the run). */
export const optionCallOf = (state: Pick<PlayState, 'call'>) => (state.call.type === 'pass' ? state.call.option : undefined);

/**
 * The defender an option leaves alone, as they stand: a read option's is the widest lineman on the back side; an RPO's
 * is the linebacker (else the shallowest safety) nearest the middle of the ball and the target. `null` with neither.
 */
export function optionKeyOf(state: Pick<PlayState, 'disks' | 'call' | 'spotX' | 'losY'>): Stone | null {
  const o = optionCallOf(state);
  if (!o) return null;
  const defense = state.disks.filter((d) => d.side === 'defense');
  if (o.kind === 'read') {
    return defense.filter((d) => d.role === 'DL' && (d.pos.x - state.spotX) * o.dir < 0)
      .sort((a, b) => (a.pos.x - b.pos.x) * o.dir || compareIds(a.id, b.id))[0] ?? null;
  }
  const target = o.targetId ? diskOf(state.disks, o.targetId) : undefined;
  if (!target) return null;
  const x = (target.pos.x + state.spotX) / 2;
  const near = (role: string) => defense.filter((d) => d.role === role).sort((a, b) => Math.abs(a.pos.x - x) - Math.abs(b.pos.x - x) || a.pos.y - b.pos.y || compareIds(a.id, b.id))[0];
  return near('LB') ?? near('S') ?? null;
}

/** A receiver on a called route: never the back, who has the run whatever route he was given at the line. */
const onRoute = (d: Stone): boolean => isReceiver(d) && d.role !== 'RB' && d.routeId !== null;

/**
 * At the snap: pick the key and his choice, and block the run around him. `snapRun` and `startLine` are the engine's
 * own (passed in, so this file and theirs don't import each other); routed receivers keep their routes.
 */
export function snapOption(
  state: PlayState,
  config: ResolvedConfig,
  snapRun: (s: PlayState, play: RunPlayDef, dir: 1 | -1, c: ResolvedConfig) => PlayState,
): PlayState {
  const o = optionCallOf(state);
  const play = o && runDefOf(config, o.runId);
  if (!o || !play) return state;
  const C = config.next.pb.option;
  const ran = snapRun(state, play, o.dir, config);
  const routed = new Map(state.disks.filter(onRoute).map((d) => [d.id, d.path]));
  const disks = ran.disks.map((d): Stone => {
    const route = routed.get(d.id);
    if (route) return { ...d, path: route };
    // A back motioned off his spot has another way to come: he runs to the mesh and waits there for the ball.
    if (d.side === 'offense' && d.role === 'RB' && d.path && distance(d.pos, d.home) > C.lateBackYds) return { ...d, path: { ...d.path, waypoints: d.path.waypoints.slice(1, 2).map((w) => ({ ...w, speed: 1 })), end: 'stop' } };
    return d;
  });
  const key = optionKeyOf(state);
  const target = o.targetId ? diskOf(disks, o.targetId) : undefined;
  const away = key ? Math.sign(key.pos.x - state.spotX) || 1 : 1;
  const sitAt = !key ? { x: state.spotX, y: state.losY }
    : o.kind === 'read' ? { x: key.pos.x + away * C.sit.outYds, y: state.losY + C.sit.pastYds }
    : { x: state.spotX + ((target?.pos.x ?? key.pos.x) - state.spotX) * C.drop.share, y: state.losY + C.drop.depthYds };
  const plan = key && sideDraw(state.rng, key.id, 'rush') < C.crash[o.kind] ? 'crash' : 'sit';
  const option: OptionState = { kind: o.kind, keyId: key?.id ?? null, plan, sitAt, pulls: false, stage: 'ride', from: key?.pos ?? sitAt, steeredMs: 0, decidedMs: null };
  const qb = holder(state);
  return { ...ran, disks, option: { ...option, pulls: !!qb && !!key && readsPull(state, qb, key, plan, config) } };
}

/** The option's blocks at the snap: the run's, as if the key and the men on routes weren't there. */
export function optionLine(state: PlayState, config: ResolvedConfig, startLine: (s: PlayState, c: ResolvedConfig) => LineState | null): LineState | null {
  const o = optionCallOf(state);
  if (!o || !state.option) return startLine(state, config);
  const keyId = state.option.keyId;
  const disks = state.disks.filter((d) => d.id !== keyId && !(onRoute(d) && d.path?.kind === 'route'));
  return startLine({ ...state, disks, call: { type: 'run', runId: o.runId, dir: o.dir } }, config);
}

const elapsedOf = (state: PlayState): number => state.timeMs - (state.snapTimeMs ?? state.timeMs);

/** The option is still being read: the QB rides the ball and his policy waits. */
export const riding = (state: PlayState): boolean => state.option?.stage === 'ride' && state.phase === 'live' && !state.yac && holder(state) !== null;

/** A read option has no throw: a throw input does nothing. */
export const noThrow = (state: PlayState): boolean => state.option?.kind === 'read';

/** Just after a pull nobody is looking for a pitch. */
export const noPitch = (state: PlayState, config: ResolvedConfig): boolean =>
  state.option !== undefined && state.option.stage !== 'gave' && (state.option.decidedMs === null || state.timeMs - state.option.decidedMs < config.next.pb.option.noPitchMs);

/** An engine-run QB's read: a pull off a crash, a give off a sit, wrong `misread` of the time (less with awareness). */
function readsPull(state: PlayState, qb: Stone, key: Stone, plan: OptionState['plan'], config: ResolvedConfig): boolean {
  const wrong = config.next.pb.option.misread / Math.max(0.5, ratingFactor(qb, 'awareness', config.ratings.effects.awareness, config.ratings));
  return sideDraw(state.rng, `${qb.id}>${key.id}`, 'scramble') < wrong ? plan !== 'crash' : plan === 'crash';
}

/** The same read of a key a person steers: he crashed if he came at least `crashedYds` toward the ball since the snap; the QB misreads him as often. */
function pullsOff(state: PlayState, o: OptionState, key: Stone | undefined, C: PbOptionConfig): boolean {
  if (!key) return false;
  const ball = { x: state.spotX, y: state.losY - 4 };
  const gained = (to: Vec): number => distance(o.from, to) - distance(key.pos, to);
  // At the ball or at the back who may get it: either is a crash. An RPO's key who comes up at the receiver is covering
  // him, not crashing, and one who is on him must have gone for the ball by a clear margin.
  const back = state.disks.find((d) => d.side === 'offense' && d.role === 'RB');
  const rush = Math.max(gained(ball), back ? gained(back.pos) : 0);
  const targetId = optionCallOf(state)?.targetId, target = targetId ? diskOf(state.disks, targetId) : undefined;
  const over = !target ? 0 : distance(key.pos, target.pos) <= C.onTargetYds ? C.onTargetOverYds : C.crashedOverYds;
  const crashed = rush >= C.crashedYds && (!target || rush - gained(target.pos) >= over);
  const wrong = o.pulls !== (o.plan === 'crash');
  return crashed !== wrong;
}

/**
 * One tick of the ride, before anyone moves: a pull (a person's stick, or the engine's QB at the end of the ride), or
 * the give once `rideMs` is up. `keep` makes the QB a runner (the engine's `scrambleNow`); `startLine` sets
 * the protection an RPO needs once the ball is pulled to throw.
 */
export function optionTick(
  state: PlayState,
  config: ResolvedConfig,
  engine: { keep: (s: PlayState, qb: Stone) => PlayState; startLine: (s: PlayState, c: ResolvedConfig) => LineState | null },
): PlayState {
  const o = state.option;
  const call = optionCallOf(state);
  if (!o || !call || o.stage !== 'ride') return state;
  const C = config.next.pb.option;
  const now = state.timeMs;
  // Tucked by the `scramble` input, or across the line: he kept it.
  if (state.yac) return { ...state, option: { ...o, stage: 'pulled', decidedMs: now } };
  const qb = holder(state);
  if (!qb) return { ...state, option: { ...o, stage: 'pulled', decidedMs: now } };
  const t = elapsedOf(state);
  const m = state.qb.move;
  const person = config.qb.policy === 'player';
  // A person playing the key is read by what he does, not by the choice the seed made for him.
  const steer = state.human && state.human.id === o.keyId ? state.human.steer : null;
  const steeredMs = o.steeredMs + (steer && (steer.x !== 0 || steer.y !== 0) ? config.sim.tickMs : 0);
  const pulls = steeredMs >= C.steeredMs && o.keyId !== null ? pullsOff(state, o, diskOf(state.disks, o.keyId), C) : o.pulls;
  const pulled = person ? !!m && t >= C.pullFromMs && det.hypot(m.x, m.y) >= C.pullShare : t >= C.readMs && pulls;
  if (pulled) {
    const next: PlayState = { ...state, option: { ...o, stage: 'pulled', decidedMs: now } };
    if (o.kind === 'read') return keepIt(next, qb, config, engine.keep);
    return { ...next, line: toPassLine(next, engine.startLine(next, config)) };
  }
  if (t < C.rideMs) return steeredMs === o.steeredMs ? state : { ...state, option: { ...o, steeredMs } };
  // The give: from here it is the run, and `handoffTick` makes the exchange.
  const { move: _, ...rest } = state.qb;
  return { ...state, qb: rest, call: { type: 'run', runId: call.runId, dir: call.dir }, option: { ...o, stage: 'gave', decidedMs: now } };
}

/** The QB keeps it: a runner round the key's side. */
function keepIt(state: PlayState, qb: Stone, config: ResolvedConfig, keep: (s: PlayState, qb: Stone) => PlayState): PlayState {
  const kept = keep(state, qb);
  const key = state.option?.keyId ? diskOf(state.disks, state.option.keyId) : undefined;
  if (!kept.yac || !key) return kept;
  const side = Math.sign(key.home.x - state.spotX) || 1;
  const r = diskParams(config, qb).radiusYds;
  const x = clamp(key.home.x + side * config.next.pb.option.keepOutsideYds, r, config.sport.field.widthYds - r);
  return { ...kept, yac: { ...kept.yac, lane: { x, untilY: state.losY } } };
}

/** The run's blocks turned into protection: blocks on men who still rush carry on, toward the passer now. */
function toPassLine(state: PlayState, fresh: LineState | null): LineState | null {
  const old = state.line;
  if (!fresh || !old) return fresh ?? old;
  const engagements = old.engagements.filter((e) => fresh.rushers.includes(e.rusherId)).map(({ side: _s, lean: _l, ...e }) => ({ ...e, drive: null }));
  return { ...fresh, engagements, freeUntil: old.freeUntil };
}

/**
 * Receivers with no route on an option close on the nearest man off the line while the ball is still being read
 * (nobody is a run blocker until the ball has gone), so their blocks are on when it does.
 */
export function stalkCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> {
  const out: Record<string, SteerCommand> = {};
  const C = config.next.pb.option;
  const taken = new Set<string>();
  const backs = state.disks.filter((d) => d.side === 'defense' && (d.role === 'CB' || d.role === 'S' || d.role === 'LB') && d.id !== state.option?.keyId);
  for (const b of state.disks) {
    if (!isReceiver(b) || b.role === 'RB' || b.path || state.line?.assignments[b.id] !== undefined) continue;
    let pick: Stone | null = null, best = C.stalk.reachYds;
    for (const d of backs) {
      const gap = distance(b.pos, d.pos);
      if (!taken.has(d.id) && gap < best) { best = gap; pick = d; }
    }
    if (!pick) continue;
    taken.add(pick.id);
    // In front of him, between him and the ball.
    const dx = state.spotX - pick.pos.x, dy = state.losY - pick.pos.y, len = det.hypot(dx, dy) || 1;
    out[b.id] = { type: 'seek', point: { x: pick.pos.x + (dx / len) * C.stalk.gapYds, y: pick.pos.y + (dy / len) * C.stalk.gapYds }, speed: diskParams(config, b).maxSpeed, arrive: true };
  }
  return out;
}

/** The option's own orders this tick: the key's and, until the ball is out, the stalk blocks (`null`: none). */
export function optionCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> | null {
  if (!state.option || state.phase !== 'live' || state.ball.status !== 'held') return null;
  const key = keyCommand(state, config);
  const o = state.option;
  // A keep freezes the secondary a moment: they were reading the back.
  if (state.yac && holder(state) && o.kind === 'read' && o.stage === 'pulled' && state.timeMs - (o.decidedMs ?? 0) < config.next.pb.option.freezeMs) {
    const F = config.next.pb.option.freezeBreakYds;
    const at = diskOf(state.disks, state.yac.carrierId)?.pos;
    const frozen = state.disks.filter((d) => d.side === 'defense' && d.id !== o.keyId && (d.role === 'CB' || d.role === 'S') && (!at || distance(d.pos, at) > F));
    return { ...Object.fromEntries(frozen.map((d) => [d.id, { type: 'stop' as const }])), ...key };
  }
  return state.yac ? key : { ...stalkCommands(state, config), ...key };
}

/** The key's orders this tick (`null`: he plays the defense's as usual). */
function keyCommand(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> | null {
  const o = state.option;
  // Thrown, or kept by a man he isn't minding: he plays the ball like anyone else.
  if (!o || o.keyId === null || (state.yac && o.stage !== 'gave' && (o.kind === 'rpo' || !holder(state)))) return null;
  const key = diskOf(state.disks, o.keyId);
  if (!key) return null;
  const C = config.next.pb.option;
  const speed = diskParams(config, key).maxSpeed * config.defense.speedMultiplier;
  const go = (point: Vec, arrive: boolean): Record<string, SteerCommand> => ({ [key.id]: { type: 'seek', point, speed, arrive } });
  const since = o.decidedMs === null ? 0 : state.timeMs - o.decidedMs;
  if (o.stage === 'ride' && elapsedOf(state) < C.tellMs) return { [key.id]: { type: 'stop' } };
  if (o.plan === 'crash') {
    if (o.stage !== 'ride' && since >= C.fooledMs) return null;
    // At the back all the way: on a give that is the right man, on a pull he has bitten.
    const back = state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => compareIds(a.id, b.id))[0];
    return back ? go({ x: back.pos.x + back.vel.x * C.crashLeadS, y: back.pos.y + back.vel.y * C.crashLeadS }, false) : null;
  }
  // Sitting: he minds the QB (or the target) and is on his way to the back soon after the give; a keep comes straight at him.
  if (o.stage === 'gave') return since >= C.sitReactMs ? null : go(o.sitAt, true);
  if (o.kind === 'read') return o.stage === 'pulled' ? null : go(o.sitAt, true);
  const call = optionCallOf(state), target = call?.targetId ? diskOf(state.disks, call.targetId) : undefined;
  if (!target || elapsedOf(state) < C.coverMs) return go(o.sitAt, true);
  // Under him and a step inside, where he will be in a moment.
  const at = { x: target.pos.x + target.vel.x * C.coverLeadS, y: target.pos.y + target.vel.y * C.coverLeadS };
  return go({ x: at.x + (state.spotX - at.x) * C.coverInside, y: Math.max(at.y, state.losY + C.drop.depthYds - 1) }, false);
}
