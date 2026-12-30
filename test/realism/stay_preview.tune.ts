/**
 * Does "Deals ending" tell the truth ahead of the summer? What each man's row said in midseason and once the season was
 * over, against what he then asked and did (src/league/mind/stay_before.ts). Leagues that really play their games, their
 * staffs learning from film, because a man's price follows his film as well as his ratings. `npm run tune --
 * test/realism/stay_preview.tune.ts`; SEEDS, YEARS, FROM. Prints one line a man (OUT=file) and the shares that held.
 */
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { franchiseOf, newWorld, simYear, type LeagueSeason, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { characterIn } from '../../src/league/mind/know';
import { DEFAULT_STAY_CONFIG, answersOf, type KnownMind } from '../../src/league/mind/stay';
import { stayPreview, type StayPreview } from '../../src/league/mind/stay_before';
import { ageOf } from '../../src/franchise/player';
import { SMALL, smallFranchise } from '../league/fixtures';

const num = (k: string, d: number): number => Number(process.env[k] ?? d);
const SEEDS = num('SEEDS', 2), YEARS = num('YEARS', 3), FROM = num('FROM', 40);

it('the preview against the summer', () => {
  const cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: num('QUARTER', 60) } } }, stay: { ...DEFAULT_STAY_CONFIG, enabled: true } }, rows: Record<string, unknown>[] = [];
  for (let s = 0; s < SEEDS; s++) {
    let w: LeagueWorld = newWorld(smallFranchise(FROM + s), { adaptive: true });
    for (let y = 0; y < YEARS; y++) {
      let ms = 0; const t0 = Date.now(), seen: { at: string; p: StayPreview; team: string }[] = [], before = w;
      const look = (at: string, season: LeagueSeason): void => { for (const t of before.franchise.league.teams) { const f = franchiseOf(before, t.id); const known = (id: string): KnownMind => { const c = characterIn(f, id)?.character; const r = (e: { mean: number; sd: number }) => ({ lo: Math.max(0, e.mean - e.sd), hi: Math.min(100, e.mean + e.sd) }); return c ? { workEthic: r(c.workEthic), loyalty: r(c.loyalty), ambition: r(c.ambition) } : {}; }; const t1 = Date.now(), ps = stayPreview(f, t.id, season, known, cfg); ms += Date.now() - t1; for (const p of ps) seen.push({ at, p, team: t.id }); } };
      let last: LeagueSeason | null = null;
      const weeks = cfg.calendar.regularSeasonWeeks;
      w = simYear(w, cfg, (x) => { last = x; if (x.week === 1) look('first', x); if (x.week === Math.round(weeks / 2)) look('mid', x); });
      look('end', { ...last!, week: weeks });
      const said = new Map(before.franchise.league.teams.flatMap((t) => answersOf(w.franchise, t.id)).map((a) => [a.player, a]));
      for (const { at, p, team } of seen) {
        const a = said.get(p.player), man = before.franchise.players[p.player]!;
        rows.push({ seed: FROM + s, y, at, team, id: p.player, pos: man.position, age: ageOf(man, before.franchise.clock.year + 1), curve: man.devCurve, staff: p.staff, market: p.market, lo: p.asked.lo, hi: p.asked.hi, tlo: p.range.total.lo, thi: p.range.total.hi, leaves: p.range.leaves, slo: p.summers.asked?.lo ?? null, shi: p.summers.asked?.hi ?? null, ssign: p.summers.signed, sleft: p.summers.left, sgone: p.summers.gone, did: a?.outcome ?? 'letGo', real: a?.market ?? null, asked: a?.asked ?? null });
      }
      console.log(`seed ${FROM + s} year ${y}: ${Math.round((Date.now() - t0) / 1000)} s, ${seen.length} rows, a preview ${Math.round(ms / (2 * before.franchise.league.teams.length))} ms`);
    }
  }
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(rows));
}, 1e8);
