/**
 * What the league knows when a team deals with the person: his man is hurt, his deal is nearly up, or was bought last
 * month for a late pick. Two computer teams never trade under these (they swap one backup for another, once a summer),
 * so their trades don't read this file: a `TradeContext` without `terms` prices exactly as before.
 *
 * Why it exists: every team prices a man by its own depth chart, so the same man is worth ten times more to one team
 * than to another. That is what makes trading worth doing, and without `paid` it is also a money machine: buy the
 * league's buried men for late picks and sell each the same day to the team that would start him.
 */
import { capHit, DEFAULT_CONTRACT_CONFIG, lastYearOf, payroll } from '../contracts';
import { DEFAULT_ROSTER_CONFIG } from '../config';
import { POSITION_SPECS, POSITIONS } from '../positions';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { assetKey, ledgerOf, type Asset, type Paid } from './assets';
import type { TradeContext } from './context';
import type { TradeSides, TradeVerdict } from './evaluate';
import { ordinal, type Reason } from './value';

export interface DealRules {
  /**
   * Games a man must play for you before the league forgets what you paid for him. Until then nobody counts him for
   * more than that.
   */
  provenGames: number;
  /** The most a team counts a man who signed as a free agent this year for, until he has played: it could have had him. */
  signedMost: number;
  /** Share of his value a man whose deal ends this season keeps once the season is over: the right to re-sign him. */
  resignShare: number;
  /** Weeks a full season is, for what an injury or an ending deal costs a buyer. */
  seasonWeeks: number;
}

export const DEFAULT_DEAL_RULES: DealRules = { provenGames: 12, signedMost: 15, resignShare: 0.5, seasonWeeks: 17 };

