// What each kept save holds of the two systems: `<files...>` from seasons.mjs.
import { readFileSync } from 'node:fs';
import { readSave } from '../../src/franchise';
import { worldOf } from '../../src/league';
import { newLearning } from '../../src/league/learning/config';
let was: ReturnType<typeof worldOf> | null = null;
for (const f of process.argv.slice(2)) {
  const all = JSON.parse(readFileSync(f).toString()), text = all[Object.keys(all).find((k) => k.endsWith('.s1.save'))!], r = readSave(text) as { ok: boolean; state: never; error?: string };
  if (!r.ok) { console.log(f, 'UNREADABLE', r.error); continue; }
  const w = worldOf(r.state), own = (a: typeof w.adapt | undefined) => (a ? new Set(Object.values(a.staffs).flatMap((s) => s.book.map((e) => e.program.id))) : new Set<string>()), c = own(w.adapt), n = own(w.adaptNew);
  const inv = (s: Set<string>) => [...s].filter((x) => !x.startsWith('base.')).length, film = (a: typeof w.adapt | undefined) => (a ? Math.round(Object.values(a.staffs).reduce((x, s) => x + Object.entries(s.beliefs).reduce((y, [k, b]) => y + (k.includes('@') ? 0 : b[0]), 0), 0)) : 0);
  const before = was ? own(was.adapt) : null, kept = before ? [...before].filter((x) => c.has(x)).length : 0, same = was ? [...before!].filter((id) => c.has(id) && JSON.stringify(was!.adapt!.lore[id]?.program) !== JSON.stringify(w.adapt!.lore[id]?.program)).length : 0;
  const h = w.history.at(-1), games = Object.keys(w.history).length;
  console.log(f.padEnd(24), newLearning(w.franchise) ? 'NEW    ' : 'classic', `seasons ${games}`, `| classic plays ${c.size} (${inv(c)} drawn up)`, was ? `kept ${kept} of ${before!.size}, changed ${same}` : '', `film ${film(w.adapt)}`, `| new plays ${n.size} (${inv(n)})`, `film ${film(w.adaptNew)}`, `| ${(text.length / 1e6).toFixed(1)} MB`, h?.adapt ? `invented ${h.adapt.invented} copied ${h.adapt.copied}` : '', 'sandbox', JSON.stringify((w.franchise.extra as never as Record<string, unknown>)['sandbox'] ?? null));
  was = w;
}
