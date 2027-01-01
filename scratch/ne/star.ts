/** What a winning defense does to each play (lane NE; branch only): node star.mjs <run folder> <design id> <snaps a play> */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { applyPlay, runPlay, startSeries } from '../../engine/src';
import { matchLineups } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { BASE_DEFENSES } from '../../src/league/adapt/defense_base';
import { facedPlays, facedSnap } from '../../src/league/adapt/defense_evo';
import { DEFAULT_EPA_CONFIG } from '../../src/league/adapt/epa';
import { practicePrep } from '../../src/league/adapt/learn';
import { repEpa } from '../../src/league/adapt/practice_rep';
import { DEFAULT_CALLER_CONFIG } from '../../src/league/adapt/staff';
const [, , dir, id, per] = process.argv, w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adaptNew!, game = DEFAULT_LEAGUE_SIM_CONFIG.game;
const star = a.defenses!.lore[id!]!.design, by = (n: string) => BASE_DEFENSES.find((b) => b.design.id === `def.base.${n}`)!.design, arms = { star, robber: by('nickel_robber'), cover1: { packageId: 'nickel', coverage: 'cover1', blitzers: 0 } as const, quarters: { packageId: 'nickel', coverage: 'quarters', blitzers: 0 } as const, poach: { packageId: 'nickel', coverage: 'poach', blitzers: 0 } as const, cover3: { packageId: 'nickel', coverage: 'cover3', blitzers: 0 } as const };
const ran = Object.entries(w.history.at(-1)!.tape!.plays).filter(([pid]) => a.lore[pid]).sort((x, y) => y[1][0] - x[1][0]).slice(0, 12), teams = w.franchise.league.teams.map((t) => t.id).sort();
for (const [pid, l] of ran) {
  const plays = facedPlays([{ program: a.lore[pid]!.program, snaps: 1 }]), out: string[] = [];
  for (const [name, d] of Object.entries(arms)) {
    let e = 0, y = 0, q = 0, n = 0, td = 0, pick = 0, sack = 0, inc = 0;
    for (let i = 0; i < Number(per); i++) {
      const k = i % 6, prep = { ...practicePrep(w.franchise, teams[(k * 2 + 7) % 12]!, w.rules, game), lineups: matchLineups(w.franchise, teams[(k * 2) % 12]!, teams[(k * 2 + 7) % 12]!) };
      const s = facedSnap({ prep, faced: [{ sit: 'early-long', playKind: plays[0]!.playKind, snaps: 1 }], plays, ep: a.ep, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.85, caller: DEFAULT_CALLER_CONFIG }, { sit: 'early-long', playKind: plays[0]!.playKind }, 31, i, 0)!;
      const rep = s.rep(d as never), v = repEpa(rep, a.ep, DEFAULT_EPA_CONFIG); e += v; q += v * v; n++;
      const end = runPlay({ config: rep.config, setup: rep.setup, inputs: rep.inputs, log: false }).state, s0 = startSeries(rep.drive), R = applyPlay({ ...s0, drive: { ...s0.drive, ...{ down: rep.setup.down, distance: rep.setup.distance, yardsToGoal: rep.setup.yardsToGoal } } }, end, rep.config).last as { outcome?: string; yards?: number } | null ?? {};
      y += R.yards ?? 0; if (R.outcome === 'interception') pick++; if (R.outcome === 'sack') sack++; if (R.outcome === 'incomplete') inc++; if (R.outcome === 'touchdown') td++;
    }
    out.push(`${name} ${(e / n).toFixed(2)}±${Math.sqrt((q / n - (e / n) ** 2) / n).toFixed(2)} ${(y / n).toFixed(1)}y int${pick} sk${sack} inc${inc} td${td}`);
  }
  console.log(`${pid} (${l[0]}) ${plays[0]!.playKind}: ${out.join(' | ')}`);
}
