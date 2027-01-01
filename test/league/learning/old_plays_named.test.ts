/** The story pages after a league changes how it learns: a season's plays keep their names, whichever memory knows them (`adaptTold`, src/league/saved.ts). */
import { describe, expect, it } from 'vitest';
import type { FranchiseState } from '../../../src/franchise';
import { finishYear, franchiseOf, leagueOf, loreRow, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { adaptNow, adaptTold } from '../../../src/league/saved';
import { programLabel } from '../../../src/league/insight/labels';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { smallFranchise } from '../fixtures';
import { TINY } from '../stepper_fixtures';

const CFG: LeagueSimConfig = { ...TINY, trial: { games: 4, perTeam: 1 } };
const on = (w: LeagueWorld, system: 'classic' | 'new'): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), learning: system === 'new' ? { system } : {} });
const year = (w: LeagueWorld): LeagueWorld => {
  let j = startYear(w, CFG);
  while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  return finishYear(j).world!;
};
const file = (w: LeagueWorld): FranchiseState => franchiseOf(w, w.franchise.league.teams[0]!.id);
const source = (s: FranchiseState) => { const l = leagueOf(s)!; return { franchise: s, history: l.history, hall: l.hall, adapt: adaptTold(s) }; };

describe('a league back on the other way of learning', () => {
  it('still names the plays drawn up before, and says nobody runs them now', { timeout: 120_000 }, () => {
    // Two seasons on new: its staffs draw up plays classic never hears of.
    let w = year(on(newWorld(smallFranchise(11), { adaptive: true }), 'new'));
    while (w.history.length < 2) w = year(w);
    const played = new Set(w.history.flatMap((h) => Object.keys(h.tape.plays))), before = file(w), after = file(on(w, 'classic'));
    const lost = [...played].filter((id) => adaptNow(before)!.lore[id] && !adaptNow(after)!.lore[id]);
    expect(lost.length).toBeGreaterThan(0);
    for (const id of lost) {
      const was = loreRow(source(before), id)!, now = loreRow(source(after), id)!;
      expect(now.name).toBe(was.name);
      expect(programLabel(`p:${id}`, source(after))).toBe(was.name);
      expect(now).toMatchObject({ teams: 0, snaps: was.snaps, peakTeams: was.peakTeams });
      expect(now.died).toBe(was.died ?? Math.max(...was.trend.map((t) => t.year)));
    }
    // What calls the games is untouched, and so is a league that never switched.
    expect(adaptTold(after)!.staffs).toBe(adaptNow(after)!.staffs);
    expect(Object.keys(adaptNow(after)!.lore).every((id) => adaptTold(after)!.lore[id] === adaptNow(after)!.lore[id])).toBe(true);
    const { adaptNew: _n, ...alone } = on(w, 'classic'), never = file(alone);
    expect(adaptTold(never)).toBe(adaptNow(never));
  });
});
