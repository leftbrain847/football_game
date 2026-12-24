import { it } from 'vitest';
import { adSpotCall, adSpotLayer, applyPlay, callDefense, DEFAULT_GAME_CONFIG, defenseLayer, resolveConfig, runPlay, startSeries, type AdBoard, type DeepPartial, type LayeredConfig, type PlaySetup } from '../../engine/src';
import { AD_SPOTS, type AdSpotId } from '../../engine/src/config/next/ad_spot';
import { leagueOf } from './harness';
import { epaOf } from './next/measure';
import { lineupFor, matchLineups, withPersonnel } from '../../src/franchise';

/**
 * The defense that knows the spot (docs/decisions/next_ad.md): each spot's snaps with the engine's own call and with the
 * spot played every time, the same snaps. The engine's own QB, neutral league lineups, no difficulty.
 * `SNAPS=600 npm run tune -- test/realism/ad_spot` (`OVER='{...}'` over `next.ad.spot`, `ONLY=sticks`).
 */
const base = DEFAULT_GAME_CONFIG, over = JSON.parse(process.env.OVER ?? '{}');
const on = { next: { ad: { enabled: true, spot: { ...over, rules: Object.fromEntries(AD_SPOTS.map((s) => [s, { ...over.rules?.[s], chance: 1 }])) } } } } as DeepPartial<LayeredConfig>;
const RUNS = ['insideZone', 'power', 'outsideZone', 'draw'], PASSES = ['slants', 'mesh', 'smash', 'curlFlat', 'drive', 'fourVerticals', 'stick'];
const SPOTS: Record<AdSpotId, (i: number) => { down: number; distance: number; yardsToGoal: number; board: AdBoard }> = {
  goal: (i) => ({ down: 1 + (i % 4), distance: 1 + (i % 3), yardsToGoal: 1 + (i % 3), board: { secondsLeft: null, lead: 0 } }),
  prevent: (i) => ({ down: 1 + (i % 3), distance: [10, 7, 4][i % 3]!, yardsToGoal: 40 + ((i * 17) % 40), board: { secondsLeft: 60, lead: -4 } }),
  killClock: (i) => ({ down: 1 + (i % 3), distance: [10, 7, 4][i % 3]!, yardsToGoal: 30 + ((i * 17) % 50), board: { secondsLeft: 120, lead: 4 } }),
  sticks: (i) => ({ down: 3, distance: 7 + (i % 9), yardsToGoal: 25 + ((i * 17) % 50), board: { secondsLeft: null, lead: 0 } }),
};
it('the spot', { timeout: 7_200_000 }, () => {
  const snaps = Number(process.env.SNAPS ?? 300), state = leagueOf(1), teams = state.league.teams.map((t) => t.id), rows: string[] = [];
  for (const spot of AD_SPOTS.filter((s) => !process.env.ONLY || process.env.ONLY.split(',').includes(s))) for (const [kind, plays] of [['runs', RUNS], ['passes', PASSES]] as const) {
    const t = [0, 1].map(() => ({ epa: 0, sq: 0, yds: 0, first: 0, td: 0, big: 0, int: 0 }));
    for (let i = 0; i < snaps; i++) {
      const w = SPOTS[spot](i), seed = (424242 + Math.imul(i + 1, 2654435761)) >>> 0, s0 = startSeries(resolveConfig(base)), series = { ...s0, drive: { ...s0.drive, down: w.down, distance: w.distance, yardsToGoal: w.yardsToGoal } };
      const setup: PlaySetup = { seed, down: w.down, distance: w.distance, yardsToGoal: w.yardsToGoal, spotX: series.drive.spotX }, own = callDefense(setup, base, seed * 7), cfg0 = resolveConfig(base, defenseLayer(own), on);
      const got = adSpotCall(setup, w.board, base, cfg0.next.ad.spot, own, seed)!, layer = adSpotLayer(got.spot, resolveConfig(base, defenseLayer(got.call), on), setup) ?? {};
      if (got.spot !== spot) throw new Error(`${spot}: ${got.spot}`);
      [cfg0, resolveConfig(base, defenseLayer(got.call), on, layer)].forEach((cfg, k) => {
        const home = teams[i % teams.length]!, away = teams[(i * 7 + 3) % teams.length]!, ln = matchLineups(state, home, home === away ? teams[(i + 1) % teams.length]! : away)!, pkg = cfg.formation.defensePackageId;
        const p = withPersonnel(cfg, setup, lineupFor(ln[0], 'offense', setup, pkg), lineupFor(ln[1], 'defense', setup, pkg));
        const end = runPlay({ config: cfg, setup: p.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: plays[i % plays.length]! } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
        const { epa, outcome } = epaOf(series, end, cfg), a = t[k]!;
        a.epa += epa; a.sq += epa * epa; a.yds += end.result!.yards;
        if (outcome === 'touchdown') a.td++;
        if (outcome === 'touchdown' || outcome === 'firstDown') a.first++;
        if (end.result!.yards >= 20) a.big++;
        if (outcome === 'interception') a.int++;
      });
    }
    const f = (a: (typeof t)[0]) => { const m = a.epa / snaps, pc = (x: number) => `${((100 * x) / snaps).toFixed(0)}%`; return `EPA ${m.toFixed(2)} ±${Math.sqrt((a.sq / snaps - m * m) / snaps).toFixed(2)} ${(a.yds / snaps).toFixed(1)}y 1st ${pc(a.first)} td ${pc(a.td)} 20+ ${pc(a.big)} int ${pc(a.int)}`; };
    rows.push(`${`${spot} ${kind}`.padEnd(18)} off ${f(t[0]!)}   on ${f(t[1]!)}`);
  }
  console.log(rows.join('\n'));
});
