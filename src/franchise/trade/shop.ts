/**
 * Shopping one of your men: who wants him and what they'd give. Every offer is one the other team accepts under the
 * same verdict as a trade you ask for (`evaluateTrade`), so nothing here is worth more than what you could have asked
 * for yourself. The team builds it from its own side of the table: it spends what he is worth to it on pieces it
 * prices honestly, and doesn't point out the good man it has buried. Finding him is your job.
 */
import { overall } from '../player';
import type { PlayerId, TeamId } from '../types';
import { assetKey, picksOwnedBy, pickAsset, playerAsset, type Asset } from './assets';
import type { TradeContext } from './context';
import { DEFAULT_FIT_MODEL } from './models';
import { evaluateTrade, type TradeVerdict } from './evaluate';
import { perceive, pickValueTo, playerValueTo, type Reason } from './value';

/** What you'd take for him: whatever they'd rather give, picks only, one man, or two. */
export const WANTS = ['any', 'picks', 'player', 'two'] as const;
export type Want = (typeof WANTS)[number];

export interface ShopConfig {
  /** Most picks in one offer. */
  maxPicks: number;
  /** An offer that spends less than this share of what he's worth to them isn't made: the pieces don't fit. */
  minSpend: number;
  /** A piece counts toward an offer only when it is worth at least this share of its price to your team. */
  useful: number;
  /** ...and at most this many times its price: they don't volunteer the man they have buried and you would start. */
  volunteer: number;
  /** An added piece is at least this share of the offer: no seventh-rounders to round it up. */
  minPiece: number;
}

export const DEFAULT_SHOP_CONFIG: ShopConfig = { maxPicks: 3, minSpend: 0.6, useful: 0.5, volunteer: 1.5, minPiece: 0.15 };

export interface ShopOffer {
  teamId: TeamId;
  /** What they'd send you for him. */
  gives: Asset[];
  verdict: TradeVerdict;
  /** What the pieces are worth to them: the size of the offer. */
  price: number;
}

/** One team's answer when you call about him: an offer, or why not. */
export interface ShopAnswer { teamId: TeamId; offer: ShopOffer | null; why: Reason[] }

interface Piece { asset: Asset; price: number; key: string }

/** The pieces that add up to the most without passing `most`: `n` at most (exactly `n` with `exact`), none below `least`. */
function spend(pieces: readonly Piece[], most: number, n: number, least: number, exact = false): Piece[] | null {
  const all = [...pieces].filter((p) => p.price >= least && p.price <= most).sort((a, b) => b.price - a.price || (a.key < b.key ? -1 : 1));
  let best: Piece[] | null = null, sum = 0;
  const go = (from: number, left: number, picked: Piece[], spent: number): void => {
    if (picked.length && (!exact || picked.length === n) && spent > sum + 1e-9) { best = [...picked]; sum = spent; }
    if (!left) return;
    for (let i = from; i < all.length; i++) {
      const p = all[i]!;
      if (spent + p.price > most) continue;
      if (spent + p.price * left <= sum) break; // even the best that's left can't beat it
      picked.push(p);
      go(i + 1, left - 1, picked, spent + p.price);
      picked.pop();
    }
  };
  go(0, n, [], 0);
  return best;
}

