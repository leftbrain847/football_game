/**
 * How a man learns (docs/decisions/learned_matchups.md): every look of every rep is kept (what he saw, what he did, the
 * yards until the next look); he goes over them again and again, moving what he thinks each option is worth toward what it
 * led to. The same learner runs the long training and the practice on your phone. What a look is worth is what his assignment pays (`rep.ts` `payOf`).
 */
import type { Side } from './drill';
import { Adam, backward, copyNet, forward, scratchOf, type Net, type Scratch } from './net';
import type { Trace } from './rep';

export interface LearnConfig {
  /** Looks kept (the oldest drop out). */
  keep: number;
  batch: number;
  rate: number;
  /** A look is taught by what happened over this many looks, then by what he thinks the spot he reached is worth. */
  ahead: number;
  /** He measures against a steadier copy of himself, refreshed every this many steps. */
  refresh: number;
  /** Only what each option is worth moves, not how he reads the field: quick, steady learning from few reps. */
  top: boolean;
}
export const LEARN: LearnConfig = { keep: 200_000, batch: 64, rate: 5e-4, ahead: 4, refresh: 500, top: false };

export class Learner {
  steady: Net;
  steps = 0;
  private seen: Float32Array; private then: Float32Array; private did: Uint8Array; private got: Float32Array; private open: Uint32Array; private over: Uint8Array;
  private n = 0; private at = 0;
  private g: Float32Array; private err: Float32Array; private s: Scratch; private s2: Scratch;
  readonly adam: Adam;
  constructor(public net: Net, readonly side: Side, readonly c: LearnConfig = LEARN) {
    this.steady = copyNet(net);
    const SEEN = net.inputs;
    this.seen = new Float32Array(c.keep * SEEN); this.then = new Float32Array(c.keep * SEEN);
    this.did = new Uint8Array(c.keep); this.got = new Float32Array(c.keep); this.open = new Uint32Array(c.keep); this.over = new Uint8Array(c.keep);
    this.g = new Float32Array(net.w.length); this.err = new Float32Array(net.outputs); this.s = scratchOf(net); this.s2 = scratchOf(net);
    this.adam = new Adam(net.w.length, c.rate);
  }
  get size(): number { return this.n; }
  /** Drop what he has kept (his assignment changed: it was paid by another). */
  forget(): void { this.n = 0; this.at = 0; }

  /** Keep a rep. */
  add(t: Trace): void {
    const K = this.c.ahead, SEEN = this.net.inputs;
    for (let i = 0; i < t.n; i++) {
      const k = this.at, to = Math.min(t.n, i + K);
      let r = 0;
      for (let j = i; j < to; j++) r += t.got[j]!;
      this.seen.set(t.seen.subarray(i * SEEN, (i + 1) * SEEN), k * SEEN);
      this.did[k] = t.did[i]!;
      this.got[k] = r;
      this.over[k] = to >= t.n ? 1 : 0;
      if (to < t.n) { this.then.set(t.seen.subarray(to * SEEN, (to + 1) * SEEN), k * SEEN); this.open[k] = t.open[to]!; }
      this.at = (k + 1) % this.c.keep;
      this.n = Math.min(this.c.keep, this.n + 1);
    }
  }

  /** One pass over a handful of kept looks (only the last `recent`, if given); returns the average miss (squared, before the step). */
  step(draw: () => number, recent = this.n): number {
    if (this.n === 0) return 0;
    const B = this.c.batch, O = this.net.outputs, SEEN = this.net.inputs;
    let miss = 0;
    for (let b = 0; b < B; b++) {
      const back = Math.min(recent - 1, Math.floor(draw() * recent)), k = (this.at - 1 - back + this.c.keep) % this.c.keep;
      let y = this.got[k]!;
      if (!this.over[k]) {
        // The best next option by his own eyes, priced by the steadier copy (so one lucky rep doesn't feed itself).
        const q = forward(this.net, this.then, k * SEEN, this.s2), open = this.open[k]!;
        let best = -1;
        for (let o = 0; o < O; o++) if (open & (1 << o) && (best < 0 || q[o]! > q[best]!)) best = o;
        y += forward(this.steady, this.then, k * SEEN, this.s2)[best]!;
      }
      const o = this.did[k]!, e = forward(this.net, this.seen, k * SEEN, this.s)[o]! - y;
      miss += e * e;
      this.err[o] = e > 1 ? 1 : e < -1 ? -1 : e;
      backward(this.net, this.seen, k * SEEN, this.s, this.err, this.g, this.c.top);
      this.err[o] = 0;
    }
    this.adam.step(this.net.w, this.g, 1 / B);
    if (++this.steps % this.c.refresh === 0) this.steady.w.set(this.net.w);
    return miss / B;
  }
}
