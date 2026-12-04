/**
 * A season's play log read as football plays (pure): each scrimmage snap of a warehouse decoded into who did what,
 * by player id, with the tracking measures (tracking.ts) in yards. What a row doesn't say isn't guessed: a completion
 * is a throw whose first ball carrier was its target, a sack a called pass with no throw and no ball carrier, a
 * scramble a called pass the quarterback carried.
 */
import type { FranchiseState } from '../../franchise/types';
import { COL, outcomeOf, type Warehouse } from '../playlog';
import { PLAYOFF_WEEK } from '../season';
import { playTypeOf } from '../warehouse/season_index';

export interface SimPlay {
  /** Row index in the warehouse, its game (index into `wh.games`), the game's week and the play's number in it. */
  row: number;
  game: number;
  week: number;
  n: number;
  /** Team ids (the franchise's); `offHome` = the offense is the home team. */
  off: string;
  def: string;
  offHome: boolean;
  down: number;
  distance: number;
  yardsToGoal: number;
  quarter: number;
  /** Seconds left in the quarter. */
  clock: number;
  scoreOff: number;
  scoreDef: number;
  pass: boolean;
  outcome: string;
  /** Net yards and EPA of the play. */
  yards: number;
  epa: number;
  qb: string | null;
  carrier: string | null;
  target: string | null;
  complete: boolean;
  sack: boolean;
  scramble: boolean;
  interception: boolean;
  touchdown: boolean;
  fumbleLost: boolean;
  /** Time to throw (s), air yards at the target, separation at the ball's arrival (yards; -1 none). */
  tt: number;
  air: number;
  sep: number;
  /** Yards before contact and whether the carrier met a defender. */
  ybc: number;
  contact: boolean;
  /** Defenders: first to pressure, hit the QB after the throw, covering the target, defending the pass, forcing a fumble, missing a tackle, making the tackle. */
  pressBy: string | null;
  hitBy: string | null;
  covBy: string | null;
  pdBy: string | null;
  ffBy: string | null;
  missBy: string | null;
  tklBy: string | null;
}

/** The scrimmage snaps of a warehouse (tries and kicks left out), decoded; `positions` names each player's position. */
export function simPlays(wh: Warehouse, state: Pick<FranchiseState, 'players'>): SimPlay[] {
  const out: SimPlay[] = [];
  const idAt = (unit: number, slot: number): string | null => {
    if (slot < 0 || unit < 0) return null;
    const k = wh.units[unit]?.[slot] ?? -1;
    return k >= 0 ? (wh.players[k]?.id ?? null) : null;
  };
  // The slot (0–21) of a play column, read as the player there (offense slots 0–10 in unitO, defense 11–21 in unitD).
  const who = (r: readonly number[], slot: number): string | null => (slot < 0 ? null : slot < 11 ? idAt(r[COL.unitO]!, slot) : idAt(r[COL.unitD]!, slot - 11));
  for (let i = 0; i < wh.plays.length; i++) {
    const r = wh.plays[i]!;
    if (r[COL.kind] !== 0) continue;
    const type = playTypeOf(wh.families[r[COL.family]!] ?? '');
    if (type === 0) continue;
    const g = wh.games[r[COL.game]!]!, offHome = r[COL.offense] === 0;
    const unitO = wh.units[r[COL.unitO]!] ?? [];
    let qb: string | null = null;
    for (const k of unitO) { const id = k >= 0 ? wh.players[k]?.id : undefined; if (id && state.players[id]?.position === 'QB') { qb = id; break; } }
    const pass = type === 2, carrier = who(r, r[COL.carrier]!), target = who(r, r[COL.target]!), outcome = outcomeOf(r[COL.outcome]!);
    out.push({
      row: i, game: r[COL.game]!, week: g.week ?? 0, n: r[COL.n]!,
      off: offHome ? g.home : g.away, def: offHome ? g.away : g.home, offHome,
      down: r[COL.down]!, distance: r[COL.distance]!, yardsToGoal: r[COL.yardsToGoal]!, quarter: r[COL.quarter]!, clock: r[COL.clock]! / 10,
      scoreOff: r[COL.scoreOff]!, scoreDef: r[COL.scoreDef]!,
      pass, outcome, yards: r[COL.yards]! / 100, epa: r[COL.epa]! / 100,
      qb, carrier, target,
      complete: pass && target !== null && carrier === target,
      sack: pass && target === null && carrier === null,
      scramble: pass && target === null && carrier !== null && carrier === qb,
      interception: outcome === 'interception', touchdown: outcome === 'touchdown', fumbleLost: outcome === 'fumbleLost',
      tt: r[COL.tt]! >= 0 ? r[COL.tt]! / 1000 : -1, air: r[COL.air]! / 100, sep: r[COL.sep]! >= 0 ? r[COL.sep]! / 100 : -1,
      ybc: r[COL.ybc]! / 100, contact: r[COL.contact] === 1,
      pressBy: who(r, r[COL.pressBy]!), hitBy: who(r, r[COL.hitBy]!), covBy: who(r, r[COL.covBy]!), pdBy: who(r, r[COL.pdBy]!),
      ffBy: who(r, r[COL.ffBy]!), missBy: who(r, r[COL.missBy]!), tklBy: who(r, r[COL.tklBy]!),
    });
  }
  return out;
}

/** Is this game's week the regular season (playoff games carry PLAYOFF_WEEK + round)? */
export const isRegularWeek = (week: number): boolean => week > 0 && week < PLAYOFF_WEEK;
