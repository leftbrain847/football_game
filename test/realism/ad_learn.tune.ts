import { it } from 'vitest';
import { adCall, adLayer, adSnapOf, applyPlay, callDefense, DEFAULT_EPA_TABLE, DEFAULT_GAME_CONFIG, defenseLayer, expectedPoints, resolveConfig, runPlay, startSeries, type AdSnap, type DeepPartial, type DefenseCall, type LayeredConfig, type PlaySetup, type SimEvent } from '../../engine/src';
import { leagueOf } from './harness';
import { lineupFor, matchLineups, withPersonnel } from '../../src/franchise';

/**
 * Smarter defense (docs/decisions/next_ad.md): an offense that keeps calling one kind of play, against a defense that has
 * learned it and one that hasn't (`off`), then the answer to each lean. The engine's own QB throws, neutral league
 * lineups, no difficulty: not a person. `SNAPS=300 npm run tune -- test/realism/ad_learn` (`OVER='{...}'` over
 * `next.ad.learn`).
 */
const base = DEFAULT_GAME_CONFIG;
const HABITS: Record<string, string[]> = { run: ['insideZone', 'power', 'outsideZone', 'draw'], short: ['slants', 'stick', 'curlFlat'], medium: ['mesh', 'smash', 'drive'], deep: ['fourVerticals'], fake: ['paBoot'], onePlay: ['slants'] };
const PROBES: Record<string, string[]> = { ...HABITS };

it('smarter defense: habits and their answers', { timeout: 7_200_000 }, () => {
  const snaps = Number(process.env.SNAPS ?? 200), on: DeepPartial<LayeredConfig> = { next: { ad: { enabled: true, learn: JSON.parse(process.env.OVER ?? '{}') } } };
  const L = resolveConfig(base, on).next.ad.learn, state = leagueOf(1), teams = state.league.teams.map((t) => t.id);
  /** One snap of `playId`; `film` null: the defense hasn't learned. */
  const run = (playId: string, i: number, film: readonly AdSnap[] | null) => {
    const seed = (15838 + Math.imul(i + 1, 2654435761)) >>> 0, down = 1 + (i % 3), ytg = 20 + ((i * 17) % 61), distance = Math.min([10, 7, 4, 2][i % 4]!, ytg);
    const s0 = startSeries(resolveConfig(base)), series = { ...s0, drive: { ...s0.drive, down, distance, yardsToGoal: ytg } };
    const setup: PlaySetup = { seed, down, distance, yardsToGoal: ytg, spotX: series.drive.spotX };
    let call: DefenseCall = callDefense(setup, base, seed * 7), last: DeepPartial<LayeredConfig> = {};
    if (film) {
      const r = adCall(film, setup, base, L, call, seed);
      call = r.call;
      last = adLayer(r.read, resolveConfig(base, defenseLayer(call), on), setup) ?? {};
    }
    const cfg = resolveConfig(base, defenseLayer(call), on, last);
    const home = teams[i % teams.length]!, away = teams[(i * 7 + 3) % teams.length]!, ln = matchLineups(state, home, home === away ? teams[(i + 1) % teams.length]! : away)!;
    const pkg = cfg.formation.defensePackageId, p = withPersonnel(cfg, setup, lineupFor(ln[0], 'offense', setup, pkg), lineupFor(ln[1], 'defense', setup, pkg)), events: SimEvent[] = [];
    const end = runPlay({ config: cfg, setup: p.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => (events.push(...s.events), []), log: false }).state;
    events.push(...end.events);
    const after = applyPlay(series, end, cfg), out = after.last?.outcome, d = after.drive, ep = expectedPoints(DEFAULT_EPA_TABLE, d.down, d.distance, d.yardsToGoal);
    const epa = (out === 'touchdown' ? 6.95 : out === 'safety' ? -2 : d.offense === series.drive.offense ? ep : -ep) - expectedPoints(DEFAULT_EPA_TABLE, down, distance, ytg);
    return { epa, yds: end.result!.yards, snap: adSnapOf(end, events, setup, playId, cfg) };
  };
  const rows: string[] = [];
  const cell = (plays: string[], film: readonly AdSnap[] | null, from: number) => {
    let epa = 0, yds = 0, sq = 0;
    for (let i = 0; i < snaps; i++) { const r = run(plays[i % plays.length]!, from + i, film); epa += r.epa; sq += r.epa * r.epa; yds += r.yds; }
    const m = epa / snaps;
    return { epa: m, yds: yds / snaps, se: Math.sqrt((sq / snaps - m * m) / snaps) };
  };
  const off = Object.fromEntries(Object.entries(PROBES).map(([k, p]) => [k, cell(p, null, 5000)]));
  rows.push(`${'film \\ call'.padEnd(12)}${Object.keys(PROBES).map((k) => k.padStart(16)).join('')}`, `${'(not learning)'.padEnd(12)}${Object.values(off).map((c) => `${c.epa.toFixed(2)} ${c.yds.toFixed(1)}y`.padStart(16)).join('')}`);
  for (const [habit, plays] of Object.entries(HABITS)) {
    // A game's worth of the habit (16 snaps), as the defense saw it.
    const film: AdSnap[] = [];
    for (let i = 0; i < 16; i++) { const s = run(plays[i % plays.length]!, i, film).snap; if (s) film.push(s); }
    rows.push(`${habit.padEnd(12)}${Object.entries(PROBES).map(([k, p]) => { const c = cell(p, film, 5000); return `${(c.epa - off[k]!.epa).toFixed(2)} ${(c.yds - off[k]!.yds).toFixed(1)}y`.padStart(16); }).join('')}`);
  }
  console.log(rows.join('\n'), `\nse of a cell's EPA about ${off.run!.se.toFixed(2)} (run) ${off.short!.se.toFixed(2)} (short)`);
});
