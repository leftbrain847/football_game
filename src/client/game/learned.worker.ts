/** Practice between snaps, off the page's thread (src/game/learned/session.ts `Practice`): a rep comes in, better brains go out. */
import { learnedConfig } from '../../game/learned/mode';
import { Practice, type Kept, type Nets, type Trained } from '../../game/learned/session';
import type { Side } from '../../game/learned/brain';
import type { Trace } from '../../game/learned/rep';

export type ToPractice =
  | { type: 'start'; trained: Trained; kept: Kept | null; seed: number }
  | { type: 'rep'; traces: Record<Side, Trace>; yours: Side | null; learn: Record<Side, boolean> }
  | { type: 'reset' };
export interface FromPractice { nets: Nets; practiced: number; kept: number; /** Resets so far: brains from before the last one are stale. */ resets: number }

const SLICE_MS = 120;
let p: Practice | null = null, resets = 0, timer: ReturnType<typeof setTimeout> | null = null;
const post = (): void => { if (p) (self as unknown as { postMessage(m: FromPractice): void }).postMessage({ nets: p.now(), practiced: p.practiced, kept: p.adopted.back + p.adopted.tackler, resets }); };
function go(): void {
  timer = null;
  if (!p?.busy) return;
  const t0 = performance.now();
  p.run(() => performance.now() - t0 > SLICE_MS);
  post();
  if (p.busy) timer = setTimeout(go, 0);
}
self.onmessage = (e: MessageEvent<ToPractice>): void => {
  const m = e.data;
  if (m.type === 'start') p = new Practice(learnedConfig(), m.trained, m.kept, m.seed);
  else if (m.type === 'reset') { p?.reset(); resets++; post(); }
  else { p?.saw(m.traces, m.yours, m.learn); timer ??= setTimeout(go, 0); }
};
