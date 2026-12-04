/**
 * Contact on the field: the engine's collisions (src/game/motion_pick.ts `contactsOf` decides which, between whom, from
 * where) played as 3d_engine's paired clips. A pair takes the bodies it holds off the sim while it plays (placed by the
 * kit's `placeAt`), then hold their clip's last frame; one the sim still plays gets up (from `restAt`, the root under his
 * hips) and is eased back to where the sim has him. Two blockers locked up stay at their sim spots, squared up to the pair's spacing.
 * Presentation only: the sim never reads any of it.
 */
import type { RenderView } from '../../../engine/src';
import {
  blockHolds,
  clearOf,
  contactsOf,
  contactStage,
  DEFAULT_CONTACT_PICK,
  DEFAULT_CONTACT_TIMING,
  lockPlace,
  releaseSeconds,
  type Contact,
  type ContactMemory,
  type ContactPickConfig,
  type ContactTimingConfig,
} from '../../game/motion_pick';
import type { ContactPair, PlayerKit, Root2 } from './players';

/** What a contact does to one player this frame: where his root goes and what he plays (null: his own pick). */
export interface Held {
  root: Root2;
  force: { action: string; rate?: number } | null;
}

interface Member {
  who: 'a' | 'b';
  id: string;
  rest: ReturnType<ContactPair['rest']> | null;
  /** Fixed once he starts back to the sim. */
  releaseS: number | null;
  /** Where the pair left him (the walk back starts here). */
  last: Root2 | null;
}

interface Run {
  c: Contact;
  pair: ContactPair;
  t: number;
  start: { a: Root2; b: Root2 };
  members: Member[];
  /** A lock's end (its t), easing back out. */
  ending: number | null;
}

const ease = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};
const lerpAngle = (a: number, b: number, t: number) => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};
const mix = (a: Root2, b: Root2, t: number): Root2 => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: lerpAngle(a.heading, b.heading, t) });

export class Contacts {
  private runs: Run[] = [];
  private memory: ContactMemory = {};
  private tick = -1;
  /** Each player's body size (the world sets it from his figure): a pair's offsets scale with the two bodies. */
  scaleOf: (id: string) => number = () => 1;

  constructor(
    private readonly kit: PlayerKit,
    private readonly pick: ContactPickConfig = DEFAULT_CONTACT_PICK,
    private readonly timing: ContactTimingConfig = DEFAULT_CONTACT_TIMING,
  ) {}

  /** A new play: nobody is in contact. */
  reset(): void {
    this.runs = [];
    this.memory = {};
    this.tick = -1;
  }

  /** The pairs playing now (kind, who, seconds in): for the move harness and debugging. */
  playing(): { kind: Contact['kind']; aId: string; bId: string; t: number; held: string[] }[] {
    return this.runs.map((r) => ({ kind: r.c.kind, aId: r.c.aId, bId: r.c.bId, t: r.t, held: r.members.map((m) => m.id) }));
  }

  /** The ball carrier a whistle-ending pair holds (the ball goes down in his hand), if any. */
  downedCarrier(): string | null {
    const r = this.runs.find((x) => x.c.holds === 'both');
    return r ? r.c.bId : null;
  }

