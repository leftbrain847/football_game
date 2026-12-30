import { beforeAll, describe, expect, it } from 'vitest';
import { generateFranchise, migrateFranchise, readSave, writeSave, type FranchiseState } from '../../src/franchise';
import {
  DEFAULT_LEAGUE_SIM_CONFIG, DEFAULT_TAPE_SEASONS, SLIM_BUDGET, franchiseOf, leagueOf, newWorld, playTrend, playsOfTheYear, simYears, slimFilm, teamsRan, trimFilm,
  type LeagueSimConfig, type LeagueWorld, type Tape,
} from '../../src/league';
import { SMALL } from './fixtures';
import { quickLearn } from './quick_learn';

// The tiniest league that still has divisions: 4 teams, 3 games, 2 make the playoffs.
const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });
const keepAll: LeagueSimConfig = { ...TINY, history: { ...TINY.history, tapeSeasons: 99 } };
const start = (): LeagueWorld => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });


describe('old seasons keep a slim film', () => {
  let full: LeagueWorld, trimmed: LeagueWorld;
  beforeAll(() => {
    full = simYears(start(), 5, keepAll);
    trimmed = simYears(start(), 5, TINY);
  }, 300_000);

  it(`the newest ${DEFAULT_TAPE_SEASONS} seasons keep all their film; older ones keep play lines and who ran them; nothing else changes`, () => {
    expect(TINY.history.tapeSeasons).toBe(DEFAULT_TAPE_SEASONS);
    const n = trimmed.history.length, old = n - DEFAULT_TAPE_SEASONS;
    trimmed.history.forEach((h, i) => {
      const f = full.history[i]!;
      expect(h.tape.plays).toEqual(f.tape.plays);
      if (i >= old) { expect(h).toEqual(f); return; }
      expect(h.runBy).toBeDefined();
      expect(h.tape.teams).toEqual({});
      for (const id of Object.keys(f.tape.plays)) expect(teamsRan(h, id)).toBe(teamsRan(f, id));
      const { tape: _a, runBy: _b, ...rest } = h, { tape: _c, ...restFull } = f;
      expect(rest).toEqual(restFull);
    });
    // The rest of the world is the same: the staffs learn only from the season just played.
    expect(trimmed.franchise).toEqual(full.franchise);
    expect(trimmed.adapt).toEqual(full.adapt);
  });

  it('the League screens read the same from slim seasons: play trends and plays of the year', () => {
    const src = (w: LeagueWorld) => ({ franchise: w.franchise, history: w.history, hall: w.hall, adapt: w.adapt });
    for (const id of Object.keys(full.adapt!.lore)) expect(playTrend(trimmed.history, id)).toEqual(playTrend(full.history, id));
    expect(playsOfTheYear(src(trimmed))).toEqual(playsOfTheYear(src(full)));
  });

  it('slimming is idempotent, and keeps at least the last season whole', () => {
    const once = trimFilm(full.history, 0);
    expect(once[once.length - 1]).toEqual(full.history[full.history.length - 1]);
    expect(trimFilm(once, 0)).toEqual(once);
    expect(slimFilm(once[0]!)).toBe(once[0]);
  });

  it('an old season keeps what it was played under: every sky\'s snaps, as counted', () => {
    const h = full.history[0]!, skies = { 'clear|run': [900, 4000, 400, 20, 8, -1200], 'rain|pass': [300, 1900, 120, 9, 12, -2400] } satisfies NonNullable<Tape['skies']>;
    const slim = slimFilm({ ...h, tape: { ...h.tape, skies } });
    expect(slim.tape.skies).toEqual(skies);
    expect(slim.tape.teams).toEqual({});
    // A season with no weather on record gets none.
    const { skies: _none, ...dry } = h.tape;
    expect('skies' in slimFilm({ ...h, tape: dry }).tape).toBe(false);
  });

  it('a slim season fits its budget (SLIM_BUDGET) and is a fraction of a full one', () => {
    const teams = full.franchise.league.teams.length;
    for (let i = 0; i < full.history.length - DEFAULT_TAPE_SEASONS; i++) {
      const slim = JSON.stringify(trimmed.history[i]).length, whole = JSON.stringify(full.history[i]).length;
      expect(slim).toBeLessThanOrEqual(SLIM_BUDGET.baseBytes + SLIM_BUDGET.bytesPerTeam * teams);
      expect(slim).toBeLessThan(whole / 2);
    }
  });

  it('a version 5 save migrates to 6: its league keeps full film only for the newest seasons, and reads back', () => {
    const f: FranchiseState = franchiseOf(full, null);
    const v5 = JSON.parse(JSON.stringify({ ...f, version: 5 }));
    const m = migrateFranchise(v5) as FranchiseState;
    expect(m.version).toBe(8); // the current version: 6 slimmed the film, 7 added contracts, 8 added jumping
    const l = leagueOf(m)!;
    expect(l.history).toEqual(trimFilm(full.history, DEFAULT_TAPE_SEASONS));
    expect(l.history.map((h) => h.year)).toEqual(full.history.map((h) => h.year));
    // Through the save file: an old save reads back migrated and valid.
    const r = readSave(writeSave(v5 as FranchiseState, 'old', '2026-12-03T00:00:00Z'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(leagueOf(r.state)!.history).toEqual(l.history);
    // A save without a league migrates untouched.
    const plain = { ...JSON.parse(JSON.stringify(start().franchise)), version: 5, extra: { league: null } };
    expect(migrateFranchise(plain)).toEqual({ ...plain, version: 8, extra: { ...plain.extra, cap: { dead: {} } } });
  });

  it('the default keeps three seasons', () => {
    expect(DEFAULT_LEAGUE_SIM_CONFIG.history.tapeSeasons).toBe(3);
  });
});
