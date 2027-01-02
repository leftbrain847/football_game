/**
 * The same dials over many snaps, with no screen: one snap says little, a hundred say what a setting is worth. Every
 * trial plays the same seeds, so two settings meet the same luck. Nobody learns in it, and what a man picked up here by
 * watching ("keeps learning") is left out: it is the trained minds as they ship.
 */
import { step, type PlaySetup, type PlayState } from '../../../../engine/src';
import { dialsOf, groupOf, type Dials, type GroupId, type ManDials } from './dials';
import { DialMinds, type Library } from './minds';
import { FullSession, type FullSettings } from './session';

export const TRIAL = { snaps: 100, seed: 0x7a11 };
/** How many of how many so far, and the offense's averages. `good`: snaps that gained EPA. */
export interface Tried { n: number; yards: number; epa: number; good: number }

export class Trial {
  private f: FullSession;
  private s: PlayState | null = null;
  private sum = { yards: 0, epa: 0, good: 0 };
  n = 0;
  constructor(settings: FullSettings, library: Library, extra: (s: PlaySetup, fresh: PlayState) => PlaySetup) {
    const dials: Dials = Object.fromEntries(Object.entries(settings.dials).map(([k, d]) => [k, { ...d, keeps: false }]));
    this.f = new FullSession({ ...settings, dials }, TRIAL.seed, new DialMinds(library), extra);
  }
  get done(): boolean { return this.n >= TRIAL.snaps; }
  get tried(): Tried { const k = Math.max(1, this.n); return { n: this.n, yards: this.sum.yards / k, epa: this.sum.epa / k, good: this.sum.good / k }; }
  /** Play on until `until()` says stop; it picks up in the middle of a snap. */
  run(until: () => boolean): void {
    while (!this.done) {
      if (!this.s) { this.f.reroll(); const s = this.f.fresh; this.s = step(s, [...this.f.inputs(s), { type: 'snap' }], this.f.config); }
      while (this.s.phase !== 'resolved') { if (until()) return; this.s = step(this.s, this.f.inputs(this.s), this.f.config); }
      const r = this.f.end(this.s);
      this.s = null;
      this.n++;
      this.sum.yards += r.yards; this.sum.epa += r.epa; this.sum.good += r.epa > 0 ? 1 : 0;
    }
  }
}

/** What a side's men share on both dials, or null when they differ. */
export function sideDials(d: Dials, side: Extract<GroupId, 'offense' | 'defense'>, on: readonly string[]): ManDials | null {
  const men = groupOf(side).filter((p) => on.includes(p)).map((p) => dialsOf(d, p)), a = men[0];
  return a && men.every((m) => m.learning === a.learning && (a.learning === 'ai' || m.strength === a.strength)) ? a : null;
}
