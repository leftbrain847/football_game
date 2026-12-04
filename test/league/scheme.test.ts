import { describe, expect, it } from 'vitest';
import { COVERAGE_TYPES, DEFAULT_GAME_CONFIG, type CoverageType } from '../../engine/src';
import { emptyTape, type Tape, type TapeLine } from '../../src/league/match';
import { DEFAULT_ADAPT_CONFIG, studyFilm } from '../../src/league/adapt/learn';
import { DEFAULT_CALLER_CONFIG, callCounter, type TeamStaff } from '../../src/league/adapt/staff';
import { DEFAULT_SCHEME_CONFIG, evolveSchemes, schemeOf } from '../../src/league/adapt/scheme';

/**
 * Which call a staff makes: its scheme is the prior, the film moves it. Two concepts on film: `deep` (an outside go
 * and a deep post) held only by the deep answers, and `under` (digs and drags) held only by the underneath ones.
 */
const DEEP_ANSWERS: CoverageType[] = ['cover3', 'quarters', 'tampa'];
const UNDER_ANSWERS: CoverageType[] = ['sink', 'trap', 'cover1', 'man'];
const line = (snaps: number, epa: number): TapeLine => [snaps, 0, 0, 0, 0, Math.round(epa * 100 * snaps)];

/** A season's film: `snaps` of each concept against every call (no pressure), EPA by who answers it. */
function season(snaps: { deep: number; under: number }): Tape {
  const t = emptyTape();
  for (const c of COVERAGE_TYPES) {
    if (snaps.deep) t.matchups[`${c}+0|deep`] = line(snaps.deep, DEEP_ANSWERS.includes(c) ? -0.2 : 0.9);
    if (snaps.under) t.matchups[`${c}+0|under`] = line(snaps.under, UNDER_ANSWERS.includes(c) ? -0.2 : 0.7);
  }
  return t;
}

const staffOf = (scheme: string): TeamStaff => ({ teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0, scheme }, book: [], beliefs: {}, defense: {} });

/** Share of 1st-and-10 calls in `of` against an opponent who runs `mix`. */
function share(staff: TeamStaff, mix: Record<string, number>, of: CoverageType[]): number {
  let n = 0;
  for (let i = 0; i < 800; i++) if (of.includes(callCounter(staff, { down: 1, distance: 10, yardsToGoal: 60 }, DEFAULT_GAME_CONFIG, {}, mix, i * 7919 + 1).coverage)) n++;
  return n / 800;
}

describe('defensive calls: the scheme is the prior, the film moves it', () => {
  it('on opening day each staff calls its own scheme', () => {
    expect(share(staffOf('quarters'), {}, ['quarters'])).toBeGreaterThan(2 * share(staffOf('man'), {}, ['quarters']));
    expect(share(staffOf('man'), {}, ['man', 'cover1'])).toBeGreaterThan(1.5 * share(staffOf('quarters'), {}, ['man', 'cover1']));
    expect(share(staffOf('tampa2'), {}, ['tampa'])).toBeGreaterThan(2 * share(staffOf('cover3'), {}, ['tampa']));
    // Every call is on every menu.
    for (const c of COVERAGE_TYPES) expect(share(staffOf('man'), {}, [c]), c).toBeGreaterThan(0);
  });

  it('a staff facing deep concepts moves to the deep answers, and back to the underneath ones when the offense moves on', () => {
    const keep = DEFAULT_ADAPT_CONFIG.keep;
    for (const scheme of ['man', 'pressure', 'tampa2']) {
      let st = staffOf(scheme);
      const before = share(st, { deep: 1 }, DEEP_ANSWERS);
      st = studyFilm(1, 2030, st, season({ deep: 600, under: 100 }), keep);
      const deep = share(st, { deep: 1 }, DEEP_ANSWERS);
      expect(deep, `${scheme}: deep answers before ${before.toFixed(2)}, after ${deep.toFixed(2)}`).toBeGreaterThan(Math.max(0.75, before + 0.25));
      // The league moves on: two seasons of digs and drags (the old film fades), against an opponent who runs them.
      st = studyFilm(1, 2031, st, season({ deep: 100, under: 600 }), keep);
      st = studyFilm(1, 2032, st, season({ deep: 0, under: 600 }), keep);
      const under = share(st, { under: 1 }, UNDER_ANSWERS);
      expect(under, `${scheme}: underneath answers ${under.toFixed(2)}`).toBeGreaterThan(0.75);
      expect(share(st, { under: 1 }, DEEP_ANSWERS), scheme).toBeLessThan(0.15);
    }
  });

  it('against an opponent who runs both, a staff mixes its answers by how much of each he runs', () => {
    const st = studyFilm(1, 2030, staffOf('cover3'), season({ deep: 400, under: 400 }), DEFAULT_ADAPT_CONFIG.keep);
    expect(share(st, { deep: 9, under: 1 }, DEEP_ANSWERS)).toBeGreaterThan(share(st, { deep: 1, under: 9 }, DEEP_ANSWERS) + 0.3);
  });
});

