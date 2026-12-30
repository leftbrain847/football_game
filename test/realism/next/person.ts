/**
 * Scripted people (tests and tuning only, never shipped): a passer, a carrier and a defender made of simple habits, so a
 * feature can be measured with a person's inputs and a habit that wins too often (a "money play") can be found and
 * replayed from its seed. Pure: a script reads only the state it is handed and the snap's number, never a clock.
 */
import {
  carrierOf,
  computeWindows,
  defenderAction,
  nearestDefenderToBall,
  passerOf,
  playDefOf,
  slotsOf,
  threatOf,
  type MoveKind,
  type PlayerInput,
  type PlayState,
  type ReceiverSlot,
  type ResolvedConfig,
} from '../../../engine/src';
import { defaultDefender } from '../../../engine/src/sim/human';
import { thumb } from '../../game/run_ladder_harness';

/** What a passer does with the ball. */
export type PassHabit =
  /**
   * Looks every `lookMs` from `fromMs`, throws to an open man one look later, tucks it at `tuckMs` with nobody open.
   * `take`: the first open man in the play's own reads, or the deepest one.
   */
  | { kind: 'reader'; take: 'reads' | 'deepest'; fromMs: number; lookMs: number; tuckMs: number; openYds: number }
  /**
   * Throws to one slot at a fixed time, whatever the defense does. `drift`: moves the pocket that way (x across, y downfield) from the
   * snap for `ms` first. `off`: puts the ball that many yards off where the game would lead him (`next.qb`'s drag). `pumpMs`: a pump fake his way first.
   */
  | { kind: 'rote'; slot: ReceiverSlot; atMs: number; bullet?: boolean; drift?: { x: number; y: number; ms: number }; off?: { x: number; y: number }; pumpMs?: number }
  /** Runs with it at `atMs`, every time. */
  | { kind: 'keep'; atMs: number }
  /** Drifts (x across, y downfield) for `driftMs`, then takes the deepest open man. */
  | { kind: 'drift'; x: number; y: number; driftMs: number };

/** What a carrier does with his feet and his buttons. */
export type CarryHabit =
  /** The run ladder's thumb: upfield, leaning off the nearest man. */
  | { kind: 'thumb' }
  /** Straight upfield, hands off. */
  | { kind: 'straight' }
  /** To the nearer sideline first, then up it. */
  | { kind: 'edge'; insideYds: number }
  /** The thumb, plus one move: `timed` waits for the move's window, else it is pressed whenever it can be. */
  | { kind: 'move'; move: MoveKind; timed: boolean };

export interface Person {
  id: string;
  pass: PassHabit;
  carry: CarryHabit;
  /** Said once the ball is up, every pass (`next.ct`'s catch call; an engine without it ignores the input). */
  catchCall?: 'high' | 'secure' | 'run';
}

export const READER: PassHabit = { kind: 'reader', take: 'reads', fromMs: 1100, lookMs: 200, tuckMs: 3600, openYds: 1 };

/** The same eyes, always hunting the deepest open man. */
export const DEEP_READER: PassHabit = { ...READER, take: 'deepest' };

/** The ordinary player: reads the field, leans off tacklers, no moves. */
export const ORDINARY: Person = { id: 'ordinary', pass: READER, carry: { kind: 'thumb' } };

/** From seeing a button light to pressing it, ms: about a quick simple reaction. */
export const REACT_MS = 250;

/** A defender's habit: which man he takes and when he presses the button. */
export type DefendHabit =
  /** The default man, run at the ball from the snap, the button pressed the first tick it does something (nobody's thumb is that quick). */
  | 'chase'
  /** The same with a real thumb: the button `REACT_MS` after it lights, if it still does something. */
  | 'human'
  /** The same without the button: only the stick. */
  | 'stick'
  /** Hands off until the ball is thrown or carried, then switches to the nearest man and chases. */
  | 'switcher'
  /** Takes the end man of the line and mashes one rush move whenever he is blocked (`next.du`'s, or the engine's one button). */
  | 'swim' | 'rip' | 'bull' | 'spin' | 'button';

