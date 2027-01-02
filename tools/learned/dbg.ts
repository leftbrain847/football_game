import { readFileSync } from 'node:fs';
import { step } from '../../engine/src';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { lineUpSnap, snapConfig, type Snap } from '../../src/game/learned/full/practice';
import { Team } from '../../src/game/learned/full/team';
import { mindOf } from '../../src/game/learned/session';
const S = JSON.parse(readFileSync(process.argv[2]!, 'utf8'));
console.log(Object.keys(S), Object.keys(S).map((m) => [m, S[m].back.inputs, IN_PLAY[m as 'passer']!.drill.seen]).join(' | '));
const x: Snap = { play: 'core_mesh', part: 'no_lines', defense: 'zone', sit: { down: 1, distance: 10, yardsToGoal: 65 }, seed: 700_000_001 }, config = snapConfig(x);
let s = lineUpSnap(x);
const qb = s.disks.find((d) => d.role === 'QB')!.id;
const mind = (m: string, side: 'back' | 'tackler') => mindOf(S[m][side], side, IN_PLAY[m as 'passer']!.drill);
const team = new Team(config, x.sit, Object.fromEntries(s.disks.map((d) => [d.id, { ask: 'line' as const, wander: 0, learns: false, mind }])), 1);
s = step(s, [...team.take(s), { type: 'snap' }], config);
for (let k = 0; k < 120 && s.phase !== 'resolved'; k++) { const o = team.orders(s); if (k % 8 === 0) { const d = team.doing.get(qb)!; console.log(s.tick, s.timeMs, d.kind === 'mind' ? `${d.option} ${d.target} ${d.worth.map((v) => v.toFixed(3)).join(' ')}` : d.why, JSON.stringify(o.filter((i) => (i as {id?: string}).id === qb))); } s = step(s, o, config); }
console.log(JSON.stringify(s.result));
