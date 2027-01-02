/**
 * The men together on the core plays, no screen (docs/learned_stages.md). Starts from the drills' trained files.
 *
 *   node dist/train_plays.mjs train 1000 1        # the men with 1,000 reps of their drills, 1,000 snaps together, seed 1
 *   node dist/train_plays.mjs table 1             # offense v defense at every stage on fresh snaps, before and after
 *   node dist/train_plays.mjs write 1 run_block.back,tackle.back 1000   # the files the play test loads
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { PRACTICE, playSnap, snapAt, TeamCoach, type Library } from '../../src/game/learned/full/practice';
import { copyNet } from '../../src/game/learned/net';
import type { Assignment, Side } from '../../src/game/learned/drill';
import type { MatchupId } from '../../src/game/learned/record';
import { COACH, freshNets, mindOf, type Stage } from '../../src/game/learned/session';
import { trainedFile } from '../../src/game/learned/training';
import { packNet } from '../../src/game/learned/net';

const [cmd = '', ...rest] = process.argv.slice(2), dir = process.env.OUT ?? 'dist/learned', from = process.env.FROM ?? 'src/game/learned/trained';
mkdirSync(dir, { recursive: true });
const IDS = Object.keys(IN_PLAY) as MatchupId[], STAGES = COACH.stages.filter((s) => s > 0);
/** The drills' minds after so many reps (an empty one where a drill has no file yet: said out loud). */
function drills(reps: number): Library {
  const out: Library = {};
  for (const m of IDS) {
    const d = IN_PLAY[m]?.drill;
    if (!d) continue;
    const file = `${from}/${d.id}.json`, st = reps && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { stages: Stage[] }).stages.find((s) => s.reps === reps) : undefined;
    const back = mindOf(st?.back, 'back', d), tackler = mindOf(st?.tackler, 'tackler', d);
    if (reps && !(back && tackler)) console.error(`no ${reps}-rep minds for ${m}: starting empty`);
    out[m] = back && tackler ? { back, tackler } : freshNets(1, COACH.hidden, d);
  }
  return out;
}
const fileOf = (reps: number, seed: number): string => `${dir}/plays_${reps}_${seed}.json`;
type Saved = Partial<Record<MatchupId, Stage>>;
const save = (c: TeamCoach): Saved => Object.fromEntries(Object.entries(c.minds).map(([m, n]) => [m, { reps: c.had, back: packNet(n.back), tackler: packNet(n.tackler) }]));
function together(reps: number, seed: number): Library {
  if (!reps) return drills(0);
  const s = JSON.parse(readFileSync(fileOf(reps, seed), 'utf8')) as Saved, out: Library = {};
  for (const m of IDS) { const d = IN_PLAY[m]?.drill, x = s[m]; if (d && x) out[m] = { back: copyNet(mindOf(x.back, 'back', d)!), tackler: copyNet(mindOf(x.tackler, 'tackler', d)!) }; }
  return out;
}
/** Offense with one library against defense with another, both on one assignment, on `n` fresh snaps of every play. */
function meet(off: Library | null, def: Library | null, ask: Assignment, n: number, part?: 'no_lines' | 'lines' | 'full'): { epa: number; good: number } {
  let epa = 0, good = 0, k = 0;
  for (let i = 0; k < n; i++) {
    const x = snapAt(i, 800_000_000 + i);
    if (part && x.part !== part) continue;
    const of = (_: string, side: Side) => { const L = side === 'back' ? off : def; return L && { ask, wander: 0, learns: false, mind: (m: MatchupId, s: Side) => L[m]?.[s] ?? null }; };
    const r = playSnap(x, of);
    epa += r.epa; good += r.epa > 0 ? 1 : 0; k++;
  }
  return { epa: epa / n, good: (100 * good) / n };
}

