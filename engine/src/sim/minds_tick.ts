/**
 * Driven men (sim/minds.ts), tick by tick: taking them, their orders, the things they do, and the engine's hooks for
 * them. A driven defender has his own copy of the record a person's defender has (`MindState.hand`), and every rule
 * written for a person's man is run for each of them in turn (`asHis`), so there is one set of physics.
 */
import type { ResolvedConfig } from '../config/game';
import { MINDS } from '../config/minds';
import { nextFloat } from '../math/rng';
import { clamp, distance, length, type Vec } from '../math/vec';
import { wayAhead } from './advanceDisk';
import type { ContestBoost } from './contest';
import { diskParams } from './diskParams';
import { bodiesOn, contactYds } from './collide';
import { contestBoost, defenderAct, defenderAction, humanCommand, joinRush } from './human';
import type { PlayerInput, StepInput } from './inputs';
import type { MindAct, MindDoes, MindInput, MindState } from './minds';
import { canMove } from './moves';
import { callCatch, receiverOf } from './next/ct_catch';
import { duBallMove, duBallMoves, duCatchTick, duHitTick } from './next/du_ball';
import { duRushMove, duRushTick } from './next/du_rush';
import { isHolding } from './next/tk_grip';
import { isGrasping } from './next/tk_sack';
import { pocketCommand } from './pocket';
import { diskOf, holder, isReceiver, passerOf, type Engagement, type PlayState, type Stone } from './state';
import type { SteerCommand } from './steering';
import { ballHolder, engagementDiff, engagementOf, lineActive } from './trenches';

const STILL: Vec = { x: 0, y: 0 };

function wayOf(v: Vec | undefined, was: Vec): Vec {
  if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y)) return was;
  const n = length(v);
  return n > 1 ? { x: v.x / n, y: v.y / n } : { x: v.x, y: v.y };
}

const put = (s: PlayState, id: string, m: MindState): PlayState => ({ ...s, minds: { ...s.minds, [id]: m } });
const change = (s: PlayState, id: string, f: (d: Stone) => Stone): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? f(d) : d)) });

/** Runs a rule written for a person's defender with this driven man in his place. */
export function asHis(s: PlayState, id: string, rule: (s: PlayState) => PlayState): PlayState {
  const m = s.minds?.[id];
  if (!m?.hand) return s;
  const seated: PlayState = { ...s, human: m.hand };
  const after = rule(seated);
  if (after === seated) return s;
  const own: PlayState = { ...after, human: s.human };
  return after.human && after.human !== m.hand ? put(own, id, { ...m, hand: after.human }) : own;
}

/** The play as a person playing this driven defender would have it: what the cues made for a person read (`duRushCue`, `duBallCue`). */
export const seatOf = (s: PlayState, id: string): PlayState => (s.minds?.[id]?.hand ? { ...s, human: s.minds[id]!.hand! } : s);

/** The path drawn for him goes to his record: he runs where he says. */
function takePath(s: PlayState, id: string): PlayState {
  const d = diskOf(s.disks, id), m = s.minds?.[id];
  return d?.path && m ? change(put(s, id, { ...m, path: d.path }), id, (x) => ({ ...x, path: null })) : s;
}

/** Lets go of whoever he is blocking. */
function letGo(s: PlayState, id: string): PlayState {
  const d = diskOf(s.disks, id);
  if (d?.block) {
    const other = d.block.withId;
    s = { ...s, disks: s.disks.map((x) => (x.id === id || (x.id === other && x.block?.withId === id) ? { ...x, block: null } : x)) };
  }
  const line = s.line, e = engagementOf(line, id);
  if (!line || !e || e.rusherId === id) return s;
  const { side: _s, lean: _l, ...rest } = e;
  void _s; void _l;
  const left = e.blockerIds.filter((b) => b !== id);
  return { ...s, line: { ...line, engagements: line.engagements.flatMap((x): Engagement[] => (x !== e ? [x] : left.length ? [{ ...rest, blockerIds: left }] : [])) } };
}

