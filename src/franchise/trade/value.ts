/**
 * What a player or a pick is worth TO ONE TEAM. Every number comes from that team's point of view: its scouts' read
 * (noisy, team-specific), its depth chart at the position, its scheme, and what it is playing for. Two teams can
 * value the same player very differently; that gap is what a sharp general manager trades on.
 *
 * Player value, in steps (each one a documented config knob):
 *
 *   current   = fit at the position (FitModel) + the team's misread of his current level
 *   potential = current fit + his room to grow (potential − overall) + the team's misread (believed only in part if he isn't theirs)
 *   effective = current + (potential − current) × growth share       (growth share: young players, rebuilders)
 *   base      = starterValue × positionWeight × scheme × 2^((effective − average starter) / doublingPoints)
 *   value     = base × role (starter / backup / buried) × need × years left / horizon × contract
 *
 * Every valuation carries its reasons in plain words, ready for the trade screen.
 */
import { exp, log } from '../../../engine/src/math/det';
import { DEFAULT_AGES } from '../config';
import { ageOf, careerAges, fullName, overall } from '../player';
import { POSITION_SPECS, type Position } from '../positions';
import { whereIs } from '../roster';
import type { Player, PlayerId, TeamId } from '../types';
import { nextDraftYear, type PickRef } from './assets';
import type { TradeContext } from './context';
import { averageStarterOverall } from './models';

/** One plain-words reason. `effect` says which way it pushed the value (or the decision). */
export interface Reason {
  code: string;
  text: string;
  effect: 'up' | 'down' | 'info';
}

export type Role = 'starter' | 'backup' | 'depth';

/** One team's read of one player at one position. */
export interface Perception {
  position: Position;
  /** Perceived current overall at the position. */
  current: number;
  /** Perceived ceiling at the position (already discounted for an outside player). */
  potential: number;
  /** What the team plans on: current plus the share of the growth it counts. */
  effective: number;
  own: boolean;
}

export interface PlayerValuation {
  kind: 'player';
  playerId: PlayerId;
  /** The team doing the valuing. */
  teamId: TeamId;
  position: Position;
  value: number;
  role: Role;
  perception: Perception;
  age: number;
  reasons: Reason[];
}

export interface PickValuation {
  kind: 'pick';
  pick: PickRef;
  teamId: TeamId;
  /** Projected overall pick number (1 = first). */
  projectedOverall: number;
  value: number;
  reasons: Reason[];
}

