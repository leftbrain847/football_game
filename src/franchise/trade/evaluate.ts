/**
 * One AI team's verdict on a trade: accept, counter (close: worth negotiating) or decline, with an interest level
 * 0..1 for the trade screen's meter and every reason in plain words.
 *
 * The anti-exploit rules live here, each a config knob (`cfg.antiExploit`):
 * - a cap on assets per side;
 * - diminishing returns on quantity (the best incoming asset counts in full, each next one less);
 * - a roster-spot cost for every incoming player, steeper for each one past the roster limit (a real cut);
 * - stars aren't sold for piles: the best single piece coming back must be worth a real share of him;
 * - the AI wants to come out ahead by a margin, judged on its OWN scouts' read (buyer's caution on outside players
 *   is in `perceive`);
 * - the trade window and deadline.
 */
import { DEFAULT_ROSTER_CONFIG, type RosterConfig } from '../config';
import { fullName } from '../player';
import type { PlayerId, TeamId } from '../types';
import { assetKey, holderOf, nextDraftYear, type Asset } from './assets';
import { tradeWindow, type TradeContext } from './context';
import { termBlockers, termsFor } from './terms';
import { ordinal, pickValueTo, playerValueTo, type PickValuation, type PlayerValuation, type Reason } from './value';

/** A trade as one team sees it: what it sends to the other team, what it gets back. */
export interface TradeSides {
  teamId: TeamId;
  otherTeamId: TeamId;
  gives: Asset[];
  gets: Asset[];
}

export type Decision = 'accept' | 'counter' | 'decline';

export interface AssetValue {
  asset: Asset;
  /** Value to the evaluating team (before quantity decay). */
  value: number;
  /** Share of it the team counts after diminishing returns (1 for outgoing assets). */
  counted: number;
  valuation: PlayerValuation | PickValuation;
}

