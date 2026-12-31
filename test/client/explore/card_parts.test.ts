import { describe, expect, it } from 'vitest';
import { generateFranchise, rareBodyOf, startDraft, TRAIT_IDS, TRAITS, type Player } from '../../../src/franchise';
import { draftOf } from '../../../src/franchise/draft';
import { buildTable, sourceFromFranchise } from '../../../src/franchise/explore';
import { idleLabels } from '../../../src/league/mind/impacts';
import { ageBarNode, growthOf } from '../../../src/client/explore/growth';
import { starLine } from '../../../src/client/explore/star';
import { labelLines, whoOf } from '../../../src/client/explore/who';
import { walk } from '../../../src/client/teams/svg';

const f0 = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
const state = { ...f0, userTeamId: f0.league.teams[0]!.id }, all = Object.values(state.players), year = state.clock.year;
const man = (o: Partial<Player>): Player => ({ ...all[0]!, position: 'WR', devCurve: 'late', birthYear: year - 26, ...o });

describe('how he grows', () => {
  it('is said with his position’s own years', () => {
    expect(growthOf(man({}), year).text).toBe('Late bloomer: peaks at 28, fades from 32');
    expect(growthOf(man({ position: 'RB' }), year).text).toBe('Late bloomer: peaks at 26, fades from 30');
    expect(growthOf(man({ position: 'QB', devCurve: 'standard' }), year).text).toBe('Usual growth: peaks at 30, fades from 34');
  });
  it('says when a young man is at his ceiling already', () => {
    expect(growthOf(man({ potential: 0 }), year).capped).toBe(true);
    expect(growthOf(man({ potential: 99 }), year).capped).toBe(false);
    expect(growthOf(man({ potential: 0, birthYear: year - 30 }), year).capped).toBe(false);
  });
  it('the bar keeps every mark inside it, from 20 to 45', () => {
    for (let age = 20; age <= 45; age++) for (const position of ['RB', 'WR', 'K'] as const) {
      const n = ageBarNode(growthOf(man({ position, birthYear: year - age }), year));
      for (const x of walk(n)) if (x.attrs.x !== undefined) { expect(Number(x.attrs.x)).toBeGreaterThanOrEqual(0); expect(Number(x.attrs.x) + Number(x.attrs.width ?? 0)).toBeLessThanOrEqual(260.2); }
      expect(walk(n).filter((x) => x.text === String(age)).length).toBeGreaterThan(0);
    }
  });
});

describe('what the card keeps back', () => {
  it('a prospect’s growth, rare body and star style stay hidden', () => {
    const s = startDraft(state, 'rookie');
    for (const id of draftOf(s)!.pool) {
      const p = s.players[id]!, w = whoOf(s, p)!;
      expect(w.growth).toBeNull();
      expect(w.body).toBe('');
      expect(starLine(s, p)).toBeNull();
    }
  });
  it('a rare body is told in his own numbers once he has a season behind him', () => {
    const rare = Object.values(generateFranchise(11).players).find((p) => rareBodyOf(p) === 'freakEdge')!;
    const at = (experience: number): string => whoOf({ ...state, players: { ...state.players, [rare.id]: { ...rare, experience } } }, rare)!.body;
    expect(at(0)).toBe('');
    expect(at(1)).toBe(`${rare.weightLb} lb with a back’s speed (${rare.ratings.speed})`);
  });
});

describe('labels', () => {
  it('the page has only those that do something, with their size and how many carry them', () => {
    const lines = labelLines(state, all[0]!);
    const live = TRAIT_IDS.filter((t) => !idleLabels().includes(t)).map((t) => TRAITS[t].label);
    expect(lines.map((l) => l.name).slice(0, 2)).toEqual(['Iron man', 'Brittle']);
    for (const l of lines) { expect(live).toContain(l.name); expect(l.men).toBeGreaterThan(0); }
  });
  it('the Traits column leaves out those that do nothing', () => {
    const t = buildTable(sourceFromFranchise(state, { idleTraits: new Set(idleLabels()) })).text.get('traits')!;
    expect(new Set([...t].flatMap((x) => (x ? x.split(', ') : [])))).toEqual(new Set(TRAIT_IDS.filter((x) => !idleLabels().includes(x)).map((x) => TRAITS[x].label)));
  });
});
