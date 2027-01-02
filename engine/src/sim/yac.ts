import { weatherDid, wetBallFactor } from './next/wx_weather';
import { bodiesOn, bodyRadius, contactYds, sizeOf } from './collide';
import type { ResolvedConfig } from '../config/game';
import type { AfterCatch } from '../config/path';
import { nextFloat } from '../math/rng';
import { distance } from '../math/vec';
import { diskParams } from './diskParams';
import { endPlay } from './endPlay';
import { goalLineY } from './field';
import { driven, isFieldBlocker, isReceiver, type CarryState, type PlayState, type Stone, diskOf } from './state';
import { ratingDelta } from './ratings';
import { engagementDiff, engagementOf, lineActive } from './trenches';
import type { Engagement } from './state';
import { heldManHas, moveFumbleFactor, moveTackleFactor } from './moves';
import { reachArm } from './next/bc_reach';
import { glanceChance, glances } from './next/bc_stumble';
import { slideSafe } from './next/mq_legs';
import { pilePush } from './next/mq_runs';
import { hammered, missStun, runsThrough } from './next/st_stars';
import { massUnits, momentumUnits } from './body';
import { leverage } from './height';
import { downfieldBlock, leverageOn } from './next/ru_second_level';
import { armScale, sizedFall, sizedTackle } from './next/bz_size';
import * as det from '../math/det';
import { startLoose } from './next/bl_loose';
import { DECISIONS, type Tendencies } from '../config/learning';
import { furthest, gripOrDown, gripSpeed, gripTick, released } from './next/tk_grip';
import { hitChanceFactor, hitLeanedOdds, hitPower, styleAtContact } from './next/tk_hit';
import { divesAtHeels } from './next/tk_trip';
import { decisionOf, learnedOdds, pickOption, sideDraw } from './learning';

/** A tackle style (`DECISIONS.tackle`): wrap, hit or dive. */
export type TackleStyle = (typeof DECISIONS.tackle)[number];

/** The tackle style odds for one defender (`yac.tackleStyle`, decision `tackle` order) from the model's wrap and his record. */
export function tackleStyleOdds(config: ResolvedConfig, record?: Tendencies): number[] {
  return learnedOdds('tackle', config.yac.tackleStyle, record);
}

/** Float slack when testing the sideline, in yards. */
const EDGE_EPS_YDS = 1e-6;

const active = (until: number | null, now: number): boolean => until !== null && until > now;

/** A receiver's job after a teammate's catch, from the route it's running (default `block`). */
export function afterCatchOf(d: Stone): AfterCatch {
  return d.path?.kind === 'route' ? d.path.afterCatch : 'block';
}

/** Speed multiplier for a player this tick: held up in a block, or stumbling after a missed tackle. */
export function speedScale(d: Stone, now: number, config: ResolvedConfig, carry: CarryState | null = null): number {
  const y = config.yac;
  if (d.id === carry?.carrierId) return (carry.kind === 'run' && !carry.far ? y.carrier.runSpeedFactor : y.carrier.speedFactor) * (carry.armSlow && carry.armSlow.untilMs > now ? carry.armSlow.factor : 1) * (carry.gather && carry.gather.untilMs > now ? carry.gather.factor : 1) * (carry.grip ? gripSpeed(carry.grip, now, config) : 1);
  if (d.block && d.block.untilMs > now) return d.side === 'defense' ? (d.block.slow ?? y.block.defenderSlow) : y.block.blockerSlow;
  if (active(d.stunUntilMs, now)) return y.tackle.stunSlow;
  return 1;
}

/** End the play with the carrier down where he stands (or at `spotY`, his forward progress). */
function down(state: PlayState, carrier: Stone, reason: 'tackle' | 'outOfBounds' | 'touchdown' | 'whistle', config: ResolvedConfig, spotY = furthest(state, carrier), tacklerId: string | null = null): PlayState {
  state = released(state);
  const y = state.yac;
  const yards = spotY - state.losY;
  const run = y?.kind === 'run';
  return endPlay(state, run ? 'run' : 'receiverWins', reason, config, {
    yards,
    yacYards: run ? 0 : yards - (y?.catchYards ?? yards),
    targetId: y?.targetId ?? carrier.id,
    winnerId: carrier.id,
    tacklerId,
    odds: y?.odds ?? null,
    ballPos: { x: carrier.pos.x, y: spotY },
  });
}

