/**
 * Shot plays (lane PB: `config/next/pb.ts`): play action with a man going deep. The linebackers bite as on any play
 * action (`plays.biteMs`); here each safety may too: a seeded choice at the snap (a side draw, less likely the more
 * aware he is) to step up at the fake before he turns and runs. Seeing whether they came up is the read: over the top
 * if they did, the shorter route if they stayed. Everything here is skipped unless the called play is one of these.
 */
import type { ResolvedConfig } from '../../config/game';
import { clamp } from '../../math/vec';
import { diskParams } from '../diskParams';
import { sideDraw } from '../learning';
import { ratingDelta } from '../ratings';
import { diskOf, type PlayState } from '../state';
import type { SteerCommand } from '../steering';
import { pbEntries } from './pb_option';

/** A shot play's safeties (`PlayState.shot`; absent on every other play): who comes up at the fake. */
export interface ShotState {
  biters: string[];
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
  return { ...state, shot: { biters } };
}

/** The biting safeties' orders: up at the line where the fake went, until `biteMs`. */
export function shotCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> | null {
  const s = state.shot;
  if (!s || !s.biters.length || state.phase !== 'live' || state.yac || state.ball.status !== 'held') return null;
  const C = config.next.pb.shot, t = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  if (t < C.seeMs || t >= C.biteMs) return null;
  return Object.fromEntries(s.biters.flatMap((id) => {
    const d = diskOf(state.disks, id);
    return d ? [[id, { type: 'seek', point: { x: d.pos.x + (state.spotX - d.pos.x) * 0.3, y: state.losY + C.depthYds }, speed: diskParams(config, d).maxSpeed * C.speed, arrive: true }] as [string, SteerCommand]] : [];
  }));
}
