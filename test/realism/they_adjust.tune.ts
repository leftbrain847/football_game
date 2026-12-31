/**
 * How long a new play stays a surprise in the games you play (docs/decisions/they_adjust.md). On Pro, from first and
 * ten, the engine's passer (not a person), a 32-team league. Of a pool of new passes: the best once known (a real gap),
 * the biggest the first time, and a poor one; by how many times that defense has seen it today, then in the three games
 * after with ten calls a game. Yards at a familiarity of 0.5 are the play alone: what is over that is being new. The
 * screen's own Smarter defense isn't in it. `POOL`, `JOBS`, `SEEDS` size it; `ONLY` one of them.
 * npm run tune -- test/realism/they_adjust.tune.ts
 */
import { it } from 'vitest';
import { applyPlay, runPlay, type SimEvent } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { difficultyLayer } from '../../src/game/difficulty';
import { YOU_PLAY } from '../../src/game/session';
import { isRefused, LeagueGame, type LayersFor } from '../../src/game/league_game';
import { coachingOf, newWorld, startJob } from '../../src/league';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league/config';
import { DEFAULT_MUTATE_CONFIG, ideaFrom } from '../../src/league/adapt/mutate';
import { snapEpa } from '../../src/league/adapt/epa';
import type { PlayProgram } from '../../src/league/adapt/program';
import { callKey, DEFAULT_FAMILIARITY, DEFAULT_WATCHED, type TeamStaff } from '../../src/league/adapt/staff';
import { emptyTape, mergeTape, type Tape, type TapeLine } from '../../src/league/match';
import { tapeOf } from '../../src/league/myseason';
import { seeded } from '../../src/teams';

const env = (k: string, d: number): number => Number(process.env[k] ?? d);
const POOL = env('POOL', 60), JOBS = env('JOBS', 60), SEEDS = env('SEEDS', 40);
const f = generateFranchise(3), w = newWorld(f, { adaptive: true }), staffs = w.adapt!.staffs, T = f.league.teams.map((t) => t.id), me = T[0]!, N = T.length, C = coachingOf(w)!;
interface Cell { yds: number; se: number; n: number; by: Map<string, [number, number]>; f: number }

/** `play` (new to everyone) against `opp`: `film` the season so far, `seen` times already today; `known` states how well they know it instead. */
function cell(play: PlayProgram, opp: string, o: { film?: Tape; seen?: number; known?: number; salt?: number; jobs?: number; seeds?: number; mastery?: number } = {}): Cell {
  const extra = o.known !== undefined ? (o.known * DEFAULT_FAMILIARITY.halfSnaps) / (1 - o.known) : (o.seen ?? 0) * DEFAULT_WATCHED.faced;
  const mine: TeamStaff = { ...C.staffs[me]!, book: [...C.staffs[me]!.book.filter((e) => e.program.id !== play.id), { program: play, mastery: o.mastery ?? 0.5, since: 1, origin: 'user' }] };
  const theirs: TeamStaff = { ...C.staffs[opp]!, watched: { [play.id]: extra - (play.id.startsWith('base.') ? DEFAULT_FAMILIARITY.baseKnown : 0) } };
  const coaching = { ...C, staffs: { ...C.staffs, [me]: mine, [opp]: theirs } };
  let sum = 0, sq = 0, n = 0, fam = 0;
  const by = new Map<string, [number, number]>();
  for (let j = 0; j < (o.jobs ?? JOBS); j++) {
    const run = startJob({ franchise: f, game: DEFAULT_LEAGUE_SIM_CONFIG.game, coaching, log: true, live: true, ...(o.film ? { film: o.film } : {}) }, { home: me, away: opp, seed: 7919 * (j + 1) + (o.salt ?? 0), injuries: [] }), lg = new LeagueGame(run, undefined, 0);
    let found = false;
    for (let i = 0; i < 40 && !found; i++) { const p = run.peek(); if (p?.kind === 'snap' && p.snap.kind === 'scrimmage' && p.snap.offense === 0 && p.series.drive.down === 1 && p.series.drive.yardsToGoal > 30) found = true; else run.step(); }
    if (!found) continue;
    const base = run.view().base, pro: LayersFor = (type, side) => (type ? [difficultyLayer(base, { run: 'pro', pass: 'pro' }, type === 'run' ? 'run' : 'pass', side)] : []);
    const l = lg.lineUp({ play: play.id }, pro);
    if (!l || isRefused(l) || !('ov' in l)) continue;
    const p = run.peek({ ...l.ov, layers: l.ov.layers?.filter((x) => x !== YOU_PLAY) ?? [] })!;
    if (p.kind !== 'snap') continue;
    fam = run.knows(0, play.id)!;
    for (let s = 0; s < (o.seeds ?? SEEDS); s++) {
      const events: SimEvent[] = [], r = runPlay({ config: p.snap.config, setup: { ...p.snap.setup, seed: (p.snap.setup.seed + 104729 * (s + 1)) >>> 0 }, inputs: [...p.snap.inputs], inputsAt: (x) => { events.push(...x.events); return []; }, log: false });
      events.push(...r.state.events);
      if (!r.state.result) continue;
      const after = applyPlay(p.series, r.state, p.snap.config, events), y = after.last?.yards ?? 0, d = after.drive;
      const e = snapEpa({}, p.series.drive, after.last?.outcome ?? 'continue', { down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal, sameOffense: d.offense === 0 });
      const k = callKey(p.snap.defense), b = by.get(k) ?? [0, 0];
      by.set(k, [b[0] + 1, b[1] + e]);
      sum += y; sq += y * y; n++;
    }
  }
  const m = sum / n;
  return { yds: m, se: Math.sqrt(Math.max(0, sq / n - m * m) / n), n, by, f: fam };
}