const unitTo = (from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number } => {
  const dx = to.x - from.x, dy = to.y - from.y, n = Math.hypot(dx, dy);
  return n > 1e-6 ? { x: dx / n, y: dy / n } : { x: 0, y: 0 };
};

function carryInputs(s: PlayState, config: ResolvedConfig, h: CarryHabit): PlayerInput[] {
  const c = carrierOf(s);
  if (!c || c.side !== 'offense') return [];
  if (h.kind === 'straight') return [{ type: 'steer', x: 0, y: 1 }];
  if (h.kind === 'edge') {
    const w = config.sport.field.widthYds, right = c.pos.x > w / 2, room = right ? w - c.pos.x : c.pos.x;
    return [{ type: 'steer', ...(room > h.insideYds ? { x: right ? 0.95 : -0.95, y: 0.31 } : { x: 0, y: 1 }) }];
  }
  const steer: PlayerInput = { type: 'steer', ...thumb(s) };
  if (h.kind === 'thumb') return [steer];
  const threat = threatOf(s, config);
  const window = config.moves.moves[h.move].window;
  const now = !h.timed || !window || (threat !== null && threat.contactMs >= window.fromMs && threat.contactMs <= window.toMs);
  if (!now) return [steer];
  const man = threat && s.disks.find((d) => d.id === threat.defenderId);
  // Away from his man, as a thumb would flick it.
  return [steer, { type: 'move', move: h.move, dir: man && man.pos.x > c.pos.x ? -1 : 1 }];
}

/** The reader's look: the first open man in the play's reads, or the one worth most (depth, then room); null = nobody. */
export function lookFor(s: PlayState, config: ResolvedConfig, take: 'reads' | 'deepest', openYds: number, slots: Record<string, ReceiverSlot>): string | null {
  const def = s.playId ? playDefOf(config, s.playId) : undefined;
  const reads = take === 'reads' && def?.type === 'pass' ? def.reads : undefined;
  if (reads?.length) {
    const open = new Set(computeWindows(s, config, openYds).filter((w) => w.open).map((w) => w.receiverId));
    return reads.map((r) => Object.keys(slots).find((k) => slots[k] === r)).find((id) => id !== undefined && open.has(id)) ?? null;
  }
  let best: string | null = null, bestV = -Infinity;
  for (const w of computeWindows(s, config, openYds)) {
    if (!w.open) continue;
    const v = (w.throwNow.target.y - s.losY) + Math.min(4, w.throwNow.marginYds) * 2;
    if (v > bestV) (bestV = v), (best = w.receiverId);
  }
  return best;
}