/** The facts of a deal with the person, gathered once per question (src/league/deals.ts reads them from the season). */
export interface DealTerms {
  /** The person's team. */
  user: TeamId;
  rules: DealRules;
  /** Share of this season's games still to play: 1 before kickoff, 0 once it's over. */
  seasonLeft: number;
  /** Weeks each hurt man is still out. */
  hurt: Record<PlayerId, number>;
  /** Games a man has played in the league, this season included. */
  games: (id: PlayerId) => number;
  /** Men the person's team signed as free agents this year who haven't played `provenGames` since. */
  signed: ReadonlySet<PlayerId>;
  /** Men the person's team drafted who haven't played `provenGames` yet, and the pick each was (1 = first overall). */
  drafted: ReadonlyMap<PlayerId, number>;
  /** This year's draft has started: its picks are being used, so they can't be traded. */
  draftOpen: boolean;
  /** Where each team really picks, once games say so (over the guess from its ratings). */
  draftSlot?: Record<TeamId, number>;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** What the person paid for something he still can't sell for more; null when nobody remembers. */
export function paidFor(state: FranchiseState, terms: Pick<DealTerms, 'games' | 'rules'>, a: Asset): number | null {
  const paid = ledgerOf(state).paid?.[assetKey(a)];
  if (!paid) return null;
  return a.kind === 'player' && terms.games(a.playerId) - paid.games >= terms.rules.provenGames ? null : paid.value;
}

/** What `teamId` counts an incoming asset as, given what the league knows about it, and why. */
export function termsFor(ctx: TradeContext, teamId: TeamId, a: Asset, value: number): { value: number; reasons: Reason[] } {
  const T = ctx.terms;
  if (!T) return { value, reasons: [] };
  let v = value;
  const reasons: Reason[] = [];
  if (a.kind === 'player') {
    const p = ctx.state.players[a.playerId]!, horizon = ctx.cfg.modes.weights[ctx.modes[teamId] ?? 'middle'].horizonYears;
    const last = p.contract ? lastYearOf(p.contract) : null, ending = last !== null && last <= ctx.state.clock.year;
    // A share of the seasons a buyer counts on. An ending deal buys the rest of this one and the right to re-sign him;
    // an injury takes its weeks out of whatever he gets.
    const has = ending ? T.rules.resignShare + (1 - T.rules.resignShare) * (T.seasonLeft / horizon) : 1;
    const weeks = T.hurt[a.playerId] ?? 0, lost = clamp01(weeks / T.rules.seasonWeeks) / horizon;
    v *= has * (1 - lost);
    if (weeks > 0) reasons.push({ code: 'hurt', text: `He's out ${weeks === 1 ? 'one more week' : `${weeks} more weeks`}.`, effect: 'down' });
    if (ending) reasons.push({ code: 'deal_ends', text: 'His deal ends this season, so they might not keep him.', effect: 'down' });
  }
  const paid = teamId === T.user ? null : paidFor(ctx.state, T, a);
  if (paid !== null && paid < v) {
    v = paid;
    reasons.unshift({ code: 'paid', text: a.kind === 'player' ? `They know what you gave for him, and won't go above it until he has played ${T.rules.provenGames} games for you.` : `They know what you gave for that pick, and won't go above it.`, effect: 'down' });
  }
  if (a.kind === 'player' && teamId !== T.user && T.signed.has(a.playerId) && T.rules.signedMost < v) {
    v = T.rules.signedMost;
    reasons.unshift({ code: 'signed', text: 'He was a free agent this year: they could have signed him themselves.', effect: 'down' });
  }
  // The same for a man you drafted: every team ahead of you could have had him, so he goes for about what the pick did.
  const pick = a.kind === 'player' && teamId !== T.user ? T.drafted.get(a.playerId) : undefined;
  if (pick !== undefined) {
    const slot = ctx.models.pickValue.slotValue(pick, ctx.cfg);
    if (slot < v) {
      v = slot;
      reasons.unshift({ code: 'drafted', text: `He went ${ordinal(pick)} in the draft, and until he has played ${T.rules.provenGames} games they price him by that.`, effect: 'down' });
    }
  }
  return { value: Math.round(v * 10) / 10, reasons };
}

const hitOf = (ctx: TradeContext, as: readonly Asset[]): number => as.reduce((n, a) => n + (a.kind === 'player' ? capHit(ctx.state.players[a.playerId]?.contract ?? null, ctx.state.clock.year) : 0), 0);

/** What stops the computer team whatever the price: its cap, a position it would empty, a draft under way. */
export function termBlockers(ctx: TradeContext, t: TradeSides): Reason[] {
  const T = ctx.terms, { state } = ctx, out: Reason[] = [];
  if (!T) return out;
  if (T.draftOpen && [...t.gives, ...t.gets].some((a) => a.kind === 'pick' && a.year === state.clock.year)) out.push({ code: 'draft_open', text: `The ${state.clock.year} draft has started: its picks can't be traded.`, effect: 'down' });
  if (t.teamId === T.user) return out;
  const inn = hitOf(ctx, t.gets), gone = hitOf(ctx, t.gives), cap = DEFAULT_CONTRACT_CONFIG.cap;
  const over = payroll(state, t.teamId, state.clock.year) + inn - gone - cap;
  if (inn > gone && over > 0) out.push({ code: 'their_cap', text: `They can't fit this under the cap: they'd be $${(over / 1000).toFixed(1)}M over.`, effect: 'down' });
  const active = state.rosters[t.teamId]?.active ?? [], leaving = new Set(t.gives.flatMap((a) => (a.kind === 'player' ? [a.playerId] : [])));
  for (const pos of POSITIONS) {
    const at = active.filter((id) => state.players[id]!.position === pos), left = at.filter((id) => !leaving.has(id)).length + t.gets.filter((a) => a.kind === 'player' && state.players[a.playerId]?.position === pos).length;
    const least = DEFAULT_ROSTER_CONFIG.positionMins[pos] ?? 0;
    if (left < at.length && left < least) out.push({ code: 'too_thin', text: `They need at least ${least} at ${POSITION_SPECS[pos].label.toLowerCase()}, and this leaves them ${left}.`, effect: 'down' });
  }
  return out;
}

/**
 * The franchise after a trade of the person's, with what he paid written down: each thing he got is remembered at its
 * share of what the other team counted his side as. What he sent, sold or cut is forgotten. `v`: the other team's
 * verdict (`evaluateTrade` from its side).
 */
export function rememberPaid(state: FranchiseState, terms: DealTerms, v: TradeVerdict): FranchiseState {
  const ledger = ledgerOf(state), paid: Record<string, Paid> = {}, mine = new Set(state.rosters[terms.user] ? [...state.rosters[terms.user]!.active, ...state.rosters[terms.user]!.practice, ...state.rosters[terms.user]!.reserve] : []);
  for (const [k, p] of Object.entries(ledger.paid ?? {})) {
    const pick = /^pick:((\d+)-r\d+-(.+))$/.exec(k);
    if (pick ? Number(pick[2]) >= state.clock.year && (ledger.pickOwners[pick[1]!] ?? pick[3]) === terms.user : mine.has(k.slice('player:'.length))) paid[k] = p;
  }
  const counted = v.incoming.reduce((n, x) => n + x.value * x.counted, 0), total = v.outgoing.reduce((n, x) => n + x.value, 0);
  for (const x of v.outgoing) paid[assetKey(x.asset)] = {
    value: Math.round(10 * (total > 0 ? (counted * x.value) / total : counted / v.outgoing.length)) / 10,
    games: x.asset.kind === 'player' ? terms.games(x.asset.playerId) : 0,
  };
  return { ...state, extra: { ...state.extra, trade: { ...ledger, paid } } };
}
