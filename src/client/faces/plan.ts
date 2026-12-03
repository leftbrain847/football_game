/**
 * Portrait plumbing that needs no DOM: what to draw for a player (his face, his team's colours and uniform in the
 * shape 3d_engine's football kit reads), the cache key, and which cached pictures to drop when the cache is full.
 */
import { faceOf, faceKeyOf, teamOfPlayer, FACE_BUILD, type FaceSpec, type FranchiseState, type PlayerId } from '../../franchise';
import { resolveUniform } from '../../teams';
import type { TeamSpec, Uniform } from '../../teams';

export type FaceSize = 'row' | 'thumb' | 'card';

export const FACE_UI = {
  /** CSS pixels per size ([w, h]); the studio renders at the device's pixel ratio up to `maxScale`. */
  sizes: { row: [32, 32], thumb: [64, 64], card: [180, 225] } as Record<FaceSize, [number, number]>,
  maxScale: 2,
  /** 3d_engine's PORTRAIT.version (framing, lights): in the cache key, so a new studio re-renders. A test keeps them equal. */
  studioVersion: 2,
  /** Pictures kept on the device (each a small WebP); the oldest-used go first past this. */
  maxCached: 4000,
  /** Free agents and unknown teams: a neutral backdrop. */
  neutral: { primary: '#3a4150', secondary: '#c9ced6' },
  db: { name: 'football-game-faces', store: 'portraits', version: 1 },
};

/** Everything a portrait needs for one player. */
export interface FaceJob {
  playerId: PlayerId;
  face: FaceSpec;
  body: string;
  number: number;
  team: { primary: string; secondary: string };
  uniform: Record<string, unknown> | null;
  uniformKey: string;
}

/** The kit's facemask names for the team editor's. */
const MASK: Record<string, string> = { two_bar: '2bar', three_bar: '3bar', cage: 'cage', open: '2bar' };
/** Number fonts the kit draws; the editor's others fall back to its block digits. */
const KIT_FONTS = new Set(['block', 'sans', 'serif']);

/** A resolved team uniform (every colour #hex) as 3d_engine's football kit reads it. */
export function kitUniform(u: Uniform, team: Pick<TeamSpec, 'abbreviation' | 'palette'>): Record<string, unknown> {
  return {
    ...u,
    jersey: { ...u.jersey, number: { ...u.jersey.number, font: KIT_FONTS.has(u.jersey.number.font) ? u.jersey.number.font : 'block' } },
    helmet: { ...u.helmet, mask: MASK[u.helmet.facemaskStyle] ?? '3bar', decal: { kind: 'letters', text: team.abbreviation.slice(0, 1), color: team.palette.light, placement: 'sides' } },
    visor: u.visor === 'none' ? null : u.visor === 'gold' ? 'mirror' : u.visor,
  };
}

/** The job for a player in a franchise, or null if he isn't in it. */
export function faceJob(state: FranchiseState, playerId: PlayerId): FaceJob | null {
  const p = state.players[playerId]; if (!p) return null;
  const teamId = teamOfPlayer(state, playerId), team = teamId ? state.league.teams.find((t) => t.id === teamId) ?? null : null;
  return {
    playerId, face: faceOf(state, p), body: FACE_BUILD[p.position], number: p.jersey,
    team: team ? { primary: team.palette.primary, secondary: team.palette.secondary } : FACE_UI.neutral,
    uniform: team ? kitUniform(resolveUniform(team, 'home'), team) : null,
    uniformKey: team ? `${team.id}:${team.version}` : 'none',
  };
}

/** The cache key of one picture: who, his face (and its generator's version), the studio's version, the size and the helmet. */
export const faceCacheKey = (job: Pick<FaceJob, 'playerId' | 'face' | 'number' | 'uniformKey'>, size: FaceSize, helmet: boolean, scale: number): string =>
  `${job.playerId}|${faceKeyOf(job.face)}|p${FACE_UI.studioVersion}|${size}@${scale}|${helmet ? 'h' : 'n'}|${job.uniformKey}|${job.number}`;

/** Which cached keys to drop: the least recently used beyond `max`. entries: [key, lastUsed]. */
export function evictions(entries: readonly (readonly [string, number])[], max: number = FACE_UI.maxCached): string[] {
  if (entries.length <= max) return [];
  return [...entries].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).slice(0, entries.length - max).map(([k]) => k);
}