/** What one team would give for `sending`, or why it wouldn't. */
export function offerFrom(ctx: TradeContext, me: TeamId, them: TeamId, sending: readonly Asset[], want: Want = 'any', cfg: ShopConfig = DEFAULT_SHOP_CONFIG): ShopAnswer {
  const ax = ctx.cfg.antiExploit, none = evaluateTrade(ctx, { teamId: them, otherTeamId: me, gives: [], gets: [...sending] });
  const why = none.incoming[0]?.valuation.reasons ?? [];
  // Their cap is judged with what they'd send back in the deal, not on him alone: the final verdict does that.
  const stop = none.blockers.filter((b) => b.code !== 'their_cap'), tight = none.blockers.find((b) => b.code === 'their_cap');
  if (stop.length) return { teamId: them, offer: null, why: stop };
  const most = (none.valueIn - ax.minGain) / (1 + ax.acceptMargin);
  const no: ShopAnswer = { teamId: them, offer: null, why };
  if (most <= 0) return no;
  const out = sending.flatMap((a) => (a.kind === 'player' ? [a.playerId] : []));
  const useful = (price: number, toMe: number): boolean => price > 0 && toMe >= price * cfg.useful && toMe <= price * cfg.volunteer;
  const picks: Piece[] = want === 'player' || want === 'two' ? [] : picksOwnedBy(ctx.state, them, ctx.cfg)
    .filter((p) => !(ctx.terms?.draftOpen && p.year === ctx.state.clock.year))
    .map((p) => { const asset = pickAsset(p.year, p.round, p.originalTeamId); return { asset, key: assetKey(asset), price: pickValueTo(ctx, them, p).value, toMe: pickValueTo(ctx, me, p).value }; })
    .filter((p) => p.price <= most && useful(p.price, p.toMe));
  const men: Piece[] = want === 'picks' ? [] : ctx.state.rosters[them]!.active
    .map((id) => ({ id, price: playerValueTo(ctx, them, id).value }))
    .filter((x) => x.price <= most && useful(x.price, playerValueTo(ctx, me, x.id, { without: out }).value))
    .map((x) => ({ asset: playerAsset(x.id), key: assetKey(playerAsset(x.id)), price: x.price }));
  const tries: (Piece[] | null)[] = [], least = most * cfg.minPiece;
  if (want === 'any' || want === 'picks') tries.push(spend(picks, most, cfg.maxPicks, least));
  if (want === 'any' || want === 'player') tries.push(spend(men, most, 1, least));
  if (want === 'two') tries.push(spend(men, most, 2, least, true));
  if (want === 'any') for (const m of men) { const rest = spend(picks, most - m.price, 1, least); if (rest) tries.push([m, ...rest]); }
  const sum = (p: Piece[]): number => p.reduce((n, x) => n + x.price, 0);
  // The one that comes nearest his worth, fewest pieces first; the verdict has the last word (cap, thin spots, stars).
  const ranked = tries.flatMap((p) => (p && sum(p) >= most * cfg.minSpend ? [p] : [])).sort((a, b) => sum(b) - sum(a) || a.length - b.length);
  for (const p of ranked.slice(0, 12)) {
    const gives = p.map((x) => x.asset), verdict = evaluateTrade(ctx, { teamId: them, otherTeamId: me, gives, gets: [...sending] });
    if (verdict.accept) return { teamId: them, offer: { teamId: them, gives, verdict, price: sum(p) }, why };
  }
  // They'd have him, so it isn't about him: nothing they hold makes a deal of this kind, or their cap won't take him.
  const nothing: Reason = { code: 'no_fit', text: 'They’d like him, but nothing they have makes a fair deal of this kind.', effect: 'down' };
  return { ...no, why: [ranked.length && tight ? tight : nothing] };
}

/** Every team's answer about one of your men, the biggest offers first, then the teams that pass. */
export function shopHim(ctx: TradeContext, me: TeamId, id: PlayerId, want: Want = 'any', cfg: ShopConfig = DEFAULT_SHOP_CONFIG): ShopAnswer[] {
  return ctx.state.league.teams.filter((t) => t.id !== me).map((t) => offerFrom(ctx, me, t.id, [playerAsset(id)], want, cfg))
    .sort((a, b) => (b.offer?.price ?? -1) - (a.offer?.price ?? -1) || (a.teamId < b.teamId ? -1 : 1));
}

/** A team's rating of a man on the scale his card uses, next to what the card says. */
export interface TheirRead { now: number; ceiling: number; trueNow: number; trueCeiling: number }

/**
 * What a team thinks of him against what he is. Its misread (and what its film adds) is put on his overall, so a body
 * its scheme likes less isn't mistaken for a mistake; its price already has that in it.
 */
export function theirRead(ctx: TradeContext, team: TeamId, id: PlayerId): TheirRead {
  const p = ctx.state.players[id]!, per = perceive(ctx, team, id), ovr = overall(p);
  const off = per.current - DEFAULT_FIT_MODEL.fitAt(ctx.state, team, p, p.position, ctx.cfg), now = ovr + off;
  const round = (v: number): number => Math.round(Math.min(99, Math.max(0, v)));
  return { now: round(now), ceiling: round(now + Math.max(0, per.potential - per.current)), trueNow: Math.round(ovr), trueCeiling: Math.round(p.potential) };
}