/** One snap's offense script. Keeps the look it took last (a person throws a beat after he sees it). */
export function offenseScript(p: Person): (s: PlayState, config: ResolvedConfig) => PlayerInput[] {
  let seen: string | null = null, nextLook = 0, done = false, called = false, pumped = false;
  // Who is X, Z, Y, H: read off where they line up. `slotsOf` goes by where men stand now, so mid-play it can name another man.
  let slots: Record<string, ReceiverSlot> | null = null;
  const read = (s: PlayState, config: ResolvedConfig, h: Omit<Extract<PassHabit, { kind: 'reader' }>, 'kind'>): PlayerInput[] => {
    if (s.timeMs < h.fromMs || s.timeMs < nextLook) return [];
    if (seen) {
      done = true;
      return [{ type: 'throw', receiverId: seen, style: 'touch' }];
    }
    if (s.timeMs >= h.tuckMs) {
      done = true;
      return [{ type: 'scramble' }];
    }
    seen = lookFor(s, config, h.take, h.openYds, slots!);
    nextLook = s.timeMs + h.lookMs;
    return [];
  };
  return (s, config) => {
    slots ??= slotsOf(s);
    if (s.yac) return carryInputs(s, config, p.carry);
    if (s.ball.status === 'inFlight' && p.catchCall && !called) {
      called = true;
      return [{ type: 'catchCall', call: p.catchCall } as unknown as PlayerInput];
    }
    if (done || s.phase !== 'live' || s.call.type !== 'pass' || s.ball.status !== 'held') return [];
    const h = p.pass;
    if (h.kind === 'reader') return read(s, config, h);
    if (h.kind === 'drift') {
      if (s.timeMs < h.driftMs) return [{ type: 'qbMove', x: h.x, y: h.y }];
      const out = read(s, config, { take: 'deepest', fromMs: h.driftMs, lookMs: 200, tuckMs: h.driftMs + 2500, openYds: 1 });
      return out.length ? out : [{ type: 'qbMove', x: 0, y: 0 }];
    }
    const at = slots, id = h.kind === 'rote' ? Object.keys(at).find((k) => at[k] === h.slot) : undefined;
    // Where the ball would come down if he threw it to his man now.
    const spot = (): { x: number; y: number } | undefined => computeWindows(s, config, 0).find((w) => w.receiverId === id)?.throwNow.target;
    if (s.timeMs < h.atMs) {
      if (h.kind !== 'rote') return [];
      const to = h.pumpMs !== undefined && !pumped && s.timeMs >= h.pumpMs ? spot() : undefined;
      if (to) pumped = true;
      const d = h.drift;
      return [...(d ? [{ type: 'qbMove' as const, x: s.timeMs < d.ms ? d.x : 0, y: s.timeMs < d.ms ? d.y : 0 }] : []), ...(to ? [{ type: 'pumpFake' as const, x: to.x, y: to.y }] : [])];
    }
    done = true;
    if (h.kind === 'keep') return [{ type: 'scramble' }];
    const to = h.off && spot();
    if (to) return [{ type: 'throwAt', x: to.x + h.off!.x, y: to.y + h.off!.y, style: h.bullet ? 'bullet' : 'touch' }];
    return id ? [{ type: 'throw', receiverId: id, style: h.bullet ? 'bullet' : 'touch' }] : [{ type: 'throwAway' }];
  };
}

/** The man a habit starts with: a rusher takes the widest lineman (the lower id of two), the rest the game's default. */
export function defenderFor(h: DefendHabit, s: PlayState, config: ResolvedConfig): string | null {
  if (h === 'chase' || h === 'human' || h === 'stick' || h === 'switcher') return defaultDefender(s, config);
  const wide = s.disks.filter((d) => d.side === 'defense' && d.role === 'DL').sort((a, b) => Math.abs(b.pos.x - s.spotX) - Math.abs(a.pos.x - s.spotX) || (a.id < b.id ? -1 : 1));
  return wide[0]?.id ?? defaultDefender(s, config);
}

/** One snap's defense script. */
export function defenseScript(h: DefendHabit): (s: PlayState, config: ResolvedConfig) => PlayerInput[] {
  let switched = false, litMs: number | null = null, lit: string | null = null;
  return (s, config) => {
    if (s.phase !== 'live') return [];
    const out: PlayerInput[] = [];
    const loose = s.ball.status === 'inFlight' || !!s.yac;
    if (h === 'switcher') {
      if (!loose) return [];
      if (!switched) {
        switched = true;
        out.push({ type: 'controlDefender', defenderId: nearestDefenderToBall(s) });
        return out;
      }
    }
    const me = s.human && s.disks.find((d) => d.id === s.human!.id);
    if (!me) return out;
    const b = s.ball;
    const at = b.status === 'inFlight' ? b.to : (carrierOf(s) ?? passerOf(s))?.pos;
    if (at) out.push({ type: 'defSteer', ...unitTo(me.pos, at) });
    if (h === 'stick') return out;
    if (h === 'human') {
      // A button that changes what it does is a new thing to see.
      const now = defenderAction(s, config);
      if (now !== lit) (lit = now), (litMs = now ? s.timeMs : null);
      if (litMs === null || s.timeMs - litMs < REACT_MS) return out;
    }
    if (h !== 'chase' && h !== 'human' && h !== 'switcher' && h !== 'button' && defenderAction(s, config) === 'rushMove') {
      const dir = me.pos.x >= s.spotX ? 1 : -1;
      return [...out, { type: 'defMove', move: h, ...(h === 'bull' ? {} : { dir }) } as unknown as PlayerInput];
    }
    if (defenderAction(s, config)) out.push({ type: 'defAction' });
    return out;
  };
}