/** A game's film of ten calls of it, as that cell met them: what each call allowed. */
function filmOfTen(play: PlayProgram, opp: string, c: Cell): Tape {
  const line = (n: number, epa: number): TapeLine => [n, 0, 0, 0, 0, Math.round(epa * 100)] as unknown as TapeLine;
  const k = 10 / c.n, all = [...c.by.values()].reduce((a, b) => a + b[1], 0);
  return tapeOf({ home: me, away: opp, film: { plays: { [play.id]: line(10, all * k) }, teams: { [me]: { [play.id]: line(10, all * k) } }, matchups: Object.fromEntries([...c.by].map(([call, [n, e]]) => [`${call}|${play.id}`, line(n * k, e * k)])), sits: {}, defSits: {} } });
}
const say = (label: string, c: Cell): void => console.log(`${label.padEnd(44)} known ${c.f.toFixed(2)}  ${c.yds.toFixed(2)} yds ±${c.se.toFixed(2)} (${c.n})`);

it('how long a new play stays new', { timeout: 6_000_000 }, () => {
  const rand = seeded(20261230), book = staffs[me]!.book.map((e) => e.program), passes = book.filter((p) => p.kind === 'pass');
  const base = startJob({ franchise: f, game: DEFAULT_LEAGUE_SIM_CONFIG.game, coaching: C }, { home: me, away: T[1]!, seed: 1, injuries: [] }).view().base;
  const pool: { p: PlayProgram; c: Cell }[] = [];
  for (let i = 0; pool.length < POOL && i < POOL * 6; i++) { const q = ideaFrom(passes, rand, DEFAULT_MUTATE_CONFIG, base); if (q && q.kind === 'pass') { const p = { ...q, id: `new.${i}`, name: `new ${i}` }; try { pool.push({ p, c: cell(p, T[1]!, { known: 0.5, jobs: 20, seeds: 12, salt: 5 }) }); } catch (e) { console.log('dropped', q.id, String(e).slice(0, 160));  } } }
  pool.sort((a, b) => b.c.yds - a.c.yds);
  console.log(`pool of ${pool.length}: best ${pool[0]!.c.yds.toFixed(1)}, median ${pool[Math.floor(pool.length / 2)]!.c.yds.toFixed(1)}, worst ${pool.at(-1)!.c.yds.toFixed(1)}`);
  const std = [0, 0.5, 0.9].map((known) => passes.map((p) => cell(p, T[1]!, { known, mastery: 1, jobs: 20, seeds: 20 }).yds)), mean = (a: number[]): string => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);
  console.log(`standard passes, known 0 / 0.5 / 0.9: ${std.map(mean).join(' / ')}`);
  passes.forEach((p, i) => console.log(`  ${p.id.padEnd(26)} ${std.map((a) => a[i]!.toFixed(1)).join(' / ')}`));
  const newest = pool.map((x) => ({ p: x.p, y: cell(x.p, T[1]!, { known: 0, jobs: 20, seeds: 12, salt: 5 }).yds })).sort((a, b) => b.y - a.y)[0]!;
  for (const [name, p] of [['REAL GAP', pool[0]!.p], ['BIGGEST THE FIRST TIME', newest.p], ['POOR', pool[Math.floor(pool.length * 0.85)]!.p]] as const) {
    if (process.env.ONLY && process.env.ONLY !== name) continue;
    console.log(`--- ${name}: ${p.id}, formation ${p.formation.receivers.join(' ')}`);
    say('the play alone (known 0.5)', cell(p, T[1]!, { known: 0.5 }));
    say('known well (0.9)', cell(p, T[1]!, { known: 0.9 }));
    const first = cell(p, T[1]!);
    say('game 1, 1st time', first);
    for (const n of [5, 10, 20]) say(`game 1, ${n}th time`, cell(p, T[1]!, { seen: n - 1 }));
    let film = filmOfTen(p, T[1]!, first);
    for (let g = 2; g <= 4; g++) {
      say(`game ${g}, had they never seen it`, cell(p, T[g]!));
      const c = cell(p, T[g]!, { film });
      say(`game ${g} (ten calls a game before), 1st time`, c);
      say(`game ${g}, 10th time`, cell(p, T[g]!, { film, seen: 9 }));
      film = mergeTape(film, filmOfTen(p, T[g]!, c));
    }
    say('the first defense again, 1st time', cell(p, T[1]!, { film }));
  }
  console.log('teams', N, 'jobs', JOBS, 'seeds', SEEDS);
});