const blockedBy = (s: PlayState, id: string): string | undefined => diskOf(s.disks, id)?.block?.withId ?? engagementOf(s.line, id)?.rusherId;

function order(s: PlayState, d: Stone, i: MindInput): PlayState {
  const was = s.minds?.[d.id];
  const go = wayOf(i.go, was?.go ?? STILL), block = d.side === 'offense' ? (i.block ?? was?.block ?? false) : false;
  const hand = d.side === 'defense' ? { ...(was?.hand ?? { id: d.id, steer: go, jump: null, moveReadyMs: 0 }), steer: go } : undefined;
  s = put(s, d.id, { ...was, go, block, ...(hand ? { hand } : {}) });
  if (d.drive !== go) s = change(s, d.id, (x) => ({ ...x, drive: go }));
  if (!was && s.phase === 'live') s = takePath(s, d.id);
  const has = d.side === 'offense' ? blockedBy(s, d.id) : undefined;
  return has !== undefined && (!block || (typeof block === 'string' && block !== has)) ? letGo(s, d.id) : s;
}

function giveBack(s: PlayState, id: string): PlayState {
  const m = s.minds?.[id];
  if (!m) return s;
  const { [id]: _gone, ...rest } = s.minds!;
  void _gone;
  const back = change(s, id, ({ drive: _way, ...d }) => { void _way; return m.path ? { ...d, path: m.path } : d; });
  if (Object.keys(rest).length) return { ...back, minds: rest };
  const { minds: _none, ...plain } = back;
  void _none;
  return plain;
}

/** A downfield block (`Stone.block`): a roll to get off it, as off a block in the line. */
function shedDownfield(s: PlayState, d: Stone, m: MindState, config: ResolvedConfig): PlayState {
  const b = d.block && diskOf(s.disks, d.block.withId);
  if (!b || !m.hand || s.timeMs < m.hand.moveReadyMs) return s;
  const R = config.defender.rushMove, now = s.timeMs, roll = nextFloat(s.rng);
  const made = roll.value < clamp(R.chance + R.perPower * engagementDiff(d, [b], config, 'run'), R.minChance, R.maxChance);
  s = put({ ...s, rng: roll.state, events: [...s.events, { type: 'rushMove', defenderId: d.id, timeMs: now, made }, ...(made ? [{ type: 'shed' as const, rusherId: d.id, timeMs: now }] : [])] }, d.id, { ...m, hand: { ...m.hand, moveReadyMs: now + R.cooldownMs } });
  return made ? { ...s, disks: s.disks.map((x) => (x.id === d.id ? { ...x, block: null, shedUntilMs: now + config.yac.block.cooldownMs } : x.id === b.id ? { ...x, block: null } : x)) } : s;
}

/** Can this defender do it now? */
function canDo(s: PlayState, d: Stone, what: MindDoes, config: ResolvedConfig): boolean {
  const hand = s.minds?.[d.id]?.hand;
  if (!hand) return false;
  if (what === 'shed') return (!!d.block || (lineActive(s) && engagementOf(s.line, d.id)?.rusherId === d.id)) && s.timeMs >= hand.moveReadyMs;
  if (isHolding(s.yac, d.id) || isGrasping(s, d.id) || (d.stunUntilMs !== null && d.stunUntilMs > s.timeMs)) return false;
  const seat = seatOf(s, d.id);
  if (what === 'dive') return !hand.du?.hit && !d.block && defenderAction(seat, config) === 'tackle';
  if (config.next.du.enabled) return duBallMoves(seat, config).includes(what === 'tackle' ? 'hit' : (what as 'pick' | 'swat'));
  const now = defenderAction(seat, config);
  return what === 'tackle' ? now === 'tackle' && !d.block : now === 'playBall' && !(s.ball.status === 'inFlight' && s.ball.lateral);
}

