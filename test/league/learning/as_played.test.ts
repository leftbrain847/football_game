/** An older season on the new learning is played again by the parts it was played by, whatever today's are (src/league/learning/as_played.ts). */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../../src/franchise';
import {
  decodeSnapshot, encodeSnapshot, franchiseOf, newFileFrom, newWorld, packWarehouse, pendingJobs, regenerateSeason, resumeYear, simYear, snapshotOf, startYear, stepYear, usableCheckpoint, worldAtSeason, yearLog, yearWorld,
  type LeagueWorld, type SeasonSnapshot,
} from '../../../src/league';
import { asPlayed, asSaved } from '../../../src/league/learning/as_played';
import { DEFAULT_LEARNING, LEARNING_PARTS, learningOf, type LeagueLearning, type LearningPart } from '../../../src/league/learning/config';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { worldOfSnapshot } from '../../../src/league/store/season_log';
import { SMALL } from '../fixtures';
import { quickLearn } from '../quick_learn';

const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });
const league = (learning: LeagueLearning): LeagueWorld => { const w = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true }); return applySandbox(w, { ...sandboxOf(w.franchise), learning }); };
/** Through JSON, as the store keeps it. */
const stored = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** `f` in an app whose new learning turns other parts on than today's: what an update does to a league that says only `new`. */
function shipped<T>(parts: Partial<Record<LearningPart, boolean>>, f: () => T): T {
  const was = Object.fromEntries(LEARNING_PARTS.map((p) => [p, DEFAULT_LEARNING[p]])) as Pick<typeof DEFAULT_LEARNING, LearningPart>;
  for (const [p, enabled] of Object.entries(parts)) DEFAULT_LEARNING[p as LearningPart] = { enabled };
  try { return f(); } finally { Object.assign(DEFAULT_LEARNING, was); }
}
/** Parts as an older app had them: each the other way round from today. */
const THEN: Partial<Record<LearningPart, boolean>> = { film: !DEFAULT_LEARNING.film.enabled, weigh: !DEFAULT_LEARNING.weigh.enabled, fade: !DEFAULT_LEARNING.fade.enabled, borrow: !DEFAULT_LEARNING.borrow.enabled };
const on = (w: LeagueWorld): LearningPart[] => LEARNING_PARTS.filter((p) => learningOf(w.franchise)[p].enabled);
const without = ({ learning: _l, ...snap }: SeasonSnapshot): SeasonSnapshot => snap;

/** A season on new, started and played in the older app: its stored start, and every row as it was. */
let older: { snap: SeasonSnapshot; rows: string; on: LearningPart[]; world: LeagueWorld } | null = null;
const old = () => (older ??= shipped(THEN, () => {
  const world = league({ system: 'new' });
  let j = startYear(world, TINY, { log: true });
  while (pendingJobs(j).length) j = stepYear(j);
  return { world, snap: stored(snapshotOf(world, TINY, 'T2')), rows: JSON.stringify(packWarehouse(yearLog(j)!)), on: on(world) };
}));

describe('a season\'s stored start', () => {
  it('on classic says nothing of the parts, and is played again from the world it holds', () => {
    const snap = snapshotOf(league({}), TINY);
    expect('learning' in snap).toBe(false);
    expect(worldOfSnapshot(snap)).toBe(snap.world);
    expect(asPlayed(snap.world, { ...DEFAULT_LEARNING, system: 'new' })).toBe(snap.world);
    // Nor does a file's damaged word for it change a league on new.
    const w = league({ system: 'new' });
    for (const bad of [{}, 'new', null, 7]) expect(asPlayed(w, bad as unknown as typeof DEFAULT_LEARNING)).toBe(w);
  });
  it('on new says every part, while the league\'s own setting stays what it changed', () => {
    const snap = snapshotOf(league({ system: 'new', coaches: 1.5 }), TINY);
    expect(snap.learning).toEqual({ ...DEFAULT_LEARNING, system: 'new', coaches: 1.5 });
    expect(sandboxOf(snap.world.franchise).learning).toEqual({ system: 'new', coaches: 1.5 });
    // Nothing has moved since: the very same world.
    expect(worldOfSnapshot(snap)).toBe(snap.world);
  });
  it('comes back whole from the store', () => {
    const { snap } = old(), e = encodeSnapshot(snap, null), y = e.season;
    expect(decodeSnapshot(e.body, { books: e.books, programs: { [y]: e.programs }, blobs: { [y]: e.blobs }, people: { [y]: e.people } })).toEqual(snap);
  });
});

describe('played again after an update moved the parts', () => {
  it('it learns by the parts it did then, not today\'s', () => {
    const { snap, on: then } = old();
    expect(on(snap.world)).not.toEqual(then);
    expect(on(worldOfSnapshot(snap))).toEqual(then);
    // A part made since wasn't on then, whatever it starts as today.
    const { weigh: _w, ...before } = { ...DEFAULT_LEARNING, system: 'new' as const };
    expect(on(asPlayed(snap.world, before as typeof DEFAULT_LEARNING))).not.toContain('weigh');
  });
  it('gives every row of the season as it was; by today\'s parts it would not', { timeout: 60_000 }, () => {
    const { snap, rows } = old();
    expect(JSON.stringify(regenerateSeason(snap))).toBe(rows);
    expect(JSON.stringify(regenerateSeason(without(snap)))).not.toBe(rows);
  });
  it('a new file from its week 2 has those weeks as they were, and goes on with the league\'s own setting', { timeout: 60_000 }, async () => {
    const { snap, world } = old(), from = franchiseOf(snap.world, 'T2'), f = await newFileFrom(snap, from, { week: 2, key: 'k' });
    const then = shipped(THEN, () => { let j = startYear(world, TINY, { log: true }); while (j.season.week < 2) j = stepYear(j); return j; });
    expect(usableCheckpoint(stored(f.state))!.season.games).toEqual(stored(then.season.games));
    // Half a year by the old parts and half by today's can't be made again: the year isn't marked as one that can.
    expect(usableCheckpoint(f.state)!.from).toBeUndefined();
    const now = snapshotOf(snap.world, TINY, 'T2'), g = await newFileFrom(now, from, { week: 1, key: 'k' });
    expect(usableCheckpoint(g.state)!.from).toBeDefined();
    expect(sandboxOf(f.state).learning).toEqual({ system: 'new' });
    expect(on(yearWorld(f.state))).toEqual(on(snap.world));
    expect(pendingJobs(resumeYear(yearWorld(f.state), TINY, usableCheckpoint(f.state)!.season)).length).toBeGreaterThan(0);
  });
  it('seasons played on from it keep its parts, and the setting goes back after', { timeout: 60_000 }, () => {
    const { snap, on: then } = old(), later = simYear(asPlayed(worldAtSeason(snap, null), snap.learning), TINY);
    expect(on(later)).toEqual(then);
    const back = asSaved(later, snap.world);
    expect(sandboxOf(back.franchise)).toEqual(sandboxOf(snap.world.franchise));
    expect(back.adaptNew).toBe(later.adaptNew);
  });
});