/** The carrier goes down (for `sim/moves.ts`: a slide). */
export const carrierDown = (state: PlayState, carrier: Stone, reason: 'tackle' | 'outOfBounds' | 'touchdown' | 'whistle', config: ResolvedConfig, spotY = carrier.pos.y): PlayState => down(state, carrier, reason, config, spotY);

/** How close (center to center, yd) a tackler gets his arms on the carrier: `yac.tackle.reachYds`, else both disks' radii + `marginYds`. */
export function tackleReach(config: ResolvedConfig, carrier: Stone, tackler: Stone): number {
  // Bodies (`body.collision`): the two bodies plus the tackler's arms.
  if (bodiesOn(config)) return contactYds(carrier, tackler, config) + config.body.collision.armYds * armScale(tackler, config);
  const t = config.yac.tackle;
  return t.reachYds ?? diskParams(config, carrier).radiusYds + diskParams(config, tackler).radiusYds + t.marginYds;
}

/**
 * Where the tackler comes from and how committed he is (`yac.tackleAngle`): his reach, center to center, and a factor
 * on his chance. Off (or `scope` `person` and an engine-run carrier): `tackleReach` and 1.
 */
export function tackleGeometry(config: ResolvedConfig, carrier: Stone, tackler: Stone): { reach: number; chance: number } {
  const full = tackleReach(config, carrier, tackler);
  const A = config.yac.tackleAngle;
  if (!A.enabled || (A.scope === 'person' && config.yac.carrier.control !== 'player')) return { reach: full, chance: 1 };
  const body = bodiesOn(config) ? contactYds(carrier, tackler, config) : diskParams(config, carrier).radiusYds + diskParams(config, tackler).radiusYds;
  const arm = Math.max(0, full - body);
  const ox = tackler.pos.x - carrier.pos.x, oy = tackler.pos.y - carrier.pos.y;
  const gap = det.hypot(ox, oy);
  const cs = det.hypot(carrier.vel.x, carrier.vel.y);
  const eps = config.sim.restSpeedEpsilon;
  // +1: he stands square in the carrier's path; −1: he chases from behind; a carrier at rest is met square.
  const c = cs < eps || gap === 0 ? 1 : (carrier.vel.x * ox + carrier.vel.y * oy) / (cs * gap);
  const share = c >= 0 ? A.armSide + (A.armFront - A.armSide) * c : A.armSide + (A.armBehind - A.armSide) * -c;
  const ts = det.hypot(tackler.vel.x, tackler.vel.y);
  const span = A.fullCommitYps - A.squareYps;
  const commit = span > 0 ? Math.max(0, Math.min(1, (ts - A.squareYps) / span)) : ts >= A.squareYps ? 1 : 0;
  // His line is his run relative to the carrier's: closing dead on (a good aim point) while the carrier holds his; a cut
  // or a carrier past his shoulder turns it off him.
  const rx = tackler.vel.x - carrier.vel.x, ry = tackler.vel.y - carrier.vel.y;
  const rs = det.hypot(rx, ry);
  const cosA = rs < eps || gap === 0 ? 1 : (-rx * ox - ry * oy) / (rs * gap);
  const off = (commit * (1 - cosA)) / 2;
  return { reach: body + arm * share * Math.max(0, 1 - A.reachLoss * off), chance: Math.max(0, 1 - A.chanceLoss * off) };
}

/** A defender held in a run block: his tackle try's factor (`run.engagedTackle`), by how well he's winning it. */
export function engagedTackleFactor(d: Stone, e: Engagement, disks: Stone[], config: ResolvedConfig): number {
  const E = config.run.engagedTackle;
  if (E.factor <= 0 || e.rusherId !== d.id) return 0;
  const blockers = e.blockerIds.map((id) => disks.find((x) => x.id === id)).filter((b): b is Stone => !!b);
  return E.factor * Math.max(E.minFactor, 1 + E.perPower * engagementDiff(d, blockers, config, 'run'));
}

/** Size in the tackle (`body.tackle`): the tackler's mass helps; the carrier's mass and his momentum fight it. */
export function bodyTackle(tackler: Stone, carrier: Stone, config: ResolvedConfig): number {
  const b = config.body.tackle;
  return b.tacklerMass * massUnits(tackler, config) - b.carrierMass * massUnits(carrier, config) - b.carrierMomentum * momentumUnits(carrier, config) + leverage(tackler, carrier, config);
}

