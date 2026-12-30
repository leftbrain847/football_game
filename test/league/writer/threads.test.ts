import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_CONFIG, emptyStoryBook, factsNeeded, followStories, leadStories, type Story, type StoryBook } from '../../../src/league/writer/threads';
import type { Fact, When } from '../../../src/league/writer/types';

const END = 101;
let made: Fact[] = [];
const fact = (year: number, week: number, kind: string, players: string | string[], data: Fact['data'] = {}, weight = 0.4): void => {
  const ids = typeof players === 'string' ? [players] : players;
  made.push({ id: `${year}.${week}.${kind}.${ids[0]}`, when: { year, week }, kind, team: 'us', players: ids, data, weight });
};
/** A man's season: `share` of a 17-game season started. Everyone on the roster has one, played or not. */
const season = (year: number, id: string, share: number, age: number, x: Fact['data'] = {}): void => {
  fact(year, END, 'player_season', id, { starts: Math.round(17 * share), games: share ? 17 : 0, of: 17, age, pos: 'LB', ...x });
  if (!made.some((f) => f.kind === 'season' && f.when.year === year)) made.push({ id: `${year}.season`, when: { year, week: END }, kind: 'season', team: 'us', players: [], data: { w: 9, l: 8, t: 0 }, weight: 0.9 });
};
const facts = (write: () => void): Fact[] => { made = []; write(); return made; };
const book = (write: () => void): StoryBook => followStories(emptyStoryBook(), facts(write));
const one = (b: StoryBook, id: string): Story => b.stories.find((s) => s.player === id)!;
const path = (s: Story): string[] => s.turns.map((t) => `${t.kind}:${t.asks}=${t.answer?.how ?? '?'}`);

/** A sixth-round pick who sits three years, starts, is hurt, comes back, is kept at thirty and retires here. */
const longStory = (): void => {
  fact(2030, 0, 'drafted', 'a', { round: 6, pick: 190, pos: 'LB', age: 22 });
  season(2030, 'a', 0, 22); season(2031, 'a', 0, 23); season(2032, 'a', 0.1, 24);
  fact(2033, 3, 'first_start', 'a', { slot: 'MLB' });
  season(2033, 'a', 0.9, 25); season(2034, 'a', 1, 26, { st: 'cy', n: 1200 });
  fact(2035, 6, 'injury', 'a', { seasonEnding: true });
  season(2035, 'a', 0.3, 27);
  fact(2036, 1, 'return', 'a', { missed: 11 });
  season(2036, 'a', 1, 28, { st: 'cy', n: 1100 });
  season(2037, 'a', 1, 29);
  fact(2038, 0, 'kept', 'a', { years: 3, age: 30, seasons: 8 });
  season(2038, 'a', 1, 30); season(2039, 'a', 0.9, 31);
  fact(2040, 0, 'retired', 'a', { age: 32, seasons: 10 });
};

