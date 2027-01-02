/** Who runs the practice between snaps: the worker, or the page itself between reps where a worker can't start. */
import { Practice, type Kept, type LearnedSession } from '../../game/learned/session';
import type { Trace } from '../../game/learned/rep';
import type { Side } from '../../game/learned/brain';
import { makeLearnedWorker, type LearnedWorker } from './learned_worker_url';

/** A frame's share for practice when the page does it, ms. */
const IDLE_MS = 9;

export class PracticeRunner {
  private worker: LearnedWorker | null = null;
  private page: Practice | null = null;
  private resets = 0;
  constructor(private session: LearnedSession, private kept: Kept | null, private seed: number, make: (() => LearnedWorker) | null = makeLearnedWorker) {
    if (!make) return;
    try {
      this.worker = make();
      this.worker.onmessage = (e) => { if (e.data.resets !== this.resets) return; session.nets = e.data.nets; session.practiced = e.data.practiced; session.changes = e.data.kept; };
      // A host that refuses it: the page takes over, from what it knows now.
      this.worker.onerror = () => { this.worker = null; this.kept = session.save(); };
      this.worker.postMessage({ type: 'start', trained: session.trained, kept, seed });
    } catch { this.worker = null; }
  }
  private local(): Practice { return (this.page ??= new Practice(this.session.config, this.session.trained, this.kept, this.seed)); }
  saw(traces: Record<Side, Trace>): void {
    const S = this.session, learn = { ...S.settings.learn };
    if (this.worker) this.worker.postMessage({ type: 'rep', traces, yours: S.yours, learn });
    else this.local().saw(traces, S.yours, learn);
  }
  /** A frame with nothing moving: the page's own share of practice (none with a worker). */
  idle(): void {
    if (this.worker || !this.page?.busy) return;
    const t0 = performance.now();
    this.page.run(() => performance.now() - t0 > IDLE_MS);
    this.session.nets = this.page.now();
    this.session.practiced = this.page.practiced;
    this.session.changes = this.page.adopted.back + this.page.adopted.tackler;
  }
  reset(): void {
    this.resets++;
    this.kept = null;
    if (this.worker) this.worker.postMessage({ type: 'reset' });
    this.page = null;
    const fresh = new Practice(this.session.config, this.session.trained, null, this.seed);
    this.session.nets = fresh.now();
    this.session.practiced = 0;
    this.session.changes = 0;
  }
  stop(): void { this.worker?.terminate(); this.worker = null; }
}