  /**
   * One frame: start this tick's contacts (from the bodies as shown, `shown`), advance the rest, and say where each held
   * body goes. `sim`: where the sim has each body this frame.
   */
  update(view: RenderView, dtS: number, shown: Map<string, Root2>, sim: Map<string, Root2>): Map<string, Held> {
    if (!this.kit.contact) return new Map();
    if (view.tick !== this.tick && view.phase !== 'presnap') {
      this.tick = view.tick;
      const r = contactsOf(view, this.memory, this.pick);
      this.memory = r.memory;
      for (const c of r.contacts) this.begin(c, shown);
    }
    const out = new Map<string, Held>();
    const by = new Map(view.players.map((p) => [p.id, p]));
    this.runs = this.runs.filter((run) => {
      run.t += dtS;
      if (run.pair.loop) return this.lock(run, by, sim, out);
      const placed = run.pair.place(run.t, run.start);
      run.members = run.members.filter((m) => {
        const s = sim.get(m.id);
        if (!s) return false;
        const lying = !!m.rest?.action;
        const releaseS = m.releaseS ?? releaseSeconds(Math.hypot((m.rest ?? placed[m.who]).x - s.x, (m.rest ?? placed[m.who]).z - s.z), this.timing);
        const st = contactStage(run.t, { duration: run.pair.duration, lying, live: run.c.holds !== 'both', getUpS: m.rest?.getUpS ?? 0, releaseS }, this.timing);
        switch (st.stage) {
          case 'pair': {
            const late = m.who === 'b' && run.t < run.pair.delayB;
            out.set(m.id, { root: placed[m.who], force: late ? null : { action: run.pair.action[m.who] } });
            m.last = placed[m.who];
            return true;
          }
          case 'down':
            // Lying as his clip left him (its last frame); the get-up starts from the root under his hips.
            out.set(m.id, { root: placed[m.who], force: { action: run.pair.action[m.who] } });
            m.last = m.rest;
            return true;
          case 'getup':
            out.set(m.id, { root: m.rest!, force: { action: m.rest!.getUp ?? 'idle', rate: this.timing.getUpRate } });
            return true;
          case 'release':
            m.releaseS = releaseS;
            out.set(m.id, { root: mix(m.last ?? placed[m.who], s, ease(st.k)), force: null });
            return true;
          default:
            return false;
        }
      });
      return run.members.length > 0;
    });
    // Nobody stands inside a pile after the whistle: everyone else is eased out of the downed bodies.
    const circles: { x: number; z: number }[] = [];
    let w = 0;
    for (const run of this.runs) {
      if (run.c.holds !== 'both') continue;
      w = Math.max(w, Math.min(1, run.t / this.timing.clearEaseS));
      for (const m of run.members) {
        const h = out.get(m.id);
        if (h) circles.push(h.root);
        if (m.rest?.action) circles.push(m.rest);
      }
    }
    if (circles.length > 0 && w > 0)
      for (const [id, s] of sim) {
        if (out.has(id)) continue;
        const c = clearOf(s, circles, this.timing.clearM, w * w * (3 - 2 * w));
        if (c.x !== s.x || c.z !== s.z) out.set(id, { root: { x: c.x, z: c.z, heading: s.heading }, force: null });
      }
    return out;
  }

  private begin(c: Contact, shown: Map<string, Root2>): void {
    const a = shown.get(c.aId), b = shown.get(c.bId);
    if (!a || !b || !this.kit.contact) return;
    // A player is in one contact at a time: a block gives way to anything; anything else ends what he was in.
    const busy = this.runs.filter((r) => r.c.aId === c.aId || r.c.bId === c.aId || r.c.aId === c.bId || r.c.bId === c.bId);
    if (c.kind === 'block' && busy.length > 0) return;
    for (const r of busy) r.members = r.members.filter((m) => m.id !== c.aId && m.id !== c.bId);
    this.runs = this.runs.filter((r) => r.members.length > 0);
    const pair = this.kit.contact(c, a, b, { a: this.scaleOf(c.aId), b: this.scaleOf(c.bId) });
    if (!pair) return;
    const held: ('a' | 'b')[] = c.holds === 'both' ? ['a', 'b'] : c.holds === 'a' ? ['a'] : ['a', 'b'];
    const members: Member[] = held.map((who) => ({ who, id: who === 'a' ? c.aId : c.bId, rest: pair.loop ? null : pair.rest(who), releaseS: null, last: null }));
    this.runs.push({ c, pair, t: 0, start: { a, b }, members, ending: null });
  }

  /** Two blockers locked up: squared up about their sim spots while both are engaged, eased in and back out. */
  private lock(run: Run, by: Map<string, RenderView['players'][number]>, sim: Map<string, Root2>, out: Map<string, Held>): boolean {
    const A = by.get(run.c.aId), B = by.get(run.c.bId), sa = sim.get(run.c.aId), sb = sim.get(run.c.bId);
    if (!sa || !sb || run.members.length < 2) return false;
    if (run.ending === null && !blockHolds(A, B)) run.ending = run.t;
    const T = this.timing;
    const w = run.ending === null ? ease(run.t / T.lockEaseS) : 1 - ease((run.t - run.ending) / T.lockEaseS);
    if (w <= 0) return false;
    const lp = lockPlace(sa, sb, run.pair.align);
    const slow = Math.max(speedOf(A), speedOf(B)) * this.pick.yardM < T.lockMaxMps;
    for (const [id, s, to, who] of [[run.c.aId, sa, lp.a, 'a'], [run.c.bId, sb, lp.b, 'b']] as const)
      out.set(id, { root: mix(s, to, w), force: slow && w > 0.5 ? { action: run.pair.action[who] } : null });
    return true;
  }
}

const speedOf = (p: { vel: { x: number; y: number } } | undefined) => (p ? Math.hypot(p.vel.x, p.vel.y) : 0);
