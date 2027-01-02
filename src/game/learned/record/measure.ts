/** What a throw now would really come to: played out, over and over, from this exact moment (`Measured`). */
import type { PlayState, ResolvedConfig } from '../../../../engine/src';
import type { Situation } from '../situation';
import { RECORD, type RecordConfig } from './config';
import { outcomeOf } from './epa';
import { canThrow, playThrow, targetsAt, type MeasureOptions } from './targets';
import type { Measured } from './types';

/** One throw being played out after another, so a phone can do a few at a time. */
export class Measuring {
  readonly done: Record<string, Measured> = {};
  private epas: Record<string, number[]> = {};
  private caught: Record<string, number> = {};
  private picked: Record<string, number> = {};
  private k = 0;
  constructor(private s: PlayState, private config: ResolvedConfig, private sit: Situation, private ids: readonly string[], private o: MeasureOptions = {}, private c: RecordConfig = RECORD) {}
  get total(): number { return this.ids.length * (this.o.throws ?? this.c.throws); }
  get left(): number { return this.total - this.k; }
  /** One more throw; false when there are none left. Every man gets his first before anyone gets his second. */
  next(): boolean {
    if (this.left <= 0) return false;
    const id = this.ids[this.k % this.ids.length]!, i = Math.floor(this.k / this.ids.length);
    this.k++;
    const end = playThrow(this.s, this.config, id, Math.imul((this.o.seed ?? this.s.rng) + 1 + i, 0x9e3779b1), this.o, this.c);
    if (!end.result) return true;
    const r = outcomeOf(end, this.sit), all = (this.epas[id] ??= []);
    all.push(r.epa);
    if (end.result.kind === 'receiverWins' || r.how === 'fumbled it away') this.caught[id] = (this.caught[id] ?? 0) + 1;
    if (r.how === 'picked off') this.picked[id] = (this.picked[id] ?? 0) + 1;
    const n = all.length, epa = all.reduce((a, b) => a + b, 0) / n;
    this.done[id] = { epa, err: n > 1 ? Math.sqrt(all.reduce((a, b) => a + (b - epa) ** 2, 0) / n / (n - 1)) : 0, n, caught: this.caught[id] ?? 0, picked: this.picked[id] ?? 0 };
    return true;
  }
}

/**
 * Stop the play here, throw to each man in turn and play each one out, several times over. What happens next is not
 * known to anyone on the field, so this is for practice and for the record only: **never hand it to a passer's mind as
 * something he sees.** The same rolls are used for every man, so the men compare fairly. Empty once he can't throw.
 */
export function measureTargets(s: PlayState, config: ResolvedConfig, sit: Situation, o: MeasureOptions = {}, c: RecordConfig = RECORD): Record<string, Measured> {
  const m = new Measuring(s, config, sit, canThrow(s) ? o.ids ?? targetsAt(s, config, sit).map((t) => t.id) : [], o, c);
  while (m.next());
  return m.done;
}
