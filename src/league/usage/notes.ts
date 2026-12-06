/**
 * In-season depth chart changes (./inseason.ts) as the league keeps them (pure): transactions for the ledger
 * (`promote`, `bench`, `move`, each with its week and slot) and career moments (named the starter, lost the job,
 * moved to a new position). Facts only: who, where, which week.
 */
import type { Moment } from '../../franchise/career/record';
import type { PlayerId } from '../../franchise/types';
import type { Transaction } from '../transactions';
import { slotPosition, type DepthChange } from './inseason';

/** The changes as transactions: the man who got the job (`promote` or `move`) and the man he took it from (`bench`). */
export function depthMoves(changes: readonly DepthChange[] | undefined, year: number): Transaction[] {
  const out: Transaction[] = [];
  for (const c of changes ?? []) {
    out.push({ year, week: c.week, kind: c.kind, player: c.id, team: c.team, slot: c.slot });
    if (c.benched) out.push({ year, week: c.week, kind: 'bench', player: c.benched, team: c.team, slot: c.slot });
  }
  return out;
}

/** The changes as career moments, in order: moved (a move across positions), named the starter, lost the job. */
export function depthMoments(changes: readonly DepthChange[] | undefined, year: number): [PlayerId, Moment][] {
  const out: [PlayerId, Moment][] = [];
  for (const c of changes ?? []) {
    const pos = slotPosition(c.slot);
    if (c.kind === 'move' && c.from !== pos) out.push([c.id, { k: 'moved', y: year, from: c.from, to: pos }]);
    out.push([c.id, { k: 'starter', y: year, pos }]);
    if (c.benched) out.push([c.benched, { k: 'benched', y: year, pos }]);
  }
  return out;
}
