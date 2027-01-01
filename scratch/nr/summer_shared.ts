// A summer as a host with `n` workers does it, each share timed on its own: what the person waits is the slowest share, then the last step. `<file> <n> <new|classic>`.
import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { afterSeason, practiceAhead, practiceShares, ruledOf } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
const { w, season, cfg } = JSON.parse(gunzipSync(readFileSync(process.argv[2]!)).toString()), n = Number(process.argv[3]), world = process.argv[4] === 'classic' ? applySandbox(w, { ...sandboxOf(w.franchise), learning: {} }) : w, ruled = ruledOf(world, cfg);
const at: number[] = [], all: [string, number][] = [];
const clock = <T>(f: () => T): T => { const t = performance.now(), r = f(); at.push((performance.now() - t) / 1000); return r; };
for (const teams of practiceShares({ start: world }, n)) all.push(...clock(() => practiceAhead(world, season, ruled, teams, cfg)));
const next = clock(() => afterSeason(world, season, ruled, cfg, undefined, undefined, { practice: all }));
const last = at.pop()!;
console.log(process.argv[2], process.argv[4], 'shares', at.map((x) => x.toFixed(1)).join(' '), 'last', last.toFixed(1), 'wait', (Math.max(...at) + last).toFixed(1), createHash('sha1').update(JSON.stringify(next)).digest('hex').slice(0, 12));
