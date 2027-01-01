/**
 * How much evolving defenses take off an aged league's offenses, by how they are found and how they are called (lane NE;
 * branch only). Every staff gets ROUNDS summers of ideas on the film it has, then the same GAMES are played under each
 * way of calling, and with none. `node probe.mjs <run folder> <games> <rounds> <out> '<invent json>' '<call json>'...`
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, playGame, type LeagueWorld } from '../../src/league';
import { matchLineups } from '../../src/franchise';
import type { DefenseDesign } from '../../src/league/adapt/defense_design';
import { defenseIdeaFrom } from '../../src/league/adapt/defense_mutate';
import { seeded } from '../../src/teams';
import { deepSeats, evoBookOf, evolveDefenses, facedPlays, startingShare } from '../../src/league/adapt/defense_evo';
import { DEFAULT_EPA_CONFIG } from '../../src/league/adapt/epa';
import { practicePrep } from '../../src/league/adapt/learn';
import { DEFAULT_CALLER_CONFIG, type TeamStaff } from '../../src/league/adapt/staff';
import { learningNow, withLearning } from '../../src/league/learning/state';
import { emptyTape } from '../../src/league/match';
import { NEW_DEFENSE_EVO } from '../../src/league/learning/defenses';
import { tryout } from '../../src/league/learning/tryouts';
import { DEFAULT_INGAME_CONFIG } from '../../src/league/adapt/ingame';
import { DEFAULT_LINE_CHECK_CONFIG } from '../../src/league/adapt/line';
import { withSandbox } from '../../src/league/sandbox';
import { staffsOf } from '../../src/league/season';
const [, , dir, games, rounds, out, invent, ...ways] = process.argv;
/** TRY='[[16,1],[32,0.5],[64,0.25]]': tryouts over the book in the SITS named in TRYSITS. */
const TRY = process.env.TRY ? (JSON.parse(process.env.TRY) as [number, number][]).map(([snaps, share]) => ({ snaps, share })) : null, TRYSITS = (process.env.TRYSITS ?? 'early-long').split(','), PACKS = (process.env.PACKS ?? 'nickel').split(',');
let best = 0, bestN = 0, best2 = 0;
let w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world;
w = { ...w, adaptNew: w.adaptNew ?? w.adapt!, franchise: withSandbox(w.franchise, { ...(w.franchise.extra?.['sandbox'] as object), learning: { system: 'new', defenses: { enabled: true } } } as never) };
const game0 = DEFAULT_LEAGUE_SIM_CONFIG.game, game = process.env.BLIND ? { ...game0, ingame: { ...DEFAULT_INGAME_CONFIG, enabled: false }, lineCheck: { ...DEFAULT_LINE_CHECK_CONFIG, enabled: false } } : game0, a = w.adaptNew!, teams = w.franchise.league.teams.map((t) => t.id).sort(), E = NEW_DEFENSE_EVO as unknown as { invent: object; call: object }, call0 = { ...E.call };
if (process.env.EVOCALL) { Object.assign(E.call, JSON.parse(process.env.EVOCALL)); Object.assign(call0, E.call); }
Object.assign(E.invent, JSON.parse(invent ?? '{}'));
const SITS: [string, number][] = [['early-long', 0.45], ['early-medium', 0.15], ['early-short', 0.08], ['late-long', 0.08], ['late-medium', 0.14], ['late-short', 0.1]];
const lore: Record<string, never> = {}, staffs: Record<string, TeamStaff> = {}, names = new Set<string>(), t0 = Date.now(), rep = { tried: 0, kept: 0, cut: 0 };
for (const t of teams) {
  let st = a.staffs[t]!;
  const plays = facedPlays(Object.entries(st.seen ?? {}).flatMap(([pid, n]) => (a.lore[pid] ? [{ program: a.lore[pid]!.program, snaps: n }] : []))), prep = practicePrep(w.franchise, t, w.rules, game), faced: Record<string, never> = {};
  for (const [sit, share] of SITS) for (const p of plays) { const k = `${sit}|${p.playKind}`, b = st.beliefs[p.program.id] ?? [0, 0], l = ((faced as Record<string, number[]>)[k] ??= [0, 0, 0, 0, 0, 0]); l[0]! += p.snaps * share; l[5]! += 100 * p.snaps * share * (b[0] ? b[1] / b[0] : 0); }
  for (let r = 0; r < Number(rounds); r++) {
    const d = evolveDefenses({ staff: st, prep, faced, hits: [], plays, lore, played: undefined, leagueSnaps: 8000, year: 50 + r, seed: 77, rate: 1, ruleChange: false, ep: a.ep, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.8, names }, NEW_DEFENSE_EVO);
    st = { ...st, defenseBook: d.book }; rep.tried += d.report.tried; rep.kept += d.report.kept; rep.cut += d.report.cut;
  }
  if (TRY) {
    const fc = Object.entries(faced as Record<string, number[]>).map(([k, l]) => ({ sit: k.split('|')[0]!, playKind: k.split('|')[1]!, snaps: l[0]! })), f = { prep, faced: fc, plays, ep: a.ep, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.8, caller: DEFAULT_CALLER_CONFIG }, mix = Object.fromEntries(plays.map((p) => [p.program.id, p.snaps]));
    const live = withLearning(st, learningNow(w, a, game.engine));
    let book = [...evoBookOf(st)];
    for (const sit of TRYSITS) for (const pkg of PACKS) {
      const got = tryout(f, live, mix, book.filter((e) => e.design.packageId === pkg).map((e) => e.design), sit, pkg, 4242, { rounds: TRY, atLeast: 2 });
      book = book.map((e) => { const v = got.get(e.design.id); return v ? { ...e, tried: { ...e.tried, [sit]: v } } : e; });
      const top = [...got.values()].sort((x, y) => y[0] - x[0] || y[1] - x[1])[0]; if (top) { best += top[1]; bestN++; }
    }
    if (process.env.ONLY) {
      // Only the winner of each tryout, always called there and nowhere else: does what practice showed come true?
      const wins = new Map<string, string>();
      for (const sit of TRYSITS) { const top = book.filter((e) => e.tried?.[sit]).sort((x, y) => y.tried![sit]![1] - x.tried![sit]![1])[0]; if (top) { wins.set(sit, top.design.id); best2 += top.tried![sit]![1]; } }
      book = book.filter((e) => [...wins.values()].includes(e.design.id)).map((e) => ({ ...e, tried: Object.fromEntries(SITS.map(([sit]) => [sit, [1e9, wins.get(sit) === e.design.id ? 9 : -9] as [number, number]])) }));
      // A package with no winner has nothing to call.
    }
    st = { ...st, defenseBook: book };
  }
  staffs[t] = st;
}
const say = (s: string): void => { console.log(s); appendFileSync(out!, `${s}\n`); };
say(`${dir} ${invent}: tried ${rep.tried}, kept ${rep.kept}, tryouts ${process.env.TRY ?? 'none'} ${TRYSITS} ${PACKS}: best saves ${(best / Math.max(1, bestN)).toFixed(3)} (as shown), ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (process.env.LEAGUE) {
  // One tryout for the whole league: every defense any staff holds, on the league's own mix of plays, between pairs of teams.
  const rounds = JSON.parse(process.env.LEAGUE) as [number, number][], ran = w.history.at(-1)!.tape!.plays, plays = facedPlays(Object.entries(ran).flatMap(([pid, l]) => (a.lore[pid] ? [{ program: a.lore[pid]!.program, snaps: l[0] }] : []))), mix = Object.fromEntries(plays.map((p) => [p.program.id, p.snaps]));
  const fc = SITS.flatMap(([sit, share]) => { const by = new Map<string, number>(); for (const p of plays) by.set(p.playKind, (by.get(p.playKind) ?? 0) + p.snaps * share); return [...by].map(([playKind, snaps]) => ({ sit, playKind, snaps })); });
  const now = learningNow(w, a, game.engine), t1 = Date.now(), PAIRS = 6; let shown = '';
  const held = new Map<string, DefenseDesign>(); for (const t of teams) for (const e of evoBookOf(staffs[t]!, startingShare(w.franchise.seed, t, practicePrep(w.franchise, t, w.rules, game).base, 0))) held.set(e.design.id, e.design);
  const IDEAS = Number(process.env.IDEAS ?? 0), rand = seeded(Number(process.env.ISEED ?? 5)), prep0 = practicePrep(w.franchise, teams[0]!, w.rules, game);
  for (const pkg of PACKS) { const ps = [...held.values()].filter((d) => d.packageId === pkg && d.id.startsWith('def.')), n0 = ps.length; for (let i = 0; i < IDEAS; i++) { const m = defenseIdeaFrom(ps.slice(0, n0), ps.slice(0, n0), `new.${pkg}.${i}`, rand, { seatsOf: (q) => deepSeats(prep0.base, q), base: prep0.base, hits: [] }, NEW_DEFENSE_EVO.mutate); if (m) held.set(m.idea.id, { ...m.idea, name: m.idea.id }); } }
  for (const t of teams) staffs[t] = { ...staffs[t]!, defenseBook: [...evoBookOf(staffs[t]!, startingShare(w.franchise.seed, t, practicePrep(w.franchise, t, w.rules, game).base, 0))] };
  for (const sit of TRYSITS) for (const pkg of PACKS) {
    let left = [...held.values()].filter((d) => d.packageId === pkg).sort((x, y) => (x.id < y.id ? -1 : 1)); const all = left.length, sum = new Map<string, [number, number]>();
    rounds.forEach(([snaps, share], r) => {
      left = left.map((d) => ({ d, v: sum.get(d.id) ?? [0, 0] })).sort((x, y) => y.v[1]! / Math.max(1, y.v[0]!) - x.v[1]! / Math.max(1, x.v[0]!)).slice(0, Math.max(2, Math.ceil(all * share))).map((x) => x.d);
      for (let k = 0; k < PAIRS; k++) {
        const o = teams[(k * 2) % 12]!, d = teams[(k * 2 + 7) % 12]!, prep = { ...practicePrep(w.franchise, d, w.rules, game), lineups: matchLineups(w.franchise, o, d) };
        const got = tryout({ prep, faced: fc, plays, ep: a.ep, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.85, caller: DEFAULT_CALLER_CONFIG }, withLearning(staffs[d]!, now), mix, left, sit, pkg, 1000 * r + k, { rounds: [{ snaps: Math.round(snaps / PAIRS), share: 1 }], atLeast: 2 });
        for (const [id, [n, v]] of got) { const c = sum.get(id) ?? [0, 0]; sum.set(id, [c[0] + n, c[1] + n * v]); }
      }
    });
    for (const t of teams) staffs[t] = { ...staffs[t]!, defenseBook: staffs[t]!.defenseBook!.map((e) => { const v = sum.get(e.design.id); return v ? { ...e, tried: { ...e.tried, [sit]: [v[0], v[1] / v[0]] as [number, number] } } : e; }) };
    const top = [...sum].sort((x, y) => y[1][1] / y[1][0] - x[1][1] / x[1][0]).slice(0, 6);
    shown += ` ${sit}/${pkg} ${all} arms: ${top.map(([id, [n, v]]) => `${id} ${(v / n).toFixed(2)}/${n}`).join(' ')};`;
    if (process.env.COPYTOP) for (const t of teams) { const b = staffs[t]!.defenseBook!; for (const [id, [n, v]] of top.filter((x) => x[1][0] >= 100).slice(0, Number(process.env.COPYTOP))) if (!b.some((e) => e.design.id === id)) b.push({ design: held.get(id)!, since: 50, origin: 'copied', turns: true, tried: { [sit]: [n, v / n] } }); }
  }
  if (process.env.SHOWTOP) for (const t of [staffs[teams[0]!]!]) for (const e of t.defenseBook!.filter((e) => e.since === 50)) say('    ' + JSON.stringify(e.design));
  say(`  league tryout ${((Date.now() - t1) / 1000).toFixed(0)} s:${shown}`);
}
const c = { ...coachingOf(w, game)!, staffs }, G = Number(games), results: Record<string, { pts: number[]; n: number; e: number; inv: number }> = {};
for (const way of ['none', ...ways]) {
  Object.assign(E.call, call0, way === 'none' ? { share: 0 } : JSON.parse(way));
  const r = (results[way] = { pts: [] as number[], n: 0, e: 0, inv: 0 }), cellsOf: Record<string, Record<string, [number, number]>> = {}, perTeam: [string, string, [number, number], number][] = [];
  for (let i = 0; i < G; i++) {
    const h = teams[i % 12]!, v = teams[(i + 1 + (Math.floor(i / 12) % 11)) % 12]!, x = playGame(w.franchise, h, v, 90000 + i, { config: game, staffs: staffsOf(c, h, v, emptyTape())!, ep: a.ep });
    r.pts.push(x.score[0] + x.score[1]);
    for (const l of Object.values(x.tape.plays)) { r.n += l[0]; r.e += l[5] / 100; }
    for (const [side, film] of Object.entries(Object.values(x.tape.own ?? {})[0] ?? {})) for (const [k, l] of Object.entries(film.without.decisions)) if (k.startsWith('evo@')) {
      const bar = k.indexOf('|'), cell = k.slice(4, bar), id = k.slice(bar + 1), put = (key: string): void => { const c = ((cellsOf[cell] ??= {})[key] ??= [0, 0]); c[0] += l[0]; c[1] += l[1] / 100; };
      put(id); const sit = cell.split(':')[0]!, v = staffs[side]!.defenseBook?.find((e) => e.design.id === id)?.tried?.[sit];
      const group = id === 'own' ? 'own!' : !v ? 'untried' : v[0] < 100 ? 'dropped' : v[1] > 0.25 ? 'best' : v[1] > 0.1 ? 'good' : 'plain';
      perTeam.push([cell, group, [l[0], l[1] / 100], 0]);
    }
    for (const m of Object.values(x.tape.defDesigns ?? {})) for (const [id, l] of Object.entries(m)) if (!id.startsWith('def.base')) r.inv += l[0];
  }
  const groups: Record<string, [number, number]> = {}, usual: Record<string, [number, number]> = {};
  for (const [cell, , l] of perTeam) { const u = (usual[cell] ??= [0, 0]); u[0] += l[0]; u[1] += l[1]; }
  for (const [cell, g, l] of perTeam) { const u = usual[cell]!, x = (groups[g] ??= [0, 0]); x[0] += l[0]; x[1] += (l[0] * u[1]) / u[0] - l[1]; }
  if (way !== 'none') say('    saved a snap beside every call in the same cell: ' + Object.entries(groups).sort().map(([g, [n, v]]) => `${g} ${(v / n).toFixed(3)} (${n})`).join(', '));
  { const c = Object.entries(cellsOf).filter(([k]) => TRYSITS.includes(k.split(':')[0]!) && PACKS.includes(k.split(':')[2]!)); let n = 0, e = 0, d = 0; for (const [, m] of c) for (const [id, l] of Object.entries(m)) { n += l[0]; e += l[1]; if (id !== 'own') d += l[0]; } say(`    in ${TRYSITS} ${PACKS}: ${(e / n).toFixed(3)} a snap over ${n} snaps, ${((100 * d) / n).toFixed(0)}% by its own defenses`); }
  const base = results['none']!, d = r.pts.map((p, i) => p - base.pts[i]!), m = d.reduce((p, q) => p + q, 0) / G, sd = Math.sqrt(d.reduce((p, q) => p + (q - m) ** 2, 0) / Math.max(1, G - 1) / G);
  say(`  ${way}: ${(r.pts.reduce((p, q) => p + q, 0) / G).toFixed(1)} points, ${(r.e / r.n).toFixed(3)} a snap, invented ${((100 * r.inv) / r.n).toFixed(0)}% of snaps; beside none ${m.toFixed(1)} ± ${sd.toFixed(1)}`);
}
