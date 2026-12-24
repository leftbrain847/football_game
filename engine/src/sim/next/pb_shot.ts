/**
 * Shot plays (lane PB: `config/next/pb.ts`): play action with a man going deep. The linebackers bite as on any play
 * action (`plays.biteMs`); here each safety may too: a seeded choice at the snap (a side draw, less likely the more
 * aware he is) to step up at the fake before he turns and runs. Seeing whether they came up is the read: over the top
 * if they did, the shorter route if they stayed. Everything here is skipped unless the called play is one of these.
 */
import type { ResolvedConfig } from '../../config/game';
import { clamp, distance } from '../../math/vec';
import { diskParams } from '../diskParams';
import { fieldLength } from '../field';
import { sideDraw } from '../learning';
import { ratingDelta } from '../ratings';
import { compareIds, diskOf, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { pbEntries } from './pb_option';

/** A shot play's safeties (`PlayState.shot`; absent on every other play): who comes up at the fake. */
export interface ShotState {
  biters: string[];
  /** The man going deep (the play's first read) and the safety who stayed over him, `null` when the nearest one bit. */
  deepId: string | null;
  capId: string | null;
}

export const isShot = (state: Pick<PlayState, 'playId' | 'call'>, config: ResolvedConfig): boolean =>
  state.playId !== null && state.call.type === 'pass' && !!pbEntries(config).find((e) => e.id === state.playId)?.shot;

/** At the snap: which safeties bite. */
export function snapShot(state: PlayState, config: ResolvedConfig): PlayState {
  if (!isShot(state, config)) return state;
  const C = config.next.pb.shot;
  const biters = state.disks
    .filter((d) => d.side === 'defense' && d.role === 'S' && sideDraw(state.rng, `${d.id}|fake`, 'release') < clamp(C.biteChance - C.perAwareness * ratingDelta(d, 'awareness', config.ratings), C.minChance, C.maxChance))
    .map((d) => d.id);
  const def = pbEntries(config).find((e) => e.id === state.playId)!, first = def.type === 'pass' ? def.reads?.[0] : undefined;
  const route = def.type === 'pass' && first ? def.routes[first] : undefined;
  const deep = route ? state.disks.find((d) => d.side === 'offense' && d.routeId === route) : undefined;
  const near = deep && state.disks.filter((d) => d.side === 'defense' && d.role === 'S').sort((a, b) => distance(a.pos, deep.pos) - distance(b.pos, deep.pos) || compareIds(a.id, b.id))[0];
  return { ...state, shot: { biters, deepId: deep?.id ?? null, capId: near && !biters.includes(near.id) ? near.id : null } };
}

/** The safeties' orders until the throw: a biter up at the line where the fake went, until `biteMs`; the nearest one who stayed over the top of the first read. */
export function shotCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> | null {
  const s = state.shot;
  if (!s || state.phase !== 'live' || state.yac || state.ball.status !== 'held') return null;
  const C = config.next.pb.shot, t = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  if (t < C.seeMs) return null;
  const out: Record<string, SteerCommand> = {};
  // A safety who was sent after the passer goes, and nobody is sent past the end line.
  const end = fieldLength(config.sport) - 1;
  const go = (d: Stone, x: number, y: number, share: number): void => void (state.line?.rushers.includes(d.id) || (out[d.id] = { type: 'seek', point: { x, y: Math.min(y, end) }, speed: diskParams(config, d).maxSpeed * share, arrive: true }));
  const deep = s.deepId === null ? undefined : diskOf(state.disks, s.deepId), cap = s.capId === null ? undefined : diskOf(state.disks, s.capId);
  if (t < C.biteMs) {
    for (const id of s.biters) {
      const d = diskOf(state.disks, id);
      if (d) go(d, d.pos.x + (state.spotX - d.pos.x) * 0.3, state.losY + C.depthYds, C.speed);
    }
  }
  if (deep && cap) go(cap, deep.pos.x + deep.vel.x * C.capLeadS + (state.spotX - deep.pos.x) * C.capInside, Math.max(state.losY + C.capFloorYds, deep.pos.y + deep.vel.y * C.capLeadS + C.capYds), config.defense.speedMultiplier);
  return out;
}
