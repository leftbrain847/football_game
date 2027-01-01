/** How long a summer takes with and without honest practice, and what it keeps (branch only). node time.mjs <summer.json.gz> */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterSeason, practiceAhead } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
const s = JSON.parse(gunzipSync(readFileSync(process.argv[2]!)).toString());
for (const [name, learning] of [['classic', {}], ['new, classic practice', { system: 'new', practice: { enabled: false } }], ['new, honest practice', { system: 'new' }]] as const) {
  const w = applySandbox(s.world, { ...sandboxOf(s.world.franchise), learning }), t0 = Date.now();
  const practice = practiceAhead(w, s.season, s.ruled, w.franchise.league.teams.map((t: { id: string }) => t.id), s.cfg), t1 = Date.now();
  const o = afterSeason(w, s.season, s.ruled, s.cfg, undefined, undefined, { practice }), a = o.history.at(-1)!.adapt!, t2 = Date.now();
  console.log(process.argv[2]!.split('/').slice(-2).join('/'), name, 'practice ahead s', (t1 - t0) / 1000, 'rest s', (t2 - t1) / 1000, 'tried', a.tried, 'cut', a.cut, 'kept', a.invented, 'copied', a.copied);
}
