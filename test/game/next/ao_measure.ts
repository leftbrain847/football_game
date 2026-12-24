/**
 * How Smarter offense was measured (docs/decisions/next_offense.md); not a test. Run from the repo root:
 *   npx esbuild test/game/next/ao_measure.ts --bundle --platform=node --format=cjs --alias:3d_engine=./vendor/3d_engine --outfile=/tmp/ao.js
 *   node /tmp/ao.js edge 480          the play x coverage table (expected points a snap)
 *   node /tmp/ao.js games 200 cover3  whole games, the usual caller against this one, you calling one thing all day
 *   node /tmp/ao.js drill 500         two-minute drives, down five: how often they score
 *   node /tmp/ao.js weak 400 CB1      rosters, your man at that spot rated 15: the read off (`matchup.pull` 0) against on
 *   node /tmp/ao.js check 200 runBlitz   the check at the line off against on, you calling one thing all day
 *   node /tmp/ao.js staff 100 runBlitz   a franchise staff's own caller against all of it, rosters, one season in
 * Neutral players (but for `weak` and `staff`), engine plays, five-minute quarters. The `man` and `share` tables came from single
 * snaps of each pass with one man's ratings changed (docs/decisions/next_offense.md).
 */
import { applyPlay, callDefense, COVERAGE_TYPES, createPlay, deepMerge, DEFAULT_EPA_TABLE, DEFAULT_GAME_CONFIG, defenseLayer, expectedPoints, playSetupOf, resolveConfig, runPlay, startSeries, type GameConfig, type SimEvent } from '../../../engine/src';
import { DEFAULT_DEFENSE_CALLS, yourDefenseCall, type DefensivePlay } from '../../../src/game/defense';
import { LiveLog } from '../../../src/game/live_log';
import { checkPlay, smartPlay } from '../../../src/game/next/ao_calls';
import { finishPlay, newGame, nextPlay, playSeed, theirCall, type AiPlay, type GameState, type Lineups, type NextPlay } from '../../../src/game/session';
import { generateFranchise, matchLineups } from '../../../src/franchise';
import type { ChartSlot } from '../../../src/franchise/chart';
import { staffPlay, type LiveStaff } from '../../../src/game/staff_calls';
import { adaptedWorld } from '../../league/stepper_fixtures';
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

type Caller = 'usual' | 'smart' | 'checks';
interface Snap { caller: Caller; def: (g: GameState) => DefensivePlay | null; lineups?: Lineups; b?: GameConfig; staff?: LiveStaff | null }

/** One snap of theirs (or yours, simmed): the call, the check at the line, the play, the log. */
function snap(g: GameState, log: LiveLog, { caller, def, lineups = null, b = base, staff = null }: Snap): { g: GameState; row: number; td: boolean } {
  const theirs = g.series.drive.offense === 1, p = theirs ? def(g) : null, seed = playSeed(g), call = p ? yourDefenseCall(p, playSetupOf(g.series, seed), base, seed) : null;
  let play: AiPlay = !theirs ? { playId: theirCall(g, base) } : caller === 'usual' ? (staff ? staffPlay(staff, g, base) : { playId: theirCall(g, base) }) : smartPlay(g, b, staff, log.wh, lineups);
  const lined = (): NextPlay => nextPlay(g, base, call, lineups, [], true, theirs && staff ? { offense: play } : {});
  let np = lined();
  if (theirs && caller === 'checks') {
    const to = checkPlay(g, b, staff, log.wh, lineups, play, createPlay(np.config, np.setup)).play;
    if (to) { play = to; np = lined(); }
  }
  log.begin();
  const events: SimEvent[] = [];
  const { state } = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: play.playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  events.push(...state.events);
  const f = finishPlay(g, state, play.playId, np.config, flow, { events, onField: np.onField });
  return { g: f.game, row: log.snap(g, np, play.playId, state, events, f.game), td: f.record.outcome === 'touchdown' };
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

/** `n` whole games of each kind, their expected points a snap and touchdowns a game (standard errors in brackets). */
function games(n: number, title: string, kinds: Record<string, (i: number) => Snap>): void {
  for (const [kind, of] of Object.entries(kinds)) {
    let snaps = 0, epa = 0, epa2 = 0, tds = 0, tds2 = 0;
    for (let i = 0; i < n; i++) {
      let g = newGame((i + 1) * 7919, base, true), mine = 0;
      const log = logOf(g), how = of(i);
      for (let k = 0; k < 300 && !g.over; k++) {
        const theirs = g.series.drive.offense === 1, r = snap(g, log, how);
        if (theirs) { const e = log.wh.plays[r.row]![COL.epa]! / 100; snaps++; epa += e; epa2 += e * e; if (r.td) mine++; }
        g = r.g;
      }
      tds += mine;
      tds2 += mine * mine;
    }
    console.log(title, kind.padEnd(8), `EPA/snap ${(epa / snaps).toFixed(3)} (${se(epa, epa2, snaps).toFixed(3)})`, `TD/game ${(tds / n).toFixed(2)} (${se(tds, tds2, n).toFixed(2)})`, `${snaps} snaps`);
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
        const r = snap(g, log, { caller: smart ? 'smart' : 'usual', def: mixed });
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
  const f = generateFranchise(11), t = f.league.teams.map((x) => x.id), off = deepMerge(base, { next: { ao: { matchup: { pull: 0 } } } });
  const of = (b: GameConfig) => (i: number): Snap => { const raw = matchLineups(f, t[i % 6]!, t[(i % 6) + 1]!)!; return { caller: 'smart', def: mixed, lineups: rated(raw, raw[0].slots[slot][0]!.id, 15), b }; };
  games(n, `weak ${slot}`, { 'read off': of(off), 'read on': of(base) });
}

function staff(n: number, name: string): void {
  const w = adaptedWorld(), f = w.franchise, t = f.league.teams.map((x) => x.id);
  const of = (caller: Caller) => (i: number): Snap => { const you = t[i % t.length]!, them = t[(i + 1 + (i >> 2) % (t.length - 1)) % t.length]!; return { caller, def: habit(name), lineups: matchLineups(f, you, them), staff: { staff: w.adapt!.staffs[them]!, opponentMix: {} } }; };
  games(n, `staff, ${name}`, { usual: of('usual'), all: of('checks') });
}

const one = (caller: Caller, name: string) => (): Snap => ({ caller, def: habit(name) });
const [what = 'games', n = '60', name = 'cover3'] = process.argv.slice(2);
if (what === 'edge') edge(Number(n)); else if (what === 'drill') drill(Number(n)); else if (what === 'weak') weak(Number(n), name as ChartSlot); else if (what === 'staff') staff(Number(n), name); else if (what === 'check') games(Number(n), name, { 'no check': one('smart', name), checks: one('checks', name) }); else games(Number(n), name, { usual: one('usual', name), smarter: one('smart', name) });
