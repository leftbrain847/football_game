import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, newWorld, pendingJobs, startYear, stepYear, yearLog, type LeagueSimConfig, type Tape } from '../../src/league';
import { skiesOf, skyGames, weatherRows } from '../../src/league/insight';
import { PLAYOFF_WEEK } from '../../src/league/season';
import { buildSeasonIndex, emptyDictionary } from '../../src/league/warehouse';
import { SMALL } from './fixtures';

const film: NonNullable<Tape['skies']> = { 'clear|run': [300, 1200, 120, 9, 4, -600], 'clear|pass': [700, 4200, 330, 25, 20, 3500], 'snow|pass': [40, 160, 15, 1, 3, -400] };

describe('what the weather did to a season', () => {
  it('reads each sky the season had, clear first; nothing recorded is nothing, never zeros', () => {
    const rows = weatherRows(film, null)!;
    expect(rows.map((r) => r.sky)).toEqual(['clear', 'snow']);
    expect(rows[0]).toEqual({ sky: 'clear', games: null, points: null, runShare: 0.3, run: { snaps: 300, epa: -0.02 }, pass: { snaps: 700, epa: 0.05 } });
    expect(rows[1]).toMatchObject({ runShare: 0, run: { snaps: 0, epa: 0 }, pass: { snaps: 40, epa: -0.1 } });
    expect(weatherRows(undefined, null)).toBeNull();
    expect(weatherRows({}, null)).toBeNull();
  });

  it('counts games and points by sky, the regular season only; a game with no score blanks its points', () => {
    const g = (sky: string | null, week: number, final?: [number, number]) => ({ seed: 1, home: 'a', away: 'b', week, engine: [], schema: 1, engineVersion: '', ...(sky ? { sky: { sky, strength: 1, towardDeg: 0 } } : {}), ...(final ? { final } : {}) });
    expect(skyGames({ games: [g('rain', 1, [10, 20]), g('rain', 2, [3, 7]), g('snow', 3), g('rain', PLAYOFF_WEEK + 1, [50, 50])] })).toEqual({ rain: { games: 2, points: 40 }, snow: { games: 1, points: null } });
    expect(skyGames({ games: [g(null, 1, [10, 20])] })).toBeNull();
  });

  it('a recount leaves out what the film does: kneels, spikes, tries, kicks and the playoffs', () => {
    const dict = { programs: ['e:slants', 'e:kneel', 'e:spike'] }, games = [{ week: 1, sky: { sky: 'snow', strength: 1, towardDeg: 0 } }, { week: PLAYOFF_WEEK + 1, sky: { sky: 'snow', strength: 1, towardDeg: 0 } }];
    // game, program, type (1 run, 2 pass, 3 kick), down, EPA
    const plays = [[0, 0, 2, 1, 50], [0, 1, 1, 1, -90], [0, 2, 2, 2, -40], [0, 0, 1, 0, 100], [0, 0, 3, 4, 10], [1, 0, 1, 1, 70], [0, 0, 1, 2, 20]];
    const col = (k: number): number[] => plays.map((p) => p[k]!), none = plays.map(() => 0);
    const idx = { rows: plays.length, cols: { game: col(0), program: col(1), type: col(2), down: col(3), epa: col(4), yards: none, success: none } };
    const got = skiesOf(idx as never, { games } as never, dict)!;
    expect(Object.fromEntries(Object.entries(got).map(([k, l]) => [k, [l[0], l[5]]]))).toEqual({ 'snow|pass': [1, 50], 'snow|run': [1, 20] });
  });

  it('a season whose film is gone is counted again from its log, the same to the snap', () => {
    const cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, ...SMALL.game.engine }, conditions: { enabled: true } } };
    let j = startYear(newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true }), cfg, { log: true });
    while (pendingJobs(j).length) j = stepYear(j);
    const wh = yearLog(j)!, dict = emptyDictionary(), idx = buildSeasonIndex(wh, dict);
    j = stepYear(j);
    const kept = j.world!.history[0]!.tape.skies!, again = skiesOf(idx, wh, dict)!;
    expect(Object.keys(kept).length).toBeGreaterThan(1);
    // Snaps and points added, exactly; the log keeps whole yards, so yards are left out.
    const of = (s: NonNullable<Tape['skies']>) => Object.fromEntries(Object.keys(s).sort().map((k) => [k, [s[k]![0], s[k]![5]]]));
    expect(of(again)).toEqual(of(kept));
  }, 300_000);
});
