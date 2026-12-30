import { it } from 'vitest';
import { deepMerge, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { legalityOf, newDesign, programOf, type PlayDesign } from '../../../src/league/adapt/design';
import { DESIGN_PRESETS } from '../../../src/league/adapt/presets';
import { RUN_LIBRARY, carrierIdOf, compileProgram } from '../../../src/league/adapt/program';
import { seeded } from '../../../src/teams';
import { carryScript } from './carry';
import { measureCell, row, type CellSpec, type Tally } from './measure';
import { ORDINARY } from './person';

// The money-play hunt in the Play Designer: random legal runs (a preset's formation with its men moved, any scheme, any
// carrier, a drawn path or the scheme's), each carried a few ways and by the computer; the leaders again on fresh snaps.
// `DESIGNS=300 SNAPS=16 KEEP=12 SHARD=0/2 npm run tune -- test/realism/next/money_design`.
const env = process.env, N = Number(env.DESIGNS ?? 300), SNAPS = Number(env.SNAPS ?? 16), KEEP = Number(env.KEEP ?? 12), CONFIRM = Number(env.CONFIRM ?? 200), SEED = Number(env.SEED ?? 1);
const [SHARD, OF] = (env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
const over = JSON.parse(env.OVER ?? '{}') as DeepPartial<LayeredConfig>;
const r1 = (v: number): number => Math.round(v * 10) / 10;

function drawn(k: number): PlayDesign | null {
  const rand = seeded(SEED * 100_003 + k), pick = <T>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]!;
  for (let go = 0; go < 60; go++) {
    let d = pick(DESIGN_PRESETS).apply(newDesign(`user.${k + 1}`, 'run', `hunt ${k}`));
    d = { ...d, kind: 'run', men: d.men.map((m) => (rand() < 0.45 ? { ...m, route: null, at: m.role === 'RB' || rand() < 0.4 ? { x: r1((rand() - 0.5) * 30), y: -r1(1 + rand() * 7) } : { x: r1((rand() - 0.5) * 46), y: rand() < 0.5 ? 0 : -1 } } : { ...m, route: null })) };
    if (d.line) d = { ...d, line: d.line.map((l) => ({ ...l, route: null })) };
    if (rand() < 0.2) d = { ...d, qb: { x: r1((rand() - 0.5) * 30), y: -r1(1 + rand() * 7) } };
    const dir = pick([-1, 1] as const), wide = r1(4 + rand() * 16);
    d = { ...d, run: { scheme: pick(RUN_LIBRARY).id, dir, carrier: rand() < 0.6 ? Math.max(0, d.men.findIndex((m) => m.role === 'RB')) : Math.floor(rand() * 5), path: rand() < 0.5 ? null : [{ x: r1(dir * wide * 0.6), y: -4 }, { x: dir * wide, y: 0 }, { x: dir * wide, y: 5 }] } };
    if (legalityOf(d).length === 0) return d;
  }
  return null;
}
const words = (d: PlayDesign): string => `${d.run.scheme} ${d.run.dir > 0 ? 'right' : 'left'} to ${d.men[d.run.carrier]!.role} at ${d.men[d.run.carrier]!.at.x},${d.men[d.run.carrier]!.at.y}${d.run.path ? ` path ${d.run.path[1]!.x}` : ''} qb ${d.qb.x},${d.qb.y} men ${d.men.map((m) => `${m.role}${m.at.x},${m.at.y}`).join(' ')}${d.line ? ` line ${d.line.map((l) => l.at.x).join(' ')}` : ''}`;

it('money designs', { timeout: 7_200_000 }, () => {
  const cells: { d: PlayDesign; carry: string }[] = [];
  let bad = 0;
  for (let k = SHARD; k < N; k += OF) { const d = drawn(k); if (!d) bad++; else for (const carry of (env.CARRY ?? 'computer,thumb,daylight,flat 900+best').split(',')) cells.push({ d, carry }); }
  const spec = ({ d, carry }: (typeof cells)[number]): CellSpec => {
    const p = programOf(d), id = carrierIdOf(p), auto = carry === 'computer' ? { yac: { carrier: { control: 'auto' as const } } } : {};
    return { playId: p.id, type: 'run', person: ORDINARY, script: carry === 'computer' ? () => () => [] : () => carryScript('none', carry), features: 'ready', level: 'allPro', ...(id ? { carrierId: id } : {}), extra: [compileProgram(p, 1, 1), auto, over].reduce<DeepPartial<LayeredConfig>>((a, l) => deepMerge(a, l as DeepPartial<LayeredConfig>), {}) };
  };
  const mean = (t: Tally): number => t.epa / t.n, broke: string[] = [];
  const run = (c: (typeof cells)[number], n: number, seed: number, from: number): Tally | null => { try { return measureCell(spec(c), n, seed, from); } catch (e) { broke.push(`${String(e).slice(0, 120)} | ${c.carry} | ${words(c.d)}`); return null; } };
  const first = cells.flatMap((c) => { const t = run(c, SNAPS, 21, 0); return t ? [{ c, t }] : []; }).sort((a, b) => mean(b.t) - mean(a.t));
  const kept = first.slice(0, KEEP).flatMap(({ c, t }) => { const u = run(c, CONFIRM, 9021, 40_000); return u ? [{ c, was: mean(t), t: u }] : []; }).sort((a, b) => mean(b.t) - mean(a.t));
  console.log([`${cells.length} cells (${bad} designs not found legal), mean EPA ${(first.reduce((a, x) => a + mean(x.t), 0) / Math.max(1, first.length)).toFixed(3)}, ${broke.length} broke`, ...broke.slice(0, 5), ...kept.flatMap((k) => [`${row(k.c.carry, k.t).slice(0, 118)} search ${k.was.toFixed(2)}`, `      ${words(k.c.d)}`])].join('\n'));
});
