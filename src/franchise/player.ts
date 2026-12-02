/** Small pure reads of a player. */
import { DEV_CURVES, POSITION_AGE_SHIFT } from './config';
import { overallOf } from './ratings';
import type { Player } from './types';

export const fullName = (p: Pick<Player, 'firstName' | 'lastName'>): string => `${p.firstName} ${p.lastName}`;
export const ageOf = (p: Pick<Player, 'birthYear'>, year: number): number => year - p.birthYear;
export const overall = (p: Pick<Player, 'position' | 'ratings'>): number => overallOf(p.position, p.ratings);

/** Peak and decline ages for this player: his curve, shifted by his position. */
export function careerAges(p: Pick<Player, 'devCurve' | 'position'>): { peakAge: number; declineAge: number } {
  const c = DEV_CURVES[p.devCurve], shift = POSITION_AGE_SHIFT[p.position] ?? 0;
  return { peakAge: c.peakAge + shift, declineAge: c.declineAge + shift };
}

/** Where he is on his curve in a season: still growing, at his peak, or declining. */
export function devPhase(p: Pick<Player, 'devCurve' | 'position' | 'birthYear'>, year: number): 'growing' | 'peak' | 'declining' {
  const age = ageOf(p, year), { peakAge, declineAge } = careerAges(p);
  return age < peakAge ? 'growing' : age < declineAge ? 'peak' : 'declining';
}