/** Chance a tackle attempt holds: the base, plus the tackler's tackling and strength, minus the carrier's elusiveness and strength. */
export function tackleChance(tackler: Stone, carrier: Stone, config: ResolvedConfig): number {
  const t = config.yac.tackle;
  const r = config.ratings;
  const c =
    t.chancePerTick +
    t.perTackling * ratingDelta(tackler, 'tackling', r) +
    t.perStrength * ratingDelta(tackler, 'strength', r) -
    t.perElusiveness * ratingDelta(carrier, 'elusiveness', r) -
    t.perCarrierStrength * ratingDelta(carrier, 'strength', r) +
    bodyTackle(tackler, carrier, config);
  return sizedTackle(Math.max(t.minChance, Math.min(t.maxChance, c)), tackler, carrier, config);
}

/**
 * How much the carrier is getting away from this man (`moves.contact`): 0 while the man is gaining on him or holding
 * his ground, 1 when the man stands still as the carrier runs off, the share of the carrier's speed away from him that
 * the man's own run at him does not make up. A man the carrier is running at: 0.
 */
export function pullingAway(tackler: Stone, carrier: Stone): number {
  const ox = carrier.pos.x - tackler.pos.x, oy = carrier.pos.y - tackler.pos.y;
  const gap = det.hypot(ox, oy);
  if (gap === 0) return 0;
  const away = (carrier.vel.x * ox + carrier.vel.y * oy) / gap;
  if (away <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - (tackler.vel.x * ox + tackler.vel.y * oy) / gap / away));
}

/**
 * Where the tackler's run is taking him (`moves.contact`): how close to the carrier's center he will pass if both keep
 * their lines, in yards, never more than where he is now. A man not closing: where he is now.
 */
export function passYds(tackler: Stone, carrier: Stone): number {
  const ox = carrier.pos.x - tackler.pos.x, oy = carrier.pos.y - tackler.pos.y;
  const rx = tackler.vel.x - carrier.vel.x, ry = tackler.vel.y - carrier.vel.y;
  const gap = det.hypot(ox, oy), rs = det.hypot(rx, ry);
  if (rs === 0 || rx * ox + ry * oy <= 0) return gap;
  return Math.min(gap, Math.abs(ox * ry - oy * rx) / rs);
}

/**
 * How the tackler comes at him: head on or from the side, full chance; from
 * behind (chasing), scaled toward `tackle.fromBehindFactor` by how far behind. With `moves.contact` on, only by as
 * much as the carrier is getting away from him (`pullingAway`): a man who has run him down has him.
 */
export function approachFactor(tackler: Stone, carrier: Stone, config: ResolvedConfig): number {
  const speed = det.hypot(carrier.vel.x, carrier.vel.y);
  const ox = tackler.pos.x - carrier.pos.x;
  const oy = tackler.pos.y - carrier.pos.y;
  const gap = det.hypot(ox, oy);
  if (speed < config.sim.restSpeedEpsilon || gap === 0) return 1;
  const behind = Math.max(0, -(carrier.vel.x * ox + carrier.vel.y * oy) / (speed * gap));
  return 1 - (1 - config.yac.tackle.fromBehindFactor) * behind * (config.moves.contact.enabled ? pullingAway(tackler, carrier) : 1);
}

/**
 * How often this man's try holds this carrier, all of it (`moves.contact`): the roll (`tackleChance`) by how he comes at
 * him (`approachFactor`), over the tackles he'd call (a wrap, a big hit, a dive: his own odds, each with its own
 * chance), less the ones that would only clip him where his run takes him (`glanceChance`). `yacTick`'s own arithmetic
 * with no roll; what a carrier's move starts from (`moves.ts` `moveChance`). Left out, each a rule about one snap: a
 * power back running through the first man, a hold torn out of, a blocker in the way; and what only a carrier a person drives gets (`tackleAngle`), so his move and the
 * computer's start from the same odds.
 */
