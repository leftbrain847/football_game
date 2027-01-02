/** The learned drill's coach, off the page's thread (src/game/learned/session.ts `Coach`): reps and practice go in, better minds come out. */
import { Coach, COACH, type Kept, type Lesson, type Nets, type Stage } from '../../game/learned/session';
import type { Assignments, Side } from '../../game/learned/drill';
import { drillOf } from '../../game/learned/drills';
import type { PackedNet } from '../../game/learned/net';
import type { Trace } from '../../game/learned/rep';
import type { Situation } from '../../game/learned/situation';

export type ToCoach =
  | { type: 'start'; seed: number; kept: Kept | null; run: number; drill: string; lab: boolean }
  | { type: 'set'; asks: Assignments; learn: Record<Side, boolean>; goal: Situation | null }
  | { type: 'rep'; traces: Record<Side, Trace> }
  /** A man becomes a trained mind (null: his own again). */
  | { type: 'load'; side: Side; level: { reps: number; mind: PackedNet } | null }
  | { type: 'practice'; reps: number };
export interface FromCoach { run: number; nets: Nets; reps: number; left: number; curve: number[]; stages: Stage[]; had: Record<Side, number>; level: Partial<Record<Side, number>>; lessons?: Partial<Record<Side, Lesson>>; kept: Kept }

const SLICE_MS = 100;
let coach: Coach | null = null, run = 0, timer: ReturnType<typeof setTimeout> | null = null;
function post(lessons?: Partial<Record<Side, Lesson>>): void {
  if (!coach) return;
  const m: FromCoach = { run, nets: coach.nets, reps: coach.reps, left: coach.left, curve: coach.curve, stages: coach.stages, had: { back: coach.had('back'), tackler: coach.had('tackler') }, level: coach.level, kept: coach.save(), ...(lessons ? { lessons } : {}) };
  (self as unknown as { postMessage(x: FromCoach): void }).postMessage(m);
}
function go(): void {
  timer = null;
  if (!coach?.left) return;
  const t0 = performance.now();
  coach.run(() => performance.now() - t0 > SLICE_MS);
  post();
  if (coach.left) timer = setTimeout(go, 0);
}
self.onmessage = (e: MessageEvent<ToCoach>): void => {
  const m = e.data;
  if (m.type === 'start') { coach = new Coach(m.seed, m.kept, COACH, drillOf(m.drill, m.lab)); run = m.run; post(); return; }
  if (!coach) return;
  if (m.type === 'set') { coach.ask(m.asks); coach.learn = m.learn; coach.goal = m.goal; }
  else if (m.type === 'load') { coach.load(m.side, m.level); post(); }
  else if (m.type === 'rep') post(coach.saw(m.traces));
  else { coach.left = m.reps; if (m.reps) timer ??= setTimeout(go, 0); else post(); }
};
