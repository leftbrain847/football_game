/**
 * Does what the at-the-ball drill teaches hold in a real pass play? Today's AI plays the six core passes, zone and man;
 * only while the ball is up do the man it is for and the man matched with him use their drill minds. The same snaps and
 * the same throws for every row.
 *
 *   PART=no_lines|full N=40 ASK=line|epa node dist/at_ball_in_play.mjs [a trainer's save of another seed]
 * (bundle with esbuild, `--alias:3d_engine=./vendor/3d_engine`)
 */
import { readFileSync } from 'node:fs';
import { DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayState, type ResolvedConfig } from '../../engine/src';
import { decide, rollFor } from '../../src/game/learned/brain';
import { CORE_PLAYS, coreLayer, lineUpCore, type CoreDefenseId, type CorePart } from '../../src/game/learned/core_plays';
import { SIDES, type Assignment, type Men, type Sent, type Side } from '../../src/game/learned/drill';
import { DRILLS } from '../../src/game/learned/drills';
import { engineLayers } from '../../src/game/learned/layers';
import { matchesAt } from '../../src/game/learned/record';
import { freshNets, mindOf, type Nets, type Stage } from '../../src/game/learned/session';

const D = DRILLS.find((d) => d.id === 'at_the_ball')!, N = Number(process.env.N ?? '40'), part = (process.env.PART ?? 'no_lines') as CorePart, ask = (process.env.ASK ?? 'line') as Assignment;
const file = JSON.parse(readFileSync(process.argv[2] ?? 'src/game/learned/trained/at_the_ball.json', 'utf8')) as { stages: Stage[] };
const minds = new Map<number, Nets>([[0, freshNets(1, undefined, D)]]);
for (const s of file.stages) if (s.reps > 0) minds.set(s.reps, { back: mindOf(s.back, 'back', D)!, tackler: mindOf(s.tackler, 'tackler', D)! });
type Level = number | 'ai';
const sit = { down: 2, distance: 8, yardsToGoal: 60 }, configs = new Map<string, ResolvedConfig>();
const configOf = (id: string, d: CoreDefenseId): ResolvedConfig => { const k = `${id}${d}`; let c = configs.get(k); if (!c) configs.set(k, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(id, d, part)))); return c; };
const up = (s: PlayState): boolean => s.phase === 'live' && s.ball.status === 'inFlight' && !s.ball.lateral && !s.yac;

/** One snap: was it thrown, and was it caught or picked? */
function snap(id: string, d: CoreDefenseId, k: number, level: Record<Side, Level>): { thrown: boolean; caught: boolean; picked: boolean } {
  const config = configOf(id, d), scene = { config, sit, drill: D, asks: { back: ask, tackler: ask } };
  let s = step(lineUpCore(config, { ...sit, seed: 5000 + k }, id), [{ type: 'snap' }], config), men: Men | null = null, caught = false, looks = 0;
  const last: Record<Side, number | null> = { back: null, tackler: null }, driven = SIDES.filter((x) => level[x] !== 'ai');
  for (let i = 0; i < 500 && s.phase !== 'resolved'; i++) {
    const out: Sent[] = [];
    if (up(s)) {
      if (!men) {
        const back = s.ball.status === 'inFlight' ? s.ball.targetId : '', vs = matchesAt(s, config).by[back]?.vs;
        if (!vs) return { thrown: false, caught: false, picked: false };
        men = { back, tackler: vs };
        // Taken on the tick the ball goes up, going the way they were; the first look is the next tick.
        for (const x of driven) { const v = s.disks.find((m) => m.id === men![x])!.vel, n = Math.sqrt(v.x * v.x + v.y * v.y); out.push({ type: 'mind', id: men[x], go: n > 0.1 ? { x: v.x / n, y: v.y / n } : { x: 0, y: 0 } }); }
      } else if (looks++ % 2 === 0) for (const x of driven) {
        const o = decide(minds.get(level[x] as number)![x], s, scene, x, rollFor(k, s.tick, x), last[x], undefined, men).option;
        last[x] = o;
        out.push(...D.inputs(s, scene, x, o, men));
      }
    } else if (s.minds) for (const id of Object.keys(s.minds)) out.push({ type: 'mindOff', id });
    const was = up(s);
    s = step(s, out, config);
    if (was && s.yac) caught = true;
  }
  const r = s.result;
  return { thrown: !!men, caught: caught || (r?.reason === 'arrival' && r.kind === 'receiverWins'), picked: r?.reason === 'arrival' && r.kind === 'defenderWins' };
}

const stages = [...minds.keys()], rows: [Level, Level][] = [['ai', 'ai'], ...stages.map((n): [Level, Level] => [n, 'ai']), ...stages.map((n): [Level, Level] => ['ai', n]), ...stages.map((n): [Level, Level] => [n, n])];
console.log('| receiver | defender | thrown | caught | picked |\n|---|---|---|---|---|');
for (const [back, tackler] of rows) {
  let thrown = 0, caught = 0, picked = 0;
  for (const p of CORE_PLAYS) if (p.type === 'pass') for (const d of ['zone', 'man'] as const) for (let k = 0; k < N; k++) { const x = snap(p.id, d, k, { back, tackler }); thrown += x.thrown ? 1 : 0; caught += x.caught ? 1 : 0; picked += x.picked ? 1 : 0; }
  const name = (l: Level): string => (l === 'ai' ? 'today’s AI' : String(l));
  console.log(`| ${name(back)} | ${name(tackler)} | ${thrown} | ${((100 * caught) / thrown).toFixed(0)}% | ${((100 * picked) / thrown).toFixed(1)}% |`);
}