export function tackleHolds(tackler: Stone, carrier: Stone, config: ResolvedConfig): number {
  const base = tackleChance(tackler, carrier, config) * approachFactor(tackler, carrier, config);
  const TS = config.yac.tackleStyle, TK = config.next.tk, power = TK.enabled ? hitPower(tackler, carrier, config) : 0;
  const factor = (style: TackleStyle): number =>
    style === 'dive' ? TS.dive.chanceFactor : style !== 'hit' ? 1 : !TK.enabled ? TS.hit.chanceFactor : styleAtContact('hit', power, config) === 'wrap' ? 1 : hitChanceFactor(tackler, carrier, config);
  const called = TS.enabled ? tackleStyleOdds(config) : [1];
  const odds = TS.enabled && TK.enabled ? hitLeanedOdds(called, power, config) : called;
  const holds = odds.reduce((sum, o, i) => sum + o * Math.min(1, base * factor(DECISIONS.tackle[i]!)), 0);
  return holds * (1 - Math.min(1, glanceChance(carrier, tackler, passYds(tackler, carrier) / tackleReach(config, carrier, tackler), config, pullingAway(tackler, carrier))));
}

/**
 * Whether a blocker's body is in the way of this man's arms (`moves.contact`): a teammate of the carrier whose body
 * (`bodyRadius`) the straight line from the tackler to the carrier passes through, between the two. Pure geometry.
 * One rule for everybody who takes a carrier down in the open: the engine's men (`yacTick`), a person's dive
 * (`human.ts`) and launch (`next/du_ball.ts`), a man joining a hold (`next/tk_grip.ts`) and one on a carrier who
 * dives with the ball out (`next/bc_reach.ts`). Off: never.
 */
export function screened(disks: readonly Stone[], tackler: Stone, carrier: Stone, config: ResolvedConfig): boolean {
  if (!config.moves.contact.enabled || !bodiesOn(config)) return false;
  const cx = carrier.pos.x - tackler.pos.x, cy = carrier.pos.y - tackler.pos.y;
  const gap2 = cx * cx + cy * cy;
  if (gap2 === 0) return false;
  for (const o of disks) {
    if (o.side !== 'offense' || o.id === carrier.id) continue;
    const ox = o.pos.x - tackler.pos.x, oy = o.pos.y - tackler.pos.y;
    const along = ox * cx + oy * cy;
    if (along <= 0 || along >= gap2) continue;
    const off = ox * cy - oy * cx, r = bodyRadius(o, config);
    if (off * off < r * r * gap2) return true;
  }
  return false;
}

/** Forward progress at the tackle: the carrier falls forward, carried on by his momentum upfield, and (or is driven back) by strength against strength, in yards. */
export function fallForward(tackler: Stone, carrier: Stone, config: ResolvedConfig): number {
  const t = config.yac.tackle;
  const r = config.ratings;
  const drive = t.momentumS * Math.max(0, carrier.vel.y);
  const mass = config.body.fallPerUnitYds * (massUnits(carrier, config) - massUnits(tackler, config));
  const f = t.fallForwardYds + drive + mass + t.fallPerStrengthYds * (ratingDelta(carrier, 'strength', r) - ratingDelta(tackler, 'strength', r));
  return Math.max(-t.maxFallYds, Math.min(t.maxFallYds, f));
}

/** The catch: the receiver now carries the ball (or it's a touchdown already). */
export function startYac(
  state: PlayState,
  carrierId: string,
  targetId: string,
  odds: number | null,
  catchY: number,
  config: ResolvedConfig,
  /** A lateral continues the carry it came from (its catch time and yards). */
  continues: Pick<CarryState, 'catchMs' | 'catchYards' | 'kind'> | null = null,
): PlayState {
  const catchYards = continues?.catchYards ?? catchY - state.losY;
  const carrier = diskOf(state.disks, carrierId);
  const s: PlayState = {
    ...state,
    ball: { status: 'held', carrierId },
    yac: { kind: continues?.kind ?? 'catch', lane: null, carrierId, catchMs: continues?.catchMs ?? state.timeMs, catchYards, targetId, odds, bestY: catchY, bestMs: state.timeMs },
    events: [...state.events, { type: 'catch', receiverId: carrierId, timeMs: state.timeMs, yards: catchYards }],
  };
  return carrier && catchY >= goalLineY(config.sport) ? down(s, { ...carrier, pos: { x: carrier.pos.x, y: catchY } }, 'touchdown', config) : s;
}

