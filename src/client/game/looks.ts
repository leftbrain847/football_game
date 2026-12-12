/**
 * Each figure's look from the franchise open now (the faces' source, `setFaceSource`): his face's skin, keyed by spot
 * (src/game/figure_look.ts). No franchise (quick play, the play test): looks carry only the person, and the stand-in
 * tones stay.
 */
import { faceOf, type FaceSpec } from '../../franchise';
import { figureLooksOf, type FigureLook } from '../../game/figure_look';
import { faceSource } from '../faces';

/** A franchise player's face this season, or null when no franchise is open or it has no such player. */
export function personFace(personId: string): FaceSpec | null {
  const state = faceSource();
  const p = state?.players[personId];
  return state && p ? faceOf(state, p) : null;
}

/** Spot → look for the people on the field (spot → person id). */
export const looksOf = (people: Readonly<Record<string, string>>): Record<string, FigureLook> => figureLooksOf(people, personFace);
