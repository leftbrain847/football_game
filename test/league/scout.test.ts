import { describe, expect, it } from 'vitest';
import { scoutMixes } from '../../src/league/adapt/learn';
import type { TeamStaff } from '../../src/league/adapt/staff';
import type { Tape } from '../../src/league/match';

const line = (n: number) => [n, 0, 0, 0, 0, 0];
const staff = (...ids: string[]) => ({ book: ids.map((id) => ({ program: { id } })) }) as unknown as TeamStaff;

describe('scouting the opponent’s book', () => {
  it('expects what he ran, what he copied at the league’s rate, what he invented at his average, and not what he dropped', () => {
    const tape = {
      plays: { run: line(100), hot: line(900), gone: line(50) },
      teams: { a: { run: line(60), gone: line(20) }, b: { run: line(40) }, c: { hot: line(900), gone: line(30) } },
    } as unknown as Tape;
    const mix = scoutMixes({ a: staff('run', 'hot', 'new'), b: staff('run') }, tape);
    expect(mix.a).toEqual({ run: 60, hot: 900, new: 40 });
    expect(mix.b).toEqual({ run: 40 });
  });
});