/**
 * One tick after the catch: blocks start and end, free defenders in reach
 * try to tackle (seeded), and the play ends on a touchdown, the sideline,
 * a tackle or the whistle.
 */
export function yacTick(state: PlayState, config: ResolvedConfig): PlayState {
  // Wrapped up (`next.tk`): the men on him first.
  if (state.yac?.grip && state.phase === 'live') state = gripTick(state, config, tackled);
  const yac = state.yac;
  if (!yac || state.phase !== 'live') return state;
  const y = config.yac;
  const now = state.timeMs;
  const carrier = diskOf(state.disks, yac.carrierId);
  if (!carrier) return state;
  // The sideline takes his body (`body.collision`), else his disk.
  const r = sizeOf(config, carrier);

  // Diving with the ball out (`next.bc.reach`): the ball breaks the plane, and his body isn't out until he lands.
  const arm = reachArm(state, carrier.id, config);
  if (carrier.pos.y + arm >= goalLineY(config.sport)) return down(state, carrier, 'touchdown', config, Math.max(goalLineY(config.sport), carrier.pos.y));
  if (y.sidelineEndsPlay && !arm && (carrier.pos.x <= r + EDGE_EPS_YDS || carrier.pos.x >= config.sport.field.widthYds - r - EDGE_EPS_YDS)) {
    return down(state, carrier, 'outOfBounds', config);
  }

  // Players tied up in the trenches (run blocks) are left to them.
  const trenches = lineActive(state) ? state.line : null;
  const inLine = (id: string): boolean => !!engagementOf(trenches, id) || (trenches?.assignments[id] !== undefined && trenches.mode === 'run');

  // One working copy for the tick; each change replaces that player's entry.
  const disks = [...state.disks];
  const events = [...state.events];
  disks.forEach((d, i) => {
    // Blocks that ran out: both free; the defender can't be picked up again right away.
    if (d.block && d.block.untilMs <= now) disks[i] = { ...d, block: null, shedUntilMs: d.side === 'defense' ? now + y.block.cooldownMs : d.shedUntilMs };
  });

  // Tackles first (a man already on him gets his try before anyone can block him): defenders in reach each get one try per tick; one tied up in a block gets a weaker one.
  let rng = state.rng;
  const TS = y.tackleStyle, TK = config.next.tk;
  let decisions = state.decisions, tkStyles = state.tkStyles;
  let slowed = yac.armSlow;
  // Next gameplay: down in his slide, nobody can hit the quarterback.
  const isDown = config.next.mq.enabled && slideSafe(state, config);
  let starRan = state.starRan;
  for (let i = 0; i < disks.length && !isDown; i++) {
    const d = disks[i];
    if (!d || d.side !== 'defense' || d.dormant || yac.grip || active(d.stunUntilMs, now)) continue;
    // Still in a run block: a hand on a carrier who runs within reach (`run.engagedTackle`), better if he's winning it.
    const held = engagementOf(trenches, d.id);
    const heldFactor = held ? engagedTackleFactor(d, held, disks, config) : 1;
    if (heldFactor <= 0) continue;
    const dist = distance(d.pos, carrier.pos), geom = tackleGeometry(config, carrier, d), reach = geom.reach;
    // A free defender the engine plays calls his tackle style once the carrier is in his reach, a dive's included (a side draw: no roll).
    let style: TackleStyle = 'wrap';
    if (!held && TS.enabled && !driven(state, d.id)) {
      let o = TK.enabled ? (tkStyles?.[d.id] ?? -1) : decisionOf({ decisions }, d.id, 'tackle');
      if (o < 0) {
        if (dist > reach + TS.dive.reachYds) continue;
        const odds = tackleStyleOdds(config, state.tendencies?.[d.id]);
        o = pickOption(TK.enabled ? hitLeanedOdds(odds, hitPower(d, carrier, config), config) : odds, sideDraw(rng, d.id, 'tackle'));
        // Called once a play and written to his record either way: every mode plays with the feature on, so he learns from it.
        if (TK.enabled) tkStyles = { ...tkStyles, [d.id]: o };
        decisions = [...(decisions ?? []), [d.id, 'tackle', o]];
      }
      style = DECISIONS.tackle[o]!;
    }
    // The man who held his move wasn't fooled (`moves.contact`): he does not leave his feet from further off, he runs
    // through the tackle (unless the carrier is getting away from him, next line).
    const his = !held && !d.block && heldManHas(state, carrier.id, d.id, config);
    if (his && style === 'dive') style = 'wrap';
    // Broken away from him and nobody in front: he leaves his feet for the ankles (`next.tk.trip`).
    const heels = TK.enabled && style === 'wrap' && !held && !d.block && !driven(state, d.id) && divesAtHeels(state, d, carrier, dist - reach, TS.dive.reachYds, config);
    if (heels) style = 'dive';
    if (dist > reach + (style === 'dive' ? TS.dive.reachYds : 0)) continue;
    // Arms do not go through a body (`moves.contact`): a teammate of the carrier standing between the two stops the try.
    if (screened(disks, d, carrier, config)) continue;
    if (TK.enabled) style = styleAtContact(style, hitPower(d, carrier, config), config);
    const roll = nextFloat(rng);
    rng = roll.state;
    const styleFactor = style === 'hit' ? (TK.enabled ? hitChanceFactor(d, carrier, config) : TS.hit.chanceFactor) : style === 'dive' ? TS.dive.chanceFactor * (heels ? TK.trip.landFactor : 1) : 1;
    let glance = false, through = false;
    // The man who held his move has him (`moves.contact`): one contest, already lost. Once the carrier is inside his
    // arms, and with no blocker on him: a dive from further off, or a try through a block, is a try like any other.
    const has = his && dist <= reach;
    if (has || roll.value < tackleChance(d, carrier, config) * approachFactor(d, carrier, config) * (d.block ? y.tackle.blockedFactor : 1) * heldFactor * moveTackleFactor(state, carrier.id, config) * styleFactor * geom.chance && !(through = !held && !starRan && runsThrough(state, disks, carrier, d, style === 'dive', config)) && !(glance = !held && glances(state, carrier, d, (config.moves.contact.enabled ? passYds(d, carrier) : dist) / reach, config, config.moves.contact.enabled ? pullingAway(d, carrier) : 1))) {
      const hit: PlayState = { ...state, disks, rng, events, ...(starRan ? { starRan } : {}), ...(decisions ? { decisions } : {}), ...(tkStyles ? { tkStyles } : {}) };
      return TK.enabled && !has ? gripOrDown(hit, carrier, d, config, style, !held && !d.block, tackled, (dist - reach) / TS.dive.reachYds) : tackled(hit, carrier, d, config, style);
    }
    disks[i] = { ...d, stunUntilMs: now + (through ? config.next.st.power.stunMs : (style === 'dive' ? TS.dive.missStunFactor : TK.enabled && style === 'hit' ? TK.hit.whiffStunFactor : 1) * y.tackle.missStunMs * missStun(d, config)) };
    // Short of his heels: he never touched him.
    if (heels && !glance) {
      events.push({ type: 'dive', defenderId: d.id, carrierId: carrier.id, timeMs: now, made: false });
      continue;
    }
    // A blocker's man reaching out and missing isn't a broken tackle: only a free defender's miss is.
    if (!held) events.push({ type: 'brokenTackle', defenderId: d.id, timeMs: now, ...(glance ? { glance } : TK.enabled && style === 'hit' && !through ? { whiff: hitPower(d, carrier, config) } : {}) });
    // A power back runs through the first man (`next.st`): it costs him speed, not the play (with lane BC's
    // stumbles on, it can jar him off balance as any broken tackle can).
    if (through) {
      starRan = true;
      events.push({ type: 'star', style: 'power', playerId: carrier.id, otherId: d.id, timeMs: now });
      const ci = disks.findIndex((x) => x.id === carrier.id), keep = config.next.st.power.speedKeep;
      disks[ci] = { ...disks[ci]!, vel: { x: disks[ci]!.vel.x * keep, y: disks[ci]!.vel.y * keep } };
      continue;
    }
    // An arm tackle from the side or behind still costs him speed (`yac.armTackle`).
    if (!held && y.armTackle.strength > 0) {
      const was = slowed;
      slowed = armTackleSlow(carrier, d, now, config, was);
      const cut = slowed && slowed !== was ? slowed.factor / (was && was.untilMs > now ? was.factor : 1) : 1;
      const ci = cut < 1 ? disks.findIndex((x) => x.id === carrier.id) : -1;
      if (ci >= 0) disks[ci] = { ...disks[ci]!, vel: { x: disks[ci]!.vel.x * cut, y: disks[ci]!.vel.y * cut } };
    }
  }

  // New blocks: each free blocker engages the nearest free defender in reach.
  const legalOnly = config.next.ki.enabled && config.next.ki.returns.play !== null && config.next.ki.returns.block.noneInTheBack;
  for (let bi = 0; bi < disks.length; bi++) {
    const b = disks[bi];
    const mind = b && state.minds?.[b.id];
    if (!b || b.id === carrier.id || b.block || inLine(b.id) || (mind ? !mind.block || b.side !== 'offense' : !isFieldBlocker(b) || afterCatchOf(b) !== 'block')) continue;
    const bodies = bodiesOn(config);
    const br = bodies ? bodyRadius(b, config) + config.body.collision.contactMarginYds : diskParams(config, b).radiusYds + y.block.engageMarginYds;
    let ti = -1;
    let best = Number.POSITIVE_INFINITY;
    disks.forEach((d, i) => {
      if (d.side !== 'defense' || d.block || active(d.shedUntilMs, now) || inLine(d.id) || (typeof mind?.block === 'string' && mind.block !== d.id)) return;
      if (legalOnly && leverageOn(b, d, carrier) < config.next.ru.stalk.minLeverage) return;
      const dist = distance(b.pos, d.pos);
      if (dist <= br + (bodies ? bodyRadius(d, config) : diskParams(config, d).radiusYds) && dist < best) {
        best = dist;
        ti = i;
      }
    });
    const target = disks[ti];
    if (!target) continue;
    // A receiver's block on a run holds by his leverage and the matchup, never in the back (`next.ru.stalk`).
    const held = state.line?.ru && yac.kind === 'run' && config.next.ru.stalk.enabled ? downfieldBlock(b, target, carrier, config) : undefined;
    if (held === null) continue;
    const untilMs = now + (held?.ms ?? y.block.durationMs);
    disks[bi] = { ...b, block: { withId: target.id, untilMs } };
    disks[ti] = { ...target, block: { withId: b.id, untilMs, ...(held ? { slow: held.slow } : {}) } };
    events.push({ type: 'block', blockerId: b.id, defenderId: target.id, timeMs: now });
  }

  // Forward progress: the whistle blows after `maxMs` in all, or `stallMs` without gaining ground.
  const gained = carrier.pos.y > yac.bestY;
  const slowYac = slowed === yac.armSlow ? yac : { ...yac, armSlow: slowed! };
  const carry = gained ? { ...slowYac, bestY: carrier.pos.y, bestMs: now } : slowYac;
  const next = { ...state, disks, rng, events, yac: carry, ...(starRan ? { starRan } : {}), ...(decisions ? { decisions } : {}), ...(tkStyles ? { tkStyles } : {}) };
  const stalled = y.stallMs > 0 && now - carry.bestMs >= y.stallMs;
  return now - yac.catchMs >= y.maxMs || stalled ? down(next, carrier, 'whistle', config) : next;
}

