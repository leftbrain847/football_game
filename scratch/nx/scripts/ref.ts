// The truth to judge a matrix by: the league's most run plays against every call, many snaps a cell, as well known and as well run as they really are.
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../../src/league';
import { DEFAULT_MATRIX_CONFIG } from '../../../src/league/learning/matrix/config';
import { matrixPrep, matrixSnap } from '../../../src/league/learning/matrix/practice';
import { allCalls } from '../../../src/league/learning/matrix/calls';
import { familiarity, callKey } from '../../../src/league/adapt/staff';
const [file, N, out, half] = [process.argv[2]!, Number(process.argv[3]), process.argv[4]!, Number(process.argv[5])];
const j = JSON.parse(readFileSync(file, 'utf8')), prep = matrixPrep(j.franchise, {}, DEFAULT_LEAGUE_SIM_CONFIG.game, DEFAULT_MATRIX_CONFIG), staffs = Object.values(j.adapt.staffs) as any[];
const use = Object.entries(j.tape.plays as Record<string, number[]>).sort((a, b) => b[1][0]! - a[1][0]!), total = use.reduce((a, [, l]) => a + l[0]!, 0);
let got = 0; const top: string[] = []; for (const [id, l] of use) { if (got > 0.85 * total) break; if (!j.adapt.lore[id]) continue; top.push(id); got += l[0]!; }
const rows: any[] = [];
top.forEach((id, k) => {
  if (k % 2 !== half) return;
  const ms = staffs.flatMap((s) => s.book.filter((e: any) => e.program.id === id).map((e: any) => e.mastery)), mastery = ms.reduce((a: number, b: number) => a + b, 0) / ms.length, fam = staffs.reduce((a, s) => a + familiarity(s, id, staffs.length), 0) / staffs.length;
  for (const call of allCalls(2)) { let s = 0, q = 0; for (let i = 0; i < N; i++) { const v = matrixSnap(prep, j.adapt.lore[id].program, call, 4242, 'truth', i, j.adapt.ep, { mastery, familiarity: fam }); s += v; q += v * v; } rows.push([id, callKey(call), N, s, q]); }
});
writeFileSync(out, JSON.stringify({ rows, top, share: Object.fromEntries(use.map(([id, l]) => [id, l[0]! / total])) })); console.log(top.length);
