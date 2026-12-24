/**
 * How Smarter offense was measured (docs/decisions/next_offense.md); not a test. Run from the repo root:
 *   npx esbuild test/game/next/ao_measure.ts --bundle --platform=node --format=cjs --alias:3d_engine=./vendor/3d_engine --outfile=/tmp/ao.js
 *   node /tmp/ao.js edge 480          the play x coverage table (expected points a snap)
 *   node /tmp/ao.js games 200 cover3  whole games, the usual caller against this one, you calling one thing all day
 *   node /tmp/ao.js drill 500         two-minute drives, down five: how often they score
 *   node /tmp/ao.js weak 400 CB1      rosters, your man at that spot rated 15: the read off (`matchup.pull` 0) against on
 * Neutral players (but for `weak`), engine plays, five-minute quarters. The `man` and `share` tables came from single
 * snaps of each pass with one man's ratings changed (docs/decisions/next_offense.md).
 */
import { applyPlay, callDefense, COVERAGE_TYPES, deepMerge, DEFAULT_EPA_TABLE, DEFAULT_GAME_CONFIG, defenseLayer, expectedPoints, playSetupOf, resolveConfig, runPlay, startSeries, type GameConfig, type SimEvent } from '../../../engine/src';
import { DEFAULT_DEFENSE_CALLS, yourDefenseCall, type DefensivePlay } from '../../../src/game/defense';
import { LiveLog } from '../../../src/game/live_log';
import { smartPlay } from '../../../src/game/next/ao_calls';
import { finishPlay, newGame, nextPlay, playSeed, theirCall, type GameState, type Lineups } from '../../../src/game/session';
import { generateFranchise, matchLineups } from '../../../src/franchise';
import type { ChartSlot } from '../../../src/franchise/chart';
import { COL } from '../../../src/league/playlog';

const base: GameConfig = DEFAULT_GAME_CONFIG, cfg = resolveConfig(base), D = DEFAULT_DEFENSE_CALLS.plays;
const flow = { drivesPerTeam: 99, theirDrives: 99, snapLimit: 9999 };
const by = (id: string): DefensivePlay => D.find((p) => p.id === id)!;
const mixed = (g: GameState): DefensivePlay => D[(Math.imul(playSeed(g) ^ 77, 2654435761) >>> 8) % D.length]!;
/** What you call: one thing all day, anything at random, by distance, or nothing (the computer coordinator). */
const habit = (name: string) => (g: GameState): DefensivePlay | null => {
  const d = g.series.drive.distance;
  return name === 'coach' ? null : name === 'mixed' ? mixed(g) : name === 'situational' ? by(d <= 3 ? 'runBlitz' : d >= 8 ? 'quarters' : 'cover3') : by(name);
};
const se = (sum: number, squares: number, n: number): number => Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2) / n);

/** One snap of theirs (or yours, simmed): the call, the play, the log. */
function snap(g: GameState, log: LiveLog, smart: boolean, def: (g: GameState) => DefensivePlay | null, lineups: Lineups = null, b: GameConfig = base): { g: GameState; row: number; td: boolean } {
  const theirs = g.series.drive.offense === 1, id = theirs && smart ? smartPlay(g, b, null, log.wh, lineups).playId : theirCall(g, base);
  const p = theirs ? def(g) : null, seed = playSeed(g), np = nextPlay(g, base, p ? yourDefenseCall(p, playSetupOf(g.series, seed), base, seed) : null, lineups, [], true);
  log.begin();
  const events: SimEvent[] = [];
  const { state } = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  events.push(...state.events);
  const f = finishPlay(g, state, id, np.config, flow, { events, onField: np.onField });
  return { g: f.game, row: log.snap(g, np, id, state, events, f.game), td: f.record.outcome === 'touchdown' };
}
const logOf = (g: GameState): LiveLog => new LiveLog({ seed: g.seed, home: 'a', away: 'b', engine: [base] });

function edge(n: number): void {
  const spots = [[1, 10, 65, 24], [2, 6, 55, 29], [3, 8, 60, 26.6], [1, 10, 40, 29], [2, 9, 72, 24], [3, 4, 48, 26.6]] as const;
  const ep = (d: { down: number; distance: number; yardsToGoal: number }): number => expectedPoints(DEFAULT_EPA_TABLE, d.down, d.distance, d.yardsToGoal);
  for (const p of base.plays.entries) for (const blitzers of [0, 1, 2]) {
    const row = COVERAGE_TYPES.map((coverage) => {
      let sum = 0;
      for (let k = 0; k < n; k++) {
        const [down, distance, yardsToGoal, spotX] = spots[k % spots.length]!, s0 = startSeries(cfg), s = { ...s0, drive: { ...s0.drive, offense: 0 as const, down, distance, yardsToGoal, spotX } };
        const setup = playSetupOf(s, (k * 2654435761 + 17) >>> 0), c = resolveConfig(base, defenseLayer({ packageId: callDefense(setup, base, setup.seed).packageId, coverage, blitzers }));
        const a = applyPlay(s, runPlay({ config: c, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: p.id } }, { tick: 1, input: { type: 'snap' } }], log: false }).state, c);
        sum += (a.last!.outcome === 'touchdown' ? 6.95 : a.last!.outcome === 'safety' ? -2 : (a.drive.offense === 0 ? 1 : -1) * ep(a.drive)) - ep(s.drive);
      }
      return `${coverage} ${(sum / n).toFixed(2)}`;
    });
    console.log(p.id, `+${blitzers}`, row.join('  '));
  }
}

