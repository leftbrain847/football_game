/** Former players who coach, in words and on the staff screens (src/league/mind/coaching_words.ts, src/client/franchise/coach.ts). */
import { afterAll, describe, expect, it } from 'vitest';
import type { FranchiseState } from '../../../src/franchise';
import { newWorld } from '../../../src/league';
import { emptyCoaching, type CoachingLife, type CoachMan, type Stint } from '../../../src/league/mind/coaching';
import { coachingNews, coachingStory, staffPeople, stintWords } from '../../../src/league/mind/coaching_words';
import { franchiseOf } from '../../../src/league/saved';
import { staffList } from '../../../src/client/franchise/coach';
import { smallFranchise } from '../fixtures';
import { fakePage, type FakeNode } from '../../client/fake_dom';

const w = newWorld(smallFranchise(), { adaptive: true }), [A, B] = w.franchise.league.teams, dom = fakePage();
afterAll(() => dom.restore());
const job = (o: Partial<Stint> & Pick<Stint, 'job' | 'from'>): Stint => ({ team: A!.id, n: 0, group: 0, side: 0, won: 0, wlt: [0, 0, 0], gave: 0, ...o });
const entry = { id: 'x', name: 'Sam Hill', pos: 'WR' as const, first: 2020, last: 2030, gp: 150, line: {}, teams: [A!.id, B!.id] };
const man = (jobs: Stint[], o: Partial<CoachMan> = {}): CoachMan => ({ id: 'x', name: 'Sam Hill', pos: 'WR', born: 1998, entry, jobs, ...o });
const withMen = (...men: CoachMan[]): FranchiseState => franchiseOf({ ...w, coaching: { ...emptyCoaching(), men: Object.fromEntries(men.map((m) => [m.id, m])) } }, A!.id);

describe('a job in words', () => {
  const say = (o: Parameters<typeof job>[0]): string => stintWords(job(o), 'WR', 'Brooklyn');
  it('coach of his position: now, not begun yet, and over', () => {
    expect(say({ job: 'position', from: 2031, n: 2 })).toBe('Coaches Brooklyn’s receivers since 2031.');
    expect(say({ job: 'position', from: 2031 })).toBe('Coaches Brooklyn’s receivers from 2031.');
    expect(say({ job: 'position', from: 2031, to: 2033, n: 3, end: 'moved' })).toBe('Coached Brooklyn’s receivers, 2031 to 2033.');
  });
  it('a side of the ball: how it stood, what he changed, how it ended', () => {
    expect(say({ job: 'offense', from: 2034, n: 2, side: 1.4 })).toBe('Runs Brooklyn’s offense since 2034. In an average season it outscored about 7 in 10 of the other teams.');
    expect(say({ job: 'defense', from: 2034, to: 2034, n: 1, side: 0, end: 'let go', brought: { runs: -1, defense: ['cover3', 'tampa2'] } })).toMatch(/^Ran Brooklyn’s defense, 2034\. In an average season it held teams to fewer points than almost none of the other defenses\. When he came he had the team call 1 fewer run in 100 and lean to .+ on defense in place of .+, before film has its say\. Let go\.$/);
  });
  it('a head coach by his record', () => {
    expect(say({ job: 'head', from: 2038 })).toBe('Brooklyn’s head coach from 2038.');
    expect(say({ job: 'head', from: 2038, n: 2, wlt: [24, 10, 0] })).toBe('Brooklyn’s head coach since 2038: 24–10.');
    expect(say({ job: 'head', from: 2038, to: 2040, n: 3, wlt: [10, 40, 1], end: 'let go' })).toBe('Brooklyn’s head coach, 2038 to 2040: 10–40–1. Let go.');
  });
});

describe('on the screens', () => {
  const s = withMen(man([job({ job: 'position', from: 2031, to: 2033, n: 3, end: 'moved' }), job({ job: 'head', from: 2034, n: 1, wlt: [9, 8, 0] })]), man([job({ job: 'position', from: 2034 })], { id: 'y', name: 'Al Poe', pos: 'CB', entry: undefined }), man([job({ job: 'offense', from: 2030, to: 2032, n: 3 })], { id: 'z', name: 'Gone Man' }));

  it('his story, latest first; a man with none has none', () => {
    expect(coachingStory(s, 'x').map((x) => x.split(',')[0]!.split(':')[0])).toEqual([`${A!.city}’s head coach since 2034`, `Coached ${A!.city}’s receivers`]);
    expect(coachingStory(s, 'nobody')).toEqual([]);
  });

  it('a team’s staff: the biggest job first, who each was, and only men who are there now', () => {
    expect(staffPeople(s, A!.id).map((p) => [p.name, p.title])).toEqual([['Sam Hill', 'Head coach'], ['Al Poe', 'Corners']]);
    expect(staffPeople(s, A!.id)[0]!.was).toBe(`Once a wide receiver for ${A!.city} and ${B!.city}, 2020–2030`);
    expect(staffPeople(s, B!.id)).toEqual([]);
    const text = (staffList(s, A!.id) as unknown as FakeNode).textContent;
    expect(text).toContain('Sam Hill');
    expect(text).toContain('Once a cornerback in this league.');
    expect(staffList(s, B!.id)).toBeNull();
    expect(staffList(franchiseOf(w, null), A!.id)).toBeNull();
  });
});

describe('for whoever writes about the league', () => {
  it('who was hired and from where, who was let go, who stopped, in the summer it happened', () => {
    const life: CoachingLife = { ...emptyCoaching(), men: {
      a: man([job({ job: 'position', from: 2031, to: 2033, end: 'moved' }), job({ job: 'offense', team: B!.id, from: 2034 })], { id: 'a' }),
      b: man([job({ job: 'head', from: 2030, to: 2033, end: 'let go' })], { id: 'b' }), c: man([job({ job: 'defense', from: 2030, to: 2033, end: 'age' })], { id: 'c' }), d: man([job({ job: 'position', from: 2034 })], { id: 'd' }),
    } };
    expect(coachingNews(life, 2034).map((x) => [x.kind, x.id, x.job, x.from?.job])).toEqual([['hired', 'a', 'offense', 'position'], ['let go', 'b', 'head', undefined], ['stopped', 'c', 'defense', undefined]]);
    expect(coachingNews(life, 2035)).toEqual([]);
  });
});
