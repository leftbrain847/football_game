/** "Where it went" on a drawn play's page (src/client/league/spread.ts): what it says, and that it never says more than the count does. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { answerWords, firstWords, SPREAD_UI, spreadFilmView, spreadStory, spreadWords, yearWords, type SpreadNames } from '../../../src/client/league/spread';
import type { Grown, PlaySpread, SpreadFilm, Taker } from '../../../src/league/insight';
import { fakePage, type FakeNode } from '../fake_dom';

let page: ReturnType<typeof fakePage>;
beforeEach(() => { page = fakePage(); });
afterEach(() => page.restore());

const names: SpreadNames = {
  team: (id) => id.toUpperCase(), call: (k) => `call ${k}`, you: 'me', worth: (id) => (id === 'g1' ? { epa: 0.421, snaps: 1310 } : null),
  play: (_id, name) => { const e = document.createElement('button'); e.textContent = name; return e; },
};
const taker = (team: string, o: Partial<Taker> = {}): Taker => ({ team, season: 2030, firstRun: { season: 2030, week: 4 }, from: null, still: true, ...o });
const grown = (id: string, o: Partial<Grown> = {}): Grown => ({ id, name: `Play ${id}`, parent: 'user.1', steps: 1, by: 'b', born: 2031, died: null, teams: 1, peakTeams: 1, changes: ['Run to the other side'], ...o });
const story = (o: Partial<PlaySpread> = {}): PlaySpread => ({ id: 'user.1', firstSure: true, gave: ['me'], takers: [], unsure: [], grown: [], ...o });
const film = (o: Partial<SpreadFilm> = {}): SpreadFilm => ({
  seasons: [2030], yours: { snaps: 40, epa: 0.2 }, theirs: { snaps: 3, epa: null }, bySeason: [{ season: 2030, yours: { snaps: 40, epa: 0.2 }, theirs: { snaps: 3, epa: null } }], defense: null, call: null, turnedTo: null, ...o,
});
const text = (els: HTMLElement[]): string => els.map((e) => e.textContent).join('\n');

describe('where your play went', () => {
  it('who was first, by the week it was run; the playoffs are not week 101', () => {
    expect(firstWords(story({ takers: [taker('b')] }), names)).toBe('B was the first to take it into a game, in week 4 of 2030.');
    expect(firstWords(story({ takers: [taker('b', { firstRun: { season: 2030, week: 101 } })] }), names)).toBe('B was the first to take it into a game, in the 2030 playoffs.');
    expect(firstWords(story({ takers: [taker('b')], unsure: ['x'], firstSure: false }), names)).toBe('B took it, and first ran it in week 4 of 2030.');
    expect(firstWords(story({ takers: [taker('b', { firstRun: null })] }), names)).toBe('B took it for 2030.');
    expect(firstWords(story(), names)).toBe('No other team is on record with it yet.');
  });

  it('teams that first ran it in the same week were first together, and share a place', () => {
    const w4 = [taker('b'), taker('c')], later = taker('d', { firstRun: { season: 2030, week: 5 } });
    expect(firstWords(story({ takers: [...w4, later] }), names)).toBe('B and C were the first to take it into a game, both in week 4 of 2030.');
    expect(firstWords(story({ takers: [...w4, taker('e'), later] }), names)).toBe('3 teams were the first to take it into a game, all in week 4 of 2030.');
    expect(firstWords(story({ takers: w4, unsure: ['x'], firstSure: false }), names)).toBe('B and C took it, and first ran it in week 4 of 2030.');
    const ranks = spreadStory(story({ takers: [...w4, later, taker('e', { firstRun: null }), taker('f', { firstRun: null })] }), names).flatMap((e) => (e as unknown as FakeNode).byClass('lg-rank')).map((e) => e.textContent);
    expect(ranks).toEqual(['1', '1', '3', '4', '4']);
    // Taken in the same offseason, no game with it yet: nobody was before the others.
    const none = { firstRun: null };
    expect(firstWords(story({ takers: [taker('b', none), taker('c', none)] }), names)).toBe('B and C took it for 2030.');
    expect(firstWords(story({ takers: [taker('b', none), taker('c', none), taker('d', none), taker('e', { ...none, season: 2031 })] }), names)).toBe('3 teams took it for 2030.');
  });

  it('years in words', () => {
    expect(yearWords([2027])).toBe('2027');
    expect(yearWords([2035, 2027, 2029, 2032, 2033, 2034, 2036])).toBe('2027, 2029 and 2032–2036');
    expect(yearWords([2030, 2031])).toBe('2030, 2031');
  });

  it('how many took it and how many still have it', () => {
    const gone = { still: false };
    expect(spreadWords(story({ takers: [taker('b')] }))).toBe('1 team on record took it. It still has it.');
    expect(spreadWords(story({ takers: [taker('b', gone)] }))).toBe('1 team on record took it. It has since dropped it.');
    expect(spreadWords(story({ takers: [taker('b'), taker('c', gone), taker('d')] }))).toBe('3 teams on record took it. 2 still have it.');
    expect(spreadWords(story({ takers: [taker('b', gone), taker('c', gone)] }))).toBe('2 teams on record took it. None has it now.');
    expect(spreadWords(story())).toMatch(/^Other staffs take a play in the offseason/);
  });

  it('the plays grown from it: the most widely run first, with what changed, and a count of the rest', () => {
    const many = [grown('g0'), grown('g1', { peakTeams: 9, teams: 9 }), grown('g2', { parent: 'g1', steps: 2, by: 'me', peakTeams: 5, changes: [] }), grown('g3'), grown('g4')];
    const t = text(spreadStory(story({ takers: [taker('b', { from: 'me' })], grown: many }), names));
    expect(t.indexOf('Play g1')).toBeLessThan(t.indexOf('Play g2'));
    expect(t).toContain('B, 2031 · 9 teams now · +0.42 a play over 1,310 snaps');
    expect(t).toContain('ME, 2031 · 1 team now · grew from Play g1');
    expect(t).toContain('Nothing changed but the name');
    expect(t).toContain('Week 4, 2030 · from ME');
    expect(t).toContain(`And ${many.length - SPREAD_UI.grown} more`);
  });

  it('a team the record is unsure of is said to be so', () => {
    expect(text(spreadStory(story({ takers: [taker('b')], unsure: ['x'] }), names))).toContain('Also used to run it: X. The record doesn\'t say');
  });

  it('an answer is called one only when the count is sure', () => {
    const held = { key: 'z', snaps: 40, epa: -0.3, rest: 0.25 };
    expect(answerWords(film({ defense: { ...held, sure: true } }), names)).toEqual(['Z found the answer: −0.30 a play over 40 snaps, against +0.25 otherwise.']);
    expect(answerWords(film({ defense: { ...held, sure: false }, call: { ...held, sure: false } }), names)).toEqual(['Nobody has clearly stopped it. Z has done best so far, −0.30 a play over 40 snaps, against +0.25 otherwise. That could still be luck.']);
    expect(answerWords(film({ defense: { ...held, epa: 0.1, sure: true } }), names)[0]).toMatch(/It still gains\.$/);
    expect(answerWords(film(), names)[0]).toMatch(/^Too early to say/);
    expect(answerWords(film({ turnedTo: { call: 'c2', from: 0.1, to: 0.5, first: 2030, last: 2033, others: { kind: 'pass', from: 0.1, to: 0.12 } } }), names)[1]).toBe('Defenses turned to call c2 against it: 10% of snaps in 2030, 50% in 2033. Against other passes it went from 10% to 12%.');
  });

  it('the table: a side with too few snaps shows none of its points; seasons no longer on the device are said', () => {
    const t = text(spreadFilmView(story(), film(), names, [2029, 2030], [2030]));
    expect(t).toContain('Your team');
    expect(t).toContain('+0.20 40 snaps– 3 snaps');
    expect(t).toContain('Not counted: 2029. Its plays are not on this device.');
    expect(t).not.toContain('"In all" also counts');
    // Seasons in the total that the table doesn't list are named.
    const s = (season: number, n: number, epa: number | null) => ({ season, yours: { snaps: n, epa }, theirs: { snaps: 0, epa: null } });
    const many = film({ seasons: [2020, 2021, 2022], bySeason: [s(2019, 40, 0.1), s(2020, 4, null), ...[2021, 2022, 2023, 2024, 2025, 2026].map((y) => s(y, 30, 0.1)), s(2027, 2, null)] });
    expect(text(spreadFilmView(story(), film({ bySeason: [s(2030, 4, null)] }), names, [], []))).toContain('"In all" counts 2030 (too few snaps to list).');
    expect(text(spreadFilmView(story(), many, names, [], []))).toContain('"In all" also counts 2019, and 2020 and 2027 (too few snaps to list).');
    expect(text(spreadFilmView(story(), null, names, [], []))).toBe('No finished season with it is on this device yet.');
    expect(text(spreadFilmView(story(), null, names, [2029], []))).toMatch(/no longer on this device/);
  });
});
