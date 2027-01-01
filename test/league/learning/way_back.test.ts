/**
 * The way back (docs/decisions/new_learning.md; J, 2027-01-01: "I just need to be able to roll back"): a league that goes
 * to the new learning, back to classic and to the new one again loses nothing on the way, each step through the save.
 */
import { describe, expect, it } from 'vitest';
import { readSave, writeSave } from '../../../src/franchise';
import { finishYear, franchiseOf, newWorld, pendingJobs, playJob, startYear, withResults, worldOf, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { DEFAULT_ADAPT_CONFIG, type AdaptState } from '../../../src/league/adapt/learn';
import { adaptInUse, idleStudy } from '../../../src/league/learning/state';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { smallFranchise } from '../fixtures';
import { TINY } from '../stepper_fixtures';

const CFG: LeagueSimConfig = { ...TINY, trial: { games: 4, perTeam: 1 } };
/** As the app keeps it between sittings: written to text and read again. */
const saved = (w: LeagueWorld): LeagueWorld => {
  const r = readSave(writeSave(franchiseOf(w, w.franchise.league.teams[0]!.id), 'x', '2027-01-01T00:00:00Z'));
  if (!r.ok) throw new Error(r.error);
  return worldOf(r.state);
};
const on = (w: LeagueWorld, system: 'classic' | 'new'): LeagueWorld => saved(applySandbox(w, { ...sandboxOf(w.franchise), learning: system === 'new' ? { system } : {} }));
const year = (w: LeagueWorld): LeagueWorld => {
  let j = startYear(w, CFG);
  while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  return saved(finishYear(j).world!);
};
const books = (a: AdaptState): Record<string, Record<string, string>> => Object.fromEntries(Object.entries(a.staffs).map(([t, s]) => [t, Object.fromEntries(s.book.map((e) => [e.program.id, JSON.stringify(e.program)]))]));
const without = ({ adaptNew: _n, ...w }: LeagueWorld): LeagueWorld => w;

describe('the way back to classic', () => {
  it('a full book is not cut, nor added to, while the other system plays', () => {
    // Twenty plays is the most a staff keeps (`AdaptConfig.book`): copying past it is what used to push plays out.
    const { acfg } = idleStudy(DEFAULT_ADAPT_CONFIG, CFG.game);
    expect([acfg.copy.max, acfg.invent.maxIdeas]).toEqual([0, 0]);
    expect(acfg.book.max).toBeGreaterThan(1000);
    expect([DEFAULT_ADAPT_CONFIG.copy.max, DEFAULT_ADAPT_CONFIG.book.max]).toEqual([2, 20]);
  });

  it('changing your mind before a game is played changes nothing at all', () => {
    const w = saved(newWorld(smallFranchise(11), { adaptive: true }));
    const back = on(on(w, 'new'), 'classic'), { sandbox, ...extra } = back.franchise.extra as Record<string, unknown>;
    // An empty marker says the league has been on the rules screen (`withSandbox`): no setting, and nothing plays by it.
    expect(sandbox).toEqual({});
    expect({ ...back, franchise: { ...back.franchise, extra } }).toEqual(w);
  });

  it('three seasons on new, two back on classic, and new again: every play, the history and the careers are there', { timeout: 600_000 }, () => {
    let w = year(saved(newWorld(smallFranchise(11), { adaptive: true })));
    const left = books(w.adapt!), drawn = Object.values(left).flatMap(Object.keys).filter((id) => !id.startsWith('base.'));
    expect(drawn.length).toBeGreaterThan(0);

    w = on(w, 'new');
    for (let y = 0; y < 3; y++) w = year(w);
    // Classic's teams have the very plays they left with: none dropped, redrawn or added.
    const back = on(w, 'classic'), now = books(back.adapt!);
    expect(adaptInUse(back)).toBe(back.adapt);
    expect(now).toEqual(left);
    expect(back.adaptNew).toEqual(w.adaptNew);

    // What the new system keeps beside it changes nothing in a classic season: the same league as if it had never been on.
    const one = year(back), plain = year(without(back));
    expect(without(one)).toEqual(plain);
    const two = year(one);
    expect(two.history.map((h) => h.year)).toEqual([...new Set(two.history.map((h) => h.year))]);
    expect(two.history.length).toBe(6);
    expect(two.history.slice(0, 4).map((h) => h.champion)).toEqual(w.history.map((h) => h.champion));

    // New again: its own plays waited for it, and it plays on.
    const again = on(two, 'new'), was = books(w.adaptNew!), has = books(again.adaptNew!);
    expect(adaptInUse(again)).toBe(again.adaptNew);
    expect(has).toEqual(was);
    expect(year(again).history.length).toBe(7);
  });
});
