import { describe, expect, it } from 'vitest';
import { mixInSeason, withSeasonFilm, DEFAULT_ADAPT_CONFIG } from '../../src/league/adapt/learn';
import { familiarity, type TeamStaff } from '../../src/league/adapt/staff';
import { emptyTape, type Tape, type TapeLine } from '../../src/league/match';

const line = (n: number, epa = 0): TapeLine => [n, 0, 0, 0, 0, epa * 100 * n];
const staff = { teamId: 'a', book: [{ program: { id: 'new' } }], beliefs: { old: [50, 5] }, defense: {} } as unknown as TeamStaff;
const film = (n: number): Tape => ({ ...emptyTape(), plays: { new: line(n, 1) }, teams: { b: { new: line(n, 1) } }, matchups: { 'zone+0|new': line(n, 1) } });

describe('in-season film', () => {
  it('an opponent’s new play is unknown until it has been run in a game', () => {
    // b has added `new` to his book, but no game has shown it.
    expect(mixInSeason({ old: 30 }, emptyTape(), 'b')).toEqual({ old: 30 });
    expect(withSeasonFilm(staff, emptyTape())).toBe(staff);
    expect(mixInSeason({ old: 30 }, film(12), 'b')).toEqual({ old: 30, new: 12 });
  });

  it('awareness builds with every rep on film', () => {
    const f = [0, 5, 40, 400].map((n) => familiarity(withSeasonFilm(staff, n ? film(n) : emptyTape()), 'new', 1));
    for (let i = 1; i < f.length; i++) expect(f[i]).toBeGreaterThan(f[i - 1]!);
    const seen = withSeasonFilm(staff, film(40));
    expect(seen.defense['zone+0|new']).toEqual([40, 40]);
    expect(staff.defense['zone+0|new']).toBeUndefined();
  });

  it('can be turned off (staffs learn only between seasons)', () => {
    const off = { ...DEFAULT_ADAPT_CONFIG, inSeasonFilm: 0 };
    expect(withSeasonFilm(staff, film(40), off)).toBe(staff);
    expect(mixInSeason({ old: 30 }, film(40), 'b', off)).toEqual({ old: 30 });
  });
});
