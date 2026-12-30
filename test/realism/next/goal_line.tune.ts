import { it } from 'vitest';
import { DEFAULT_PLAYS, RECEIVER_SLOTS, applyPlay, createPlay, step, type DeepPartial, type LayeredConfig, type MoveKind } from '../../../engine/src';
import { matchLineups } from '../../../src/franchise';
import { nextPlay, type GameState } from '../../../src/game';
import { difficultyLayer } from '../../../src/game/difficulty';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../../src/game/run_realism';
import { base, situation } from '../../game/difficulty_harness';
import { leagueOf } from '../harness';
import { featureLayers } from './measure';
import { DEEP_READER, ORDINARY, READER, offenseScript, type CarryHabit, type Person } from './person';

// Short yardage and the try, by habit: how often each play and habit gets there from `YTG` with `TOGO` to go on fourth down (docs/decisions/money_goal_line.md).
// `YTG=2 TOGO=2 SNAPS=60 KIND=run OVER='{"next":{"rf":{"edge":{"cornerNearGoal":true}}}}' npm run tune -- test/realism/next/goal_line`.
const env = process.env, YTG = Number(env['YTG'] ?? 2), TOGO = Number(env['TOGO'] ?? 2), SNAPS = Number(env['SNAPS'] ?? 60), CONFIRM = Number(env['CONFIRM'] ?? 600), KEEP = Number(env['KEEP'] ?? 8);
const over = JSON.parse(env['OVER'] ?? '{}') as DeepPartial<LayeredConfig>, ready = featureLayers(env['FEATURES'] ?? 'ready');
const CARRIES: CarryHabit[] = [{ kind: 'thumb' }, { kind: 'straight' }, { kind: 'edge', insideYds: 4 }, ...(['truck', 'juke', 'spin', 'hurdle'] as MoveKind[]).map((move): CarryHabit => ({ kind: 'move', move, timed: true }))];
const thumb: CarryHabit = { kind: 'thumb' };
const PASSERS: Person[] = [
  ORDINARY, { id: 'deep', pass: DEEP_READER, carry: thumb }, { id: 'keep', pass: { kind: 'keep', atMs: 0 }, carry: thumb },
  ...RECEIVER_SLOTS.flatMap((slot) => [500, 800, 1100, 1500].map((atMs): Person => ({ id: `${slot} at ${atMs}`, pass: { kind: 'rote', slot, atMs }, carry: thumb }))),
];

it('short yardage, by habit', { timeout: 7_200_000 }, () => {
  const f = leagueOf(1), teams = f.league.teams.map((t) => t.id);
  const made = (playId: string, type: 'run' | 'pass', person: Person, from: number, n: number, seed: number): number => {
    let ok = 0;
    for (let i = from; i < from + n; i++) {
      const home = teams[i % teams.length]!, pick = teams[(i * 7 + 3) % teams.length]!, g0 = situation(i, seed, 0);
      const g: GameState = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, down: 4, distance: TOGO, yardsToGoal: YTG } } };
      const np = nextPlay(g, base, null, matchLineups(f, home, pick === home ? teams[(i + 1) % teams.length]! : pick), [difficultyLayer(base, { run: 'pro', pass: 'pro' }, type, 'offense'), runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), ...ready, over]);
      const script = offenseScript(person);
      let s = step(step(createPlay(np.config, np.setup), [{ type: 'callPlay', playId }], np.config), [{ type: 'snap' }], np.config);
      while (s.phase === 'live') s = step(s, script(s, np.config), np.config);
      const out = applyPlay(g.series, s, np.config).last?.outcome;
      if (out === 'touchdown' || out === 'firstDown') ok++;
    }
    return ok / n;
  };
  const cells = DEFAULT_PLAYS.entries.filter((p) => !env['KIND'] || env['KIND'] === p.type)
    .flatMap((p) => (p.type === 'run' ? CARRIES.map((carry): Person => ({ id: Object.values(carry).join(' '), pass: READER, carry })) : PASSERS).map((who) => ({ p, who })));
  const first = cells.map((c) => ({ c, x: made(c.p.id, c.p.type, c.who, 0, SNAPS, 101) })).sort((a, b) => b.x - a.x);
  const out = [`${TOGO} to go from the ${YTG}: ${cells.length} habits, mean ${(first.reduce((n, r) => n + r.x, 0) / first.length).toFixed(3)}; the top ${KEEP} on fresh snaps`];
  for (const r of first.slice(0, KEEP)) { const y = made(r.c.p.id, r.c.p.type, r.c.who, 10_000, CONFIRM, 5101); out.push(`${`${r.c.p.id}: ${r.c.who.id}`.padEnd(34)} search ${r.x.toFixed(2)}  fresh ${y.toFixed(3)} ±${Math.sqrt((y * (1 - y)) / CONFIRM).toFixed(3)}`); }
  console.log(out.join('\n'));
});
