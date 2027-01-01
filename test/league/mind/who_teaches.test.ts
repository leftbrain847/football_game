/** What makes one man pass down more than another (src/league/mind/mentor.ts `also`), and the line that says why (passing.ts `whyWords`). */
import { describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState, type Player } from '../../../src/franchise';
import { alsoShare, DEFAULT_MENTOR_CONFIG as M, lessonsOf, teachingShare, type MentorConfig } from '../../../src/league/mind/mentor';
import { passingWords, whyWords } from '../../../src/league/mind/passing';

const f0 = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
const s: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id }, all = Object.values(s.players);
const BOTH: MentorConfig = { ...M, also: { workEthic: 0.25, years: 0.25, fullYears: 12 } };

describe('what else a teacher brings', () => {
  it('as shipped, leadership alone decides, whatever his work ethic and years; so it does for settings kept from before', () => {
    const { also: _a, ...old } = M;
    for (const cfg of [M, old]) for (const a of [{ workEthic: 0, seasons: 5 }, { workEthic: 100, seasons: 20 }]) expect(teachingShare(80, false, cfg, a)).toBe(teachingShare(80, false, cfg));
    expect(lessonsOf(s, s.clock.year + 1, {}, M)).toEqual(lessonsOf(s, s.clock.year + 1, {}, old));
  });
  it('turned on, hard work and years make a leader pass on more, and the label stands on its own', () => {
    expect(alsoShare({ workEthic: 50, seasons: M.minSeasons }, BOTH)).toBe(1);
    expect(alsoShare({ workEthic: 100, seasons: 12 }, BOTH)).toBeCloseTo(1.5, 9);
    expect(alsoShare({ workEthic: 0, seasons: 30 }, BOTH)).toBeCloseTo(1, 9);
    expect(teachingShare(50, true, BOTH, { workEthic: 100, seasons: 12 })).toBe(M.label);
  });
});

describe('why he passes down as much as he does', () => {
  const old = all.filter((p) => p.experience >= M.minSeasons), young = all.find((p) => p.experience < M.minSeasons - 1)!;
  it('names only what the rule reads, and never a score', () => {
    for (const p of old) {
      const w = whyWords(s, p)!;
      expect(w).toMatch(/^How much he passes down comes from his leadership( and being known as a mentor)?[:.]/);
      expect(w).not.toMatch(/work|season|\d/);
    }
    const w = whyWords(s, old.find((p) => p.experience + 1 > M.minSeasons)!, BOTH)!;
    expect(w).toMatch(/his leadership, how hard he works(,| and) his years in the league/);
    expect(w).toMatch(/he has \d+ seasons behind him/);
  });
  it('says nothing of a man too young to teach, and is on the page only of one who teaches or has', () => {
    expect(whyWords(s, young)).toBeNull();
    const shown = (p: Player) => passingWords(s, p.id);
    for (const p of all.slice(0, 120)) { const w = shown(p); if (w?.why) expect(w.teaches.length + w.pupils.length).toBeGreaterThan(0); }
    expect(old.some((p) => shown(p)?.why)).toBe(true);
  });
  it('a man known as a mentor is said to be one', () => {
    const p = { ...old[0]!, traits: ['mentor' as const] };
    expect(whyWords({ ...s, players: { ...s.players, [p.id]: p } }, p)).toMatch(/^How much he passes down comes from his leadership and being known as a mentor[:.]/);
  });
});
