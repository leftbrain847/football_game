/**
 * The long training (docs/learned_stages.md): any matchup, saved as it goes, picked up where it stopped, three seeds.
 *
 *   node dist/train_stages.mjs train oklahoma 1          # one seed to 20,000 reps (run one a core)
 *   node dist/train_stages.mjs table oklahoma 1 2 3      # every stage v an empty man, v his equal, v every other stage
 *   node dist/train_stages.mjs write oklahoma 1          # the small file the game loads, from that seed
 *
 * Bundle: npx esbuild tools/learned/train_stages.ts --bundle --platform=node --format=esm --outfile=dist/train_stages.mjs --alias:3d_engine=./vendor/3d_engine
 * A run stopped part way carries on from its last save (every 500 reps): the minds and the count are kept, the looks he
 * goes over are not, so it is not the identical run an unbroken one would be.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Net } from '../../src/game/learned/net';
import { lessonAt, readStages, STAGE_REPS, writeStages, type Lesson } from '../../src/game/learned/stages';
import { DRILLS } from './drills';

export type Minds = Record<string, Net>;
export interface Running { reps: number; minds: Minds; /** One practice rep, both men learning. */ rep(l: Lesson): void; save(): unknown }
/** What the trainer needs of a matchup. One entry a matchup in `drills.ts`. */
export interface Trainee {
  id: string;
  /** The side doing the job first (his job done is a "win"), then the man against him. */
  sides: readonly [string, string];
  /** The goals in order, in words. */
  goals: readonly string[];
  inputs: Record<string, number>;
  options: Record<string, readonly string[]>;
  start(seed: number, kept: unknown): Running;
  empty(seed: number): Minds;
  /** One rep with no learning: did the first side do his job, and the rep's EPA for the offense. */
  play(minds: Minds, seed: number, l: Lesson): { won: boolean; epa: number };
}

const [cmd = '', id = '', ...rest] = process.argv.slice(2), d = DRILLS[id];
if (!d) { console.error(`No drill "${id}". There are: ${Object.keys(DRILLS).join(', ')}`); process.exit(1); }
const dir = process.env.OUT ?? 'dist/learned', all = Number(process.env.REPS ?? '20000');
mkdirSync(dir, { recursive: true });
interface Saved { reps: number; kept: unknown; stages: { reps: number; w: Record<string, string>; shape: Record<string, [number, number, number]> }[] }
const fileOf = (seed: number): string => `${dir}/${d.id}_${seed}.json`;
const put = (path: string, v: unknown): void => { writeFileSync(`${path}.part`, JSON.stringify(v)); renameSync(`${path}.part`, path); };
const text = (n: Net): string => Buffer.from(n.w.buffer, n.w.byteOffset, n.w.byteLength).toString('base64');
const mindsOf = (s: Saved['stages'][number]): Minds => Object.fromEntries(Object.entries(s.w).map(([k, t]) => { const b = Buffer.from(t, 'base64'), [inputs, hidden, outputs] = s.shape[k]!; return [k, { inputs, hidden, outputs, w: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }]; }));
const read = (seed: number): Saved => JSON.parse(readFileSync(fileOf(seed), 'utf8')) as Saved;

if (cmd === 'train') {
  const seed = Number(rest[0] ?? '1'), had = existsSync(fileOf(seed)) ? read(seed) : null, run = d.start(seed, had?.kept ?? null), stages = had?.stages ?? [], t0 = Date.now(), from = run.reps;
  while (run.reps < all) {
    run.rep(lessonAt(run.reps, d.goals.length, d.sides));
    if ((STAGE_REPS as readonly number[]).includes(run.reps)) stages.push({ reps: run.reps, w: Object.fromEntries(d.sides.map((s) => [s, text(run.minds[s]!)])), shape: Object.fromEntries(d.sides.map((s) => { const n = run.minds[s]!; return [s, [n.inputs, n.hidden, n.outputs]]; })) });
    if (run.reps % 500 === 0 || run.reps >= all) { put(fileOf(seed), { reps: run.reps, kept: run.save(), stages } satisfies Saved); if (run.reps % 1000 === 0) console.log(`${d.id} seed ${seed}: ${run.reps} reps, ${Math.round((Date.now() - t0) / 1000)}s, ${((Date.now() - t0) / (run.reps - from)).toFixed(1)} ms a rep`); }
  }
} else if (cmd === 'table') {
  const N = Number(process.env.N ?? '300'), seeds = rest.length ? rest.map(Number) : [1, 2, 3], [a, b] = d.sides;
  const out: string[] = [], runs = seeds.map((s) => [{ reps: 0, minds: d.empty(s) }, ...read(s).stages.map((x) => ({ reps: x.reps, minds: mindsOf(x) }))]);
  // Fresh men and seeds no training drew on purpose; the goals in turn, both men on "full", then both on "EPA only".
  for (const share of [1, 0]) {
    out.push(`\n**${share ? 'Both told to do the job (full)' : 'Both on EPA only'}**: how often the ${a} got it done, and the EPA. Rows: the ${a}'s practice; columns: the ${b}'s.`, '', `| ${a} \\ ${b} | ${runs[0]!.map((s) => s.reps).join(' | ')} |`, `|---|${runs[0]!.map(() => '---').join('|')}|`);
    for (let i = 0; i < runs[0]!.length; i++) out.push(`| ${runs[0]![i]!.reps} | ${runs[0]!.map((_, j) => runs.map((r) => {
      let won = 0, epa = 0;
      for (let k = 0; k < N; k++) { const x = d.play({ [a]: r[i]!.minds[a]!, [b]: r[j]!.minds[b]! }, 900_000_000 + k, { goal: k % d.goals.length, shares: { [a]: share, [b]: share } }); won += x.won ? 1 : 0; epa += x.epa; }
      return [Math.round((100 * won) / N), epa / N] as const;
    })).map((c) => `${c.map((x) => x[0]).join('/')}% (${(c.reduce((p, x) => p + x[1], 0) / c.length).toFixed(2)})`).join(' | ')} |`);
  }
  out.push('', `${N} fresh reps a cell for each of seeds ${seeds.join(', ')}; goals in turn: ${d.goals.join(', ')}.`);
  console.log(out.join('\n'));
  writeFileSync(`${dir}/${d.id}_table.md`, out.join('\n') + '\n');
} else if (cmd === 'write') {
  const seed = Number(rest[0] ?? '1'), f = writeStages({ matchup: d.id, seed, practiced: `goals ${d.goals.join(', ')} in turn with every pair of assignment shares; from rep 5,000 every other rep any situation`, options: d.options, stages: read(seed).stages.map((s) => ({ reps: s.reps, nets: mindsOf(s) })) });
  if (!readStages(f, d.id, Object.fromEntries(d.sides.map((s) => [s, { inputs: d.inputs[s]!, options: d.options[s]! }])))) throw new Error('The trained minds no longer fit the drill: train again');
  const to = process.env.TO ?? `src/game/learned/stages/${d.id}.json`;
  mkdirSync(to.slice(0, to.lastIndexOf('/')), { recursive: true });
  writeFileSync(to, JSON.stringify(f) + '\n');
  console.log(`${to}: ${Math.round(JSON.stringify(f).length / 1024)} KB`);
} else { console.error('train, table or write'); process.exit(1); }
