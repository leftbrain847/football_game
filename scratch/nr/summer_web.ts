// Both ways of sharing a summer over `n` workers, in a browser: what a person waits, each worker on its own clock. Called by summer_phone.mjs.
import { afterSeason, handleSim, newSimWorker, practiceAhead, practiceShares, ruledOf, shareSummer, type SimRequest } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { DEFAULT_HONEST as H } from '../../src/league/learning/practice';
import { DEFAULT_MATRIX_CONFIG as M } from '../../src/league/learning/matrix/config';
// What to play on half its snaps: `new+matrix`, `new+practice`, `new+matrix+practice`; `new+off` is the matrix switched off.
const halve = (o: never, keys: string[]): void => { for (const k of keys) (o as Record<string, number>)[k]! /= 2; };
const hash = (s: string): string => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(16); };
const secs = <T>(f: () => T): [number, T] => { const t = performance.now(), r = f(); return [(performance.now() - t) / 1000, r]; };
(globalThis as never as { summer: unknown }).summer = async (json: string, n: number, how: string, system: string): Promise<string> => {
  if (system.includes('matrix')) { halve(M as never, ['maxSnaps', 'looks', 'again']); halve(M.find as never, ['minTries', 'confirm', 'confirmMost', 'answerSnaps']); }
  if (system.includes('practice')) halve(H as never, ['look', 'confirm']);
  const { w, season, cfg } = JSON.parse(json), world = system === 'classic' ? applySandbox(w, { ...sandboxOf(w.franchise), learning: {} }) : system.includes('off') ? applySandbox(w, { ...sandboxOf(w.franchise), learning: { ...sandboxOf(w.franchise).learning, matrix: { enabled: false } } } as never) : w, ruled = ruledOf(world, cfg);
  if (how === 'shares') {
    const parts = practiceShares({ start: world }, n).map((teams) => secs(() => practiceAhead(world, season, ruled, teams, cfg)));
    const [last, next] = secs(() => afterSeason(world, season, ruled, cfg, undefined, undefined, { practice: parts.flatMap((p) => p[1]) }));
    return `wait ${(Math.max(...parts.map((p) => p[0])) + last).toFixed(0)} s, one thread ${(parts.reduce((a, p) => a + p[0], 0) + last).toFixed(0)} s, shares ${parts.map((p) => p[0].toFixed(0)).join(' ')} last ${last.toFixed(0)}, ${hash(JSON.stringify(next))}`;
  }
  const st = Array.from({ length: n }, newSimWorker), free = st.map(() => 0), kinds: Record<string, number> = {};
  for (let i = 0; i < n; i++) st[i] = handleSim(st[i]!, { type: 'summer', key: 1, start: world, season, ruled, cfg }).state;
  let now = 0, id = 0;
  const run = (m: SimRequest, kind: string) => { const i = free.indexOf(Math.min(...free)), [s, r] = secs(() => handleSim(st[i]!, m)); st[i] = r.state; if (r.reply?.type === 'error') throw new Error(r.reply.message); free[i] = Math.max(free[i]!, now) + s; kinds[kind] = (kinds[kind] ?? 0) + s; return { at: free[i]!, r: r.reply }; };
  const next: { at: number; ok: () => void }[] = [], tick = (): void => { if (!next.length) return; next.sort((a, b) => a.at - b.at); const e = next.shift()!; now = Math.max(now, e.at); e.ok(); setTimeout(tick); };
  const practice = await shareSummer({ start: world }, n, (task) => new Promise((ok) => { const { at, r } = run({ type: 'summerTask', id: id++, key: 1, task }, Object.keys(task)[0]!); next.push({ at, ok: () => ok((r as { piece: never }).piece) }); if (next.length === 1) setTimeout(tick); }));
  const end = run({ type: 'offseason', id: id++, start: world, season, ruled, cfg, practice, shared: 1 }, 'end');
  return `wait ${end.at.toFixed(0)} s, ${Object.entries(kinds).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}, ${hash(JSON.stringify((end.r as { world: unknown }).world))}`;
};
