/**
 * Learning the new rules on the client (src/client/league/learn.ts, docs/decisions/one_expected_points.md): with one
 * expected-points source on, the bootstrap's practice games are played once, with a line saying so, and the file is
 * saved with their result before the season's first game; opening that file again plays none of them. Off (the
 * default): nothing to learn, nothing runs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const boots = vi.hoisted(() => ({ games: 0 }));
// Every bootstrap game is a `playGame` with the switch off inside (src/league/ep_bootstrap.ts): counted here.
vi.mock('../../../src/league/match', async (actual) => {
  const m = await actual<typeof import('../../../src/league/match')>();
  const playGame: typeof m.playGame = (...a) => {
    if (a[4]?.config?.oneEp?.enabled === false) boots.games++;
    return m.playGame(...a);
  };
  return { ...m, playGame };
});

import { generateFranchise, type FranchiseState } from '../../../src/franchise';
import { yearNow } from '../../../src/client/franchise/league_run';
import { chipWords } from '../../../src/client/league/job';
import { learnRules, learnWords, withLearned } from '../../../src/client/league/learn';
import { simSeasons, type SimProgress } from '../../../src/client/league/sim';
import { DEFAULT_ONE_EP, epSamples, type OneEpConfig } from '../../../src/league/adapt/ep_table';
import type { LeagueSimConfig } from '../../../src/league/config';
import { finishYear, newWorld, pendingJobs, resumeYear, setRules, simYear, startYear, stepYear, type LeagueWorld } from '../../../src/league';
import { leagueOf } from '../../../src/league/saved';
import { epStartDue, ruledOf } from '../../../src/league/world';
import { checkpointIn, learningRules, rulesToLearn } from '../../../src/league/store/rewind';
import { SMALL, smallFranchise } from '../../league/fixtures';

const GAMES = 4;
const ONE: OneEpConfig = { ...DEFAULT_ONE_EP, enabled: true, bootstrap: { games: GAMES, untilSnaps: 500 } };
const ON: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, oneEp: ONE } };
/** The file as a later visit reads it from the store: every object new. */
const reopened = (s: FranchiseState): FranchiseState => JSON.parse(JSON.stringify(s)) as FranchiseState;