/** Changes to the team's roster to value against: players leaving (`without`) and arriving (`with`). */
export interface RosterView {
  without?: readonly PlayerId[];
  with?: readonly PlayerId[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;
const LN2 = 0.6931471805599453;

/** How a team reads a player at a position. Memoised in the context. */
export function perceive(ctx: TradeContext, teamId: TeamId, playerId: PlayerId, position?: Position, learned = false): Perception {
  const p = ctx.state.players[playerId];
  if (!p) throw new Error(`no player ${playerId}`);
  const pos = position ?? p.position, key = `perc|${teamId}|${playerId}|${pos}|${learned}`;
  const hit = ctx.memo.get(key) as Perception | undefined;
  if (hit) return hit;
  const { cfg, models, state } = ctx, own = whereIs(state, playerId)?.teamId === teamId;
  const read = models.scout.read(state, teamId, p, own, cfg);
  const fitHere = models.fit.fitAt(state, teamId, p, pos, cfg, learned);
  const current = fitHere + read.current;
  const trust = own ? 1 : cfg.scout.outsidePotentialTrust;
  // Potential is a ceiling for his overall at his own position; the room to grow carries to any position.
  const rawPotential = fitHere + Math.max(0, p.potential - overall(p)) + read.potential;
  const potential = current + Math.max(0, rawPotential - current) * trust;
  const age = ageOf(p, state.clock.year), { peakAge } = careerAges(p);
  const growth = clamp((peakAge - age) / Math.max(1, peakAge - DEFAULT_AGES.rookie), 0, 1);
  const mode = cfg.modes.weights[ctx.modes[teamId] ?? 'middle'];
  const effective = current + (potential - current) * growth * mode.potentialWeight;
  const out: Perception = { position: pos, current, potential, effective, own };
  ctx.memo.set(key, out);
  return out;
}

/** Players a team has who could play a position (by the fit model), with the roster changes applied. */
function depthAt(ctx: TradeContext, teamId: TeamId, pos: Position, view: RosterView): PlayerId[] {
  const roster = ctx.state.rosters[teamId];
  if (!roster) return [];
  const gone = new Set(view.without ?? []);
  const ids = [...roster.active.filter((id) => !gone.has(id)), ...(view.with ?? [])];
  return ids.filter((id) => ctx.models.fit.positionsFor(ctx.state, teamId, ctx.state.players[id]!, ctx.cfg).includes(pos));
}

/**
 * Where he'd sit on this team's depth chart at a position: how many others are better right now, and how close he is
 * to the next role up (`lift`, 0..1: 1 = level with the worst player in that role). The lift smooths the value
 * between roles, so a one-point misread can't turn a backup into a starter's price.
 */
function roleAt(ctx: TradeContext, teamId: TeamId, playerId: PlayerId, pos: Position, view: RosterView, learned: boolean): { role: Role; lift: number; others: number } {
  const me = perceive(ctx, teamId, playerId, pos, learned).current;
  const others = depthAt(ctx, teamId, pos, view).filter((id) => id !== playerId)
    .map((id) => ({ id, c: perceive(ctx, teamId, id, pos).current }))
    .sort((x, y) => y.c - x.c || (x.id < y.id ? -1 : 1));
  const better = others.filter((o) => o.c > me || (o.c === me && o.id < playerId)).length;
  const n = ctx.cfg.player.starters[pos], b = ctx.cfg.player.backups[pos];
  const role: Role = better < n ? 'starter' : better < n + b ? 'backup' : 'depth';
  const bar = role === 'backup' ? others[n - 1]?.c : role === 'depth' ? others[n + b - 1]?.c : undefined;
  const lift = bar === undefined ? 0 : clamp(1 - (bar - me) / ctx.cfg.player.roleBlendPoints, 0, 1);
  return { role, lift, others: others.length };
}

const ROLE_WORDS: Record<Role, string> = { starter: 'a starter', backup: 'a backup', depth: 'buried on the depth chart' };

/** A team's price for a player's talent at a position, before his role on their roster and any need. */
export interface TalentValue {
  perception: Perception;
  /** starterValue × positionWeight × scheme × 2^((effective − average starter) / doublingPoints). */
  base: number;
  scheme: string;
  schemeMult: number;
  /** Perceived effective overall minus the average starter's. */
  delta: number;
  age: number;
  yearsLeft: number;
  /** Share of the team's horizon he still has good years for (0..1). */
  longevity: number;
}

/** The role-free part of a player's value to a team: its read of his talent, scheme and years left. */
export function talentValue(ctx: TradeContext, teamId: TeamId, player: Player, pos: Position, learned = false): TalentValue {
  const { cfg, models, state } = ctx, pc = cfg.player, mw = cfg.modes.weights[ctx.modes[teamId] ?? 'middle'];
  const perception = perceive(ctx, teamId, player.id, pos, learned);
  const scheme = models.fit.schemeOf(state, teamId, cfg), schemeMult = cfg.schemes[scheme]?.positionMultiplier[pos] ?? 1;
  const delta = perception.effective - averageStarterOverall(pos);
  const base = pc.starterValue * pc.positionWeight[pos] * schemeMult * exp((delta * LN2) / pc.doublingPoints);
  const age = ageOf(player, state.clock.year), { declineAge } = careerAges(player);
  const yearsLeft = Math.max(0, declineAge + pc.declineTailYears - age);
  const longevity = clamp((yearsLeft + 1) / mw.horizonYears, 0, 1);
  return { perception, base, scheme, schemeMult, delta, age, yearsLeft, longevity };
}

/** What a player is worth to a team at one position. */
function valueAt(ctx: TradeContext, teamId: TeamId, player: Player, pos: Position, view: RosterView, learned = false): PlayerValuation {
  const { cfg, models, state } = ctx, pc = cfg.player, mode = ctx.modes[teamId] ?? 'middle', mw = cfg.modes.weights[mode];
  const { perception: perc, base, scheme, schemeMult, delta, age, yearsLeft, longevity } = talentValue(ctx, teamId, player, pos, learned);
  const { role, lift, others } = roleAt(ctx, teamId, player.id, pos, view, learned);
  const roleMult = role === 'starter' ? mw.starterPremium
    : role === 'backup' ? pc.backupFactor + (mw.starterPremium - pc.backupFactor) * lift
    : pc.depthFactor + (pc.backupFactor - pc.depthFactor) * lift;
  const need = role !== 'depth' && others < pc.starters[pos] + pc.backups[pos];
  const contract = models.contract.factor(state, teamId, player);
  const value = Math.max(0, base * roleMult * (need ? pc.needBonus : 1) * longevity * contract.factor);

  const name = fullName(player), label = POSITION_SPECS[pos].label.toLowerCase(), reasons: Reason[] = [];
  const moved = pos !== player.position ? ` (moved to ${label})` : '';
  reasons.push({ code: `role_${role}`, text: `They see ${name} as ${ROLE_WORDS[role]} at ${label}${moved}${role !== 'starter' && lift >= 0.5 ? `, close to ${role === 'backup' ? 'starting' : 'a backup role'}` : ''}.`, effect: role === 'starter' ? 'up' : 'down' });
  if (delta >= pc.doublingPoints) reasons.push({ code: 'talent_high', text: `They rate him well above an average starting ${label}.`, effect: 'up' });
  else if (delta <= -pc.doublingPoints * 2) reasons.push({ code: 'talent_low', text: `They rate him well below an average starting ${label}.`, effect: 'down' });
  if (need) reasons.push({ code: 'need', text: `They're thin at ${label}.`, effect: 'up' });
  const growthPts = perc.effective - perc.current;
  if (growthPts >= 3) reasons.push({ code: 'ceiling', text: `Their scouts like his ceiling.`, effect: 'up' });
  else if (perc.potential - perc.current < 2 && age < careerAges(player).peakAge) reasons.push({ code: 'no_ceiling', text: `Their scouts don't see much growth left in him.`, effect: 'down' });
  if (longevity < 1) reasons.push({ code: 'age', text: mode === 'rebuilding' ? `At ${age} he doesn't fit their rebuild.` : `At ${age}, they count on only ${yearsLeft + 1} more good year${yearsLeft === 0 ? '' : 's'}.`, effect: 'down' });
  const schemeSays = schemeMult === 1 ? null : models.fit.schemeWords?.(state, teamId, label, schemeMult > 1) ?? null;
  if (schemeMult > 1) reasons.push({ code: 'scheme_fit', text: schemeSays ?? `He fits their ${cfg.schemes[scheme]!.label.toLowerCase()} scheme.`, effect: 'up' });
  else if (schemeMult < 1) reasons.push({ code: 'scheme_misfit', text: schemeSays ?? `Their ${cfg.schemes[scheme]!.label.toLowerCase()} scheme has less use for a ${label}.`, effect: 'down' });
  if (role === 'starter' && mode === 'contender' && mw.starterPremium > 1) reasons.push({ code: 'win_now', text: `They're contending and want starters now.`, effect: 'up' });
  if (contract.reason) reasons.push({ code: 'contract', text: contract.reason, effect: contract.factor >= 1 ? 'up' : 'down' });
  return { kind: 'player', playerId: player.id, teamId, position: pos, value: round1(value), role, perception: perc, age, reasons };
}

/** What a player is worth to a team: the best of the positions it would play him at. */
export function playerValueTo(ctx: TradeContext, teamId: TeamId, playerId: PlayerId, view: RosterView = {}): PlayerValuation {
  const p = ctx.state.players[playerId];
  if (!p) throw new Error(`no player ${playerId}`);
  const key = `val|${teamId}|${playerId}|${(view.without ?? []).join(',')}|${(view.with ?? []).join(',')}`;
  const hit = ctx.memo.get(key) as PlayerValuation | undefined;
  if (hit) return hit;
  let best: PlayerValuation | null = null;
  for (const pos of ctx.models.fit.positionsFor(ctx.state, teamId, p, ctx.cfg)) {
    const v = valueAt(ctx, teamId, p, pos, view);
    if (!best || v.value > best.value) best = v;
  }
  const out = best ?? valueAt(ctx, teamId, p, p.position, view);
  ctx.memo.set(key, out);
  return out;
}

/**
 * A player's worth to a team if it played him at a chosen position: the user's "move him to RB" question.
 * `learned`: once he has learned the spot (the fit model's newcomer penalty gone).
 */
export function playerValueAt(ctx: TradeContext, teamId: TeamId, playerId: PlayerId, position: Position, view: RosterView = {}, learned = false): PlayerValuation {
  const p = ctx.state.players[playerId];
  if (!p) throw new Error(`no player ${playerId}`);
  return valueAt(ctx, teamId, p, position, view, learned);
}

const ORDINAL = ['th', 'st', 'nd', 'rd'];
export const ordinal = (n: number): string => `${n}${(n % 100 >= 11 && n % 100 <= 13) || n % 10 > 3 ? 'th' : ORDINAL[n % 10]}`;

/** Projected overall pick number of a pick. Future picks lean to the middle of the round. */
export function projectedOverall(ctx: TradeContext, pick: PickRef): number {
  const n = ctx.state.league.teams.length, slot = ctx.draftSlot[pick.originalTeamId] ?? (n + 1) / 2;
  const w = pick.year === nextDraftYear(ctx.state) ? 1 : ctx.cfg.picks.futureProjectionWeight;
  return (pick.round - 1) * n + slot * w + ((n + 1) / 2) * (1 - w);
}

/** What a draft pick is worth to a team: slot value, its mode's appetite for picks, discounted per year out. */
export function pickValueTo(ctx: TradeContext, teamId: TeamId, pick: PickRef): PickValuation {
  const { cfg, models, state } = ctx, mode = ctx.modes[teamId] ?? 'middle', mw = cfg.modes.weights[mode];
  const overallNo = projectedOverall(ctx, pick), yearsOut = Math.max(0, pick.year - nextDraftYear(state));
  const discount = yearsOut > 0 ? exp(yearsOut * log(mw.futureDiscount)) : 1;
  const value = models.pickValue.slotValue(overallNo, cfg) * mw.pickMultiplier * discount;
  const reasons: Reason[] = [];
  const from = state.league.teams.find((t) => t.id === pick.originalTeamId), whose = from ? `${from.city}'s` : 'a';
  reasons.push({ code: 'pick_slot', text: `${whose} ${ordinal(pick.round)}-round pick in ${pick.year} projects around pick ${Math.round(overallNo)}.`, effect: 'info' });
  if (pick.round >= 4) reasons.push({ code: 'pick_long_shot', text: `A ${ordinal(pick.round)}-round pick is a long shot to start.`, effect: 'down' });
  if (yearsOut > 0) reasons.push({ code: 'pick_future', text: `A pick ${yearsOut} year${yearsOut > 1 ? 's' : ''} out is worth less to them now.`, effect: 'down' });
  if (mw.pickMultiplier > 1) reasons.push({ code: 'pick_rebuild', text: `They're rebuilding and prize picks.`, effect: 'up' });
  else if (mw.pickMultiplier < 1) reasons.push({ code: 'pick_contender', text: `They're contending; picks won't help them this year.`, effect: 'down' });
  return { kind: 'pick', pick, teamId, projectedOverall: round1(overallNo), value: round1(value), reasons };
}
