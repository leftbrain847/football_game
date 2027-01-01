import { describe, expect, it } from 'vitest';
import { coachingOf, newWorld, ruledOf, setRules, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { matrixValue } from '../../../src/league/learning/matrix';
import { learningNow } from '../../../src/league/learning/state';
import { handleSim, newSimWorker } from '../../../src/league/remote';
import { applySandbox } from '../../../src/league/sandbox';
import { isAsk, type PracticeSnap } from '../../../src/league/trait_practice';
import { practiceDue, practicing, withSeasonStart } from '../../../src/league/world';
import { SMALL as LEAGUE, smallFranchise } from '../fixtures';
import { quickLearn } from '../quick_learn';

/** A new or changed league's plays are tried against calls before its first game (src/league/learning/trial.ts `trialMatrix`). */

const SMALL: LeagueSimConfig = { ...quickLearn(LEAGUE), trial: { games: 4, perTeam: 1 } };
const fresh = (): LeagueWorld => applySandbox(newWorld(smallFranchise(11), { adaptive: true }), { learning: { system: 'new' } });
const three = (w: LeagueWorld): LeagueWorld => setRules(w, { sport: { series: { downsPerSeries: 3 } } });
let first: LeagueWorld | null = null;
const started = (): LeagueWorld => (first ??= withSeasonStart(fresh(), SMALL));

describe('the matrix before a first game', () => {
  it('a new league\'s defenses start from what was tried, for its opening book', { timeout: 120_000 }, () => {
    const w = started(), t = w.adaptNew!.matrix!.table!, year = w.franchise.clock.year, staff = Object.values(w.adaptNew!.staffs)[0]!;
    expect([t.year, t.rules, t.findings]).toEqual([year, JSON.stringify(w.rules), []]);
    expect(Object.keys(t.plays).sort()).toEqual(staff.book.map((e) => e.program.id).sort());
    expect(t.made.snaps).toBeGreaterThan(500);
    const now = learningNow(w)!, pid = Object.keys(t.plays)[0]!;
    expect(t.calls.some((c) => matrixValue(now, staff, c, pid, 0) !== 0)).toBe(true);
    expect(coachingOf(w, ruledOf(w, SMALL).game)!.learning!.matrix).toEqual(w.adaptNew!.matrix);
    expect(w.adapt).toEqual(fresh().adapt);
    expect(practiceDue(w, SMALL)).toBe(false);
  });

  it('a rule change throws the old tries out and makes new ones', { timeout: 120_000 }, () => {
    const was = started(), due = three(was);
    expect(learningNow(due)!.matrix!.table).toBeUndefined();
    const w = withSeasonStart(due, SMALL);
    expect(learningNow(w)!.matrix!.table!.rules).toBe(JSON.stringify(w.rules));
    expect(w.adaptNew!.matrixFilm!.rules).toBe(JSON.stringify(w.rules));
    expect(w.adaptNew!.matrix!.table!.plays).not.toEqual(was.adaptNew!.matrix!.table!.plays);
  });

  it('with the matrix off there is none', { timeout: 120_000 }, () => {
    const w = withSeasonStart(applySandbox(fresh(), { learning: { system: 'new', matrix: { enabled: false } } }), SMALL);
    expect(w.adaptNew!.matrix).toBeUndefined();
    expect(w.adaptNew!.trial!.film).toEqual(started().adaptNew!.trial!.film);
  });

  it('dealt out to workers it is the same matrix, and the page is told how far it is', { timeout: 240_000 }, () => {
    const start = three(fresh()), run = practicing(start, SMALL, true), told: number[] = [];
    let snaps: readonly PracticeSnap[] | undefined, asked = 0;
    for (;;) {
      const r = run.next(snaps);
      snaps = undefined;
      if (r.done) { const plain = practicing(start, SMALL); let p = plain.next(); while (!p.done) p = plain.next(); expect(r.value).toEqual(p.value); break; }
      if (!isAsk(r.value)) { told.push((r.value as { done: number }).done); continue; }
      if (r.value.job.what === 'matrix') asked++;
      const at = handleSim(newSimWorker(), structuredClone({ type: 'context' as const, key: 1, context: r.value.ctx })).state, got = handleSim(at, structuredClone({ type: 'teamPractice' as const, id: 1, key: 1, job: r.value.job })).reply!;
      if (got.type !== 'teamPractice') throw new Error(JSON.stringify(got));
      snaps = structuredClone(got.snaps);
    }
    expect(asked).toBeGreaterThan(5);
    expect(told).toEqual([...told].sort((a, b) => a - b));
    expect(told.at(-1)).toBe(100);
  });
});
