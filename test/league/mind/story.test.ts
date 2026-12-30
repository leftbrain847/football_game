import { describe, expect, it } from 'vitest';
import type { FranchiseState } from '../../../src/franchise';
import { generateFranchise } from '../../../src/franchise';
import { startDraft } from '../../../src/franchise/draft';
import { addScoutingClass, classOf, runDraft } from '../../../src/league/offseason';
import { lifeLine, storyOf, STORY_ORDER } from '../../../src/league/mind/story';
import { smallFranchise } from '../fixtures';

const f0 = smallFranchise(), year = f0.clock.year + 1;
/** The offseason before `year`'s season: last season's draft. */
const f: FranchiseState = { ...f0, clock: { year, phase: 'offseason', week: 0 } };
const order = f.league.teams.map((t) => t.id);
const older = (s: FranchiseState, n: number): FranchiseState => ({ ...s, clock: { ...s.clock, year: s.clock.year + n }, players: Object.fromEntries(Object.entries(s.players).map(([id, p]) => [id, { ...p, experience: p.experience + n }])) });

describe('where he came from', () => {
  const prospects = classOf(f, year - 1).prospects, done = runDraft(f, order);
  const ids = Object.keys(done.players).filter((id) => !f.players[id]);
  const him = (id: string) => prospects.find((p) => p.firstName === done.players[id]!.firstName && p.lastName === done.players[id]!.lastName)!;

  it('every man of a class with a background has a line, drafted or not, and the same one ten years on', () => {
    let told = 0, undrafted = 0;
    const later = older(done, 10);
    for (const id of ids) {
      const line = storyOf(done, id), p = him(id);
      expect(line !== null).toBe(p.story.length > 0);
      expect(storyOf(later, id)).toBe(line);
      if (line) { told++; if (!done.players[id]!.draft) undrafted++; }
    }
    expect(told).toBeGreaterThan(20);
    expect(undrafted).toBeGreaterThan(0);
  });

  it('while he is in the draft it is told as of now, after it as of then', () => {
    const cls = addScoutingClass(f, year - 1), open = startDraft(cls.state, 'rookie', undefined, undefined, undefined, { pool: cls.ids, teamOrder: order });
    const captain = cls.ids.find((id) => storyOf(open, id)?.includes('again this year'))!;
    expect(captain).toBeDefined();
    expect(storyOf(done, captain)).toBe('Voted team captain two years running in college.');
  });

  it('a man the league opened with has none', () => {
    // Seed 1's Tyrell Guerrero shares his name, birth year and hand with a prospect of his year, but not his school.
    for (const seed of [1, 2, 3, 4]) { const g = generateFranchise(seed); for (const id of Object.keys(g.players)) expect(storyOf(g, id)).toBeNull(); }
  });

  it('no line told for life says this year or last season', () => {
    const kinds = new Set<string>();
    for (let y = 2030; y < 2034; y++) for (const p of classOf(generateFranchise(5), y).prospects) for (const e of p.story) {
      kinds.add(e.kind);
      const line = lifeLine(e, p);
      expect(line).not.toMatch(/this year|last season|still|last year;|undefined/);
      expect(line).toMatch(/^[A-Z].*\.$/);
    }
    expect([...kinds].sort()).toEqual([...STORY_ORDER].sort());
  });
});
