import { describe, expect, it } from 'vitest';
import { draftOf } from '../../../src/franchise/draft';
import { newWorld, pendingJobs, playJob, ruledOf, startYear, withResults, type LeagueSeason, type LeagueWorld } from '../../../src/league';
import { LAB_GROUPS, labPrefs, rulesKey, withLab, type LabResult } from '../../../src/league/lab';
import type { LeagueLearning } from '../../../src/league/learning/config';
import { labStands } from '../../../src/league/learning/change';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { DEFAULT_TRADE_CONFIG } from '../../../src/franchise/trade';
import { draftOpening, usageModelOf } from '../../../src/league/world';
import { SMALL as LEAGUE, smallFranchise } from '../fixtures';
import { quickLearn } from '../quick_learn';

/** What a man or a position is worth is read once, and only while it is true (src/league/learning/change.ts). */

const SMALL = quickLearn(LEAGUE);
const learnBy = (w: LeagueWorld, learning: LeagueLearning): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), learning });
const NEW: LeagueLearning = { system: 'new' }, WITHOUT: LeagueLearning = { system: 'new', change: { enabled: false } };

/** A lab that says receivers are worth nothing under the league's rules and a lot under the standard ones. */
const lab = (wr: number): LabResult => ({ snaps: 1, epa: 0, success: 0, byType: {}, byPlay: {}, groups: Object.fromEntries(LAB_GROUPS.map((g) => [g.id, { strong: 0, weak: 0, value: g.positions.includes('WR') ? wr : 0.2 }])) });
const studied = (w: LeagueWorld): LeagueWorld => ({ ...w, franchise: withLab(w.franchise, { rulesKey: rulesKey(w.rules), here: lab(0), standard: lab(0.4) }) });
const fresh = (): LeagueWorld => studied(newWorld(smallFranchise(11), { adaptive: true }));

describe('the rules lab', () => {
  const team = fresh().franchise.league.teams[0]!.id, standard = DEFAULT_TRADE_CONFIG.player.positionWeight.WR;
  const wr = (w: LeagueWorld): number => usageModelOf(w).weights(team).WR;
  const other = (w: LeagueWorld): LeagueWorld => ({ ...w, rules: { sport: { series: { downsPerSeries: 3 } } } });
  /** A season of film that says nothing of any position. */
  const filmed = (w: LeagueWorld): LeagueWorld => ({ ...w, usage: { ...usageOf(), seasons: 1 } });

  it('is read in the first season, under the rules it was run on', () => {
    const w = fresh(), says = labPrefs(w.franchise.extra!['lab'] as Parameters<typeof labPrefs>[0], [team], w.franchise.seed)[team]!.WR!;
    expect(says).toBeLessThan(-0.1);
    expect(wr(learnBy(w, NEW))).toBe(wr(w));
    expect(wr(w)).toBeLessThan(standard);
  });

  it('is dropped with the first season of film, and when the rules change; classic reads it for good', () => {
    const on = learnBy(fresh(), NEW);
    for (const after of [filmed, other]) {
      expect(labStands(after(on))).toBe(false);
      expect(wr(after(on))).toBe(standard);
      expect(wr(after(fresh()))).toBe(wr(fresh()));
      expect(wr(after(learnBy(fresh(), WITHOUT)))).toBe(wr(fresh()));
    }
  });
});

const usageOf = (): NonNullable<LeagueWorld['usage']> => ({ version: 1, seasons: 0, players: {}, bodies: {}, pos: {}, touch: {}, rot: {}, used: {}, log: [] }) as unknown as NonNullable<LeagueWorld['usage']>;

describe('a ball carrier\'s weight', () => {
  const play = (w: LeagueWorld): { w: LeagueWorld; season: LeagueSeason } => { let j = startYear(w, SMALL); while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x))); return { w: j.start, season: j.season }; };

  it('is in his worth like every other man\'s, and not priced again on the board', { timeout: 120_000 }, () => {
    const p = play(newWorld(smallFranchise(11), { adaptive: true })), board = (w: LeagueWorld) => draftOf(draftOpening(w, p.season, ruledOf(w, SMALL), SMALL))!;
    const classic = board(p.w), on = board(learnBy(p.w, NEW)), without = board(learnBy(p.w, WITHOUT));
    expect(Object.keys(classic.prefs!).length).toBe(8);
    expect(on.prefs).toBeUndefined();
    expect(on.usagePoints).toEqual(classic.usagePoints);
    expect(on.usagePointsMax).toBe(classic.usagePointsMax);
    expect(without.prefs).toBeDefined();
  });
});
