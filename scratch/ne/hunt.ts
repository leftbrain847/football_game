/**
 * How many ideas does it take (lane NE; branch only)? An aged league's defenses and N fresh ideas in GEN generations in one
 * tryout of one cell, the two best given to every staff, then the same games with and without.
 *   node hunt.mjs <run folder> <games> <out> '<[[ideas a generation],[rounds]]>'...
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { matchLineups } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, playGame, type LeagueWorld } from '../../src/league';
import type { DefenseDesign } from '../../src/league/adapt/defense_design';
import { deepSeats, evoBookOf, facedPlays } from '../../src/league/adapt/defense_evo';
import { defenseIdeaFrom } from '../../src/league/adapt/defense_mutate';
import { DEFAULT_EPA_CONFIG } from '../../src/league/adapt/epa';
import { practicePrep } from '../../src/league/adapt/learn';
import { DEFAULT_CALLER_CONFIG } from '../../src/league/adapt/staff';
import { emptyTape } from '../../src/league/match';
import { NEW_DEFENSE_EVO } from '../../src/league/learning/defenses';
import { learningNow, withLearning } from '../../src/league/learning/state';
import { DEFAULT_TRYOUTS, runRounds, type Shown } from '../../src/league/learning/tryouts';
import { staffsOf } from '../../src/league/season';
import { seeded } from '../../src/teams';
const [, , dir, games, out, ...plans] = process.argv, w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adaptNew!, game = DEFAULT_LEAGUE_SIM_CONFIG.game;
const teams = w.franchise.league.teams.map((t) => t.id).sort(), now = learningNow(w, a, game.engine), ran = w.history.at(-1)!.tape!.plays, plays = facedPlays(Object.entries(ran).flatMap(([pid, l]) => (a.lore[pid] ? [{ program: a.lore[pid]!.program, snaps: l[0] }] : []))), mix = Object.fromEntries(plays.map((p) => [p.program.id, p.snaps])), SIT = 'early-long', PKG = process.env.PKG ?? 'nickel';
const by = new Map<string, number>(); for (const p of plays) by.set(p.playKind, (by.get(p.playKind) ?? 0) + p.snaps);
const faced = [...by].map(([playKind, snaps]) => ({ sit: SIT, playKind, snaps })), prep0 = practicePrep(w.franchise, teams[0]!, w.rules, game), noMatrix = now && { ...now, matrix: undefined };
const fields = Array.from({ length: 6 }, (_, k) => { const o = teams[k * 2]!, d = teams[(k * 2 + 6) % 12]!; return { staff: withLearning(a.staffs[d]!, noMatrix as typeof now), f: { prep: { ...prep0, lineups: matchLineups(w.franchise, o, d) }, faced, plays, ep: a.ep, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.85, caller: DEFAULT_CALLER_CONFIG } }; });
const held = new Map<string, DefenseDesign>(); for (const t of teams) for (const e of evoBookOf(a.staffs[t]!)) if (e.design.packageId === PKG) held.set(e.design.id, e.design);
const say = (s: string): void => { console.log(s); appendFileSync(out!, `${s}\n`); }, field = { seatsOf: (q: string) => deepSeats(prep0.base, q), base: prep0.base, hits: [] };
const c = coachingOf(w, game)!, G = Number(games);
const play = (staffs: typeof c.staffs): { pts: number[]; epa: number; cell: [number, number] } => {
  const pts: number[] = [], cell: [number, number] = [0, 0]; let n = 0, e = 0;
  for (let i = 0; i < G; i++) {
    const h = teams[i % 12]!, v = teams[(i + 1 + (Math.floor(i / 12) % 11)) % 12]!, x = playGame(w.franchise, h, v, 90000 + i, { config: game, staffs: staffsOf({ ...c, staffs }, h, v, emptyTape())!, ep: a.ep });
    pts.push(x.score[0] + x.score[1]); for (const l of Object.values(x.tape.plays)) { n += l[0]; e += l[5] / 100; }
    for (const [k, l] of Object.entries(x.tape.decisions ?? {})) if (k.startsWith(`evo@${SIT}:`) && k.includes(`:${PKG}|`)) { cell[0] += l[0]; cell[1] += l[5] / 100; }
  }
  return { pts, epa: e / n, cell };
};
const was = play(c.staffs), mean = (xs: number[]): number => xs.reduce((p, q) => p + q, 0) / xs.length;
say(`${dir}: as it is ${mean(was.pts).toFixed(1)} points, ${was.epa.toFixed(3)} a snap; in the cell ${(was.cell[1] / was.cell[0]).toFixed(3)} over ${was.cell[0]}`);
for (const plan of plans) {
  const [gens, rounds, seed] = JSON.parse(plan) as [number[], [number, number][], number?], cfg = { ...DEFAULT_TRYOUTS, rounds: rounds.map(([snaps, share]) => ({ snaps, share })) }, rand = seeded(seed ?? 5), t0 = Date.now(), all = new Map(held);
  let shown = new Map<string, Shown>(), parents = [...held.values()].sort((x, y) => (x.id < y.id ? -1 : 1)), arms = [...parents];
  gens.forEach((n, g) => {
    for (let i = 0; i < n; i++) { const m = defenseIdeaFrom(parents, parents, `new.${g}.${i}`, rand, field, NEW_DEFENSE_EVO.mutate); if (m) { const d = { ...m.idea, name: m.idea.id }; arms.push(d); all.set(d.id, d); } }
    const got = runRounds(fields, mix, arms, { sit: SIT, packageId: PKG }, 77 + g, cfg);
    for (const [id, s] of got) { const o = shown.get(id); shown.set(id, o ? { snaps: o.snaps + s.snaps, saved: (o.snaps * o.saved + s.snaps * s.saved) / (o.snaps + s.snaps), error: s.error } : s); }
    const top = [...shown].filter(([, s]) => s.snaps >= cfg.rounds.reduce((p, r) => p + r.snaps, 0)).sort((x, y) => y[1].saved - x[1].saved).slice(0, 6).map(([id]) => all.get(id)!);
    parents = top; arms = [...top];
  });
  const full = cfg.rounds.reduce((p, r) => p + r.snaps, 0), best = [...shown].filter(([, s]) => s.snaps >= full).sort((x, y) => y[1].saved - x[1].saved), secs = (Date.now() - t0) / 1000;
  const staffs = Object.fromEntries(teams.map((t) => { const st = a.staffs[t]!; let book = [...evoBookOf(st)].map((e) => { const s = shown.get(e.design.id); return s ? { ...e, tried: { ...e.tried, [SIT]: [s.snaps, s.saved] as [number, number] } } : e; }); for (const [id, s] of best.slice(0, 2)) if (!book.some((e) => e.design.id === id)) book = [...book, { design: all.get(id)!, since: 99, origin: 'copied' as const, turns: true as const, tried: { [SIT]: [s.snaps, s.saved] as [number, number] } }]; return [t, { ...st, defenseBook: book }]; }));
  const is = play(staffs), d = is.pts.map((p, i) => p - was.pts[i]!), m = mean(d), se = Math.sqrt(mean(d.map((x) => (x - m) ** 2)) / (G - 1));
  say(`  ${plan}: best ${best.slice(0, 3).map(([id, s]) => `${id} ${s.saved.toFixed(2)}±${s.error.toFixed(2)}`).join(', ')}; ${secs.toFixed(0)} s; ${mean(is.pts).toFixed(1)} points (${m.toFixed(1)} ± ${se.toFixed(1)}), ${is.epa.toFixed(3)} a snap, in the cell ${(is.cell[1] / is.cell[0]).toFixed(3)}`);
}
