/** "Passing it down" on a man's card and page, and what a retired man's page says of his coaching job. */
import { afterAll, describe, expect, it } from 'vitest';
import { hallRows, DEFAULT_LEAGUE_SIM_CONFIG, newSeason, newWorld, offseason, type LeagueSimConfig } from '../../src/league';
import { franchiseOf } from '../../src/league/saved';
import { DEFAULT_MENTOR_CONFIG } from '../../src/league/mind/mentor';
import { passingDown } from '../../src/league/mind/passing';
import { teachingSection } from '../../src/client/explore/teaching';
import { coachWords } from '../../src/client/franchise/retired';
import { smallFranchise } from '../league/fixtures';
import { fakePage, type FakeNode } from './fake_dom';

const ON: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...DEFAULT_MENTOR_CONFIG, enabled: true } };
let w = newWorld(smallFranchise(), { adaptive: false });
for (let i = 0; i < 8; i++) w = offseason(w, { ...newSeason(w.franchise), champion: null }, ON).world;
const s = franchiseOf(w, w.franchise.league.teams[0]!.id), dom = fakePage();
afterAll(() => dom.restore());

describe('passing it down, drawn', () => {
  const v = s.league.teams.flatMap((t) => passingDown(s, t.id, ON)).find((x) => !x.coach && x.pupils.some((p) => p.worth.hi >= 0.1))!, pupil = v.pupils[0]!;

  it('nothing while the switch is off', () => expect(teachingSection(s, v.id, 'x', { ...ON, mentor: { ...ON.mentor!, enabled: false } })).toBeNull());

  it('names his pupils, and he is named on theirs', () => {
    const text = (id: string): string => (teachingSection(s, id, 'x', ON) as unknown as FakeNode).textContent;
    expect(text(v.id)).toContain(s.players[pupil.id]!.lastName);
    expect(text(v.id)).toContain('If he left, ');
    expect(text(pupil.id)).toContain(`${v.name} would teach him`);
  });

  it('a retired man who coaches: where and until when, then that it is over', () => {
    const [team, cs] = Object.entries(w.coaches!).find(([, x]) => x.length)!, c = cs[0]!, city = s.league.teams.find((t) => t.id === team)!.city;
    const entry = { id: c.id, name: c.name, pos: c.pos, first: 2020, last: 2030, gp: 90, line: {}, teams: [team], coach: team };
    const row = hallRows({ franchise: s, history: [], hall: [entry], adapt: null })[0]!, { coach: _none, ...plain } = entry;
    expect(coachWords(s, row)).toMatch(new RegExp(`^Stayed on as a coach: .*${city}.* through the ${c.until + 1} offseason\\.$`));
    expect(coachWords({ ...s, clock: { ...s.clock, year: c.until + 1 } }, row)).toMatch(/^Stayed on as a coach for a time/);
    expect(coachWords(s, { ...row, entry: plain })).toBeNull();
  });
});
