import { it } from 'vitest';
import { adCall, adLayer, adLook, adSnapOf, applyPlay, callDefense, DEFAULT_EPA_TABLE, DEFAULT_GAME_CONFIG, defenseLayer, expectedPoints, resolveConfig, runPlay, startSeries, type AdSnap, type DeepPartial, type DefenseCall, type LayeredConfig, type PlaySetup, type SimEvent } from '../../engine/src';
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

it('smarter defense: habits and their answers', { timeout: 7_200_000 }, () => {
  const snaps = Number(process.env.SNAPS ?? 200), on: DeepPartial<LayeredConfig> = { next: { ad: { enabled: true, learn: JSON.parse(process.env.OVER ?? '{}'), look: JSON.parse(process.env.OVERLOOK ?? '{}') } } };
  const L = resolveConfig(base, on).next.ad.learn, state = leagueOf(1), teams = state.league.teams.map((t) => t.id);
  const shown: Record<string, number> = {};
  /** One snap of `playId`; `film` null: the defense hasn't learned. */
  const run = (playId: string, i: number, film: readonly AdSnap[] | null, disguise = false) => {
    const seed = (15838 + Math.imul(i + 1, 2654435761)) >>> 0, down = 1 + (i % 3), ytg = 20 + ((i * 17) % 61), distance = Math.min([10, 7, 4, 2][i % 4]!, ytg);
    const s0 = startSeries(resolveConfig(base)), series = { ...s0, drive: { ...s0.drive, down, distance, yardsToGoal: ytg } };
    const setup: PlaySetup = { seed, down, distance, yardsToGoal: ytg, spotX: series.drive.spotX };
    let call: DefenseCall = callDefense(setup, base, seed * 7), last: DeepPartial<LayeredConfig> = {};
    if (film) {
      const r = adCall(film, setup, base, L, call, seed);
      call = r.call;
      last = adLayer(r.read, resolveConfig(base, defenseLayer(call), on), setup) ?? {};
    }
    const keyed = resolveConfig(base, defenseLayer(call), on, last);
    const look = disguise ? adLook({ config: keyed, setup, seed, passShare: 0.6 }) : null;
    if (look) shown[look.id] = (shown[look.id] ?? 0) + 1;
    const cfg = look ? resolveConfig(base, defenseLayer(call), on, last, look.layer) : keyed;
    const home = teams[i % teams.length]!, away = teams[(i * 7 + 3) % teams.length]!, ln = matchLineups(state, home, home === away ? teams[(i + 1) % teams.length]! : away)!;
    const pkg = cfg.formation.defensePackageId, p = withPersonnel(cfg, setup, lineupFor(ln[0], 'offense', setup, pkg), lineupFor(ln[1], 'defense', setup, pkg)), events: SimEvent[] = [];
    const end = runPlay({ config: cfg, setup: p.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => (events.push(...s.events), []), log: false }).state;
    events.push(...end.events);
    const after = applyPlay(series, end, cfg), out = after.last?.outcome, d = after.drive, ep = expectedPoints(DEFAULT_EPA_TABLE, d.down, d.distance, d.yardsToGoal);
    const epa = (out === 'touchdown' ? 6.95 : out === 'safety' ? -2 : d.offense === series.drive.offense ? ep : -ep) - expectedPoints(DEFAULT_EPA_TABLE, down, distance, ytg);
    return { epa, yds: end.result!.yards, snap: adSnapOf(end, events, setup, playId, cfg) };
  };
  const rows: string[] = [], from = Number(process.env.FROM ?? 50_000);
  const cell = (plays: string[], film: readonly AdSnap[] | null, from: number, disguise = false) => {
    let epa = 0, yds = 0, sq = 0;
    for (let i = 0; i < snaps; i++) { const r = run(plays[i % plays.length]!, from + i, film, disguise); epa += r.epa; sq += r.epa * r.epa; yds += r.yds; }
    const m = epa / snaps;
    return { epa: m, yds: yds / snaps, se: Math.sqrt((sq / snaps - m * m) / snaps) };
  };
  // The habit against itself, a run into every lean (the price of sitting on a pass) and passes into a lean on the run; `ALL=1` for every pair.
  const want = (habit: string, k: string) => !!process.env.ALL || habit === k || k === 'run' || (habit === 'run' && (k === 'medium' || k === 'deep'));
  const habits = Object.keys(HABITS).filter((h) => !process.env.ONLY || process.env.ONLY.split(',').includes(h));
  const off = Object.fromEntries(Object.entries(HABITS).filter(([k]) => !!process.env.LOOK || habits.some((h) => want(h, k))).map(([k, p]) => [k, cell(p, null, from)]));
  rows.push(`${'film \\ call'.padEnd(14)}${Object.keys(off).map((k) => k.padStart(18)).join('')}`, `${'(not learning)'.padEnd(14)}${Object.values(off).map((c) => `${c.epa.toFixed(2)} ${c.yds.toFixed(1)}y`.padStart(18)).join('')}`);
  // `LOOK=1`: the disguises alone (no film), at whatever rate `OVERLOOK` sets.
  if (process.env.LOOK) rows.push(`${'(disguise)'.padEnd(14)}${Object.keys(off).map((k) => { const c = cell(HABITS[k]!, [], from, true); return `${(c.epa - off[k]!.epa).toFixed(2)} ${(c.yds - off[k]!.yds).toFixed(1)}y`.padStart(18); }).join('')}  ${JSON.stringify(shown)}`);
  for (const habit of habits) {
    const plays = HABITS[habit]!, film: AdSnap[] = [];
    // A game's worth of the habit (16 snaps), as the defense saw it.
    for (let i = 0; i < 16; i++) { const s = run(plays[i % plays.length]!, i, film).snap; if (s) film.push(s); }
    rows.push(`${habit.padEnd(14)}${Object.keys(off).map((k) => { if (!want(habit, k)) return '·'.padStart(18); const c = cell(HABITS[k]!, film, from); return `${(c.epa - off[k]!.epa).toFixed(2)} ${(c.yds - off[k]!.yds).toFixed(1)}y`.padStart(18); }).join('')}`);
  }
  console.log(rows.join('\n'), `\nse of a cell's EPA ${Object.entries(off).map(([k, c]) => `${k} ${c.se.toFixed(2)}`).join(', ')}`);
});
