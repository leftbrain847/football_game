import { describe, expect, it } from 'vitest';
import type { Column, Fact } from '../../../src/league/writer/types';
import { emptyFacts, packColumn, packFacts, trimFacts, unpackColumn, unpackFacts } from '../../../src/league/writer/pack';

const T = 'BOS', Y = 2031;
const f = (week: number, kind: string, players: string[], data: Fact['data'], tail = '', weight = 0.4): Fact =>
  ({ id: `${T}.${Y}.${week}.${kind}${players[0] ? `.${players[0]}` : ''}${tail ? `.${tail}` : ''}`, when: { year: Y, week }, kind, team: T, players, data, weight });
const who = { name: 'Dez Okafor', pos: 'WR', age: 27, how: 'drafted', joined: 2027, seasons: 4, round: 6, pick: 199 };

const FACTS: Fact[] = [
  f(1, 'game', [], { vs: 'DEN', vsName: 'Denver', us: 24, them: 17, won: true, tie: false }),
  f(1, 'big_game', ['p12'], { ...who, vs: 'DEN', vsName: 'Denver', st: 'cy', n: 141, best: true }, 'cy', 0.62),
  f(2, 'won_job', ['p12', 'p40'], { ...who, slot: 'WR1', trial: false, from: 'Al Ray' }, 'WR1'),
  // Nothing about a man need follow the pattern: a second birthday, a new way of coming, a city that moved.
  f(3, 'check_in', ['p12'], { ...who, age: 28, how: 'signed', seasons: 0 }),
  f(3, 'game', [], { vs: 'DEN', vsName: 'Boulder', us: 3, them: 3, won: false, tie: true }),
  f(4, 'injury', ['p40'], { what: 'torn_ACL', seasonEnding: true }),
  // Ids that aren't built the usual way.
  { ...f(5, 'streak', [], { n: 3 }), id: 'something else' },
  { ...f(5, 'streak', [], { n: 4 }), id: `${T}.${Y}.5.streak.#odd` },
];

describe('a year packed', () => {
  const packed = packFacts(packFacts(emptyFacts(Y, T), FACTS.slice(0, 3)), FACTS.slice(3));

  it('gives back the very same facts, key order and all, through a save', () => {
    const back = unpackFacts(JSON.parse(JSON.stringify(packed)));
    expect(JSON.stringify(back)).toBe(JSON.stringify(FACTS));
  });

  it('refuses another year or another team', () => {
    expect(() => packFacts(packed, [{ ...FACTS[0]!, when: { year: Y + 1, week: 0 } }])).toThrow();
    expect(() => packFacts(packed, [{ ...FACTS[0]!, team: 'DEN' }])).toThrow();
  });

  it('trims to the facts asked for, each as it was', () => {
    const left = trimFacts(packed, (x) => x.kind === 'game');
    expect(unpackFacts(left)).toEqual(FACTS.filter((x) => x.kind === 'game'));
    expect(Object.keys(left.men)).toEqual([]);
    expect(trimFacts(packed, () => true)).toBe(packed);
  });

  it('keeps a column as printed, with what each line stands on', () => {
    const c: Column = {
      when: { year: Y, week: 2 },
      headline: { text: 'Okafor, a sixth-rounder, takes the job.', facts: [FACTS[2]!.id, FACTS[1]!.id], thread: 't1', players: ['p12', 'p40'] },
      items: [{ text: 'We said he would not.', facts: ['BOS.2029.0.drafted.p12'], take: 'k9', players: ['p12'] }, { text: 'A tie.', facts: [], players: [] }],
    };
    const p = JSON.parse(JSON.stringify(packColumn(c, packed)));
    expect(unpackColumn(p, packed)).toEqual(c);
  });
});