describe('schemes grow: film of the offenses faced, and copying better defenses', () => {
  const games = (t: string, o: string, n: number) => Array.from({ length: n }, (_, i) => (i % 2 ? { home: t, away: o } : { home: o, away: t }));
  const weight = (st: TeamStaff, of: CoverageType[]): number => of.reduce((a, c) => a + (schemeOf(st.style)[c] ?? 1), 0) / of.length;
  /** `seasons` offseasons of film in which the opponent `o` ran `concept` against `t`. */
  function grow(st: TeamStaff, concept: 'deep' | 'under', seasons: number, year: number): TeamStaff {
    for (let y = year; y < year + seasons; y++) {
      st = studyFilm(1, y, st, season(concept === 'deep' ? { deep: 600, under: 100 } : { deep: 100, under: 600 }), DEFAULT_ADAPT_CONFIG.keep);
      const other = staffOf('cover3');
      st = evolveSchemes({ t: st, o: { ...other, teamId: 'o' } }, { games: games('t', 'o', 16), allowed: { t: 20, o: 20 }, mix: { o: { [concept]: 60 } } }, 7, y + 1).t!;
    }
    return st;
  }

  it('a man staff that keeps facing deep concepts grows into a deep scheme, and back when the offenses move to digs and drags', () => {
    const start = staffOf('man');
    expect(weight(start, UNDER_ANSWERS)).toBeGreaterThan(weight(start, DEEP_ANSWERS));
    const deep = grow(start, 'deep', 5, 2030);
    expect(weight(deep, DEEP_ANSWERS), JSON.stringify(deep.style.schemeMix)).toBeGreaterThan(1.5 * weight(deep, UNDER_ANSWERS));
    expect(['quarters', 'cover3', 'tampa2']).toContain(deep.style.scheme);
    // Its calls follow on opening day (no mix known yet): the deep answers are called more than the man scheme's were.
    expect(share(deep, {}, DEEP_ANSWERS)).toBeGreaterThan(share(start, {}, DEEP_ANSWERS) + 0.15);
    const back = grow(deep, 'under', 5, 2035);
    expect(weight(back, UNDER_ANSWERS), JSON.stringify(back.style.schemeMix)).toBeGreaterThan(1.5 * weight(back, DEEP_ANSWERS));
    expect(['man', 'pressure']).toContain(back.style.scheme);
  });

  it('one season moves a scheme only part of the way (it is a prior, not the week\'s film)', () => {
    const one = grow(staffOf('man'), 'deep', 1, 2030);
    expect(weight(one, DEEP_ANSWERS)).toBeLessThan(weight(grow(staffOf('man'), 'deep', 4, 2030), DEEP_ANSWERS));
  });

  it('a staff whose defense allowed more than the median copies a best defense\'s scheme', () => {
    const t = { ...staffOf('pressure'), style: { ...staffOf('pressure').style, copycat: 1 } };
    const peer = { ...staffOf('quarters'), teamId: 'p' };
    const out = evolveSchemes({ t, p: peer, q: { ...staffOf('quarters'), teamId: 'q' } }, { games: [], allowed: { t: 35, p: 14, q: 15 }, mix: {} }, 7, 2031, { ...DEFAULT_SCHEME_CONFIG, jitterSd: 0 });
    expect(schemeOf(out.t!.style).quarters!).toBeGreaterThan(schemeOf(normalizedStyle('pressure')).quarters! * 1.3);
    // The good defenses (no film, nothing to copy) keep their scheme.
    expect(out.p!.style.scheme).toBe('quarters');
  });

  it('is deterministic, and staffs that saw the same film still differ (taste)', () => {
    const a = grow(staffOf('cover3'), 'deep', 3, 2030), b = grow(staffOf('cover3'), 'deep', 3, 2030);
    expect(a.style.schemeMix).toEqual(b.style.schemeMix);
    const film = studyFilm(1, 2030, staffOf('cover3'), season({ deep: 300, under: 300 }), DEFAULT_ADAPT_CONFIG.keep);
    const out = evolveSchemes({ x: { ...film, teamId: 'x' }, y: { ...film, teamId: 'y' } }, { games: [], allowed: {}, mix: {} }, 7, 2031);
    expect(out.x!.style.schemeMix).not.toEqual(out.y!.style.schemeMix);
  });
});

/** A named scheme's multipliers as a grown scheme stores them (mean 1). */
function normalizedStyle(scheme: string): TeamStaff['style'] {
  const m = DEFAULT_CALLER_CONFIG.schemes[scheme]!, mean = COVERAGE_TYPES.reduce((a, c) => a + (m[c] ?? 1), 0) / COVERAGE_TYPES.length;
  return { ...staffOf(scheme).style, schemeMix: Object.fromEntries(COVERAGE_TYPES.map((c) => [c, (m[c] ?? 1) / mean])) };
}
