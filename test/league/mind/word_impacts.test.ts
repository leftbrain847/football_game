/** What loyalty does to a promise, on the one list of impacts (src/league/mind/impacts.ts): the rule's own size. */
import { describe, expect, it } from 'vitest';
import type { Character } from '../../../src/franchise/mind/character';
import { impactsOf } from '../../../src/league/mind/impacts';
import { breakWords } from '../../../src/league/mind/word_words';
import { testPlayer } from '../../franchise/helpers';

const player = { id: 'p1', ...testPlayer('WR', { traits: [] }) }, even = { mean: 53, sd: 0 };
const said = (mean: number, sd = 0): string[] => impactsOf({ player, year: 2030, character: { workEthic: even, composure: even, leadership: even, ambition: even, loyalty: { mean, sd } } as Character, known: null }).filter((l) => l.impact === 'word').map((l) => l.text);

describe('what loyalty does to a promise', () => {
  it('6% at most, three quarters believed, by his loyalty; nothing to say of a man with none', () => {
    expect(said(80)).toEqual(["Promised he won't be traded or cut, he asks 4% less, if you have no record of breaking your word."]);
    expect(said(60, 20)).toEqual(["Promised he won't be traded or cut, he asks 2% to 4% less, if you have no record of breaking your word."]);
    expect(said(0)).toEqual([]);
  });
});

it('a trade that breaks a promise says so first, with the cost', () => {
  expect(breakWords('Sam Reed', { player: 'p', team: 't', kind: 'safe', season: 2031, state: 'open' })).toBe('You promised Sam Reed: “We won’t trade or cut you in 2031” This breaks it. He asks 10% more to stay, or won’t sign with you once he is gone. Every other man asks 2% more.');
});
