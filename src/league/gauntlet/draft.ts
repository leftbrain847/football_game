/**
 * The gauntlet's snake draft (J, 2026-12-07: "AI teams draft against you from the same pool"): you and the AI teams
 * take turns from the day's pool, round by round (one round a pick: 1 QB, 2 WR, 1 TE, 1 RB each), the order snaking
 * back each round. Your seat comes from the day, so everyone who makes the same picks sees the same draft. Each AI
 * takes the man with the best value at a position it still needs: his overall plus what the day's bends reward
 * (`fitValue`, each bend's `fit` over every stage) plus seeded noise. The board is folded from your picks alone, in
 * the order you made them, so a run's draft re-sims from its record. Pure.
 */
import { POSITION_SPECS } from '../../franchise';
import { deriveSeed } from '../../franchise/seeds';
import { RATING_GROUPS, normalInv, type RatingGroup } from '../sandbox';
import type { RatingKey } from '../../../engine/src';
import { DEFAULT_GAUNTLET, type GauntletConfig, type GauntletPos } from './config';
import { PICK_ORDER, poolOverall, type Gauntlet, type PoolPlayer } from './index';

/** One pick on the board: the seat that made it, its round (from 0) and the man. */
export interface BoardPick { seat: number; round: number; id: string }

export interface Board {
  /** Your seat (0 picks first in round 1), and the number of seats. */
  you: number;
  seats: number;
  picks: BoardPick[];
  /** The turn up next: the seat and round; null once the draft is over. */
  next: { seat: number; round: number } | null;
  /** Your picks don't fit (taken, not out yet, a position you've filled): what's wrong, in words. */
  problem: string | null;
}

/** Your seat for the day (seeded by the gauntlet: the same for everyone). */
export const yourSeat = (g: Pick<Gauntlet, 'seed'>, cfg: GauntletConfig = DEFAULT_GAUNTLET): number => deriveSeed(g.seed, 'draft-seat') % cfg.draft.teams;

/** The seat picking at turn t (snake: round 1 seat 0 first, round 2 seat 0 last…). */
export function seatAt(t: number, seats: number): { seat: number; round: number } {
  const round = Math.floor(t / seats), k = t % seats;
  return { seat: round % 2 === 0 ? k : seats - 1 - k, round };
}

/** A man's rating points over his position's standard in a group (the mean over the group's keys he has). */
export function groupPoints(p: PoolPlayer, g: RatingGroup): number {
  const base = POSITION_SPECS[p.pos].baseline;
  const keys = (RATING_GROUPS[g] as readonly RatingKey[]).filter((k) => base[k] !== undefined);
  return keys.length ? keys.reduce((a, k) => a + p.ratings[k] - base[k]!, 0) / keys.length : 0;
}

/** What the day's bends add to a man's value (overall points), summed over every stage's bends. */
export function fitBonus(g: Pick<Gauntlet, 'stages'>, p: PoolPlayer): number {
  const mean = POSITION_SPECS[p.pos].weightLb.mean;
  let out = 0;
  for (const s of g.stages) for (const b of s.bends) {
    const f = b.fit;
    if (!f) continue;
    out += f.pos?.[p.pos] ?? 0;
    out += ((f.weight ?? 0) * (p.weightLb - mean)) / 10;
    for (const [gr, c] of Object.entries(f.groups ?? {})) out += (c as number) * groupPoints(p, gr as RatingGroup);
  }
  return out / Math.max(1, g.stages.length);
}

/** A man's value to the AI drafters: his overall plus the bends' fit. */
export const fitValue = (g: Pick<Gauntlet, 'stages'>, p: PoolPlayer): number => poolOverall(p) + fitBonus(g, p);

