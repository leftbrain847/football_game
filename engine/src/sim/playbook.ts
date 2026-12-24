import type { ResolvedConfig } from '../config/game';
import type { PbPlayDef } from '../config/next/pb';
import type { PlayDef, ReceiverSlot } from '../config/plays';
import type { PlayerInput } from './inputs';
import { qbPlays } from './next/mq_runs';
import { bookOf, expandOption } from './next/pb_option';
import { screenCallOf } from './next/pb_screen';
import { expandWide } from './next/pb_wide';
import { compareIds, isReceiver, type PlayCall, type PlayState, type Stone } from './state';

/** Where each receiver lines up (see `ReceiverSlot`): receiver id → slot. Flipped (`mirror`), `X` and `Z` trade sides. */
export function slotsOf(state: Pick<PlayState, 'disks' | 'spotX' | 'mirror'>): Record<string, ReceiverSlot> {
  const receivers = state.disks.filter(isReceiver).sort((a, b) => compareIds(a.id, b.id));
  const out: Record<string, ReceiverSlot> = {};
  const rb = receivers.find((d) => d.role === 'RB');
  const te = receivers.find((d) => d.role === 'TE');
  if (rb) out[rb.id] = 'RB';
  if (te) out[te.id] = 'Y';
  const wrs = receivers.filter((d) => d.role === 'WR');
  const widest = (left: boolean): Stone | undefined =>
    wrs.filter((d) => (d.pos.x < state.spotX) === left).sort((a, b) => Math.abs(b.pos.x - state.spotX) - Math.abs(a.pos.x - state.spotX) || compareIds(a.id, b.id))[0];
  const x = widest(!state.mirror);
  const z = widest(!!state.mirror);
  if (x) out[x.id] = 'X';
  if (z) out[z.id] = 'Z';
  for (const d of receivers) if (!out[d.id]) out[d.id] = d.role === 'TE' ? 'Y' : d.role === 'RB' ? 'RB' : 'H';
  return out;
}

/** The strong side: +1 (right) or −1 (left). The tight end's side; with none, the side with more receivers; right on a tie (left flipped). */
export function strongSideOf(state: Pick<PlayState, 'disks' | 'spotX' | 'mirror'>): 1 | -1 {
  const te = state.disks.filter((d) => d.side === 'offense' && d.role === 'TE').sort((a, b) => compareIds(a.id, b.id))[0];
  if (te) return te.pos.x < state.spotX ? -1 : 1;
  const split = state.disks.filter((d) => isReceiver(d) && d.role !== 'RB');
  const left = split.filter((d) => d.pos.x < state.spotX).length;
  const right = split.length - left;
  return left > right || (left === right && state.mirror) ? -1 : 1;
}

/** A playbook entry by id. */
export const playDefOf = (config: ResolvedConfig, playId: string): PlayDef | undefined => bookOf(config).find((p) => p.id === playId) ?? qbPlays(config).find((p) => p.id === playId);

/**
 * What calling a playbook play means, as the pre-snap inputs it stands for
 * (routes per slot, the QB's drop, or the run and its direction) and the call
 * it leaves (a play-action fake goes to the strong side). `null` for an unknown play.
 */
export function expandPlay(state: PlayState, playId: string, config: ResolvedConfig): { inputs: PlayerInput[]; call: PlayCall } | null {
  const def = playDefOf(config, playId);
  if (!def) return null;
  const strong = strongSideOf(state);
  const option = expandOption(state, def, slotsOf(state), strong) ?? expandWide(def, slotsOf(state), strong);
  if (option) return option;
  if (def.type === 'run') {
    const dir = def.side === 'strong' ? strong : strong === 1 ? -1 : 1;
    return { inputs: [{ type: 'setRun', runId: def.runId, dir }], call: { type: 'run', runId: def.runId, dir } };
  }
  const slots = slotsOf(state);
  const inputs: PlayerInput[] = [{ type: 'setRun', runId: null }];
  for (const d of state.disks.filter(isReceiver)) {
    const slot = slots[d.id];
    inputs.push({ type: 'setRoute', diskId: d.id, routeId: def.routesById && d.id in def.routesById ? (def.routesById[d.id] ?? null) : ((slot && def.routes[slot]) ?? null) });
  }
  // A boot is named as drawn: flipped, the drawn strong side is the other one (and `pathFor` reflects the boot back).
  const drawnStrong = state.mirror ? -strong : strong;
  const boot = (toStrong: boolean) => ((toStrong ? drawnStrong : -drawnStrong) === 1 ? 'bootRight' : 'bootLeft');
  const slide = def.qbSlideId === 'bootWeak' ? boot(false) : def.qbSlideId === 'bootStrong' ? boot(true) : def.qbSlideId;
  inputs.push({ type: 'setQbSlide', slideId: slide });
  const call: PlayCall = { type: 'pass', ...(def.fake ? { fake: { runId: def.fake.runId, dir: strong } } : {}), ...screenCallOf(state, (def as PbPlayDef).screen, slots, strong) };
  return { inputs, call };
}