function games(n: number, name: string): void {
  for (const smart of [false, true]) {
    let snaps = 0, epa = 0, epa2 = 0, tds = 0, tds2 = 0;
    for (let s = 1; s <= n; s++) {
      let g = newGame(s * 7919, base, true), mine = 0;
      const log = logOf(g);
      for (let i = 0; i < 300 && !g.over; i++) {
        const theirs = g.series.drive.offense === 1, r = snap(g, log, smart, habit(name));
        if (theirs) { const e = log.wh.plays[r.row]![COL.epa]! / 100; snaps++; epa += e; epa2 += e * e; if (r.td) mine++; }
        g = r.g;
      }
      tds += mine;
      tds2 += mine * mine;
    }
    console.log(name, smart ? 'smarter' : 'usual  ', `EPA/snap ${(epa / snaps).toFixed(3)} (${se(epa, epa2, snaps).toFixed(3)})`, `TD/game ${(tds / n).toFixed(2)} (${se(tds, tds2, n).toFixed(2)})`, `${snaps} snaps`);
  }
}

function drill(n: number): void {
  for (const [seconds, yardsToGoal, timeouts] of [[110, 72, 2], [60, 60, 1], [30, 50, 0]] as const) for (const smart of [false, true]) {
    let tds = 0;
    for (let i = 0; i < n; i++) {
      const g0 = newGame(i * 7919 + 13, base, true);
      let g: GameState = { ...g0, series: { ...g0.series, score: [5, 0], plays: 60, drive: { offense: 1, down: 1, distance: 10, yardsToGoal, spotX: 26.6, plays: 0 } }, clock: { ...g0.clock!, quarter: 4, secondsLeft: seconds, timeouts: [0, timeouts], running: false, twoMinuteWarned: true } };
      const log = logOf(g);
      for (let k = 0; k < 30; k++) {
        const r = snap(g, log, smart, mixed);
        if (r.td) { tds++; break; }
        g = r.g;
        if (g.over || g.series.drive.offense !== 1 || g.clock!.quarter !== 4 || g.clock!.phase === 'final') break;
      }
    }
    console.log(`${seconds}s, ${yardsToGoal} yd, ${timeouts} timeouts`, smart ? 'smarter' : 'usual  ', `${((100 * tds) / n).toFixed(1)}% score (${(100 * Math.sqrt((tds / n) * (1 - tds / n) / n)).toFixed(1)})`);
  }
}

/** Every copy of player `id` in a lineup (its packages too), his ratings changed. */
const rated = <T>(lineup: T, id: string, r: number): T => JSON.parse(JSON.stringify(lineup), (_k, x: unknown) => {
  const p = x as { id?: unknown; ratings?: Record<string, number> } | null;
  return p && typeof p === 'object' && p.id === id && p.ratings ? { ...p, ratings: { ...p.ratings, speed: r, acceleration: r, coverage: r, awareness: r } } : x;
}) as T;

function weak(n: number, slot: ChartSlot): void {
  const f = generateFranchise(11), t = f.league.teams.map((x) => x.id);
  for (const on of [false, true]) {
    const b: GameConfig = on ? base : deepMerge(base, { next: { ao: { matchup: { pull: 0 } } } });
    let snaps = 0, epa = 0, epa2 = 0, tds = 0;
    for (let i = 0; i < n; i++) {
      const raw = matchLineups(f, t[i % 6]!, t[(i % 6) + 1]!)!, l: Lineups = rated(raw, raw[0].slots[slot][0]!.id, 15);
      let g = newGame(i * 7919 + 5, base, true);
      const log = logOf(g);
      for (let k = 0; k < 300 && !g.over; k++) {
        const r = snap(g, log, true, mixed, l, b);
        if (g.series.drive.offense === 1) { const e = log.wh.plays[r.row]![COL.epa]! / 100; snaps++; epa += e; epa2 += e * e; if (r.td) tds++; }
        g = r.g;
      }
    }
    console.log(slot, on ? 'read on ' : 'read off', `EPA/snap ${(epa / snaps).toFixed(3)} (${se(epa, epa2, snaps).toFixed(3)})`, `TD/game ${(tds / n).toFixed(2)}`);
  }
}

const [what = 'games', n = '60', name = 'cover3'] = process.argv.slice(2);
if (what === 'edge') edge(Number(n)); else if (what === 'drill') drill(Number(n)); else if (what === 'weak') weak(Number(n), name as ChartSlot); else games(Number(n), name);
