import { it } from 'vitest';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league';
import { seeded } from '../../src/teams';
import { practicePrep } from '../../src/league/adapt/learn';
import { DEFAULT_DEFENSE_EVO } from '../../src/league/adapt/defense_evo_config';
import { deepSeats, facedPlays, practicePaired, startingBook, type PracticeField } from '../../src/league/adapt/defense_evo';
import { defenseIdeaFrom } from '../../src/league/adapt/defense_mutate';
import { DEFAULT_CALLER_CONFIG } from '../../src/league/adapt/staff';
import { DEFAULT_EPA_CONFIG } from '../../src/league/adapt/epa';
import { baseBook } from '../../src/league/adapt/program';
import { smallFranchise } from '../league/fixtures';

/**
 * What practice is worth: ideas drawn as an offseason draws them, the bar they are held to, and then what each is really
 * worth beside its parent on `TRUE` fresh snaps. `IDEAS=200 TRUE=300 npm run tune -- test/realism/defense_evo_practice`
 */
const env = process.env, N = Number(env.IDEAS ?? 120), TRUE = Number(env.TRUE ?? 300);
it('what practice keeps', { timeout: 7_200_000 }, () => {
  const s = smallFranchise(Number(env.SEED ?? 11)), cfg = DEFAULT_DEFENSE_EVO, plays = facedPlays(baseBook().map((program) => ({ program, snaps: 10 })));
  const teams = s.league.teams, preps = teams.map((t) => practicePrep(s, t.id, {}, DEFAULT_LEAGUE_SIM_CONFIG.game)), sits = ['early-long', 'early-long', 'early-medium', 'early-short', 'late-long', 'late-medium', 'late-short'];
  const faced = sits.flatMap((sit) => plays.map((p) => ({ sit, playKind: p.playKind, snaps: p.snaps }))), parents = startingBook(0).map((e) => e.design), rand = seeded(Number(env.SEED ?? 11) + 77);
  const out: { kept: boolean; cut: boolean; gain: number; x: number; sd: number }[] = [], t0 = performance.now();
  let practice = 0, snaps = 0;
  for (let i = 0; i < N; i++) {
    const prep = preps[i % preps.length]!, f: PracticeField = { prep, faced, plays, ep: {}, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.7, caller: DEFAULT_CALLER_CONFIG };
    const made = defenseIdeaFrom(parents, parents, `i${i}`, rand, { seatsOf: (p) => deepSeats(prep.base, p), base: prep.base, hits: [] }, cfg.mutate), aim = faced[Math.floor(rand() * faced.length)]!;
    if (!made) continue;
    const t1 = performance.now(), first = practicePaired(f, aim, made.idea, made.from, i * 7919 + 5, 0, cfg.invent.screen.snaps, cfg.invent.aimedShare), cut = first[1] / first[0] > cfg.invent.screen.margin - cfg.invent.keepMargin;
    const x = cut ? first : practicePaired(f, aim, made.idea, made.from, i * 7919 + 5, cfg.invent.screen.snaps, cfg.invent.snaps, cfg.invent.aimedShare, first);
    practice += performance.now() - t1; snaps += 2 * x[0];
    const y = practicePaired(f, aim, made.idea, made.from, i * 104729 + 11, 0, TRUE, 0), m = y[1] / y[0];
    out.push({ kept: !cut && x[1] / x[0] <= -cfg.invent.keepMargin, cut, gain: -m, x: -x[1] / x[0], sd: Math.sqrt(y[2] / y[0] - m * m) });
  }
  const mean = (a: number[]): number => a.reduce((p, q) => p + q, 0) / Math.max(1, a.length), kept = out.filter((o) => o.kept), show = (xs: typeof out): string => `${xs.length}, truly worth ${mean(xs.map((o) => o.gain)).toFixed(3)} a snap, better than its parent ${(100 * mean(xs.map((o) => (o.gain > 0 ? 1 : 0)))).toFixed(0)}%, by 0.1 or more ${(100 * mean(xs.map((o) => (o.gain > 0.1 ? 1 : 0)))).toFixed(0)}%`;
  // How much of what practice shows is there: the slope of true worth on what practice said, over every full practice.
  const full = out.filter((o) => !o.cut), mx = mean(full.map((o) => o.x)), mg = mean(full.map((o) => o.gain)), slope = mean(full.map((o) => (o.x - mx) * (o.gain - mg))) / mean(full.map((o) => (o.x - mx) ** 2));
  console.log(`practice said ${mean(kept.map((o) => o.x)).toFixed(3)} for the kept; of what practice says, ${(100 * slope).toFixed(0)}% is there\nideas ${show(out)}\ncut early ${out.filter((o) => o.cut).length}\nkept ${show(kept)}\nspread of a pair ${mean(out.map((o) => o.sd)).toFixed(2)} | ${(practice / Math.max(1, snaps)).toFixed(1)} ms a snap, all ${((performance.now() - t0) / 1000).toFixed(0)} s`);
});
