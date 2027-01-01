/**
 * What practice is worth in an aged league on the new learning (lane NE; branch only). Ideas are drawn as a summer draws
 * them, each staff's own film, then: the first look (32), fresh snaps (CONFIRM), and the truth on TRUE other fresh snaps
 * of what that defense faced there. Writes one JSON line an idea, so any bar can be tried on it afterwards.
 *   node worth.mjs <run folder> <ideas a staff> <truth snaps> <out file>
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { deepSeats, evoBookOf, facedPlays, practicePaired, type Paired, type PracticeField } from '../../src/league/adapt/defense_evo';
import { defenseIdeaFrom } from '../../src/league/adapt/defense_mutate';
import { DEFAULT_EPA_CONFIG } from '../../src/league/adapt/epa';
import { practicePrep } from '../../src/league/adapt/learn';
import { playKindOf } from '../../src/league/adapt/play_kinds';
import type { DefenseDesign } from '../../src/league/adapt/defense_design';
import { DEFAULT_CALLER_CONFIG, type TeamStaff } from '../../src/league/adapt/staff';
import { NEW_DEFENSE_EVO } from '../../src/league/learning/defenses';
import { seeded } from '../../src/teams';
const [, , dir, per, truth, out] = process.argv, N = Number(per), TRUE = Number(truth), CONFIRM = 192;
const w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adaptNew!, cfg = NEW_DEFENSE_EVO;
const tape = w.history.at(-1)!.tape!, game = DEFAULT_LEAGUE_SIM_CONFIG.game, base = deepMerge(DEFAULT_GAME_CONFIG, game.engine);
writeFileSync(out!, '');
const lore = a.lore, sits = ['early-long', 'early-long', 'early-long', 'early-medium', 'early-short', 'late-long', 'late-medium', 'late-short'];
// What a staff knows having faced it: last season's snaps of it, league-wide where it has met it.
const t0 = Date.now(); let k = 0;
/** BEST=1: beside the staff's truly best there: of its four likeliest by film, the best of 200 snaps beside the first (found once a cell). */
const bests = new Map<string, DefenseDesign>();
function bestOf(st: TeamStaff, t: string, pkg: string, sit: string, f: PracticeField): DefenseDesign {
  const key = `${t}|${pkg}|${sit}`, had = bests.get(key); if (had) return had;
  const xs = evoBookOf(st).filter((e) => e.design.packageId === pkg).map((e) => e.design); let best = xs[0]!, low = 0;
  const trial = xs.slice(1).map((d) => ({ d, p: practicePaired(f, { sit, playKind: '' }, d, xs[0]!, 99, 0, 60, 0) })).sort((a, b) => a.p[1] - b.p[1]).slice(0, 3);
  for (const { d } of trial) { const p = practicePaired(f, { sit, playKind: '' }, d, xs[0]!, 1234, 0, 200, 0); if (p[1] < low) { low = p[1]; best = d; } }
  bests.set(key, best); return best;
}
for (let i = 0; i < N; i++) for (const t of w.franchise.league.teams.map((x) => x.id).sort()) {
  const st = a.staffs[t]!, known = st.seen ?? {}, plays = facedPlays(Object.entries(known).flatMap(([pid, n]) => (lore[pid] ? [{ program: lore[pid]!.program, snaps: n }] : []))), prep = practicePrep(w.franchise, t, w.rules, game);
  const faced = [...new Set(sits)].flatMap((sit) => { const by = new Map<string, number>(); for (const p of plays) by.set(p.playKind, (by.get(p.playKind) ?? 0) + p.snaps * sits.filter((s) => s === sit).length); return [...by].map(([playKind, snaps]) => ({ sit, playKind, snaps })); });
  const book = evoBookOf(st).map((e) => e.design), rand = seeded(7919 * (k + 1) + 13), f: PracticeField = { prep, faced, plays, ep: a.ep, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.7, caller: DEFAULT_CALLER_CONFIG };
  const made = defenseIdeaFrom(book, book, `i${k}`, rand, { seatsOf: (p) => deepSeats(prep.base, p), base: prep.base, hits: [] }, cfg.mutate), weights = faced.map((c) => c.snaps), total = weights.reduce((x, y) => x + y, 0);
  let u = rand() * total, aim = faced[0]!; for (const c of faced) { u -= c.snaps; if (u < 0) { aim = c; break; } }
  k++;
  if (!made) continue;
  const beat = process.env.BEST ? bestOf(st, t, made.from.packageId!, aim.sit, f) : made.from;
  const pairs = (seed: number, from: number, to: number, share: number, into?: Paired): Paired => practicePaired(f, aim, made.idea, beat, seed, from, to, share, into ? [...into] : undefined), s = k * 104729;
  const look12 = pairs(s, 0, 12, 0.5), look = pairs(s, 12, 32, 0.5, look12), fresh48 = pairs(s + 1, 0, 48, 0), fresh96 = pairs(s + 1, 48, 96, 0, fresh48), fresh = pairs(s + 1, 96, CONFIRM, 0, fresh96), real = pairs(s + 2, 0, TRUE, 0);
  appendFileSync(out!, `${JSON.stringify({ t, sit: aim.sit, kind: aim.playKind, crossed: !!made.crossed, own: beat === made.from, call: made.idea.call, from: made.from.call, look12, look, fresh48, fresh96, fresh, real })}\n`);
}
console.log(`${k} ideas ${((Date.now() - t0) / 1000).toFixed(0)}s`);
void playKindOf; void tape; void base;
