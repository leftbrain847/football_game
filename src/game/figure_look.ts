/**
 * What a figure on the field looks like beyond his body: who he is (the person, so a later close zoom can build his face)
 * and his skin, taken from his face (src/franchise/faces.ts), so the man on the field is the man on his card. Spots
 * whose player the host doesn't know (quick play, made-up sides) get no look and keep the kit's seeded stand-in tone.
 *
 * Not tied to football: a look is a person and a skin; where his face comes from is the host's (`faceOfPerson`).
 * Pure: no DOM, no clock.
 */
import type { FaceSpec } from '../franchise';

export interface FigureLook {
  /** The person drawn (a franchise player id): the close zoom's key to his face. */
  personId: string;
  /** His skin, #rrggbb, from his face. */
  skin?: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Spot → look, for the spots whose person is known. `people`: spot → person id; `faceOfPerson`: his face, or null when
 * the host has none for him (he still gets a look with his id, without a skin).
 */
export function figureLooksOf(people: Readonly<Record<string, string>>, faceOfPerson: (personId: string) => FaceSpec | null): Record<string, FigureLook> {
  const out: Record<string, FigureLook> = {};
  for (const [spot, personId] of Object.entries(people)) {
    const skin = faceOfPerson(personId)?.colors['skin'];
    out[spot] = skin && HEX.test(skin) ? { personId, skin: skin.toLowerCase() } : { personId };
  }
  return out;
}