/**
 * An arm tackle he ran through (`yac.armTackle`): a miss from the side or behind takes `strength` × `slowShare` ×
 * (1 − c) / 2 of his top speed for `durationMs` (c: +1 met square in front, −1 from straight behind; a front miss costs
 * nothing), his current speed cut the same at once. A second one while slowed keeps the bigger cut, the later end.
 */
export function armTackleSlow(carrier: Stone, d: Stone, now: number, config: ResolvedConfig, was: CarryState['armSlow']): CarryState['armSlow'] {
  const A = config.yac.armTackle;
  const ox = d.pos.x - carrier.pos.x, oy = d.pos.y - carrier.pos.y;
  const gap = det.hypot(ox, oy), cs = det.hypot(carrier.vel.x, carrier.vel.y);
  const c = cs < config.sim.restSpeedEpsilon || gap === 0 ? 1 : (carrier.vel.x * ox + carrier.vel.y * oy) / (cs * gap);
  const loss = Math.min(0.9, A.strength * A.slowShare * ((1 - c) / 2));
  if (loss <= 0) return was;
  const factor = Math.min(1 - loss, was && was.untilMs > now ? was.factor : 1);
  return { untilMs: now + A.durationMs, factor };
}

/**
 * The carrier is brought down: forward progress decides the spot (a touchdown
 * if it breaks the plane). With fumbles on, the hit may knock it loose
 * (seeded): the defense recovering ends the play as a turnover.
 */
