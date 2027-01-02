/**
 * The same dials over many snaps, with no screen. A try: one snap says little, a hundred say what a setting is worth.
 * Every try plays the same seeds, so two settings meet the same luck, and nobody learns in it; a man who keeps learning
 * plays with what he has learned here so far. Practice: new snaps every time, and whoever keeps learning learns from
 * each, as from one you watch.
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
  private owed = false;
  /** `men`: the screen's, whose own minds these are. `practice`: the seed it starts from (null: a try). */
  constructor(settings: FullSettings, library: Library, extra: (s: PlaySetup, fresh: PlayState) => PlaySetup, men: DialMinds | null = null, readonly practice: number | null = null) {
    this.f = new FullSession({ ...settings, dials: { ...settings.dials } }, practice ?? TRIAL.seed, new DialMinds(library, men, practice === null), extra);
  }
  get done(): boolean { return this.n >= TRIAL.snaps && !this.owed; }
  get tried(): Tried { const k = Math.max(1, this.n); return { n: this.n, yards: this.sum.yards / k, epa: this.sum.epa / k, good: this.sum.good / k }; }
  /** Play on until `until()` says stop; it picks up in the middle of a snap. */
  run(until: () => boolean): void {
    while (!this.done) {
      // What the last snap taught comes before the next one.
      if (this.owed && (this.owed = this.f.minds.study(until))) return;
      if (this.done) return;
      if (!this.s) { this.f.reroll(); const s = this.f.fresh; this.s = step(s, [...this.f.inputs(s), { type: 'snap' }], this.f.config); }
      while (this.s.phase !== 'resolved') { if (until()) return; this.s = step(this.s, this.f.inputs(this.s), this.f.config); }
      const r = this.f.end(this.s);
      this.s = null;
      this.owed = this.practice !== null;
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