function defend(s: PlayState, d: Stone, act: MindAct, config: ResolvedConfig): PlayState {
  if (!canDo(s, d, act.do, config)) return s;
  const du = config.next.du.enabled;
  switch (act.do) {
    case 'shed':
      if (d.block) return shedDownfield(s, d, s.minds![d.id]!, config);
      return asHis(s, d.id, (x) => (du ? duRushMove(x, act.move ?? 'rip', act.dir, config, act.move === undefined) : defenderAct(x, config)));
    case 'dive': return asHis(s, d.id, (x) => defenderAct(x, config));
    case 'tackle': return asHis(s, d.id, (x) => (du ? duBallMove(x, 'hit', config) : defenderAct(x, config)));
    case 'pick': case 'swat': return asHis(s, d.id, (x) => (du ? duBallMove(x, act.do, config) : defenderAct(x, config)));
    default: return s;
  }
}

/** Has he the ball as a passer still looking to throw? */
const passing = (s: PlayState, id: string): boolean => s.call.type === 'pass' && !s.yac && holder(s)?.id === id;

/** The rusher this driven blocker could sit down against now: a driven man of the feature's own rush (`next.du`), on him, not sat down on already. */
function sitsOn(s: PlayState, id: string, config: ResolvedConfig): string | null {
  const e = config.next.du.enabled && lineActive(s) ? engagementOf(s.line, id) : undefined, rush = e && e.blockerIds[0] === id ? s.minds?.[e.rusherId]?.hand?.rush : undefined;
  return e && rush?.blockerId === id && rush.anchorUntilMs <= s.timeMs ? e.rusherId : null;
}

function sit(s: PlayState, id: string, config: ResolvedConfig): PlayState {
  const r = sitsOn(s, id, config), m = r ? s.minds![r]! : null;
  return r && m?.hand?.rush ? put(s, r, { ...m, hand: { ...m.hand, rush: { ...m.hand.rush, anchorUntilMs: s.timeMs + config.next.du.rush.bull.anchorMs } } }) : s;
}

/** The acts of `id` that would do something this tick: a mind's mask. Empty before the snap, after the whistle, and for a man nobody drives. */
export function openActs(s: PlayState, id: string, config: ResolvedConfig): MindDoes[] {
  const d = diskOf(s.disks, id);
  if (!d || !s.minds?.[id] || s.phase !== 'live') return [];
  if (d.side === 'defense') return (['shed', 'tackle', 'dive', 'pick', 'swat'] as const).filter((a) => canDo(s, d, a, config) && !(a === 'swat' && !config.next.du.enabled));
  if (s.yac?.carrierId === id) return canMove(s, config) ? ['move'] : [];
  if (passing(s, id)) return ['throw', 'throwAway', ...(config.qb.scramble.enabled && !s.grasp ? (['tuck'] as const) : [])];
  if (sitsOn(s, id, config)) return ['sit'];
  return config.next.ct.enabled && receiverOf(s) === id && callCatch(s, 'secure', config) !== s ? ['catch'] : [];
}

/** An offense man's act as the input a person would send. */
function asInput(s: PlayState, d: Stone, act: MindAct): PlayerInput | null {
  if (act.do === 'move') return s.yac?.carrierId === d.id && !s.loose ? { type: 'move', move: act.move, ...(act.dir ? { dir: act.dir } : {}) } : null;
  if (act.do === 'catch') return receiverOf(s) === d.id ? { type: 'catchCall', call: act.call } : null;
  if (!passing(s, d.id)) return null;
  const how = act.do === 'throw' ? { ...(act.style ? { style: act.style } : {}), ...(act.speedYdsPerS ? { speedYdsPerS: act.speedYdsPerS } : {}) } : {};
  if (act.do === 'throw') return typeof act.to === 'string' ? { type: 'throw', receiverId: act.to, ...how } : { type: 'throwAt', x: act.to.x, y: act.to.y, ...how };
  return act.do === 'throwAway' ? { type: 'throwAway' } : act.do === 'tuck' ? { type: 'scramble' } : null;
}

