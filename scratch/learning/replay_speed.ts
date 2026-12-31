import { generateFranchise } from '/home/claude/t_sim/src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, staffsOf, playGame, isKickRow, COL, returnIdOf, stateCheck, callKeyOf } from '/home/claude/t_sim/src/league';
import { snapOf } from '/home/claude/t_sim/src/league/replay';
import { worthOf } from '/home/claude/t_sim/src/league/adapt/practice_rep';
import { runPlay, resolveConfig, defenseLayer, deepMerge } from '/home/claude/t_sim/engine/src';
const D = DEFAULT_LEAGUE_SIM_CONFIG, w = newWorld(generateFranchise(2027), { adaptive: true }), s = newSeason(w.franchise, D);
const t0 = Date.now();
const wh = mergeWarehouses(nextWeekGames(s).slice(0, 12).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: D.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape)!, ep: coachingOf(w)!.ep, log: { season: s.year, week: 1 } }).log!));
const tGame = Date.now() - t0, ep = coachingOf(w)!.ep;
const idx = wh.plays.map((r, i) => i).filter((i) => !isKickRow(wh.plays[i]!) && returnIdOf(wh, wh.plays[i]!) === null && wh.plays[i]![COL.kind] === 0);
const run = (i: number, layer: any, ds = 0): [number, boolean] => { const sn = snapOf(wh, i); const config = layer ? resolveConfig(deepMerge(sn.config as any, layer)) : sn.config; const setup = { ...sn.setup, seed: sn.setup.seed + ds }; const r = runPlay({ config, setup, inputs: sn.inputs, log: false }); return [worthOf({ drive: config, config, setup } as any, r.state, [], ep), stateCheck(r.state) === wh.plays[i]![COL.check]]; };
const st = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length, v = a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1); return { mean: +m.toFixed(3), sd: +Math.sqrt(v).toFixed(3), same: +(a.filter((x) => Math.abs(x) < 1e-9).length / a.length).toFixed(2) }; };
const t1 = Date.now(); const base = idx.map((i) => run(i, null)); const tRe = Date.now() - t1;
console.log({ games: 12, gameMs: tGame, snaps: idx.length, replayMs: tRe, msPerSnap: tRe / idx.length, exact: base.filter((b) => b[1]).length });
console.log('raw epa', st(base.map((b) => b[0])));
const other = idx.map((i) => run(i, null, 777)[0]);
console.log('same rules, different luck: diff', st(other.map((x, k) => x - base[k]![0])));
const c: any = snapOf(wh, idx[0]!).config; 
for (const [name, layer] of [['blitz +1 / zone', defenseLayer({ coverage: 'zone', blitzers: 1 } as any)], ['man', defenseLayer({ coverage: 'man', blitzers: 0 } as any)]] as const) {
  try { const v = idx.map((i) => run(i, layer)[0]); console.log(name, 'same luck diff', st(v.map((x, k) => x - base[k]![0])), 'new luck diff', st(v.map((x, k) => x - other[k]!))); } catch (e) { console.log(name, String(e).slice(0, 200)); } }
console.log(Object.keys(c)); 