/** Positions a seat still needs, given its picks so far. */
export function needs(pool: readonly PoolPlayer[], mine: readonly string[], cfg: GauntletConfig = DEFAULT_GAUNTLET): Set<GauntletPos> {
  const have: Partial<Record<GauntletPos, number>> = {};
  for (const id of mine) { const p = pool.find((x) => x.id === id); if (p) have[p.pos] = (have[p.pos] ?? 0) + 1; }
  return new Set((Object.keys(cfg.picks) as GauntletPos[]).filter((pos) => (have[pos] ?? 0) < cfg.picks[pos]));
}

/**
 * The men a seat may take in a round: out so far (this round or earlier), not taken, at a position it still needs;
 * if none are out, any left at such a position (so a draft can always finish).
 */
export function options(pool: readonly PoolPlayer[], picks: readonly BoardPick[], seat: number, round: number, cfg: GauntletConfig = DEFAULT_GAUNTLET): PoolPlayer[] {
  const taken = new Set(picks.map((p) => p.id));
  const need = needs(pool, picks.filter((p) => p.seat === seat).map((p) => p.id), cfg);
  const left = pool.filter((p) => !taken.has(p.id) && need.has(p.pos));
  const out = left.filter((p) => p.round <= round);
  return out.length ? out : left;
}

/** An AI seat's pick: the best value (fit + seeded noise) among its options. */
export function aiPick(g: Gauntlet, picks: readonly BoardPick[], seat: number, round: number, cfg: GauntletConfig = DEFAULT_GAUNTLET): string | null {
  let best: string | null = null, top = -Infinity;
  for (const p of options(g.pool, picks, seat, round, cfg)) {
    const u = (deriveSeed(g.seed, 'draft-ai', seat, round, p.id) + 0.5) / 4294967296;
    const v = fitValue(g, p) + normalInv(u) * cfg.draft.noise;
    if (v > top) { top = v; best = p.id; }
  }
  return best;
}

/** The board after your picks (in the order you made them): the AI picks around them up to your next turn, or the end. */
export function draftBoard(g: Gauntlet, mine: readonly string[], cfg: GauntletConfig = DEFAULT_GAUNTLET): Board {
  const seats = cfg.draft.teams, you = yourSeat(g, cfg), total = seats * PICK_ORDER.length;
  const picks: BoardPick[] = [];
  let k = 0;
  for (let t = 0; t < total; t++) {
    const { seat, round } = seatAt(t, seats);
    if (seat === you) {
      const id = mine[k];
      if (id === undefined) return { you, seats, picks, next: { seat, round }, problem: null };
      if (!options(g.pool, picks, seat, round, cfg).some((p) => p.id === id)) return { you, seats, picks, next: { seat, round }, problem: `Pick ${k + 1} isn’t available then.` };
      k++;
      picks.push({ seat, round, id });
    } else {
      const id = aiPick(g, picks, seat, round, cfg);
      if (id) picks.push({ seat, round, id });
    }
  }
  return { you, seats, picks, next: null, problem: k < mine.length ? 'Too many picks.' : null };
}

/** A seat's five in `PICK_ORDER` (QB, WR, WR, TE, RB), '' for a place still open. */
export function fiveOf(pool: readonly PoolPlayer[], ids: readonly string[]): string[] {
  const out = PICK_ORDER.map(() => '');
  for (const id of ids) {
    const p = pool.find((x) => x.id === id);
    if (!p) continue;
    const i = PICK_ORDER.findIndex((pos, j) => pos === p.pos && !out[j]);
    if (i >= 0) out[i] = id;
  }
  return out;
}

/** Every seat's five once the draft is over (yours at `board.you`). */
export const boardFives = (g: Pick<Gauntlet, 'pool'>, b: Board): string[][] =>
  Array.from({ length: b.seats }, (_, s) => fiveOf(g.pool, b.picks.filter((p) => p.seat === s).map((p) => p.id)));

/** The AI seats' fives in seat order (yours left out). */
export const otherFives = (g: Pick<Gauntlet, 'pool'>, b: Board): string[][] => boardFives(g, b).filter((_, s) => s !== b.you);
