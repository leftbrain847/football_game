// What a real staff's calls would allow, by the reference (120 snaps a matchup), against the mix each opponent runs: no game luck in it.
import { readFileSync } from 'node:fs';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, newWorld, coachingOf } from '../../../src/league';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { staffBefore } from '../../../src/league/adapt/learn';
import { callCounter, callKey, counterMemo } from '../../../src/league/adapt/staff';
import { callOfKey } from '../../../src/league/learning/matrix/table';
import { emptyTape } from '../../../src/league/match';
const S = process.argv[2]!, R = (f: string) => JSON.parse(readFileSync(`${S}/${f}`, 'utf8')), a = R('ref0.json'), b = R('ref1.json'), j = R('aged/2027/y9.json');
const Q = new Map<string, number>(); for (const [id, c, n, s] of [...a.rows, ...b.rows]) Q.set(`${c}|${id}`, s / n);
const base = deepMerge(DEFAULT_GAME_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG.game.engine) as any, teams = Object.keys(j.adapt.staffs), film = emptyTape();
const sits = [{ down: 1, distance: 10, yardsToGoal: 60 }, { down: 2, distance: 5, yardsToGoal: 60 }];
const arms = JSON.parse(process.argv[3]!) as Record<string, any>;
for (const [name, x] of Object.entries(arms)) {
  (globalThis as any).__sharp = x.sharp; const { sharp: _s, table, ...learning } = x;
  const w0: any = { ...newWorld(j.franchise, { adaptive: true }), franchise: j.franchise, adapt: j.adapt, adaptNew: { ...j.adapt, ...(table ? { matrix: { v: 1, table: R(table) } } : {}) } };
  const w = x.system ? applySandbox(w0, { ...sandboxOf(j.franchise), learning }) : w0, c = coachingOf(w, DEFAULT_LEAGUE_SIM_CONFIG.game)!; let sum = 0, n = 0; const use: Record<string, number> = {};
  for (const t of teams) { const st = staffBefore({ ...c.staffs[t]!, ...(c.learning ? { learning: c.learning } : {}) } as any, film);
    for (const o of teams) { if (o === t) continue; const mix = Object.entries(j.tape.teams[o] as Record<string, number[]>).filter(([p]) => Q.has(`man+0|${p}`)), tot = mix.reduce((s, [, l]) => s + l[0]!, 0), memo = counterMemo(), opp = Object.fromEntries(mix.map(([p, l]) => [p, l[0]!]));
      if (!tot) continue;
      for (const sit of sits) for (let k = 0; k < 150; k++) { const d = callCounter(st, sit, base, {}, opp, (k * 7919 + 13) >>> 0, undefined, memo), key = callKey(d); use[key] = (use[key] ?? 0) + 1; for (const [p, l] of mix) sum += (l[0]! / tot) * Q.get(`${key}|${p}`)!; n++; } } }
  console.log(name.padEnd(28), 'allows', (sum / n).toFixed(3), Object.entries(use).sort((p, q) => q[1] - p[1]).slice(0, 5).map(([k, v]) => `${k} ${(100 * v / n).toFixed(0)}%`).join(', '));
}
