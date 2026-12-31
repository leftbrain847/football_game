import { appendFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, finishYear, newWorld, pendingJobs, playGame, playJob, startYear, withResults, type LeagueSimConfig } from '../../src/league';
import { BASE_DEFENSES } from '../../src/league/adapt/defense_base';
import { familyOf } from '../../src/league/adapt/family';
import { DEFAULT_DEFENSE_EVO } from '../../src/league/adapt/defense_evo_config';
import type { DefenseLore } from '../../src/league/adapt/defense_book';
import { emptyTape } from '../../src/league/match';
import { staffsOf } from '../../src/league/season';
import { SMALL, smallFranchise } from '../league/fixtures';

/**
 * A league whose defenses evolve beside the same league whose defenses don't (docs/decisions/defenses_evolve.md): 8 teams
 * (`FULL=1`: the 32 of a real one), every game feature as shipped, `QUARTER`-second quarters, `YEARS` seasons from `SEED`. A line a season, then how long
 * what was kept has lived. `LOG=<file>` writes each line as it comes, `OUT=<file>` every defense's life and film as JSON.
 * `ON=1 YEARS=10 SEED=11 npm run tune -- test/realism/defense_evo_league`
 */
const env = process.env, on = env.ON === '1', SEED = Number(env.SEED ?? 11);
/** Each line as it comes: vitest holds a long test's own output until the test is over. */
const say = (line: string): void => { console.log(line); if (env.LOG) appendFileSync(env.LOG, `${line}\n`); };
it('a league whose defenses evolve', { timeout: 14_400_000 }, () => {
  const FULL = env.FULL === '1', cfg: LeagueSimConfig = { ...(FULL ? DEFAULT_LEAGUE_SIM_CONFIG : SMALL), game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, clock: { quarterSeconds: Number(env.QUARTER ?? 900) } }, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: on } } };
  const base = new Set(BASE_DEFENSES.map((b) => b.design.id)), alive: Set<string>[] = [], lives: Record<string, DefenseLore> = {}, film: Record<string, Record<string, [number, number]>>[] = [];
  let w = newWorld(FULL ? generateFranchise(SEED) : smallFranchise(SEED), { adaptive: true });
  for (let y = 0; y < Number(env.YEARS ?? 10); y++) {
    let j = startYear(w, cfg);
    const t = { games: 0, pts: 0, pa: 0, pc: 0, pi: 0, py: 0, car: 0, ry: 0, sk: 0 }, t0 = performance.now(), passer = new Map<string, number>();
    while (pendingJobs(j).length) {
      const r = pendingJobs(j).map((x) => playJob(j.context, x));
      for (const g of r) { t.games++; t.pts += g.score[0] + g.score[1]; for (const [id, l] of Object.entries(g.box.lines)) { if (l.py) passer.set(id, (passer.get(id) ?? 0) + l.py); t.pa += l.pa ?? 0; t.pc += l.pc ?? 0; t.pi += l.pi ?? 0; t.py += l.py ?? 0; t.car += l.ra ?? 0; t.ry += l.ry ?? 0; t.sk += l.sk ?? 0; } }
      j = withResults(j, r);
    }
    const tape = j.season.tape, t1 = performance.now(), lore = w.adapt!.lore, routes = new Map<string, number>();
    for (const [id, l] of Object.entries(tape.plays)) { const p = lore[id]?.program, k = p ? familyOf(p).split('/')[0]! : '?'; routes.set(k, (routes.get(k) ?? 0) + l[0]); }
    const most = [...routes].filter(([k]) => k.startsWith('pass:')).sort((x, y) => y[1] - x[1])[0] ?? ['none', 0];
    w = finishYear(j).world!;
    const t2 = performance.now(), a = w.adapt!, held = Object.values(a.staffs).flatMap((s) => (s.defenseBook ?? []).filter((e) => e.design.call));
    // This season's film: each defense beside the call as it is in the same cell (situation, kind of play, package).
    const cells: Record<string, Record<string, [number, number]>> = {};
    for (const [k, l] of Object.entries(tape.decisions ?? {})) if (k.startsWith('evo@')) { const bar = k.indexOf('|'); (cells[k.slice(bar + 1)] ??= {})[k.slice(4, bar)] = [l[0], l[5] / 100]; }
    film.push(cells);
    const saved = (ids: (id: string) => boolean): [number, number] => { let n = 0, s = 0; for (const [id, m] of Object.entries(cells)) if (id !== 'own' && ids(id)) for (const [c, b] of Object.entries(m)) { const o = cells['own']?.[c]; if (o && o[0] >= 20) { n += b[0]; s += b[0] * (o[1] / o[0]) - b[1]; } } return [n, s / Math.max(1, n)]; };
    for (const [id, l] of Object.entries(a.defenses?.lore ?? {})) lives[id] = l;
    alive.push(new Set(held.map((e) => e.design.id)));
    const r = w.history.at(-1)!.adapt as { defenses?: Record<string, number> } | undefined, D = r?.defenses, g = t.games, [n0, s0] = saved((id) => base.has(id)), [n1, s1] = saved((id) => !base.has(id)), all = Object.values(tape.plays).reduce((x, l) => x + l[0], 0);
    say(`${on ? 'on ' : 'off'} seed ${SEED} year ${y + 1}: points ${(t.pts / g).toFixed(1)}, a pass ${(t.py / t.pa).toFixed(2)}, a carry ${(t.ry / t.car).toFixed(2)}, runs ${((100 * t.car) / (t.car + t.pa + t.sk)).toFixed(1)}%, complete ${((100 * t.pc) / t.pa).toFixed(1)}%, picked ${((100 * t.pi) / t.pa).toFixed(2)}%, sacks ${(t.sk / g).toFixed(1)}, most used route ${most[0].slice(5)} ${((100 * most[1]) / all).toFixed(0)}% of snaps (go ${((100 * (routes.get('pass:go') ?? 0)) / all).toFixed(0)}%), top passer ${Math.max(0, ...passer.values())} yards${D ? ` | tried ${D['tried']}, cut ${D['cut']}, kept ${D['kept']}, copied ${D['copied']}, dropped ${D['dropped']} | snaps ${all}: starting book ${n0} saving ${s0.toFixed(3)}, invented ${n1} saving ${s1.toFixed(3)}` : ''} | games ${((t1 - t0) / 1000).toFixed(0)} s, offseason ${((t2 - t1) / 1000).toFixed(0)} s, save ${(JSON.stringify(a.staffs).length / 1e6).toFixed(2)} MB`);
  }
  if (!on) return;
  // The same games with their defenses and without them: this league's offenses and staffs as they now are.
  const PROBE = Number(env.PROBE ?? 40), teams = w.franchise.league.teams.map((x) => x.id), c = coachingOf(w)!, sum = { on: [0, 0, 0], off: [0, 0, 0] };
  for (let i = 0; i < PROBE; i++) for (const k of ['on', 'off'] as const) {
    const home = teams[i % teams.length]!, away = teams[(i + 1 + (Math.floor(i / teams.length) % (teams.length - 1))) % teams.length]!, r = playGame(w.franchise, home, away, 70000 + i, { config: { ...cfg.game, defenseEvo: { ...cfg.game.defenseEvo!, enabled: k === 'on' } }, staffs: staffsOf(c, home, away, emptyTape())!, ep: c.ep });
    const epa = Object.values(r.tape.plays).reduce((a, l) => [a[0]! + l[0], a[1]! + l[5] / 100], [0, 0]), s = sum[k];
    s[0]! += r.score[0] + r.score[1]; s[1]! += epa[0]!; s[2]! += epa[1]!;
  }
  if (PROBE) say(`the same ${PROBE} games with their defenses: ${(sum.on[0]! / PROBE).toFixed(1)} points, ${(sum.on[2]! / sum.on[1]!).toFixed(3)} a snap; without: ${(sum.off[0]! / PROBE).toFixed(1)} points, ${(sum.off[2]! / sum.off[1]!).toFixed(3)} a snap`);
  const born = (y: number): string[] => [...alive[y]!].filter((id) => !base.has(id) && !alive.slice(0, y).some((s) => s.has(id)));
  for (const k of [1, 3, 5, 10]) { let n = 0, still = 0; for (let y = 0; y + k < alive.length; y++) for (const id of born(y)) { n++; if (alive[y + k]!.has(id)) still++; } say(`held after ${k} seasons: ${still} of ${n}`); }
  if (env.OUT) writeFileSync(env.OUT, JSON.stringify({ lives, film, alive: alive.map((s) => [...s]) }));
});
