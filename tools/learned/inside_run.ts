/**
 * Does what a back learned one on one hold up behind a line? The same minds, men and situations in the drill and in the
 * inside run off the core look; everyone else is today's AI.
 *
 *   node dist/inside_run.mjs 1 2 3        # seeds trained by tools/learned/train_stages.ts (OUT, N, PLAY as env)
 *
 * In the drill he meets the tackler of his own seed after 5,000 reps. In the run each row is the same back; "AI" is today's.
 * Bundle as train_stages.ts is.
 */
import { readFileSync } from 'node:fs';
import { DEFAULT_GAME_CONFIG, nextFloat, resolveConfig, step, type PlaySetup, type ResolvedConfig } from '../../engine/src';
import { coreLayer, coreMenOf, lineUpCore, type CorePart } from '../../src/game/learned/core_plays';
import type { Assignment, Side } from '../../src/game/learned/drill';
import { DRILLS } from '../../src/game/learned/drills';
import { Team, type Learned } from '../../src/game/learned/full/team';
import { engineLayers } from '../../src/game/learned/layers';
import { LEARN, Learner } from '../../src/game/learned/learn';
import type { Net } from '../../src/game/learned/net';
import { outcomeOf } from '../../src/game/learned/record';
import { brainDriver, playRep } from '../../src/game/learned/rep';
import { COACH, freshNets, mindOf, readKept, wanderAt } from '../../src/game/learned/session';
import { goalSituation } from '../../src/game/learned/situation';

const d = DRILLS.find((x) => x.id === 'learned_oklahoma')!, seeds = process.argv.slice(2).map(Number), N = Number(process.env.N ?? '200'), play = process.env.PLAY ?? 'insideZone', dir = process.env.OUT ?? 'dist/learned';
const GOALS = [1, 4, 10], STAGES = [0, 100, 1000, 5000, 20_000], PARTS: CorePart[] = ['lines', 'lines_backers', 'full'];
const mindsOf = (seed: number): Map<number, Record<Side, Net>> => {
  const k = readKept(JSON.parse(readFileSync(`${dir}/learned_oklahoma_${seed}.json`, 'utf8')), d)!;
  return new Map([[0, freshNets(seed, COACH.hidden, d)], ...k.stages.filter((s) => s.reps > 0).map((s) => [s.reps, { back: mindOf(s.back, 'back', d)!, tackler: mindOf(s.tackler, 'tackler', d)! }] as [number, Record<Side, Net>])]);
};
const made = new Map<string, ResolvedConfig>();
const configOf = (part: CorePart): ResolvedConfig => { let c = made.get(part); if (!c) made.set(part, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(play, 'zone', part)))); return c; };

interface Score { made: number; yards: number; epa: number; n: number }
const none = (): Score => ({ made: 0, yards: 0, epa: 0, n: 0 });
const add = (s: Score, ok: boolean, yards: number, epa: number): void => { s.n++; s.made += ok ? 1 : 0; s.yards += yards; s.epa += epa; };
const say = (s: Score): string => `${Math.round((100 * s.made) / s.n)}%, ${(s.yards / s.n).toFixed(1)} yds, ${(s.epa / s.n).toFixed(2)}`;

/** One inside run with this back (null: today's AI). Yards are counted to 25, where the drill's lane ends. */
function run(seed: number, part: CorePart, goal: number, net: Net | null, ask: Assignment, into: Score[]): void {
  const sit = goalSituation(goal), config = configOf(part), pair = d.draw(seed, sit).pair, at: PlaySetup = { down: sit.down, distance: sit.distance, yardsToGoal: sit.yardsToGoal, seed };
  const id = coreMenOf(lineUpCore(config, at, play)).RB!;
  let s = lineUpCore(config, { ...at, ratings: { [id]: pair.back.ratings }, bodies: { [id]: pair.back.body } }, play);
  const man: Learned | null = net && { ask, mind: (m, side) => (m === 'tackle' && side === 'back' ? net : null), wander: 0, learns: false };
  const team = man && new Team(config, sit, { [id]: man }, seed);
  s = step(s, [...(team?.take(s) ?? []), { type: 'snap' }], config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, [...(team?.orders(s) ?? [])], config);
  const o = outcomeOf(s, sit);
  for (const t of into) add(t, o.yards >= goal && !o.turnover, Math.min(25, o.yards), o.epa);
}