export interface TradeVerdict {
  teamId: TeamId;
  decision: Decision;
  accept: boolean;
  /** 0..1: how close the offer is to what they'd accept (1 = they'd take it). */
  interest: number;
  /** What they get, after diminishing returns and roster costs. */
  valueIn: number;
  /** What they give up. */
  valueOut: number;
  /** Value they'd need to accept: valueOut plus their margin. */
  needed: number;
  /** How much more value they want (0 when they'd accept). */
  gap: number;
  incoming: AssetValue[];
  outgoing: AssetValue[];
  /** Rules that stop the trade whatever the values (window, ownership, too many pieces, star for a pile). */
  blockers: Reason[];
  /** Why, in plain words: the blockers first, then the biggest factors. */
  reasons: Reason[];
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Problems that make a trade impossible as written (not a matter of value). */
export function tradeBlockers(ctx: TradeContext, t: TradeSides): Reason[] {
  const { state, cfg } = ctx, out: Reason[] = [];
  const win = tradeWindow(state, cfg);
  if (!win.open) out.push({ code: 'window_closed', text: win.reason, effect: 'down' });
  if (t.teamId === t.otherTeamId) out.push({ code: 'same_team', text: 'A team can’t trade with itself.', effect: 'down' });
  if (t.gives.length === 0 && t.gets.length === 0) out.push({ code: 'empty', text: 'Nothing is being traded.', effect: 'down' });
  const max = cfg.antiExploit.maxAssetsPerSide;
  if (t.gives.length > max || t.gets.length > max) out.push({ code: 'too_many', text: `Too many moving parts: at most ${max} pieces a side.`, effect: 'down' });
  const keys = [...t.gives, ...t.gets].map(assetKey);
  if (new Set(keys).size !== keys.length) out.push({ code: 'duplicate', text: 'The same piece is listed twice.', effect: 'down' });
  const check = (a: Asset, owner: TeamId): void => {
    if (holderOf(state, a, cfg) === owner) return;
    if (a.kind === 'player') out.push({ code: 'not_owned', text: `${state.players[a.playerId] ? fullName(state.players[a.playerId]!) : a.playerId} isn't on that roster.`, effect: 'down' });
    else out.push({ code: 'not_owned', text: `That ${ordinal(a.round)}-round ${a.year} pick isn't theirs to trade.`, effect: 'down' });
  };
  for (const a of t.gives) check(a, t.teamId);
  for (const a of t.gets) check(a, t.otherTeamId);
  out.push(...termBlockers(ctx, t));
  return out;
}

const playersIn = (as: Asset[]): PlayerId[] => as.flatMap((a) => (a.kind === 'player' ? [a.playerId] : []));

/** Value of the round-`r` pick of an average team in the next draft, to this team (for "add a 5th" hints). */
export function pickEquivalent(ctx: TradeContext, teamId: TeamId, value: number): number | null {
  const year = nextDraftYear(ctx.state), mid = ctx.state.league.teams.slice().sort((a, b) => (ctx.draftSlot[a.id] ?? 0) - (ctx.draftSlot[b.id] ?? 0));
  const avg = mid[Math.floor(mid.length / 2)];
  if (!avg) return null;
  for (let r = ctx.cfg.picks.rounds; r >= 1; r--) if (pickValueTo(ctx, teamId, { year, round: r, originalTeamId: avg.id }).value >= value) return r;
  return null;
}

/** One team's verdict on a trade. Deterministic: same state and offer, same verdict and reasons. */
export function evaluateTrade(ctx: TradeContext, t: TradeSides, roster: RosterConfig = DEFAULT_ROSTER_CONFIG): TradeVerdict {
  const { state, cfg } = ctx, ax = cfg.antiExploit, blockers = tradeBlockers(ctx, t);
  const outIds = playersIn(t.gives), inIds = playersIn(t.gets);
  const valueOf = (a: Asset, view: { without?: PlayerId[]; with?: PlayerId[] }): PlayerValuation | PickValuation =>
    a.kind === 'player' ? playerValueTo(ctx, t.teamId, a.playerId, view) : pickValueTo(ctx, t.teamId, a);
  const valid = blockers.every((b) => b.code !== 'not_owned' && b.code !== 'same_team');

  // What leaves is priced one at a time too, best first: with the starter gone the man behind him is the starter, so
  // asking for both never gets the second at a backup's price.
  const outgoing: AssetValue[] = [];
  if (valid) {
    const gone: PlayerId[] = [];
    const solo = t.gives.map((a) => ({ a, v: valueOf(a, {}).value })).sort((x, y) => y.v - x.v || (assetKey(x.a) < assetKey(y.a) ? -1 : 1));
    for (const { a } of solo) {
      const v = valueOf(a, gone.length ? { without: [...gone] } : {});
      outgoing.push({ asset: a, value: v.value, counted: 1, valuation: v });
      if (a.kind === 'player') gone.push(a.playerId);
    }
  }
  // Incoming players are placed one at a time, best first, so a second back at the same spot ranks behind the first.
  const incoming: AssetValue[] = [];
  if (valid) {
    const solo = t.gets.map((a) => ({ a, v: valueOf(a, { without: outIds }).value }));
    solo.sort((x, y) => y.v - x.v || (assetKey(x.a) < assetKey(y.a) ? -1 : 1));
    const placed: PlayerId[] = [];
    for (const { a } of solo) {
      const v = valueOf(a, { without: outIds, with: [...placed] });
      const known = termsFor(ctx, t.teamId, a, v.value);
      incoming.push({ asset: a, value: known.value, counted: 1, valuation: known.reasons.length ? { ...v, reasons: [...known.reasons, ...v.reasons] } : v });
      if (a.kind === 'player') placed.push(a.playerId);
    }
    incoming.sort((x, y) => y.value - x.value || (assetKey(x.asset) < assetKey(y.asset) ? -1 : 1));
    let share = 1;
    for (const iv of incoming) { iv.counted = share; share *= ax.quantityDecay; }
  }
  const rawIn = incoming.reduce((s, iv) => s + iv.value, 0), decayedIn = incoming.reduce((s, iv) => s + iv.value * iv.counted, 0);
  const valueOut = outgoing.reduce((s, ov) => s + ov.value, 0);
  // Every incoming player takes a roster decision; each one past the limit means cutting a real player.
  const active = state.rosters[t.teamId]?.active.length ?? 0;
  const overLimit = Math.max(0, Math.max(0, active + inIds.length - outIds.length - roster.activeMax) - Math.max(0, active - roster.activeMax));
  const rosterCost = inIds.length * ax.rosterSpotCost + overLimit * ax.overLimitCost;
  const valueIn = decayedIn - rosterCost;
  const needed = valueOut > 0 ? valueOut * (1 + ax.acceptMargin) + ax.minGain : ax.minGain;

  const bestOut = outgoing.reduce<AssetValue | null>((b, o) => (!b || o.value > b.value ? o : b), null);
  const bestIn = incoming[0]?.value ?? 0;
  if (bestOut && bestOut.value >= ax.starValue && bestIn < bestOut.value * ax.starForQuantityRatio) {
    const v = bestOut.valuation, what = v.kind === 'player' ? fullName(state.players[v.playerId]!) : 'that pick';
    blockers.push({ code: 'star_for_pile', text: `They won't move ${what} for a pile of pieces; they want one real piece back.`, effect: 'down' });
  }

  const gap = Math.max(0, needed - valueIn);
  const accept = blockers.length === 0 && gap === 0;
  const interest = blockers.length > 0 ? 0 : needed <= 0 ? 1 : Math.min(1, Math.max(0, valueIn / needed));
  const decision: Decision = accept ? 'accept' : blockers.length === 0 && interest >= ax.insultRatio ? 'counter' : 'decline';

  const reasons: Reason[] = [...blockers];
  if (bestOut) reasons.push(...bestOut.valuation.reasons.slice(0, 2));
  const top = incoming[0];
  if (top) reasons.push(...top.valuation.reasons.slice(0, 2));
  if (incoming.length >= 2 && rawIn - decayedIn >= Math.max(1, rawIn * 0.15))
    reasons.push({ code: 'quantity', text: `Quantity doesn't add up for them: they count your best piece in full and the rest for much less.`, effect: 'down' });
  const cheap = incoming.filter((iv) => iv.asset.kind === 'player' && iv.value * iv.counted < ax.rosterSpotCost).length;
  if (cheap > 0 || overLimit > 0) reasons.push({ code: 'roster_spots', text: `${cheap > 0 ? `${cheap === 1 ? 'One player' : `${cheap} players`} they'd get aren't worth a roster spot to them` : 'Their roster is full'}${overLimit > 0 ? `; they'd have to cut ${overLimit} to make room` : ''}.`, effect: 'down' });
  if (blockers.length === 0) {
    if (accept) reasons.push({ code: 'accept', text: `They like it: they come out ahead on their own read.`, effect: 'up' });
    else {
      const r = pickEquivalent(ctx, t.teamId, gap);
      const hint = r ? ` Add about a ${ordinal(r)}-round pick's worth.` : ' The gap is bigger than any single pick.';
      reasons.push({ code: decision === 'counter' ? 'short' : 'lowball', text: `${decision === 'counter' ? 'Not enough yet.' : 'Not close.'}${hint}`, effect: 'down' });
    }
  }
  return { teamId: t.teamId, decision, accept, interest: round1(interest * 100) / 100, valueIn: round1(valueIn), valueOut: round1(valueOut), needed: round1(needed), gap: round1(gap), incoming, outgoing, blockers, reasons };
}
