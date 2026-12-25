/** A kick drawn on the field, as the stand hears it (lane KI; the game-day sound is src/game/feel/crowd.ts). Pure. */
import type { KickResult } from '../../../engine/src';
import type { KickRecord } from '../feel/crowd';

/** The kick in the words the crowd goes by; null: one it has nothing to say to (a kickoff, a two-point try). */
export function kickToHear(k: KickResult): KickRecord | null {
  if (k.kind !== 'punt' && k.kind !== 'fieldGoal' && k.kind !== 'extraPoint') return null;
  return { offense: k.team, playId: k.kind, headline: k.blocked ? 'Kick blocked' : k.kind === 'punt' ? 'Punt' : k.good ? 'Kick good' : 'Kick no good', detail: k.returnTd ? 'returned for a touchdown' : '' };
}