/** This tick's orders taken, and what they come to as a person's inputs, with everyone else's. */
export function mindInputs(state: PlayState, sent: readonly StepInput[], config: ResolvedConfig): { state: PlayState; inputs: PlayerInput[] } {
  let s = state;
  const inputs: PlayerInput[] = [], acts: { id: string; act: MindAct }[] = [];
  for (const i of sent) {
    if (i.type === 'mindOff') s = giveBack(s, i.id);
    else if (i.type !== 'mind') inputs.push(i);
    else {
      const d = diskOf(s.disks, i.id);
      if (!d) continue;
      s = order(s, d, i);
      if (i.act) acts.push({ id: i.id, act: i.act });
    }
  }
  if (!s.minds || s.phase !== 'live') return { state: s, inputs };
  for (const { id, act } of acts) {
    const d = diskOf(s.disks, id);
    if (!d || s.phase !== 'live') continue;
    if (d.side === 'defense') s = defend(s, d, act, config);
    else if (act.do === 'sit') s = sit(s, id, config);
    else { const i = asInput(s, d, act); if (i) inputs.push(i); }
  }
  // The passer's feet and the carrier's stick are a person's own.
  const qb = passerOf(s), q = qb && s.minds![qb.id];
  if (q && passing(s, qb.id) && (s.qb.move?.x !== q.go.x || s.qb.move?.y !== q.go.y)) inputs.unshift({ type: 'qbMove', x: q.go.x, y: q.go.y });
  const c = s.yac && s.minds![s.yac.carrierId];
  if (c && (s.control.x !== c.go.x || s.control.y !== c.go.y)) inputs.unshift({ type: 'steer', x: c.go.x, y: c.go.y });
  return { state: s, inputs };
}

/** The config with a person's hands on the passer and the carrier when minds drive them: no engine reads, moves or scrambles of their own. */
const seats = new WeakMap<ResolvedConfig, Map<number, ResolvedConfig>>();
export function seatConfig(s: PlayState, config: ResolvedConfig): ResolvedConfig {
  const qb = passerOf(s);
  const q = qb && s.minds?.[qb.id] && config.qb.policy !== 'player' ? 1 : 0, c = s.yac && s.minds?.[s.yac.carrierId] && config.yac.carrier.control !== 'player' ? 2 : 0;
  if (q + c === 0) return config;
  let by = seats.get(config);
  if (!by) seats.set(config, (by = new Map()));
  let out = by.get(q + c);
  if (!out) by.set(q + c, (out = { ...config, ...(q ? { qb: { ...config.qb, policy: 'player' as const } } : {}), ...(c ? { yac: { ...config.yac, carrier: { ...config.yac.carrier, control: 'player' as const } } } : {}) }));
  return out;
}

/** At the snap the play has drawn everyone's path: the driven men's go to their records, and nobody sends them to chip. */
export function mindSnap(s: PlayState): PlayState {
  if (!s.minds) return s;
  for (const id of Object.keys(s.minds)) s = takePath(s, id);
  if (!s.line?.chips) return s;
  const { chips, ...line } = s.line, left = Object.fromEntries(Object.entries(chips).filter(([id]) => !s.minds![id]));
  return { ...s, line: { ...line, ...(Object.keys(left).length ? { chips: left } : {}) } };
}

/** Where a driven man runs this tick. A block places him itself. */
export function mindCommand(s: PlayState, d: Stone, config: ResolvedConfig): SteerCommand {
  const m = s.minds![d.id]!;
  if (lineActive(s) && engagementOf(s.line, d.id)) return { type: 'stop' };
  // Launched at a man, or gone up for the ball: his body has him, as it has a person's man.
  if (m.hand && (m.hand.du?.hit || (m.hand.jump && s.ball.status === 'inFlight' && m.hand.jump.launchMs === s.ball.launchMs))) return humanCommand(seatOf(s, d.id), config) ?? { type: 'stop' };
  const pocket = s.qb.move && passing(s, d.id) ? pocketCommand(s, config) : null;
  return pocket?.cmd ?? wayAhead(d, diskParams(config, d).maxSpeed * (d.side === 'defense' ? config.defense.speedMultiplier : 1), s.yac?.carrierId !== d.id && !(d.side === 'defense' && s.yac));
}

