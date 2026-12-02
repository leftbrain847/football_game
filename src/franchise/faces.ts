/**
 * Faces: each player's face spec, derived from the franchise seed and his id (so it never shifts when other players
 * come and go) by 3d_engine's pure face generator (vendor/3d_engine/faces.js). His position sets the build (a
 * lineman's fuller face) and his age this season the age effects (grey, lines, a receding hairline), so a face is the
 * same everywhere in a season and ages with him across seasons. Pure: no DOM, no clock.
 */
import { faceSpec, faceKey, FACES, type FaceSpec } from '3d_engine/faces.js';
import { deriveSeed } from './seeds';
import { ageOf } from './player';
import type { Position } from './positions';
import type { FranchiseState, Player, PlayerId, TeamId } from './types';

export type { FaceSpec };

/** The body type (3d_engine kits/football BODY_TYPES) each position plays at: it shapes the face's fullness. */
export const FACE_BUILD: Readonly<Record<Position, string>> = {
  QB: 'qb', RB: 'back', WR: 'skill', TE: 'big', OT: 'lineman', OG: 'lineman', C: 'lineman',
  DE: 'big', DT: 'lineman', LB: 'big', CB: 'skill', S: 'skill', K: 'kicker', P: 'kicker',
};

/** The face generator's version: part of every cached portrait's key. */
export const FACE_VERSION: number = FACES.version;

/** A player's face seed: the franchise seed and his id (ids are never reused). */
export const faceSeedOf = (franchiseSeed: number, id: PlayerId): number => deriveSeed(franchiseSeed, 'face', id);

/** A player's face this season. */
export function faceOf(state: Pick<FranchiseState, 'seed' | 'clock'>, p: Pick<Player, 'id' | 'position' | 'birthYear'>): FaceSpec {
  return faceSpec(faceSeedOf(state.seed, p.id), { age: ageOf(p, state.clock.year), build: FACE_BUILD[p.position] });
}

/** The face's own cache key (changes with the face and the generator's version). */
export const faceKeyOf = (face: FaceSpec): string => faceKey(face);

/** The team a player is on (any list of its roster), or null for a free agent. */
export function teamOfPlayer(state: Pick<FranchiseState, 'rosters'>, id: PlayerId): TeamId | null {
  for (const [teamId, r] of Object.entries(state.rosters)) if (r.active.includes(id) || r.practice.includes(id) || r.reserve.includes(id)) return teamId;
  return null;
}
