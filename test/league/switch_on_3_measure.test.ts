/**
 * The third switch-on's measure (docs/decisions/switch_on_3.md): the first `GAMES` games (default 48: three weeks) of
 * a 32-team league's first season, full length, played through the year's own runner, with the two switches stated on
 * or off: engine-run carriers choosing a move by expected points (`moves.ai.ev.enabled`) and the one expected-points
 * table (`GameSimConfig.oneEp`). The same league, schedule and seeds in every arm. `LONG=1` only (minutes a run);
 * `REPORT=1` prints the table. Nothing here is a pin: it checks only that the arms are the games they say they are.
 */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, moveKeyOf, newWorld, pendingJobs, playJob, startYear, withResults, yearLog, type LeagueSimConfig } from '../../src/league';
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';
import { simPlays } from '../../src/league/nfldata/plays';

const LONG = !!process.env.LONG;
const REPORT = !!process.env.REPORT;
const GAMES = Number(process.env.GAMES ?? 48);
const SEED = Number(process.env.SEED ?? 7);
const KINDS = ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as const;

/** The league's default config with the two switches stated. */
const arm = (ev: boolean, oneEp: boolean): LeagueSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG,
  game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, moves: { ai: { ev: { enabled: ev } } } }, oneEp: { ...DEFAULT_ONE_EP, enabled: oneEp } },
});

interface Report {
  games: number; points: number; snaps: number; attempts: number; completions: number; passYards: number; interceptions: number; sacks: number;
  carries: number; rushYards: number; catches: number; yac: number; fumblesLost: number; missed: number;
  moves: Record<string, [number, number]>;
}

/** The season's first `games` games, a week at a time (so each week's film reaches the next, as in a sim). */
function measure(adaptive: boolean, cfg: LeagueSimConfig, games: number): Report {
  let j = startYear(newWorld(generateFranchise(SEED), { adaptive }), cfg, { log: true });
  const out: Report = { games: 0, points: 0, snaps: 0, attempts: 0, completions: 0, passYards: 0, interceptions: 0, sacks: 0, carries: 0, rushYards: 0, catches: 0, yac: 0, fumblesLost: 0, missed: 0, moves: {} };
  while (out.games < games) {
    const week = pendingJobs(j);
    if (!week.length) break;
    const results = week.map((job) => playJob(j.context, job));
    j = withResults(j, results);
    for (const r of results) {
      out.games++;
      out.points += r.score[0] + r.score[1];
      for (const [k, v] of Object.entries(r.tape.moves ?? {})) {
        const m = moveKeyOf(k).move, o = (out.moves[m] ??= [0, 0]);
        o[0] += v[0]; o[1] += v[1];
      }
    }
  }
  for (const x of simPlays(yearLog(j)!)) {
    out.snaps++;
    if (x.fumbleLost) out.fumblesLost++;
    if (x.missBy) out.missed++;
    if (!x.pass || x.scramble) { out.carries++; out.rushYards += x.yards; continue; }
    if (x.sack) { out.sacks++; continue; }
    if (!x.target) continue;
    out.attempts++;
    if (x.interception) out.interceptions++;
    if (x.complete) { out.completions++; out.passYards += x.yards; out.catches++; out.yac += x.yards - x.air; }
  }
  return out;
}

describe.skipIf(!LONG)('the third switch-on, measured: both switches on against both off, the same games', () => {
  it('each arm plays the same schedule, and the arms differ', () => {
    const f1 = (x: number): string => x.toFixed(1), f2 = (x: number): string => x.toFixed(2);
    const arms: [string, boolean, boolean][] = [['off', false, false], ['carriers only', true, false], ['table only', false, true], ['on', true, true]];
    for (const adaptive of [false, true]) {
      const reports = arms.map(([, ev, one]) => measure(adaptive, arm(ev, one), GAMES));
      for (const r of reports) expect(r.games).toBe(reports[0]!.games);
      expect(reports[3]!.points).not.toBe(reports[0]!.points);
      // The shipped default is the "on" arm, to the game.
      const shipped = measure(adaptive, DEFAULT_LEAGUE_SIM_CONFIG, Math.min(GAMES, 16)), stated = measure(adaptive, arm(true, true), Math.min(GAMES, 16));
      expect(JSON.stringify(shipped)).toBe(JSON.stringify(stated));
      if (!REPORT) continue;
      console.log(`${adaptive ? 'adaptive' : 'standard'} league, seed ${SEED}, ${reports[0]!.games} games (a game, both teams):`);
      reports.forEach((r, i) => {
        const g = r.games, sent = Object.values(r.moves).reduce((n, v) => n + v[0], 0), won = Object.values(r.moves).reduce((n, v) => n + v[1], 0);
        console.log(`  ${arms[i]![0]}: points ${f1(r.points / g)}, snaps ${f1(r.snaps / g)}, attempts ${f1(r.attempts / g)}, completions ${f1(100 * r.completions / r.attempts)}%, yards an attempt ${f2(r.passYards / r.attempts)}, intercepted ${f2(100 * r.interceptions / r.attempts)}% (${f2(r.interceptions / g)}), sacks ${f2(r.sacks / g)}, yards a carry ${f2(r.rushYards / r.carries)} (${f1(r.carries / g)} carries), yards after the catch ${f2(r.yac / r.catches)} a reception, fumbles lost ${f2(r.fumblesLost / g)}, snaps with a missed tackle ${f1(r.missed / g)}, moves ${f1(sent / g)} (won ${f1(won / g)}): ${KINDS.map((k) => `${k} ${f1((r.moves[k]?.[0] ?? 0) / g)}`).join(', ')}${Object.keys(r.moves).filter((k) => !(KINDS as readonly string[]).includes(k)).map((k) => `, ${k} ${f1(r.moves[k]![0] / g)}`).join('')}`);
      });
    }
  }, 7_200_000);
});
