import { it } from 'vitest';
import { CARRIERS, KEEPERS, carryScript } from './carry';
import { measureCell, row, type CellSpec, type Tally } from './measure';
import { ORDINARY } from './person';

// The money-play hunt for the ground: every run, every way to carry it and every move (`KIND=run`), and the passer who
// keeps it (`KIND=keep`: every pass play by every way to keep it), ranked by expected points on a second set of snaps.
// `FEATURES=ready SNAPS=60 KEEP=30 SHARD=0/2 npm run tune -- test/realism/next/money_run`. `PLAYS`, `CARRY` and
// `KEEPER` narrow it; `AT='{"down":3,"distance":1,"yardsToGoal":50}'` plays one spot, `SLOT=X` hands it to that man. A whole game against a defense that learns: `run_game.tune.ts`.
const env = process.env, list = (k: string, all: string[]): string[] => env[k]?.split(',') ?? all;
const SNAPS = Number(env.SNAPS ?? 60), KEEP = Number(env.KEEP ?? 30), CONFIRM = Number(env.CONFIRM ?? SNAPS * 5), SEED = Number(env.SEED ?? 301);
const [SHARD, OF] = (env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
const RUNS = ['insideZone', 'outsideZone', 'power', 'sweep', 'toss', 'counter', 'draw', 'jetSweep', 'endAround', 'reverse', 'qbDraw', 'qbSneak', 'readOption'];
const PASSES = ['slants', 'fourVerticals', 'mesh', 'smash', 'paBoot', 'stick', 'curlFlat', 'drive', 'rpoGlance', 'rpoStick', 'rbScreen', 'bubbleScreen'];
const FRESH_FROM = 20_000;

it('money runs', { timeout: 7_200_000 }, () => {
  const run = (env.KIND ?? 'run') === 'run';
  const cells = list('PLAYS', run ? RUNS : PASSES).flatMap((playId) => list('KEEPER', run ? (playId === 'readOption' ? ['keep 0', 'keep 500', 'none'] : ['none']) : Object.keys(KEEPERS).filter((k) => k !== 'none'))
    .flatMap((keeper) => list('CARRY', run ? Object.keys(CARRIERS) : ['thumb', 'daylight', 'day+best', 'pitch 200 20', 'pitch 500 8', 'wide 1 5', 'wide -1 5']).map((carry) => ({ playId, keeper, carry }))));
  const spec = (c: (typeof cells)[number]): CellSpec => ({ playId: c.playId, type: run ? 'run' : 'pass', person: ORDINARY, script: () => carryScript(c.keeper, c.carry), features: env.FEATURES ?? 'ready', level: (env.LEVEL ?? 'pro') as NonNullable<CellSpec['level']>, extra: JSON.parse(env.OVER ?? '{}'), ...(env.AT ? { spot: JSON.parse(env.AT) } : {}), ...(env.SLOT ? { carrier: env.SLOT as NonNullable<CellSpec['carrier']> } : {}) });
  const mean = (t: Tally): number => t.epa / t.n;
  const first = cells.filter((_, k) => k % OF === SHARD).map((c) => ({ c, t: measureCell(spec(c), SNAPS, SEED) })).sort((a, b) => mean(b.t) - mean(a.t));
  const kept = first.slice(0, KEEP).map(({ c, t }) => ({ c, was: mean(t), t: measureCell(spec(c), CONFIRM, SEED + 5000, FRESH_FROM) })).sort((a, b) => mean(b.t) - mean(a.t));
  const all = first.reduce((a, x) => a + mean(x.t), 0) / Math.max(1, first.length);
  console.log([`${first.length} habits, mean EPA ${all.toFixed(3)}; the top ${kept.length} on fresh snaps`, ...kept.map((k) => `${row(`${k.c.playId}: ${k.c.keeper === 'none' ? '' : `${k.c.keeper}, `}${k.c.carry}`, k.t)}  search ${k.was.toFixed(2)}`)].join('\n'));
});