if (cmd === 'train') {
  const reps = Number(rest[0]), seed = Number(rest[1] ?? '1'), all = Number(process.env.SNAPS ?? String(reps)), c = new TeamCoach(seed, drills(reps), reps, COACH, { ...PRACTICE, ...JSON.parse(process.env.HOW ?? '{}') }), t0 = Date.now();
  let at = 0;
  while (c.reps < all) {
    c.snap();
    if (c.reps % 250 === 0 || c.reps === all) {
      writeFileSync(`${fileOf(reps, seed)}.part`, JSON.stringify(save(c))); renameSync(`${fileOf(reps, seed)}.part`, fileOf(reps, seed));
      console.log(`${reps}-rep men, seed ${seed}: ${c.reps} snaps, ${Math.round((Date.now() - t0) / 1000)} s, ${((c.epa) / Math.max(1, c.reps - at)).toFixed(2)} EPA a snap`);
      c.epa = 0; at = c.reps;
    }
  }
} else if (cmd === 'table') {
  const seeds = (rest.length ? rest : ['1']).map(Number), N = Number(process.env.N ?? '240'), out: string[] = [];
  const have = STAGES.filter((r) => seeds.every((s) => existsSync(fileOf(r, s))));
  for (const part of ['no_lines', 'lines', 'full'] as const) for (const ask of (process.env.ASK ?? 'line,epa').split(',') as Assignment[]) {
    const cols: (number | 'ai')[] = [0, ...have, 'ai'], lib = (r: number | 'ai', seed: number): Library | null => (r === 'ai' ? null : together(r, seed)), name = (r: number | 'ai'): string => (r === 'ai' ? 'today\u2019s AI' : String(r));
    const row = (label: string, off: (seed: number) => Library | null): string => `| ${label} | ${cols.map((r) => seeds.map((s) => meet(off(s), lib(r, s), ask, N, part).epa.toFixed(2)).join(' / ')).join(' | ')} |`;
    out.push('', `**${{ no_lines: 'Passes, 7 on 7', lines: 'Runs, the lines and the back', full: 'All 22, passes and runs' }[part]}, everyone on ${ask === 'line' ? 'full assignment' : 'EPA only'}**: EPA a snap. Columns: the defense's stage, after practicing together.`, '', `| offense | ${cols.map(name).join(' | ')} |`, `|---|${cols.map(() => '---|').join('')}`);
    for (const r of cols) { out.push(row(r === 'ai' || r === 0 ? name(r) : `${r}, together`, (s) => lib(r, s))); if (r && r !== 'ai') out.push(row(`${r}, drills only`, () => drills(r))); }
  }
  out.push('', `${N} fresh snaps a cell a seed, seeds ${seeds.join(', ')}.`);
  console.log(out.join('\n')); writeFileSync(`${dir}/plays_table${process.env.ASK ? `_${process.env.ASK}` : ''}.md`, out.join('\n'));
} else if (cmd === 'write') {
  // `run_block.back,tackle.back 1000`: who ships with what the plays taught him, from how many reps; anyone else keeps his drill's mind.
  const seed = Number(rest[0] ?? '1'), on = (rest[1] ?? '').split(','), least = Number(rest[2] ?? '0'), to = process.env.TO ?? 'src/game/learned/trained/plays';
  mkdirSync(to, { recursive: true });
  for (const m of IDS) {
    const d = IN_PLAY[m]?.drill, has = (s: Side): boolean => on.includes(`${m}.${s}`);
    if (!d || !(has('back') || has('tackler'))) continue;
    const own = (JSON.parse(readFileSync(`${from}/${d.id}.json`, 'utf8')) as { stages: Stage[] }).stages;
    const stages = STAGES.map((r): Stage => { const o = own.find((x) => x.reps === r)!, t = r >= least ? (JSON.parse(readFileSync(fileOf(r, seed), 'utf8')) as Saved)[m]! : o, from_ = (s: Side): Stage => (has(s) && r >= least ? t : o); return { reps: r, back: from_('back').back, tackler: from_('tackler').tackler }; });
    const f = JSON.stringify(trainedFile(d, seed, stages));
    writeFileSync(`${to}/${d.id}.json`, `${f}\n`);
    console.log(`${to}/${d.id}.json ${Math.round(f.length / 1024)} KB`);
  }
}