describe('stories over years', () => {
  it('opens only once the facts make a story, and starts it where he came in', () => {
    const all = facts(longStory), before = followStories(emptyStoryBook(), all.filter((f) => f.when.year < 2033 || f.when.week < END && f.when.year === 2033));
    expect(before.stories).toEqual([]);
    const s = one(followStories(before, all), 'a');
    expect(s.opened).toEqual({ year: 2033, week: END });
    expect(s.beats.slice(0, 6)).toEqual(['2030.0.drafted.a', '2030.101.player_season.a', '2031.101.player_season.a', '2032.101.player_season.a', '2033.3.first_start.a', '2033.101.player_season.a']);
  });

  it('follows one man through every question his career asks, to the end', () => {
    const s = one(book(longStory), 'a');
    expect(path(s)).toEqual([
      'late_pick:can_he_keep_it=kept_it',
      'comeback:will_he_be_back=came_back',
      'comeback:is_he_the_same=same',
      'one_that_stayed:was_it_right=right',
      'one_that_stayed:what_next=?',
    ]);
    expect(s.closed).toEqual({ when: { year: 2040, week: 0 }, how: 'retired' });
  });

  it('is the same book a week at a time, all at once, and in any order', () => {
    const all = facts(() => { longStory(); for (let y = 2030; y < 2040; y++) for (let w = 1; w < 18; w++) fact(y, w, 'game', 'nobody', { won: true }); });
    const whole = followStories(emptyStoryBook(), all);
    let b = emptyStoryBook();
    for (let y = 2030; y <= 2040; y++) for (let w = 0; w <= END; w++) b = followStories(b, all.filter((f) => f.when.year === y && f.when.week === w), { year: y, week: w } satisfies When);
    expect(b.stories).toEqual(whole.stories);
    expect(b.men).toEqual(whole.men);
    expect(followStories(emptyStoryBook(), [...all].reverse())).toEqual(whole);
    expect(followStories(whole, all)).toEqual(whole);
  });

  it('never changes the book it is given', () => {
    const all = facts(longStory), b = followStories(emptyStoryBook(), all.slice(0, 8)), was = JSON.stringify(b);
    followStories(b, all);
    expect(JSON.stringify(b)).toBe(was);
  });

  it('says so when it ends badly, or is never settled', () => {
    const b = book(() => {
      for (const [id, pick] of [['bad', 1], ['hurt', 2]] as const) fact(2030, 0, 'drafted', id, { round: id === 'bad' ? 1 : 7, pick });
      for (let y = 2030; y < 2033; y++) season(y, 'bad', 0, 22 + y - 2030, { pos: 'QB' });
      fact(2033, 0, 'left', 'bad', { way: 'released' });
      season(2030, 'hurt', 0, 22); season(2031, 'hurt', 1, 23); season(2032, 'hurt', 1, 24);
      fact(2033, 4, 'injury', 'hurt', { seasonEnding: true });
      season(2033, 'hurt', 0.2, 25);
      fact(2034, 0, 'left', 'hurt', { way: 'expired' });
    });
    expect(path(one(b, 'bad'))).toEqual(['high_pick:will_it_ever_come=never']);
    expect(one(b, 'bad').closed!.how).toBe('let_go');
    expect(path(one(b, 'hurt'))).toEqual(['late_pick:can_he_keep_it=kept_it', 'comeback:will_he_be_back=never']);
    expect(one(b, 'hurt').closed!.how).toBe('walked');
  });

  it('follows a starter back from a lost year once he has the job again', () => {
    const b = book(() => {
      fact(2030, 6, 'injury', 'q', { seasonEnding: true, age: 29, pos: 'QB' });
      season(2030, 'q', 0.3, 29, { pos: 'QB', games: 5, starts: 5 });
      season(2031, 'q', 0.7, 30, { pos: 'QB' });
    });
    expect(path(one(b, 'q'))).toEqual(['comeback:is_he_the_same=same', 'comeback:what_next=?']);
    expect(one(b, 'q').beats[0]).toBe('2030.6.injury.q');
  });

  it('a deal is right or wrong by the seasons that followed it', () => {
    const deal = (shares: number[]): string[] => path(one(book(() => {
      season(2030, 'v', 1, 30, { rank: 3 });
      fact(2031, 0, 'kept', 'v', { years: 3, age: 31, apy: 9000 });
      shares.forEach((s, i) => season(2031 + i, 'v', s, 31 + i));
    }), 'v'));
    expect(deal([1])).toEqual(['one_that_stayed:was_it_right=?']);
    expect(deal([1, 1])[0]).toBe('one_that_stayed:was_it_right=right');
    expect(deal([0.2, 0.1])[0]).toBe('one_that_stayed:was_it_right=wrong');
    // He kept the job and did half of what he used to.
    const faded = book(() => {
      season(2030, 'v', 1, 28, { rank: 1, st: 'ry', n: 1700, pos: 'RB' });
      fact(2031, 0, 'kept', 'v', { years: 3, age: 29, apy: 21000 });
      for (const y of [2031, 2032]) season(y, 'v', 1, y - 2002, { st: 'ry', n: 800, pos: 'RB' });
    });
    expect(path(one(faded, 'v'))[0]).toBe('one_that_stayed:was_it_right=not_really');
    // Let go before it had run: judged on the season there was.
    const short = book(() => {
      season(2030, 'v', 1, 30, { rank: 3 });
      fact(2031, 0, 'kept', 'v', { years: 3, age: 31, apy: 9000 });
      season(2031, 'v', 0.1, 31);
      fact(2032, 0, 'left', 'v', { way: 'released' });
    });
    expect(path(one(short, 'v'))).toEqual(['one_that_stayed:was_it_right=wrong']);
  });

  it('picks up the same story when a man it followed comes back', () => {
    const b = book(() => {
      fact(2030, 0, 'drafted', 'a', { round: 7, pick: 220 });
      season(2030, 'a', 1, 22);
      fact(2031, 0, 'left', 'a', { way: 'traded' });
      fact(2034, 0, 'signed', 'a', { age: 26 });
    });
    expect(b.stories).toHaveLength(1);
    expect(one(b, 'a').closed).toBeNull();
    expect(one(b, 'a').kind).toBe('came_home');
  });

  it('does not say a man lost the job because he was hurt', () => {
    const b = book(() => {
      fact(2030, 0, 'drafted', 'c', { round: 7, pick: 220, pos: 'WR' });
      season(2030, 'c', 1, 22, { pos: 'WR' });
      fact(2031, 5, 'injury', 'c', { seasonEnding: true });
      season(2031, 'c', 0.3, 23, { pos: 'WR', games: 5, starts: 5 });
      // Back, and out again for a while: ten games, all of them started.
      fact(2032, 6, 'injury', 'c', { weeks: 4 });
      season(2032, 'c', 0.6, 24, { pos: 'WR', games: 10, starts: 10 });
    });
    expect(path(one(b, 'c')).slice(1, 3)).toEqual(['comeback:will_he_be_back=came_back', 'comeback:is_he_the_same=same']);
  });

  it('follows him down when he loses the job, and up again', () => {
    const b = book(() => {
      fact(2030, 0, 'drafted', 'a', { round: 7, pick: 220 });
      season(2030, 'a', 1, 22); season(2031, 'a', 1, 23); season(2032, 'a', 0, 24); season(2033, 'a', 1, 25);
    });
    expect(path(one(b, 'a'))).toEqual(['late_pick:can_he_keep_it=kept_it', 'lost_the_job:will_he_get_it_back=got_it_back', 'lost_the_job:what_next=?']);
  });

  it('keeps his better days and doubled marks, not every one', () => {
    const b = book(() => {
      fact(2030, 0, 'drafted', 'a', { round: 7, pick: 220 });
      season(2030, 'a', 1, 22);
      [200, 180, 210, 205].forEach((n, i) => fact(2031, i + 1, 'big_game', 'a', { st: 'ry', n }));
      [[2031, 1000], [2031, 2000], [2032, 1500], [2032, 2500]].forEach(([y, n], i) => { if (y === 2032 && n === 1500) season(2031, 'a', 1, 23); fact(y!, i + 6, 'milestone', 'a', { st: 'ry', n: n! }); });
    });
    expect(one(b, 'a').beats.filter((id) => /big_game|milestone/.test(id))).toEqual(['2031.1.big_game.a', '2031.3.big_game.a', '2031.6.milestone.a', '2032.9.milestone.a']);
  });

  it('closes a story in a year he is not on the team, and forgets the others', () => {
    const b = book(() => {
      fact(2030, 0, 'drafted', 'a', { round: 7, pick: 220 });
      fact(2030, 0, 'signed', 'z', { age: 27 });
      season(2030, 'a', 1, 22); season(2030, 'z', 0, 27);
      season(2031, 'someone', 1, 25);
    });
    expect(one(b, 'a').closed).toEqual({ when: { year: 2031, week: END }, how: 'faded' });
    expect(path(one(b, 'a'))).toEqual(['late_pick:can_he_keep_it=never']);
    expect(Object.keys(b.men)).toEqual(['someone']);
    // His ending is spoken of, on the last there is of him.
    expect(b.table).toEqual([expect.objectContaining({ story: 'story.a', why: 'closed', facts: ['2030.101.player_season.a'] })]);
  });

  it('finds the man who sat here since the league began', () => {
    const b = book(() => { for (let y = 2027; y < 2034; y++) season(y, 'h', 0, y - 2003, { pos: 'QB', how: 'here', joined: 2027 }); season(2034, 'h', 1, 31, { pos: 'QB', how: 'here', joined: 2027 }); });
    expect(path(one(b, 'h'))).toEqual(['long_wait:can_he_keep_it=?']);
    expect(one(b, 'h').beats[0]).toBe('2027.101.player_season.h');
  });

  it('finds the man who broke out late, and asks whether he can do it again', () => {
    const years = (last: number): string[] => path(one(book(() => {
      fact(2030, 0, 'drafted', 'f', { round: 1, pick: 5, pos: 'WR', age: 21 });
      [375, 1184, 306, 487, 2330, last].forEach((n, i) => season(2030 + i, 'f', 1, 21 + i, { pos: 'WR', st: 'cy', n, ...(n > 2000 ? { rank: 9 } : {}) }));
    }), 'f'));
    expect(years(2400)[0]).toBe('broke_out:can_he_do_it_again=did_it_again');
    expect(years(700)[0]).toBe('broke_out:can_he_do_it_again=one_year');
  });

  it('follows a man who was simply one of the best from the start', () => {
    const b = book(() => { fact(2030, 0, 'drafted', 'k', { round: 2, pick: 37, pos: 'RB' }); [8, 20, 5, 9].forEach((rank, i) => season(2030 + i, 'k', 1, 22 + i, { pos: 'RB', st: 'ry', n: 1100, rank })); });
    expect(path(one(b, 'k'))).toEqual(['the_star:how_long=?']);
    expect(one(b, 'k').opened.year).toBe(2033);
  });

  it('a quarterback paid like one has to be in the better half of the league', () => {
    const paid = (ranks: number[]): string => path(one(book(() => {
      season(2030, 'q', 1, 27, { pos: 'QB', st: 'py', n: 5000, rank: 10 });
      fact(2031, 0, 'kept', 'q', { years: 2, age: 28, apy: 38800, pos: 'QB' });
      ranks.forEach((rank, i) => season(2031 + i, 'q', 1, 28 + i, { pos: 'QB', st: 'py', n: 4200, rank }));
    }), 'q'))[0]!;
    expect(paid([31, 28])).toBe('one_that_stayed:was_it_right=not_really');
    expect(paid([31, 12])).toBe('one_that_stayed:was_it_right=right');
  });

  it('gives the great man the place, not two late picks in the same year', () => {
    const b = book(() => {
      [4, 5, 12, 17].forEach((rank, i) => season(2030 + i, 'y', 1, 26 + i, { pos: 'DE', st: 'sk', n: 20, rank }));
      for (const id of ['c1', 'c2', 'c3']) { fact(2032, 0, 'drafted', id, { round: 7, pick: 220, pos: 'WR' }); season(2032, id, 1, 22, { pos: 'WR' }); }
    });
    expect(b.stories.filter((s) => s.opened.year === 2032).map((s) => s.player)).toContain('y');
  });

  it('a title settles whether it was right to pay him', () => {
    const b = book(() => {
      fact(2044, 0, 'signed', 'o', { years: 2, apy: 20100, age: 40, pos: 'QB' });
      season(2044, 'o', 1, 40, { pos: 'QB' });
      fact(2044, END, 'champion', ['o', 'p'], { titles: 1 }, 1);
      fact(2045, 0, 'retired', 'o', { age: 41 });
    });
    expect(path(one(b, 'o'))[0]).toBe('big_signing:was_it_right=right');
    expect(one(b, 'o').turns[0]!.answer).toEqual({ when: { year: 2044, week: END }, how: 'right', by: ['2044.101.champion.o', '2044.101.player_season.o'] });
  });

  it('follows the team through the years without the playoffs, to the year they are back', () => {
    const b = book(() => { for (let y = 2030; y < 2037; y++) fact(y, 18, 'playoffs', [], { made: y === 2036 }); });
    expect(b.stories.map((s) => [s.kind, s.opened.year, s.beats.length, s.closed])).toEqual([['drought', 2032, 7, { when: { year: 2036, week: 18 }, how: 'ended' }]]);
    expect(b.table[0]).toMatchObject({ why: 'closed', facts: ['2036.18.playoffs.undefined'] });
  });

  it('tells once how he did after he left', () => {
    const b = book(() => {
      fact(2030, 0, 'drafted', 'a', { round: 7, pick: 220 });
      season(2030, 'a', 1, 22);
      fact(2031, 0, 'left', 'a', { way: 'expired' });
      for (const y of [2031, 2032]) { fact(y, END, 'elsewhere', 'a', { with: 'them', games: 17 }); season(y, 'b', 0, 25); }
    });
    expect(one(b, 'a').beats.filter((x) => x.includes('elsewhere'))).toEqual(['2031.101.elsewhere.a']);
  });

  it('follows a line that stays together, and says when it breaks up', () => {
    const line = (to: number): void => { for (let y = 2030; y <= to; y++) for (const id of ['l1', 'l2', 'l3']) season(y, id, 1, 25, { pos: 'OG' }); };
    const b = book(() => line(2034)), s = b.stories.find((x) => x.kind === 'the_line')!;
    expect(s.men).toEqual(['l1', 'l2', 'l3']);
    expect(s.opened.year).toBe(2034);
    const after = book(() => { line(2035); fact(2036, 0, 'left', 'l2', { way: 'expired' }); }).stories.find((x) => x.kind === 'the_line')!;
    expect(after.closed).toEqual({ when: { year: 2036, week: 0 }, how: 'broken_up' });
    expect(after.men).toEqual(['l1', 'l2', 'l3']);
  });

  it('keeps to a few: no more than its limits, however many men have a case', () => {
    const b = book(() => {
      for (let y = 2030; y < 2040; y++) for (let i = 0; i < 6; i++) {
        const id = `m${y}_${i}`;
        fact(y, 0, 'drafted', id, { round: 7, pick: 200 + i });
        for (let k = y; k < 2040; k++) season(k, id, 1, 22 + k - y);
      }
    });
    for (let y = 2030; y < 2040; y++) expect(b.stories.filter((s) => s.opened.year === y).length).toBeLessThanOrEqual(DEFAULT_STORY_CONFIG.newPerYear);
    expect(b.stories.filter((s) => !s.closed).length).toBeLessThanOrEqual(DEFAULT_STORY_CONFIG.maxOpen);
    expect(leadStories(b)).toHaveLength(3);
  });

  it('is silent when there is nothing to say, and asks an old question again only after a long quiet', () => {
    const all = facts(() => {
      fact(2030, 0, 'drafted', 'a', { round: 7, pick: 220 });
      season(2030, 'a', 1, 22);
      for (let w = 1; w < 18; w++) { fact(2031, w, 'game', 'nobody', { won: true }); if (w > 3) fact(2031, w, 'big_game', 'a', { st: 'tk', n: 10 }, 0.2); }
    });
    let b = emptyStoryBook();
    const said: [number, number, string][] = [];
    for (const [y, w] of [[2030, 0], [2030, END], ...Array.from({ length: 17 }, (_, i) => [2031, i + 1])] as [number, number][]) {
      b = followStories(b, all.filter((f) => f.when.year === y && f.when.week === w));
      for (const m of b.table) said.push([y, w, m.why]);
    }
    expect(said[0]).toEqual([2030, END, 'opened']);
    const back = said.slice(1);
    expect(back.length).toBeGreaterThan(0);
    expect(back.length).toBe(1);
    expect(back.every((x) => x[2] === 'back')).toBe(true);
  });

  it('names every fact it still stands on, and drops the men who left without a story', () => {
    const all = facts(() => { longStory(); fact(2030, 0, 'signed', 'z', { age: 27 }); season(2030, 'z', 0, 27); fact(2031, 0, 'left', 'z', { way: 'released' }); });
    const b = followStories(emptyStoryBook(), all), need = factsNeeded(b);
    expect(b.men['z']).toBeUndefined();
    expect([...need].some((id) => id.endsWith('.z'))).toBe(false);
    for (const id of one(b, 'a').beats) expect(need.has(id)).toBe(true);
    const known = new Set(all.map((f) => f.id));
    for (const id of need) expect(known.has(id)).toBe(true);
  });
});
