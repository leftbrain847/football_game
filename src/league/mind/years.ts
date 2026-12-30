/**
 * The seasons a man has finished on a team, read back from what the league keeps: who is on the team now, undone move
 * by move (the ledger's offseason moves, and the trades and releases you made yourself, kept in his career). The
 * ledger holds the newest seasons only (`history.ledgerSeasons`, 3); before those, a man who has played every season
 * since his first and only for one team was there all along; for anyone else it isn't known, so it isn't claimed. Seasons before the
 * league's first (when you took the team over) don't count for anyone. Pure.
 */
import { playerCareer } from '../../franchise/career/record';
import { whereIs } from '../../franchise/roster';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { leagueOf } from '../saved';
import { transactionsOf, type TxKind } from '../transactions';

const JOINS: ReadonlySet<TxKind> = new Set<TxKind>(['draft', 'sign', 'trade', 'release', 'expire']);

/** Finished seasons on `team`, oldest first. A season he joined or left part-way counts for the team he ended it on. */
export function seasonsWith(state: FranchiseState, team: TeamId, id: PlayerId): number[] {
  const league = leagueOf(state), p = state.players[id], first = league?.history[0]?.year;
  if (!league || !p || first === undefined) return [];
  const now = state.clock.year, entered = now - p.experience, ledger = league.ledger, oldest = ledger?.tx[0]?.year ?? now + 1;
  const c = league.careers[id], since = c && c.teams.length === 1 && c.teams[0] === team && c.seasons === c.last - c.first + 1 ? c.first : now + 1;
  const mine = playerCareer(state, id).m;
  const out: number[] = [];
  let here = whereIs(state, id)?.teamId === team;
  const undo = (to: TeamId | null | undefined, from: TeamId | null | undefined): void => { if (from === team) here = true; else if (to === team) here = false; };
  for (let y = now; y >= Math.max(first, entered); y--) {
    if (y < oldest - 1 && y < since) break;
    if (y < now && here) out.push(y);
    if (y < oldest) continue;
    // Yours came after the offseason's, so they are undone first.
    for (let i = mine.length - 1; i >= 0; i--) {
      const m = mine[i]!;
      if (m.y === y && (m.k === 'traded' || m.k === 'released')) undo(m.k === 'traded' ? m.to : null, m.from);
    }
    const moves = transactionsOf(ledger!, y).filter((t) => t.player === id && JOINS.has(t.kind));
    for (let i = moves.length - 1; i >= 0; i--) undo(moves[i]!.team, moves[i]!.from);
  }
  return out.reverse();
}
