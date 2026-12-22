/** One search, two views: the filters survive Count | Watch both ways, and what a view can't apply is named, not dropped. */
import { describe, expect, it } from 'vitest';
import { queryOf } from '../../src/client/insight/explore';
import { exploreFilm } from '../../src/client/insight/film_links';
import { filmQueryOf } from '../../src/client/insight/filmroom';
import { freshSearch, fromExplore, fromFilm, notApplied, toExplore, toFilm, unsupported, type SearchState } from '../../src/client/film/search';
import { resultValues } from '../../src/league/warehouse';

const dict = { teams: ['t0', 't1'], families: ['run:power', 'pass:mesh'], calls: ['c0'] };
const full: SearchState = {
  ...freshSearch(), from: 2031, to: 2040, team: 't1', side: 'off', vs: 't0', family: 'pass:mesh', call: 'c0', type: 2, down: 3, dist: 1, zone: 2, body: 0, move: 1,
  result: 'td', area: 'box8', pkg: 'off-1', sort: 'yards', group: 'down', bySeason: true, measure: 'snaps',
};

describe('one snap search: Count and Watch', () => {
  it('Count to Watch and back loses nothing', () => {
    const e = toExplore(full, dict);
    expect(e).toMatchObject({ off: 1, def: 0, family: 1, call: 0, type: 2, down: 3, zone: 2, move: 1, result: 'td', group: 'down' });
    // Everything Count holds, plus what only Watch has (kept underneath).
    expect(fromExplore(e, dict, full)).toEqual(full);
    expect(fromFilm(toFilm(full), full)).toEqual(full);
  });

  it('a team on defense is Explore\'s defense, and the other team its offense', () => {
    const e = toExplore({ ...full, side: 'def' }, dict);
    expect([e.off, e.def]).toEqual([0, 1]);
    expect(fromExplore({ ...e, off: null }, dict)).toMatchObject({ team: 't1', side: 'def', vs: null });
  });

  it('names what each view leaves out', () => {
    expect(notApplied(full, 'watch')).toEqual(['opponent', 'defensive call', 'run or pass', 'field zone', 'ball carrier', 'carrier\'s move']);
    expect(notApplied(full, 'count')).toEqual(['where they lined up', 'package']);
    expect(notApplied({ ...full, side: 'either' }, 'count')).toContain('team (either side)');
    expect(notApplied({ ...full, count: 'moves' }, 'count')).toContain('result');
    expect(notApplied(freshSearch(), 'watch')).toEqual([]);
    expect(unsupported('result', 'watch', full)).toBeNull();
    expect(unsupported('area', 'count', full)).toBe('Watch only');
  });

  it('each view\'s query carries its filters', () => {
    expect(filmQueryOf(toFilm(full))).toMatchObject({ team: { team: 't1', side: 'off' }, downs: [3], results: ['td'], area: 'box8' });
    expect(queryOf(toExplore(full, dict)).filters).toContainEqual({ col: 'result', in: resultValues(['td']) });
    expect(exploreFilm(toExplore(full, dict), { ...dict, programs: [] }, { familyKind: () => 'pass' } as never, [2031]).filter.result).toBe('td');
  });
});
