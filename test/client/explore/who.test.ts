import { describe, expect, it } from 'vitest';
import { generateFranchise, startDraft, type Player } from '../../../src/franchise';
import { draftOf } from '../../../src/franchise/draft';
import { whoOf } from '../../../src/client/explore/who';

const f0 = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
const state = { ...f0, userTeamId: f0.league.teams[0]!.id };

describe('who he is, on the card', () => {
  it('has a row for every score and one for a label that does something, and no number about his scores', () => {
    const all = Object.values(state.players), hardy = all.find((p) => p.traits.includes('iron_man'))!, plain = all.find((p) => p.traits.length === 0)!;
    expect(whoOf(state, hardy)!.rows.map((r) => r.label)).toEqual(['Work ethic', 'Composure', 'Leadership', 'Loyalty', 'Ambition', 'Durability']);
    expect(whoOf(state, plain)!.rows).toHaveLength(5);
    for (const p of all) for (const r of whoOf(state, p)!.rows) expect(`${r.hedge} ${r.words}`).not.toMatch(/\d/);
  });
  it('says plainly which scores change nothing', () => {
    expect(whoOf(state, Object.values(state.players)[0]!)!.idle).toBe('Composure, leadership, loyalty and ambition change nothing in the game yet.');
  });
  it('shows a prospect on a first look only, without his hidden labels', () => {
    const s = startDraft(state, 'rookie'), pool = draftOf(s)!.pool.map((id) => s.players[id]!);
    const marked: Player = pool.find((p) => p.traits.includes('brittle') || p.traits.includes('iron_man')) ?? pool[0]!;
    const w = whoOf(s, marked)!;
    expect(w.basis).toBe('Only a first look, from before the draft.');
    expect(w.rows).toHaveLength(5);
    expect(w.rows[0]!.does[0]).toMatch(/while he is still growing/);
  });
  it('has nothing to say of a man from another franchise', () => {
    expect(whoOf(state, { ...Object.values(state.players)[0]!, id: 'elsewhere' })).toBeNull();
  });
});
