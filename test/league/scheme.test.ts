import { describe, expect, it } from 'vitest';
import { COVERAGE_TYPES, DEFAULT_GAME_CONFIG, type CoverageType } from '../../engine/src';
import { emptyTape, type Tape, type TapeLine } from '../../src/league/match';
import { DEFAULT_ADAPT_CONFIG, studyFilm } from '../../src/league/adapt/learn';
import { callCounter, type TeamStaff } from '../../src/league/adapt/staff';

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