export function tackled(state: PlayState, carrier: Stone, tackler: Stone, config: ResolvedConfig, style: TackleStyle = 'wrap', fumbleFactor = 1): PlayState {
  const goal = goalLineY(config.sport);
  // A big hit stops him short; a diver lets him fall on over him (`yac.tackleStyle`).
  const TS = config.yac.tackleStyle, maxFall = config.yac.tackle.maxFallYds;
  // Next gameplay: the pile moves on a quarterback sneak.
  const stopped = hammered(tackler, carrier, config);
  const fall = fallForward(tackler, carrier, config) + (config.next.mq.enabled ? pilePush(state, carrier, config) : 0);
  const falls = sizedFall(tackler, carrier, config) + (style === 'hit' ? Math.max(-maxFall, fall - TS.hit.stopYds) : style === 'dive' ? Math.min(maxFall, fall + TS.dive.fallYds) : fall);
  // A hammer (`next.st`) meeting him square: no ground past where they met.
  const progress = stopped ? Math.min(0, falls) : falls;
  // Real forward progress (`yac.tackle.forwardProgressOnly`): being driven back costs no ground.
  // Laid out with the ball ahead of him (`next.bc.reach`) he has done his falling: the further of the two, not both.
  const arm = reachArm(state, carrier.id, config);
  const spotY = carrier.pos.y + (arm > 0 && arm > progress ? arm : config.yac.tackle.forwardProgressOnly ? Math.max(0, progress) : progress);
  const f = config.yac.fumbles;
  let s = state;
  if (stopped) s = { ...s, events: [...s.events, { type: 'star', style: 'hammer', playerId: tackler.id, otherId: carrier.id, timeMs: s.timeMs }] };
  if (f.enabled && spotY < goal) {
    const r = config.ratings;
    const chance = fumbleFactor * wetBallFactor(config) * (style === 'hit' ? TS.hit.fumbleFactor : 1) * moveFumbleFactor(state, carrier.id, config) * Math.max(0, f.chancePerTackle - f.perBallSecurity * ratingDelta(carrier, 'ballSecurity', r) + f.perTacklerStrength * ratingDelta(tackler, 'strength', r));
    const roll = nextFloat(s.rng);
    s = { ...s, rng: roll.state };
    if (roll.value < chance) {
      // The weather's mark, for the words only: the same roll holds on to a dry ball (the chance with the wet ball's factor left out).
      const wet = wetBallFactor(config);
      const grip = wet !== 1 && roll.value >= fumbleFactor * (style === 'hit' ? TS.hit.fumbleFactor : 1) * moveFumbleFactor(state, carrier.id, config) * Math.max(0, f.chancePerTackle - f.perBallSecurity * ratingDelta(carrier, 'ballSecurity', r) + f.perTacklerStrength * ratingDelta(tackler, 'strength', r));
      if (grip) s = { ...s, wx: { ...s.wx, grip: true } };
      // A live ball (`next.bl`): out on the grass for anyone, spotted here all the same. Not in drill rows: nobody there to win it.
      if (config.next.bl.enabled && !state.drill) return startLoose(s, carrier, tackler, spotY, config);
      const rec = nextFloat(s.rng);
      s = { ...s, rng: rec.state };
      const lost = rec.value >= f.offenseRecoveryChance;
      s = { ...s, events: [...s.events, { type: 'fumble', carrierId: carrier.id, recoveredById: lost ? tackler.id : carrier.id, timeMs: s.timeMs }] };
      if (lost) return endPlay(s, 'fumbleLost', 'tackle', config, { yards: spotY - s.losY, targetId: s.yac?.targetId ?? carrier.id, winnerId: tackler.id, tacklerId: tackler.id, ballPos: { x: carrier.pos.x, y: spotY }, ...(grip ? { weather: weatherDid(config, 'grip') } : {}) });
    }
  }
  if (spotY >= goal) return down(s, carrier, 'touchdown', config, goal);
  s = { ...s, events: [...s.events, { type: 'tackle', tacklerId: tackler.id, carrierId: carrier.id, timeMs: s.timeMs, yards: spotY - s.losY }] };
  return down(s, carrier, 'tackle', config, spotY, tackler.id);
}