/** The defender a driven blocker takes on this tick: the nearest one his body has met, of those he means to block. */
export function mindTarget(s: PlayState, b: Stone, engagements: readonly Engagement[], freeUntil: Readonly<Record<string, number>>, config: ResolvedConfig): Stone | null {
  const want = s.minds?.[b.id]?.block, line = s.line;
  if (!want || !line || b.side !== 'offense' || b.id === ballHolder(s)?.id) return null;
  const run = line.mode === 'run', now = s.timeMs;
  let best: Stone | null = null, at = Number.POSITIVE_INFINITY;
  for (const d of s.disks) {
    if (d.side !== 'defense' || d.dormant || d.block || (typeof want === 'string' && want !== d.id) || (freeUntil[d.id] ?? -Infinity) > now) continue;
    // Nobody is blocked downfield on a pass before it is caught.
    if (!run && !line.rushers.includes(d.id) && d.pos.y > s.losY + MINDS.passBlockPastLosYds) continue;
    const e = engagements.find((x) => x.rusherId === d.id);
    if (e && e.blockerIds.length >= config.line.maxBlockersPerRusher) continue;
    const gap = distance(b.pos, d.pos);
    const reach = bodiesOn(config) ? contactYds(b, d, config) + config.body.collision.contactMarginYds : diskParams(config, b).radiusYds + diskParams(config, d).radiusYds + (run ? config.run.engageMarginYds : config.line.engageMarginYds);
    if (gap <= reach && gap < at) { best = d; at = gap; }
  }
  return best;
}

const hands = (s: PlayState): string[] => (s.minds ? Object.keys(s.minds).filter((id) => s.minds![id]!.hand) : []);

/** Driven defenders who have crossed the line with the passer still holding it join the rush, as a person's man does. */
export function mindsJoinRush(s: PlayState, config: ResolvedConfig): PlayState {
  for (const id of hands(s)) s = asHis(s, id, (x) => joinRush(x, config));
  return s;
}

/** Their blocks, after the trenches have placed everyone: the blocker's hands and lean against each (`next.du`). */
export function mindsRushTick(s: PlayState, config: ResolvedConfig): PlayState {
  if (!config.next.du.enabled || !s.line) return s;
  for (const e of s.line.engagements) if (s.minds![e.rusherId]?.hand && s.phase === 'live') s = asHis(s, e.rusherId, (x) => duRushTick(x, config));
  return s;
}

/** Their launches at the man with the ball (`next.du`). */
export function mindsHitTick(s: PlayState, config: ResolvedConfig): PlayState {
  for (const id of hands(s)) if (s.phase === 'live' && s.minds![id]!.hand!.du?.hit) s = asHis(s, id, (x) => duHitTick(x, config));
  return s;
}

/** The ball has come down: whoever went up for it and was beaten is out of the play for a moment (`next.du`). */
export function mindsCatchTick(before: PlayState, after: PlayState, config: ResolvedConfig): PlayState {
  for (const id of hands(before)) if (before.minds![id]!.hand!.jump) after = asHis(after, id, (x) => duCatchTick(seatOf(before, id), x, config));
  return after;
}

/** The edge at the catch of each driven defender who went up for this ball. */
export const mindBoosts = (s: PlayState, config: ResolvedConfig): ContestBoost[] =>
  hands(s).sort().map((id) => contestBoost(seatOf(s, id), config)).filter((b): b is ContestBoost => b !== null);

/** The path the play drew for a driven man (his route, drop or run), and the one the engine's man is running. */
export const drawnPath = (s: PlayState, id: string) => s.minds?.[id]?.path ?? diskOf(s.disks, id)?.path ?? null;

/** Could he be thrown to? (Every receiver role, and a lineman who reported.) */
export const canThrowTo = (s: PlayState, id: string): boolean => { const d = diskOf(s.disks, id); return !!d && isReceiver(d); };