/** Then he practices in the run itself, against today's AI: a drill-taught back and one who starts there empty. Rows by snaps practiced. */
function practice(seed: number, net: Net, part: CorePart, snaps: number, from: number, had: number, learner: Learner, draw: () => number): void {
  for (let n = from; n < from + snaps; n++) {
    const sit = goalSituation(GOALS[n % GOALS.length]!), config = configOf(part), rs = (seed * 1_000_003 + n) >>> 0, ask = (['epa', 'q25', 'q50', 'q75', 'line'] as const)[Math.floor(n / GOALS.length) % 5]!;
    const pair = d.draw(rs, sit).pair, at: PlaySetup = { down: sit.down, distance: sit.distance, yardsToGoal: sit.yardsToGoal, seed: rs };
    const id = coreMenOf(lineUpCore(config, at, play)).RB!;
    let s = lineUpCore(config, { ...at, ratings: { [id]: pair.back.ratings }, bodies: { [id]: pair.back.body } }, play);
    const team = new Team(config, sit, { [id]: { ask, mind: (m, side) => (m === 'tackle' && side === 'back' ? net : null), wander: wanderAt(had + n), learns: true } }, rs, draw);
    s = step(s, [...team.take(s), { type: 'snap' }], config);
    for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, [...team.orders(s)], config);
    for (const x of team.end(s)) if (x.matchup === 'tackle' && x.side === 'back') learner.add(x.trace);
    for (let k = 0; k < (n < COACH.earlyReps ? 3 : n % 5 === 0 ? 2 : 1); k++) learner.step(draw);
  }
}
if (process.env.TRAIN) {
  const part = process.env.TRAIN as CorePart, steps = [0, 500, 1000, 2000, 5000];
  console.log(`${play}, practicing in "${part}" against today's AI, ${N} fresh snaps a goal a seed, goals ${GOALS.join(', ')}, seeds ${seeds.join(', ')}, full assignment: reached the line, yards (counted to 25), EPA.\n\n| Snaps practiced in the run | From the drill (5,000 reps) | From empty |\n|---|---|---|`);
  const men = seeds.map((seed) => [mindsOf(seed).get(5000)!.back, freshNets(seed, COACH.hidden, d).back].map((net, k) => {
    let r = (seed * 77 + k) >>> 0;
    return { net, had: k === 0 ? 5000 : 0, learner: new Learner(net, 'back', { ...LEARN, keep: COACH.keep, rate: k === 0 ? 5e-4 : COACH.rate, refresh: 200 }), draw: () => { const x = nextFloat(r); r = x.state; return x.value; } };
  }));
  for (let i = 0; i < steps.length; i++) {
    const cells = [none(), none()], per = [0, 1].map(() => seeds.map(none));
    seeds.forEach((seed, k) => men[k]!.forEach((m, j) => {
      if (i > 0) practice(seed, m.net, part, steps[i]! - steps[i - 1]!, steps[i - 1]!, m.had, m.learner, m.draw);
      for (const goal of GOALS) for (let n = 0; n < N; n++) run(910_000_000 + n, part, goal, m.net, 'line', [cells[j]!, per[j]![k]!]);
    }));
    console.log(`| ${steps[i]} | ${cells.map((c, j) => `${say(c)} (${per[j]!.map((p) => Math.round((100 * p.made) / p.n)).join('/')})`).join(' | ')} |`);
  }
  process.exit(0);
}

console.log(`${play}, ${N} snaps a goal a seed, goals ${GOALS.join(', ')}, seeds ${seeds.join(', ')}. Each cell: reached the line, yards (counted to 25), EPA.\n`);
for (const ask of ['line', 'epa'] as const) {
  console.log(`**${ask === 'line' ? 'Full assignment' : 'EPA only'}**\n\n| Back | Drill | ${PARTS.join(' | ')} |\n|---|---|${PARTS.map(() => '---|').join('')}`);
  const minds = seeds.map(mindsOf);
  for (const at of [...STAGES, null]) {
    const cells = [none(), ...PARTS.map(none)], per = seeds.map(() => PARTS.map(none));
    seeds.forEach((seed, k) => { for (const goal of GOALS) for (let i = 0; i < N; i++) {
      const rs = 910_000_000 + i, net = at === null ? null : minds[k]!.get(at)!.back;
      if (net) { const sit = goalSituation(goal), x = playRep(rs, d.draw(rs, sit), (c) => ({ back: brainDriver(net, c, rs), tackler: brainDriver(minds[k]!.get(5000)!.tackler, c, rs) }), { back: ask, tackler: ask }, d); add(cells[0]!, x.made, Math.min(25, x.yards), x.epa); }
      if (at !== null || k === 0) PARTS.forEach((p, j) => run(rs, p, goal, net, ask, [cells[j + 1]!, per[k]![j]!]));
    } });
    console.log(`| ${at ?? 'Today’s AI'} | ${at === null ? '' : say(cells[0]!)} | ${PARTS.map((_, j) => `${say(cells[j + 1]!)}${at === null ? '' : ` (${per.map((p) => `${Math.round((100 * p[j]!.made) / p[j]!.n)}`).join('/')})`}`).join(' | ')} |`);
  }
  console.log('');
}
