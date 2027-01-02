/**
 * The long training with no screen (docs/learned_stages.md): any drill in the lab's list.
 *
 *   node dist/train_stages.mjs train learned_oklahoma 1      # one seed to 20,000 reps; run one a core
 *   node dist/train_stages.mjs table learned_oklahoma 1 2 3  # every stage v an empty man and v every other stage
 *   node dist/train_stages.mjs write learned_oklahoma 1      # the small file the game loads, from that seed
 *
 * Bundle: npx esbuild tools/learned/train_stages.ts --bundle --platform=node --format=esm --outfile=dist/train_stages.mjs --alias:3d_engine=./vendor/3d_engine
 * It saves every 500 reps and carries on from there if stopped. The minds and the count are kept, the looks he goes over
 * are not, so a run that was stopped is not number for number the one that wasn't.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { DRILLS } from '../../src/game/learned/drills';
import type { Assignment } from '../../src/game/learned/drill';
import { unpackNet } from '../../src/game/learned/net';
import { brainDriver, playRep } from '../../src/game/learned/rep';
import { COACH, Coach, freshNets, readKept, type Kept, type Nets } from '../../src/game/learned/session';
import { trainedFile, trainLong } from '../../src/game/learned/training';

const [cmd = '', id = '', ...rest] = process.argv.slice(2), d = DRILLS.find((x) => x.id === id);
if (!d) { console.error(`No drill "${id}". There are: ${DRILLS.map((x) => x.id).join(', ')}`); process.exit(1); }
const dir = process.env.OUT ?? 'dist/learned', all = Number(process.env.REPS ?? '20000');
mkdirSync(dir, { recursive: true });
const fileOf = (seed: number): string => `${dir}/${d.id}_${seed}.json`;
function kept(seed: number): Kept | null {
  if (!existsSync(fileOf(seed))) return null;
  const k = readKept(JSON.parse(readFileSync(fileOf(seed), 'utf8')), d);
  if (!k) throw new Error(`${fileOf(seed)} doesn't fit the drill as it is now: delete it and train again`);
  return k;
}
const have = (seed: number): Kept => { const k = kept(seed); if (!k) throw new Error(`Seed ${seed} isn't trained`); return k; };

if (cmd === 'train') {
  const seed = Number(rest[0] ?? '1'), c = new Coach(seed, kept(seed), COACH, d), from = c.reps, t0 = Date.now();
  trainLong(c);
  while (c.reps < all) {
    c.left = Math.min(all - c.reps, 500 - (c.reps % 500));
    c.run(() => false);
    writeFileSync(`${fileOf(seed)}.part`, JSON.stringify(c.save()));
    renameSync(`${fileOf(seed)}.part`, fileOf(seed));
    if (c.reps % 1000 === 0) console.log(`${d.id} seed ${seed}: ${c.reps} reps, ${Math.round((Date.now() - t0) / 1000)} s, ${((Date.now() - t0) / (c.reps - from)).toFixed(1)} ms a rep, job done in ${c.curve.slice(-20).reduce((a, b) => a + b, 0) / 20}%`);
  }
} else if (cmd === 'table') {
  // The minds as they ship (one byte a weight), on men and seeds no training used.
  const N = Number(process.env.N ?? '300'), seeds = rest.length ? rest.map(Number) : [1, 2, 3], W = d.words;
  const runs = seeds.map((s) => [{ reps: 0, nets: freshNets(s, COACH.hidden, d) }, ...trainedFile(d, s, have(s).stages).stages.map((x) => ({ reps: x.reps, nets: { back: unpackNet(x.back)!, tackler: unpackNet(x.tackler)! } as Nets }))]);
  const reps = runs[0]!.map((s) => s.reps), out: string[] = [`## ${W.title}`, '', `${W.man.back}: "${W.job.back}". ${W.man.tackler}: "${W.job.tackler}". Each cell: how often the ${W.man.back.toLowerCase()} did his job, seeds ${seeds.join(' / ')}, and the average EPA. Rows are his practice reps, columns the other man's.`];
  for (const ask of ['line', 'epa'] as Assignment[]) {
    out.push('', `**Both on ${ask === 'line' ? 'full assignment' : 'EPA only'}**`, '', `| | ${reps.map((r) => `v ${r}`).join(' | ')} |`, `|---|${reps.map(() => '---|').join('')}`);
    reps.forEach((r, i) => out.push(`| ${r} | ${reps.map((_, j) => {
      let all = 0;
      const made = runs.map((run) => {
        let m = 0;
        for (let k = 0; k < N; k++) { const seed = 900_000_000 + k, x = playRep(seed, d.draw(seed, d.goal(d.goals[k % d.goals.length]!)), (c) => ({ back: brainDriver(run[i]!.nets.back, c, seed), tackler: brainDriver(run[j]!.nets.tackler, c, seed) }), { back: ask, tackler: ask }, d); m += x.made ? 1 : 0; all += x.epa; }
        return Math.round((100 * m) / N);
      });
      return `${made.join('/')}% (${(all / N / runs.length).toFixed(2)})`;
    }).join(' | ')} |`));
  }
  out.push('', `${N} fresh reps a cell a seed; goals in turn: ${d.goals.join(', ')}.`, '');
  console.log(out.join('\n'));
  writeFileSync(`${dir}/${d.id}_table.md`, out.join('\n'));
} else if (cmd === 'write') {
  const seed = Number(rest[0] ?? '1'), f = JSON.stringify(trainedFile(d, seed, have(seed).stages)), to = process.env.TO ?? `src/game/learned/trained/${d.id}.json`;
  mkdirSync(to.slice(0, to.lastIndexOf('/')), { recursive: true });
  writeFileSync(to, `${f}\n`);
  console.log(`${to}: ${Math.round(f.length / 1024)} KB`);
} else { console.error('train, table or write'); process.exit(1); }
