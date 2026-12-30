/**
 * Does the look ahead hold (src/league/mind/stay_before.ts)? In several leagues, at mid-season, every price range and
 * every chance the sheet would show, against what each man then did that summer. What you know of a man is what the
 * game would let you know (`characterIn`). `npm run tune -- test/realism/stay_ahead.tune.ts`; SEEDS (count), FROM, YEARS,
 * TEAMS (looked at each year), WEEK. Results are drawn (stay_drawn.ts); PLAYED=1 plays every game of a small league whose
 * staffs learn (8 teams, all looked at), where the season's film moves what a man is worth as well. The table is in docs/decisions/he_has_a_say.md.
 */
import { it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, franchiseOf, newWorld, startYear, stepYear, type LeagueSimConfig } from '../../src/league';
import { DEFAULT_STAY_CONFIG, answersOf } from '../../src/league/mind/stay';
import { stayPreview, type StayPreview } from '../../src/league/mind/stay_before';
import { beforeWords } from '../../src/league/mind/stay_words';
import { knownMind } from '../../src/client/franchise/deals';
import { SMALL, smallFranchise } from '../league/fixtures';
import { drawnSeason, drawnYear } from './stay_drawn';

const num = (k: string, d: number): number => Number(process.env[k] ?? d);
const SEEDS = num('SEEDS', 4), FROM = num('FROM', 900), YEARS = num('YEARS', 5), TEAMS = num('TEAMS', 8), PLAYED = num('PLAYED', 0) === 1, WEEK = num('WEEK', PLAYED ? 3 : 9);

it('the look ahead against the summer', () => {
  const cfg: LeagueSimConfig = { ...(PLAYED ? SMALL : DEFAULT_LEAGUE_SIM_CONFIG), stay: { ...DEFAULT_STAY_CONFIG, enabled: true } };
  const rows: { p: StayPreview; asked: number | null; left: boolean; stayed: boolean }[] = [], ms: number[] = [];
  for (let s = 0; s < SEEDS; s++) {
    let w = PLAYED ? newWorld(smallFranchise(FROM + s), { adaptive: true }) : newWorld(generateFranchise(FROM + s));
    for (let y = 0; y < YEARS; y++) {
      const teams = w.franchise.league.teams.map((t) => t.id).filter((_, i) => PLAYED || (i + y) % Math.ceil(32 / TEAMS) === 0);
      let job = PLAYED ? startYear(w, cfg) : null;
      while (job && job.season.week < WEEK) job = stepYear(job);
      const half = job ? job.season : drawnSeason(w, cfg, FROM + s, 0.35, WEEK);
      const looks = teams.map((t) => { const f = franchiseOf(w, t), t0 = performance.now(), ps = stayPreview(f, t, half, (id) => knownMind(f, id), cfg); ms.push(performance.now() - t0); return { t, ps }; });
      while (job && job.stage !== 'done') job = stepYear(job);
      w = job ? job.world! : drawnYear(w, cfg, FROM + s, 0.35);
      for (const { t, ps } of looks) { const said = new Map(answersOf(w.franchise, t).map((a) => [a.player, a])); for (const p of ps) { const a = said.get(p.player); rows.push({ p, asked: a && a.outcome !== 'left' ? a.asked : null, left: a?.outcome === 'left', stayed: a?.outcome === 'signed' }); } }
    }
  }
  const pct = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(0)}% of ${b}`, out: string[] = [];
  const priced = rows.filter((r) => r.asked !== null && r.p.odds.asked), inside = priced.filter((r) => r.asked! >= r.p.odds.asked!.lo && r.asked! <= r.p.odds.asked!.hi);
  out.push(`${rows.length} men, ${SEEDS} leagues; a look takes ${(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(0)} ms`, `asked inside the range shown: ${pct(inside.length, priced.length)}; below ${pct(priced.filter((r) => r.asked! < r.p.odds.asked!.lo).length, priced.length)}`);
  for (const [lo, hi] of [[0, 3000], [3000, 10000], [10000, 1e9]] as const) { const x = priced.filter((r) => r.asked! >= lo && r.asked! < hi); out.push(`  asked ${lo / 1000} to ${hi / 1000}M: ${pct(x.filter((r) => inside.includes(r)).length, x.length)}`); }
  out.push(`width of a range, share of its middle: ${(priced.reduce((a, r) => a + (2 * (r.p.odds.asked!.hi - r.p.odds.asked!.lo)) / (r.p.odds.asked!.hi + r.p.odds.asked!.lo), 0) / priced.length).toFixed(2)}`);
  for (const [name, chance, did] of [['wanted back', (r: (typeof rows)[0]) => 1 - r.p.odds.letGo - r.p.odds.retires, (r: (typeof rows)[0]) => r.asked !== null || r.left]] as const)
    for (const [lo, hi] of [[0, 0.05], [0.05, 0.2], [0.2, 0.5], [0.5, 0.8], [0.8, 0.95], [0.95, 1.01]] as const) { const x = rows.filter((r) => chance(r) >= lo && chance(r) < hi); out.push(`  ${name}, said ${lo} to ${Math.min(1, hi)}: happened ${pct(x.filter(did).length, x.length)}`); }
  for (const [lo, hi] of [[0, 0.02], [0.02, 0.15], [0.15, 0.5], [0.5, 0.8], [0.8, 1.01]] as const) { const x = rows.filter((r) => (r.asked !== null || r.left) && r.p.odds.leaves >= lo && r.p.odds.leaves < hi); out.push(`  leaves, said ${lo} to ${Math.min(1, hi)}: happened ${pct(x.filter((r) => r.left).length, x.length)}`); }
  const by = new Map<string, number[]>();
  for (const r of rows) { const h = beforeWords(r.p).headline.replace(/\$[\d.]+[MK]/g, '$'), v = by.get(h) ?? [0, 0, 0, 0]; v[0]!++; if (r.stayed) v[1]!++; if (r.left) v[2]!++; by.set(h, v); }
  for (const [h, v] of [...by].sort((a, b) => b[1][0]! - a[1][0]!)) out.push(`"${h}": ${v[0]} men, ${pct(v[1]!, v[0]!)} stayed, ${v[2]} left`);
  console.log(out.join('\n'));
}, 1e8);
