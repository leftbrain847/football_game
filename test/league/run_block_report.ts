/** The tables of the run-blocking measure (run_block_measure.ts), as text. */
import type { BlockRow, CarryRow, Contact, RunMeasure } from './run_block_measure';

const f1 = (x: number): string => x.toFixed(1), f2 = (x: number): string => x.toFixed(2);
const pct = (n: number, d: number): string => (d ? `${((100 * n) / d).toFixed(1)}%` : '-');
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0; };

/** Several runs of the measure as one. */
export function merged(parts: RunMeasure[]): RunMeasure {
  const out: RunMeasure = { games: 0, carries: [], blocks: [], box: { points: 0, pa: 0, pc: 0, py: 0, sk: 0, pi: 0, ra: 0, ry: 0, broken: 0 } };
  for (const p of parts) {
    out.games += p.games;
    out.carries.push(...p.carries);
    out.blocks.push(...p.blocks);
    for (const k of Object.keys(out.box) as (keyof RunMeasure['box'])[]) out.box[k] += p.box[k];
  }
  return out;
}

/** A carry's yards before the first free man reached him (all of it when nobody did). */
export const beforeContact = (c: CarryRow): number => (c.firstFree ? Math.min(c.yards, c.firstFree.y) : c.yards);

function by<T>(rows: T[], key: (r: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const r of rows) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

const carryLine = (label: string, cs: CarryRow[], all: number): string => {
  const y = cs.map((c) => c.yards);
  const share = (t: (x: number) => boolean): string => pct(y.filter(t).length, y.length);
  return `${label}: n ${cs.length} (${pct(cs.length, all)}), ${f2(mean(y))} a carry, before contact ${f2(mean(cs.map(beforeContact)))}, after ${f2(mean(cs.map((c) => c.yards - beforeContact(c))))}; loss ${share((x) => x < 0)}, 0 or less ${share((x) => x <= 0)}, 1-3 ${share((x) => x > 0 && x < 4)}, 4-9 ${share((x) => x >= 4 && x < 10)}, 10+ ${share((x) => x >= 10)}, 20+ ${share((x) => x >= 20)}`;
};

const blockLine = (label: string, bs: BlockRow[]): string =>
  `${label}: n ${bs.length}, held ${Math.round(mean(bs.map((b) => b.ms)))} ms (median ${Math.round(median(bs.map((b) => b.ms)))}), shed ${pct(bs.filter((b) => b.ended === 'shed').length, bs.length)}, moved ${f2(mean(bs.map((b) => b.movedYds)))} yd, doubled ${pct(bs.filter((b) => b.doubled).length, bs.length)}`;

export function runReport(m: RunMeasure): string {
  const L: string[] = [];
  const G = m.games, cs = m.carries, n = cs.length;
  const b = m.box;
  L.push(`${G} games. Points ${f1(b.points / G)} a game; rushing ${f1(b.ra / G)} carries, ${f2(b.ry / b.ra)} a carry (box score); passing ${f1(b.pa / G)} attempts, ${pct(b.pc, b.pa)} complete, ${f2(b.py / b.pa)} an attempt, ${f1(b.sk / G)} sacks (${pct(b.sk, b.pa + b.sk)} of dropbacks), ${f1(b.pi / G)} interceptions a game; broken tackles on designed runs ${f1(b.broken / G)} a game`);
  L.push(carryLine('designed runs', cs, n));
  L.push(`  counted from the first man within reach of him, blocked or not: before ${f2(mean(cs.map((c) => (c.first ? Math.min(c.yards, c.first.y) : c.yards))))}, after ${f2(mean(cs.map((c) => c.yards - (c.first ? Math.min(c.yards, c.first.y) : c.yards))))}`);
  L.push('-- by play');
  for (const [k, v] of by(cs, (c) => c.runId)) L.push(carryLine(`  ${k}`, v, n));
  L.push('-- by the back\'s weight');
  for (const [k, v] of by(cs, (c) => (c.weightLb < 205 ? '1 under 205' : c.weightLb < 225 ? '2 205-224' : '3 225 up'))) L.push(carryLine(`  ${k}`, v, n));
  L.push('-- by the line\'s matchup (mean defender power less the block\'s over the down linemen blocked)');
  const withDiff = cs.filter((c) => c.lineDiff !== null).sort((a, z) => a.lineDiff! - z.lineDiff!);
  const q = Math.floor(withDiff.length / 4);
  ['blockers best', '2nd', '3rd', 'defenders best'].forEach((k, i) => { const part = withDiff.slice(i * q, i === 3 ? undefined : (i + 1) * q); L.push(carryLine(`  ${k} (${f2(part[0]?.lineDiff ?? 0)} to ${f2(part[part.length - 1]?.lineDiff ?? 0)})`, part, n)); });
  const contactTable = (label: string, pick: (c: CarryRow) => Contact | null): void => {
    L.push(`-- ${label}`);
    const none = cs.filter((c) => !pick(c));
    L.push(`  nobody: ${pct(none.length, n)}`);
    for (const [k, v] of by(cs.filter((c) => pick(c)), (c) => `${pick(c)!.how} ${pick(c)!.role}`)) L.push(`  ${k}: ${pct(v.length, n)}, at ${f2(mean(v.map((c) => pick(c)!.y)))} yd past the line, ${Math.round(mean(v.map((c) => pick(c)!.atMs)))} ms; the carry ${f2(mean(v.map((c) => c.yards)))}`);
    for (const [k, v] of by(cs.filter((c) => pick(c)), (c) => pick(c)!.how)) L.push(`  = ${k}: ${pct(v.length, n)}, at ${f2(mean(v.map((c) => pick(c)!.y)))} yd, the carry ${f2(mean(v.map((c) => c.yards)))}`);
    const ys = cs.filter((c) => pick(c)).map((c) => pick(c)!.y);
    L.push(`  where: behind the line ${pct(ys.filter((y) => y < 0).length, n)}, 0-2 ${pct(ys.filter((y) => y >= 0 && y < 2).length, n)}, 2-5 ${pct(ys.filter((y) => y >= 2 && y < 5).length, n)}, 5+ ${pct(ys.filter((y) => y >= 5).length, n)}`);
  };
  contactTable('the first man within reach of him, blocked or not', (c) => c.first);
  contactTable('the first FREE man within reach of him', (c) => c.firstFree);
  L.push('-- at the snap');
  L.push(`  the front the line counts ${f2(mean(cs.map((c) => c.box)))}, blockers ${f2(mean(cs.map((c) => c.blockers)))}; men in the box (8 deep, 6.5 either side) ${f2(mean(cs.map((c) => c.boxMen)))}`);
  for (const [k, v] of by(cs, (c) => `front less blockers ${c.box - c.blockers >= 2 ? '+2 up' : c.box - c.blockers <= -1 ? '-1 down' : c.box - c.blockers}`)) L.push(carryLine(`  ${k}`, v, n));
  L.push('-- when the back is level with the line');
  const at = cs.filter((c) => c.losMs !== null);
  L.push(`  got there ${pct(at.length, n)}; handoff ${Math.round(mean(cs.map((c) => c.handoffMs)))} ms, the line ${Math.round(mean(at.map((c) => c.losMs!)))} ms after the snap; speed ${f2(mean(at.map((c) => c.speedShare)))} of his top; ${f2(mean(at.map((c) => Math.abs(c.offHole))))} yd from the designed hole`);
  L.push(`  blocks started ${f2(mean(at.map((c) => c.blocksByLos)))}, still held ${f2(mean(at.map((c) => c.heldAtLos)))}, doubles ${f2(mean(at.map((c) => c.doublesAtLos)))}; blocks lost at the snap ${f2(mean(cs.map((c) => c.penetrations)))} a carry; second-level blocks ${f2(mean(cs.map((c) => c.secondLevel)))} a carry`);
  L.push(`  free front men within 2 yd ${f2(mean(at.map((c) => c.free2)))}, within 4 yd ${f2(mean(at.map((c) => c.free4)))}; linebackers free and within 2 yd of the line ${f2(mean(at.map((c) => c.lbUp)))} of ${f2(mean(at.map((c) => c.lbs)))}`);
  for (const [k, v] of by(at, (c) => `free men within 2 yd: ${Math.min(c.free2, 3)}`)) L.push(carryLine(`  ${k}`, v, n));
  L.push(`  blockers in no block ${f2(mean(at.map((c) => c.idleBlockers)))}; linebackers in no block ${f2(mean(at.map((c) => c.freeLbs)))}, the nearest ${f2(mean(at.filter((c) => c.freeLbs).map((c) => c.nearLbYds)))} yd from him; linebackers a blocker ever had hands on ${f2(mean(cs.map((c) => c.lbsBlocked)))} a carry; combinations called ${f2(mean(cs.map((c) => c.combos)))}, climbed by then ${f2(mean(at.map((c) => c.climbed)))}`);
  L.push(`  blocks on corners and safeties ${f2(mean(cs.map((c) => c.fieldBlocks)))} a carry, ${Math.round(cs.reduce((a, c) => a + c.fieldBlockMs, 0) / Math.max(1, cs.reduce((a, c) => a + c.fieldBlocks, 0)))} ms each; corners and safeties in a block when he is level with the line ${f2(mean(at.map((c) => c.dbsHeldAtLos)))}`);
  L.push('-- how it ended');
  for (const [k, v] of by(cs, (c) => c.reason)) L.push(carryLine(`  ${k}`, v, n));
  const hit = cs.filter((c) => c.firstFree);
  L.push(`  at the first free man: his speed ${f2(mean(hit.map((c) => c.contactSpeed)))} of his top, ${f2(mean(hit.map((c) => c.contactHelp)))} other free defenders within 3 yd; tackles broken a carry ${f2(mean(cs.map((c) => c.broken)))}; the spot ${f2(mean(cs.filter((c) => c.reason === 'tackle').map((c) => c.fallYds)))} yd past where he stood at the tackle`);
  for (const [k, v] of by(hit, (c) => `after the first free man, tackles broken: ${Math.min(c.broken, 2)}`)) L.push(carryLine(`  ${k}`, v, n));
  for (const [k, v] of by(hit, (c) => `other free defenders within 3 yd then: ${Math.min(c.contactHelp, 2)}`)) L.push(carryLine(`  ${k}`, v, n));
  L.push(carryLine('  no free man ever reached him', cs.filter((c) => !c.firstFree), n));
  L.push('-- who made the tackle');
  for (const [k, v] of by(cs.filter((c) => c.tackler), (c) => (c.tackler!.inBlock ? 'a man still in his block' : 'a free man'))) L.push(carryLine(`  ${k}`, v, n));
  for (const [k, v] of by(cs.filter((c) => c.tackler), (c) => `${c.tackler!.role}${c.tackler!.wasBlocked ? ' (had been blocked)' : ''}`)) L.push(`  ${k}: ${pct(v.length, n)}, the carry ${f2(mean(v.map((c) => c.yards)))}`);
  L.push('-- who ended it, by the carry\'s length (shares of all carries)');
  const bucket = (y: number): string => (y <= 0 ? '1 0 or less' : y < 4 ? '2 1-3' : y < 10 ? '3 4-9' : '4 10+');
  const ender = (c: CarryRow): string => (!c.tackler ? c.reason : c.tackler.inBlock ? 'in his block' : c.tackler.wasBlocked ? `${c.tackler.role} off a block` : `${c.tackler.role} never blocked`);
  for (const [k, v] of by(cs, (c) => bucket(c.yards))) L.push(`  ${k} (${pct(v.length, n)}): ${by(v, ender).map(([e, w]) => `${e} ${pct(w.length, n)}`).join(', ')}`);
  const inB = cs.filter((c) => c.tackler?.inBlock && c.tackler.cos !== undefined);
  L.push(`  a man still in his block, by where his blocker stood (cosine at him between the carrier and the blocker): ${[[-1.01, -0.5], [-0.5, 0], [0, 0.5], [0.5, 0.87], [0.87, 1.01]].map(([lo, hi]) => `${lo! < -1 ? -1 : lo} to ${hi! > 1 ? 1 : hi}: ${pct(inB.filter((c) => c.tackler!.cos! >= lo! && c.tackler!.cos! < hi!).length, inB.length)}`).join(', ')}; his reach passed through the blocker's body (within 0.37 yd of his center) ${pct(inB.filter((c) => c.tackler!.pastYds! < 0.37).length, inB.length)}`);
  L.push('-- run blocks');
  const bs = m.blocks;
  L.push(blockLine('  all', bs));
  for (const [k, v] of by(bs, (x) => `${x.role}${x.second ? ' past the first level' : ''}`)) L.push(blockLine(`  ${k}`, v));
  const dl = bs.filter((x) => x.role === 'DL');
  L.push('  down linemen, by the matchup (defender power less the block\'s):');
  for (const [k, v] of by(dl, (x) => (x.diff < -0.3 ? '1 under -0.3' : x.diff < -0.1 ? '2 -0.3 to -0.1' : x.diff < 0.1 ? '3 -0.1 to 0.1' : x.diff < 0.3 ? '4 0.1 to 0.3' : '5 0.3 up'))) L.push(blockLine(`    ${k}`, v));
  L.push('  down linemen, by the blocker\'s weight less his:');
  for (const [k, v] of by(dl, (x) => (x.lbEdge < -20 ? '1 20 lb lighter or more' : x.lbEdge < 20 ? '2 within 20 lb' : x.lbEdge < 40 ? '3 20-40 heavier' : '4 40 lb heavier or more'))) L.push(blockLine(`    ${k}`, v));
  L.push('  down linemen, by the blocker\'s run block rating:');
  for (const [k, v] of by(dl, (x) => (x.runBlock < 55 ? '1 under 55' : x.runBlock < 70 ? '2 55-69' : x.runBlock < 85 ? '3 70-84' : '4 85 up'))) L.push(blockLine(`    ${k}`, v));
  L.push('  when blocks end by a shed, ms after the snap: ' + [0, 500, 1000, 1500, 2000, 3000].map((lo, i, a) => `${lo}-${a[i + 1] ?? ''}: ${pct(bs.filter((x) => x.ended === 'shed' && x.atMs + x.ms >= lo && x.atMs + x.ms < (a[i + 1] ?? 1e9)).length, bs.filter((x) => x.ended === 'shed').length)}`).join(', '));
  return L.join('\n');
}
