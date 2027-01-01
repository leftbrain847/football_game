// A summer as `n` workers share it now, each on its own clock (played one after another here): `<file> <n> <new|classic>`.
import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { handleSim, newSimWorker, ruledOf, shareSummer, type SimRequest } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
const { w, season, cfg } = JSON.parse(gunzipSync(readFileSync(process.argv[2]!)).toString()), n = Number(process.argv[3]), world = process.argv[4] === 'classic' ? applySandbox(w, { ...sandboxOf(w.franchise), learning: {} }) : w;
const st = Array.from({ length: n }, newSimWorker), free = st.map(() => 0), kinds: Record<string, number> = {};
const send = (i: number, m: SimRequest) => { const r = handleSim(st[i]!, m); st[i] = r.state; if (r.reply?.type === 'error') throw new Error(r.reply.message); return r.reply; };
for (let i = 0; i < n; i++) send(i, { type: 'summer', key: 1, ...structuredClone({ start: world, season, ruled: ruledOf(world, cfg), cfg }) });
// The host's own time: a task can't start before it was asked for.
let now = 0, id = 0;
const next: { at: number; ok: () => void }[] = [];
const run = (m: SimRequest, kind: string) => { const i = free.indexOf(Math.min(...free)), t = performance.now(), r = send(i, structuredClone(m)), s = (performance.now() - t) / 1000; free[i] = Math.max(free[i]!, now) + s; kinds[kind] = (kinds[kind] ?? 0) + s; return { at: free[i]!, r }; };
const tick = (): void => { if (!next.length) return; next.sort((a, b) => a.at - b.at); const e = next.shift()!; now = Math.max(now, e.at); e.ok(); setImmediate(tick); };
const entries = await shareSummer({ start: world }, n, (task) => new Promise((ok) => { const { at, r } = run({ type: 'summerTask', id: id++, key: 1, task }, Object.keys(task)[0]!); next.push({ at, ok: () => ok((r as { piece: never }).piece) }); if (next.length === 1) setImmediate(tick); }));
const end = run({ type: 'offseason', id: id++, start: world, season, ruled: ruledOf(world, cfg), cfg, practice: entries, shared: 1 }, 'end');
console.log(process.argv[2], process.argv[4], n, 'workers: wait', end.at.toFixed(1), JSON.stringify(Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, +v.toFixed(1)]))), createHash('sha1').update(JSON.stringify((end.r as { world: unknown }).world)).digest('hex').slice(0, 12));
