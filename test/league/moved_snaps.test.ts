import { describe, expect, it } from 'vitest';
import { changePosition, DEFAULT_FIT_CONFIG, pinPlayer, repsOf, setSlot } from '../../src/franchise';
import type { FranchiseState, PlayerId } from '../../src/franchise/types';
import { newWorld, simYear } from '../../src/league';
import { emptyTape } from '../../src/league/match';
import { newSeason } from '../../src/league/season';
import { learningLine, learnMoved, movedSnaps, moveProgress, progressWords } from '../../src/league/moved_snaps';
import { withCheckpoint } from '../../src/league/store/rewind';
import { emptyUsage, useKey, type UsageTape } from '../../src/league/usage/record';
import { quickLearn } from './quick_learn';
import { SMALL, smallFranchise } from './fixtures';

const base: FranchiseState = (() => { const f = smallFranchise(); return { ...f, userTeamId: f.league.teams[0]!.id }; })();
const me = base.userTeamId!, te = base.depthCharts[me]!.slots.Y[0]!, OF = DEFAULT_FIT_CONFIG.familiarity.repsToLearn;
const film = (lines: [PlayerId, string, number][]): UsageTape => ({ ...emptyUsage(), p: Object.fromEntries(lines.map(([id, slot, n]) => [useKey(me, id, slot), [n, 0]])) });
const season = (usage: UsageTape) => ({ ...newSeason(base), week: 6, tape: { ...emptyTape(), usage } });

describe('a man you moved learns in simmed games', () => {
  const moved = changePosition(base, te, 'RB');

  it('his snaps at the new spot count at the season’s end, whatever slot of it he filled; those at his own don’t', () => {
    const s = learnMoved(moved, season(film([[te, 'RB', 200], [te, 'RB2', 40], [te, 'Y', 300]])));
    expect(repsOf(s.state, te)).toEqual({ RB: 240 });
    expect(s.moments).toEqual([]);
    expect(progressWords(moveProgress(s.state, te, 'RB')!)).toBe(`240 of ${OF} snaps at RB`);
  });

  it('says it once when he gets there', () => {
    const one = learnMoved(moved, season(film([[te, 'RB', OF - 1]]))), two = learnMoved(one.state, season(film([[te, 'RB', 1]])));
    expect(one.moments).toEqual([]);
    expect(two.moments.map(([id, m]) => [id, m.k])).toEqual([[te, 'learned']]);
    expect(moveProgress(two.state, te, 'RB')).toBeNull();
    expect(learnMoved(two.state, season(film([[te, 'RB', 50]]))).moments).toEqual([]);
  });

  it('this season’s are shown apart until they count', () => {
    const s = withCheckpoint(moved, { kind: 'year-checkpoint', v: 1, year: base.clock.year, week: 6, season: season(film([[te, 'RB', 130]])), check: 0 });
    expect(learningLine(s, te)).toBe(`0 of ${OF} snaps at RB (+130 when the season ends)`);
    expect(learningLine(base, te)).toBeNull();
  });

  it('a spot you gave him on your chart counts too; a man only his staff moved doesn’t, with `everyone` off', () => {
    const f = film([[te, 'RB', 90]]);
    expect(movedSnaps(base, f)).toEqual([]);
    expect(learnMoved(base, season(f)).state).toBe(base);
    expect(movedSnaps(base, f, { everyone: true })).toEqual([{ id: te, position: 'RB', snaps: 90 }]);
    expect(movedSnaps(setSlot(base, me, 'off_base', 'RB', [te]), f)).toEqual([{ id: te, position: 'RB', snaps: 90 }]);
  });

  it('pinned at the spot he goes on learning after the offseason built the chart anew, and so does a man who has begun', () => {
    const f = film([[te, 'RB', 100]]), anew = (s: FranchiseState): FranchiseState => ({ ...s, extra: { ...s.extra, depth: { ...(s.extra!['depth'] as object), teams: {} } } });
    const pinned = anew(pinPlayer(setSlot(base, me, 'off_base', 'RB', [te]), me, te, 'RB', 0));
    expect(movedSnaps(pinned, f).length).toBe(1);
    const begun = anew(learnMoved(setSlot(base, me, 'off_base', 'RB', [te]), season(f)).state);
    expect(repsOf(learnMoved(begun, season(f)).state, te).RB).toBe(200);
  });

  it('says nothing about a man whose snaps don’t count', () => {
    const s = { ...base, depthCharts: { ...base.depthCharts, [me]: { ...base.depthCharts[me]!, slots: { ...base.depthCharts[me]!.slots, RB: [te] } } } };
    expect(moveProgress(s, te, 'RB')).toBeNull();
  });

  it('a simmed year does it', () => {
    const cfg = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } } });
    const started = setSlot(moved, me, 'off_base', 'RB', [te]);
    const after = simYear(newWorldOf(started), cfg).franchise, n = repsOf(after, te).RB ?? 0;
    expect(n).toBeGreaterThan(20);
  }, 120_000);
});

/** The world with the chart as you set it (a new world rebuilds every chart). */
const newWorldOf = (f: FranchiseState) => { const w = newWorld(f, { adaptive: true }); return { ...w, franchise: { ...w.franchise, depthCharts: f.depthCharts, extra: { ...w.franchise.extra, depth: f.extra!['depth'] } } }; };
