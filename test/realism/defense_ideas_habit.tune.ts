import { it } from 'vitest';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, mergeTape, emptyTape, newWorld, simYears, staffsOf, startGame, type GameSimConfig, type GameStaff, type LeagueSimConfig, type Tape } from '../../src/league';
import { adaptOffseason, withSeasonFilm } from '../../src/league/adapt/learn';
import { DEFAULT_DEFENSE_IDEAS } from '../../src/league/adapt/defense_ideas';
import { SMALL, smallFranchise } from '../league/fixtures';

/**
 * Do league staffs find an answer when a simmed offense has a habit (docs/decisions/defenses_learn.md)? 8 teams; for each play of `PLAYS`, a round of
 * games in which every offense's book is that play alone goes on film; the staffs have an offseason on it; then the same round again (new
 * seeds) against defenses with what they drew up and without. `PLAYS=fourVerticals,slants ROUNDS=4 npm run tune -- test/realism/defense_ideas_habit`
 */
const env = process.env;
it('one-play offenses, before and after an offseason', { timeout: 7_200_000 }, () => {
  const game: GameSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, clock: { quarterSeconds: 450 } }, defenseIdeas: { ...DEFAULT_DEFENSE_IDEAS, enabled: true } }, cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: game.engine } };
  const w = simYears(newWorld(smallFranchise(11), { adaptive: true }), 1, cfg), c = coachingOf(w)!, ids = w.franchise.league.teams.map((t) => t.id), rounds = Number(env.ROUNDS ?? 4);
  for (const play of (env.PLAYS ?? 'fourVerticals,slants,mesh,paBoot,power').split(',')) {
    const only = (s: GameStaff): GameStaff => ({ ...s, opponentMix: { [`base.${play}`]: 1 }, staff: { ...s.staff, book: s.staff.book.filter((e) => e.program.id === `base.${play}`) } });
    const round = (from: number, coach: typeof c): Tape => {
      let t = emptyTape();
      for (let r = 0; r < rounds; r++) for (let i = 0; i < ids.length; i += 2) { const h = ids[i]!, a = ids[(i + 1 + 2 * r) % ids.length]!, [x, y] = staffsOf(coach, h, a)!, run = startGame(w.franchise, h, a, from + r * 100 + i, { config: game, staffs: [only(x), only(y)], ep: c.ep }); while (!run.step().done); t = mergeTape(t, run.finish().tape); }
      return t;
    };
    const film = round(1000, c), off = adaptOffseason(w.franchise, w.adapt!, film, w.franchise.clock.year + 1, {}, game), kept = off.report.defenses!;
    // The same staffs on the same film, with the designs and without: what the designs alone do.
    const coach = (designs: boolean) => ({ ...c, staffs: Object.fromEntries(Object.entries(c.staffs).map(([t, s]) => [t, { ...withSeasonFilm(s, film), ...(designs ? { defenseBook: off.adapt.staffs[t]!.defenseBook ?? [] } : {}) }])) });
    const line = (t: Tape): string => { const l = t.plays[`base.${play}`]!; return `${(l[1] / l[0]).toFixed(2)}y ${(l[5] / 100 / l[0]).toFixed(3)} (${l[0]})`; };
    const before = round(50_000, coach(false)), after = round(50_000, coach(true)), d = Object.entries(after.decisions ?? {}).filter(([k]) => k.startsWith('design@')), n = d.filter(([k]) => !k.endsWith('|own')).reduce((x, [, l]) => x + l[0], 0);
    console.log(`${play.padEnd(16)} tried ${kept.tried}, kept ${kept.kept} by 8 staffs | without ${line(before)}, with ${line(after)}, on ${n} snaps`);
  }
});