describe('learning the new rules on the client', () => {
  beforeEach(() => { boots.games = 0; });

  it('off: nothing to learn, no practice game, the file untouched; on is the default (since 2026-12-27), so a config that does not say has rules to learn', async () => {
    const s = smallFranchise(), OFF: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, oneEp: { ...DEFAULT_ONE_EP, enabled: false } } };
    expect(DEFAULT_ONE_EP.enabled).toBe(true);
    expect(rulesToLearn(s, SMALL)).toBe(true);
    expect(rulesToLearn(s, OFF)).toBe(false);
    const steps: unknown[] = [];
    expect(await learnRules(s, OFF, (l) => steps.push(l))).toBe(s);
    expect(learningRules(s, OFF).next()).toEqual({ done: true, value: s });
    expect(steps).toEqual([]);
    expect(boots.games).toBe(0);
  });

  it('the words: the plain line, then how far it is', () => {
    expect(learnWords({ done: 0, games: 24 })).toBe('Getting the league ready: 24 practice games');
    expect(learnWords({ done: 3, games: 24 })).toBe('Getting the league ready: 24 practice games (3 of 24 played)');
    // A rule can change in week 4, so it says nothing of the season's start.
    expect(learnWords({ done: 3, games: 100, traits: 'trial' })).toBe('Teams are trying the game out before they play for real: 3%');
    expect(learnWords({ done: 40, games: 100, traits: 'rules' })).toBe('Teams are practicing your house rules: 40%');
    expect(learnWords({ done: 40, games: 100, traits: 'physics' })).toBe('Teams are practicing your physics changes: 40%');
    expect(chipWords({ season: 1, seasons: 1, year: 2031, stage: 'season', week: 0, weeks: 7, share: 0, secondsLeft: null, learning: { done: 3, games: 24 } })).toBe('Learning the rules · 3 of 24');
  });

  it('on: learned once, a game at a time, and saved; the file opened again plays no practice game', { timeout: 600_000 }, async () => {
    const s = smallFranchise();
    expect(rulesToLearn(s, ON)).toBe(true);
    const steps: { done: number; games: number }[] = [];
    const saved = await learnRules(s, ON, (l) => steps.push(l));
    expect(steps).toEqual(Array.from({ length: GAMES + 1 }, (_, done) => ({ done, games: GAMES })));
    expect(boots.games).toBe(GAMES);
    // The saved file carries the start: this year's, for these rules, with the practice games' snaps.
    const ep = leagueOf(saved)!.ep!;
    expect(ep.year).toBe(s.clock.year);
    expect(epSamples(ep.boot)).toBeGreaterThan(100);
    expect(saved.players).toBe(s.players);
    // A later visit: nothing to learn, and the year (your own game's context) is built without a practice game.
    const again = reopened(saved);
    boots.games = 0;
    expect(rulesToLearn(again, ON)).toBe(false);
    expect(await learnRules(again, ON)).toBe(again);
    const y = yearNow(again, ON);
    expect(boots.games).toBe(0);
    expect(y.season.ep).toEqual({ key: ep.key, boot: ep.boot });
    // The count is a real one: the same file without the saved start has to play them (and gets the same start).
    const bare = yearNow(reopened(s), ON);
    expect(boots.games).toBe(GAMES);
    expect(bare.season.ep).toEqual(y.season.ep);
    // A file changed while the practice games ran keeps its change and takes the start.
    const edited: FranchiseState = { ...reopened(s), extra: { ...s.extra, watch: ['x'] } };
    const both = withLearned(edited, saved);
    expect(both.extra?.['watch']).toEqual(['x']);
    expect(leagueOf(both)!.ep).toEqual(ep);
  });

  it('the league sim learns first, says so, and saves before week 1; stopped and started again, it learns nothing twice', { timeout: 900_000 }, async () => {
    const s = smallFranchise();
    const run1: { progress: SimProgress[]; saves: FranchiseState[] } = { progress: [], saves: [] };
    const first = simSeasons(s, 1, (p) => { run1.progress.push(p); }, async () => {}, {
      config: ON, workers: 0,
      // Stop at the first save: the file with the start, before any week is played (its own hook, `onLearned`: no
      // week has finished; a week's save would land in `saves` as well).
      onLearned: async (next) => { run1.saves.push(next); first.stop(); },
      onWeek: async (next) => { run1.saves.push(next); },
    });
    expect((await first.done).stopped).toBe(true);
    expect(boots.games).toBe(GAMES);
    expect(run1.saves).toHaveLength(1);
    const saved = run1.saves[0]!;
    expect(checkpointIn(saved)).toBeNull();
    expect(epSamples(leagueOf(saved)!.ep!.boot)).toBeGreaterThan(100);
    // Every step so far was the learning line, 0 through all its games; the season had not begun.
    expect(run1.progress.map((p) => p.learning)).toEqual(Array.from({ length: GAMES + 1 }, (_, done) => ({ done, games: GAMES })));
    expect(run1.progress.every((p) => p.stage === 'season' && p.week === 0 && p.share === 0)).toBe(true);
    // The next visit: the sim goes straight to week 1 (stopped at its first save, the week-1 checkpoint).
    boots.games = 0;
    const run2: SimProgress[] = [];
    const second = simSeasons(reopened(saved), 1, (p) => { run2.push(p); }, async () => {}, { config: ON, workers: 0, onWeek: async () => { second.stop(); } });
    await second.done;
    expect(boots.games).toBe(0);
    expect(run2.length).toBeGreaterThan(0);
    expect(run2.some((p) => p.learning)).toBe(false);
  });

  it('a league whose seasons film too little keeps what it learned: the next seasons under the same rules play no practice game, straight through or resumed', { timeout: 300_000 }, () => {
    // Four teams, three games each at 1-minute quarters: every season leaves the film under the bootstrap's bar.
    const THIN: LeagueSimConfig = { ...ON, calendar: { ...ON.calendar, regularSeasonWeeks: 4 }, schedule: { ...ON.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...ON.playoffs, perConference: 2 } };
    const w0 = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true }), w1 = simYear(w0, THIN);
    expect(epSamples(w1.adapt!.ep)).toBeGreaterThan(0);
    expect(epSamples(w1.adapt!.ep)).toBeLessThan(ONE.bootstrap.untilSnaps);
    expect(boots.games).toBe(GAMES);
    // The start it holds for the coming season is the one it learned, for that year.
    expect(w1.ep!.year).toBe(w1.franchise.clock.year);
    expect(epSamples(w1.ep!.boot)).toBeGreaterThan(100);
    const w2 = simYear(w1, THIN);
    expect(boots.games).toBe(GAMES);
    expect(w2.ep).toEqual({ ...w1.ep!, year: w2.franchise.clock.year });
    // Resumed from its first week, through the store's JSON: the same world, and nothing learned again.
    let j = startYear(w1, THIN);
    while (j.season.week < 1) j = stepYear(j);
    const season = (JSON.parse(JSON.stringify(j.season))) as typeof j.season;
    let r = resumeYear(JSON.parse(JSON.stringify(w1)) as LeagueWorld, THIN, season);
    while (pendingJobs(r).length) r = stepYear(r);
    expect(JSON.stringify(finishYear(r).world)).toBe(JSON.stringify(w2));
    expect(boots.games).toBe(GAMES);
    // The same rules are nothing to learn; other rules are another game, and are.
    expect(epStartDue({ ...w2, franchise: { ...w2.franchise, clock: { ...w2.franchise.clock, year: w2.franchise.clock.year + 1 } } }, ruledOf(w2, THIN).game)).toBe(false);
    const other = setRules(w2, { sport: { scoring: { touchdown: 9 } } });
    expect(epStartDue(other, ruledOf(other, THIN).game)).toBe(true);
  });
});
