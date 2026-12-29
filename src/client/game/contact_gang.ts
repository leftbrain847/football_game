/**
 * Lane AN, the placing: the extra men of a gang tackle (3d_engine's join and pile clips, on the first pair's clock) and
 * the holder a wrapped carrier drags (the looping 'drag' pair, set about the carrier's sim spot). `Contacts` calls these
 * only with `ContactPickConfig.next.enabled`. Presentation only.
 */
import type { RenderView } from '../../../engine/src';
import type { ContactNextConfig } from '../../game/contact_next_config';
import type { ContactExtra, ContactPair, Root2 } from './players';
import type { Held } from './contact';

export interface Extra {
  id: string;
  part: ContactExtra;
  from: Root2;
  /** Where he is drawn now. */
  at: Root2;
}

const turn = (a: number, b: number, t: number) => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};
/** `from` toward `to` by at most `step` metres. */
export const toward = (from: { x: number; z: number }, to: { x: number; z: number }, step: number): { x: number; z: number } => {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  return d <= step || d === 0 ? { x: to.x, z: to.z } : { x: from.x + (dx / d) * step, z: from.z + (dz / d) * step };
};

/** As much of the step `from` → `to` as keeps it and `run` (the ground moving under it) together within `max` metres. */
export const joined = (from: { x: number; z: number }, to: { x: number; z: number }, run: { x: number; z: number }, max: number): { x: number; z: number } => {
  const dx = to.x - from.x, dz = to.z - from.z, a = dx * dx + dz * dz;
  if (a === 0 || Math.hypot(run.x + dx, run.z + dz) <= max) return to;
  // |run + k·d| = max: the larger root, in [0, 1] because |run| <= max.
  const b = run.x * dx + run.z * dz, c = run.x * run.x + run.z * run.z - max * max;
  const k = Math.min(1, Math.max(0, (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a));
  return { x: from.x + dx * k, z: from.z + dz * k };
};

/**
 * The extra men one frame on: placed by their clip (`shift`: the pile's goal-line move), never faster than `maxMps`;
 * before their clip starts they run in, past its end they hold its last frame.
 */
export function placeExtras(extras: readonly Extra[], t: number, shift: { x: number; z: number }, dtS: number, maxMps: number, out: Map<string, Held>): void {
  for (const e of extras) {
    const p = e.part.place(Math.min(t, e.part.duration), e.from);
    const q = toward(e.at, { x: p.x + shift.x, z: p.z + shift.z }, maxMps * dtS);
    e.at = { x: q.x, z: q.z, heading: p.heading };
    out.set(e.id, { root: e.at, force: t < e.part.delay ? { action: 'run' } : { action: e.part.action, ...(e.part.from ? { from: e.part.from } : {}) } });
  }
}

interface Drag {
  holderId: string;
  carrierId: string;
  pair: ContactPair;
  t: number;
  from: Root2;
  /** The holder as drawn, from the carrier's root (world m). */
  off: { x: number; z: number };
  /** And from his own sim spot: where he walks back from if let go. */
  rel: { x: number; z: number };
}

export class Drags {
  private drags: Drag[] = [];
  /** Men let go, easing back to where the sim has them: their offset from it. */
  private back = new Map<string, { x: number; z: number }>();
  /** Where each dragging carrier was a frame ago (his pace). */
  private at = new Map<string, { x: number; z: number }>();

  reset(): void {
    this.drags = [];
    this.back.clear();
    this.at.clear();
  }

  holds(id: string): boolean {
    return this.drags.some((d) => d.holderId === id || d.carrierId === id);
  }

  dragging(): { holderId: string; carrierId: string; t: number }[] {
    return this.drags.map(({ holderId, carrierId, t }) => ({ holderId, carrierId, t }));
  }

  /** One drag per carrier: the first holder keeps him. */
  start(holderId: string, carrierId: string, pair: ContactPair, holder: Root2, carrier: Root2, holderSim: { x: number; z: number }): void {
    if (!pair.loop || this.drags.some((d) => d.carrierId === carrierId)) return;
    this.back.delete(holderId);
    this.drags.push({ holderId, carrierId, pair, t: 0, from: holder, off: { x: holder.x - carrier.x, z: holder.z - carrier.z }, rel: { x: holder.x - holderSim.x, z: holder.z - holderSim.z } });
  }

  /**
   * A contact takes these men: a drag whose holder is one of them ends where he is drawn (the contact starts there);
   * `ending` (the whistle's tackle) also ends a drag on a carrier among them, its holder walking back if not taken.
   * Another man missing or bouncing off the carrier leaves the drag on.
   */
  take(ids: readonly string[], ending: boolean): void {
    for (const id of ids) this.back.delete(id);
    this.drags = this.drags.filter((d) => {
      if (ids.includes(d.holderId)) { this.at.delete(d.carrierId); return false; }
      if (!ending || !ids.includes(d.carrierId)) return true;
      this.back.set(d.holderId, d.rel);
        this.at.delete(d.carrierId);
      return false;
    });
  }

  frame(view: RenderView, sim: Map<string, Root2>, dtS: number, N: ContactNextConfig, yardM: number, out: Map<string, Held>): void {
    const step = N.maxMps * dtS;
    this.drags = this.drags.filter((d) => {
      const c = sim.get(d.carrierId), h = sim.get(d.holderId);
      if (!c || !h) return false;
      const up = view.phase === 'live' && view.ball.status === 'held' && view.ball.carrierId === d.carrierId;
      if (!up || Math.hypot(h.x - c.x, h.z - c.z) > N.dragLeashYds * yardM) {
        this.back.set(d.holderId, d.rel);
        this.at.delete(d.carrierId);
        return false;
      }
      d.t += dtS;
      const A = d.pair.align, cos = Math.cos(c.heading), sin = Math.sin(c.heading);
      // He takes his place on the carrier at his own pace: what the two add up to this frame is never more than the faster
      // of them, so a man latching on to a runner at full speed slides on to him and is not drawn jumping there.
      const was = this.at.get(d.carrierId) ?? c, run = { x: c.x - was.x, z: c.z - was.z };
      const to = toward(d.off, { x: cos * A.x + sin * A.z, z: -sin * A.x + cos * A.z }, step);
      d.off = joined(d.off, to, run, Math.max(step, Math.hypot(run.x, run.z)));
      const k = Math.min(1, d.t / Math.max(1e-6, N.dragTurnS));
      d.rel = { x: c.x + d.off.x - h.x, z: c.z + d.off.z - h.z };
      // Both clips at the carrier's pace, so his feet hold the turf and the man on him keeps step.
      const mps = this.at.has(d.carrierId) && dtS > 0 ? Math.hypot(run.x, run.z) / dtS : d.pair.loopMps ?? 0;
      this.at.set(d.carrierId, { x: c.x, z: c.z });
      const rate = d.pair.loopMps ? Math.min(N.dragRate[1], Math.max(N.dragRate[0], mps / d.pair.loopMps)) : 1;
      out.set(d.holderId, { root: { x: c.x + d.off.x, z: c.z + d.off.z, heading: turn(d.from.heading, c.heading + A.yaw, k) }, force: { action: d.pair.action.a, rate } });
      // The carrier stays exactly on the sim.
      out.set(d.carrierId, { root: c, force: { action: d.pair.action.b, rate } });
      return true;
    });
    for (const [id, off] of this.back) {
      const s = sim.get(id);
      const next = toward(off, { x: 0, z: 0 }, step);
      if (!s || out.has(id) || (next.x === 0 && next.z === 0)) {
        this.back.delete(id);
        continue;
      }
      this.back.set(id, next);
      out.set(id, { root: { x: s.x + next.x, z: s.z + next.z, heading: s.heading }, force: null });
    }
  }
}
