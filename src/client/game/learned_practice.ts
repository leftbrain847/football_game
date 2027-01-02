/** Who runs the coach: the worker, or the page itself between reps where a worker can't start. */
import { Coach, COACH, type Kept, type LearnedSession, type Lesson } from '../../game/learned/session';
import type { Side } from '../../game/learned/drill';
import type { PackedNet } from '../../game/learned/net';
import type { Trace } from '../../game/learned/rep';
import type { FromCoach, ToCoach } from './learned.worker';
import { makeLearnedWorker, type LearnedWorker } from './learned_worker_url';

/** A frame's share for practice when the page does it, ms. */
const IDLE_MS = 9;

export class PracticeRunner {
  kept: Kept | null;
  lessons: Partial<Record<Side, Lesson>> = {};
  private worker: LearnedWorker | null = null;
  private page: Coach | null = null;
  private run = 0;
  /** Called when the minds, the count or the lessons changed. */
  onChange: () => void = () => {};
  constructor(private session: LearnedSession, public seed: number, kept: Kept | null, private make: (() => LearnedWorker) | null = makeLearnedWorker) {
    this.kept = kept;
    this.start();
  }
  private start(): void {
    this.run++;
    if (!this.worker && this.make) {
      try {
        const w = (this.worker = this.make());
        w.onmessage = (e) => this.took(e.data);
        // A host that refuses it: the page takes over, from what it knows now.
        w.onerror = () => { this.worker = null; this.make = null; this.start(); };
      } catch { this.worker = null; this.make = null; }
    }
    if (this.worker) this.worker.postMessage({ type: 'start', seed: this.seed, kept: this.kept, run: this.run, drill: this.session.drill.id, lab: this.session.drill.strength });
    else { this.page = new Coach(this.seed, this.kept, COACH, this.session.drill); this.fromPage(); }
    this.set();
  }
  private took(m: FromCoach): void {
    if (m.run !== this.run) return;
    const S = this.session;
    S.nets = m.nets; S.reps = m.reps; S.left = m.left; S.curve = m.curve; S.stages = m.stages; S.had = m.had; S.level = m.level;
    this.kept = m.kept;
    if (m.lessons) this.lessons = m.lessons;
    this.onChange();
  }
  private fromPage(lessons?: Partial<Record<Side, Lesson>>): void {
    const c = this.page!;
    this.took({ run: this.run, nets: { back: { ...c.nets.back, w: c.nets.back.w.slice() }, tackler: { ...c.nets.tackler, w: c.nets.tackler.w.slice() } }, reps: c.reps, left: c.left, curve: c.curve, stages: c.stages, had: { back: c.had('back'), tackler: c.had('tackler') }, level: { ...c.level }, kept: c.save(), ...(lessons ? { lessons } : {}) });
  }
  private say(m: ToCoach): void {
    if (this.worker) return this.worker.postMessage(m);
    const c = this.page!;
    if (m.type === 'set') { c.ask(m.asks); c.learn = m.learn; c.goal = m.goal; }
    else if (m.type === 'load') { c.load(m.side, m.level); this.fromPage(); }
    else if (m.type === 'rep') this.fromPage(c.saw(m.traces));
    else if (m.type === 'practice') { c.left = m.reps; this.fromPage(); }
  }
  /** The settings changed: assignments, who learns, the goal. */
  set(): void { const S = this.session.settings; this.say({ type: 'set', asks: { ...S.asks }, learn: { ...S.learn }, goal: this.session.goal }); }
  /** A rep was played. Looking at an earlier stage teaches nobody. */
  saw(traces: Record<Side, Trace>): void { this.lessons = {}; if (this.session.settings.stage === null) this.say({ type: 'rep', traces }); }
  /** A man is set to a trained mind, or back to his own. */
  load(side: Side, level: { reps: number; mind: PackedNet } | null): void { this.lessons = {}; this.say({ type: 'load', side, level }); }
  /** Practice this many reps (0: stop). */
  practice(reps: number): void { this.session.left = reps; this.say({ type: 'practice', reps }); }
  /** A frame with nothing moving: the page's own share of practice (none with a worker). */
  idle(): void {
    if (this.worker || !this.page?.left) return;
    const t0 = performance.now();
    this.page.run(() => performance.now() - t0 > IDLE_MS);
    this.fromPage();
  }
  /** Both minds emptied, from this seed. */
  reset(seed: number): void { this.seed = seed; this.kept = null; this.lessons = {}; this.start(); }
  stop(): void { this.worker?.terminate(); this.worker = null; }
}
