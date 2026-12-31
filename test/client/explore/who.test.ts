import { describe, expect, it } from 'vitest';
import { generateFranchise, startDraft, type Player } from '../../../src/franchise';
import { draftOf } from '../../../src/franchise/draft';
import { interview } from '../../../src/franchise/mind/interviews';
import { levelOfPlay } from '../../../src/franchise/draft';
import { typeRead } from '../../../src/league/mind/growth_type';
import { schoolLine, whoOf } from '../../../src/client/explore/who';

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
  it('after an interview says more surely who he is, and guesses his growth beside his work ethic', () => {
    const s = startDraft(state, 'rookie'), id = draftOf(s)!.pool[0]!, t = interview(s, id), w = whoOf(t, t.players[id]!)!, r = typeRead(t, id)!;
    expect(w.basis).toBe('A first look and your interview before the draft.');
    expect(w.rows.map((x) => x.label)).toEqual(['Work ethic', 'Growth', 'Composure', 'Leadership', 'Loyalty', 'Ambition']);
    expect(w.rows.filter((x) => x.label !== 'Growth').every((x) => x.hedge === 'Looks to be')).toBe(true);
    expect(w.rows[1]).toEqual({ label: 'Growth', hedge: 'Probably', words: r.words, does: [`${r.odds} ${r.means}`] });
  });
  it('gives a prospect’s school its level, and says less sure, never too high', () => {
    const s = startDraft(state, 'rookie'), said = new Map(draftOf(s)!.pool.map((id) => [levelOfPlay(s, id)!.label, schoolLine(s, s.players[id]!)!] as const));
    expect([...said.keys()].sort()).toEqual(['Lower division', 'Mid conference', 'Small conference', 'Top conference']);
    expect(said.get('Lower division')).toMatch(/, lower division\. Stats run high there\. His numbers allow for that, but they are less sure\.$/);
    expect(said.get('Mid conference')).toMatch(/a little less sure/);
    expect(said.get('Top conference')).toMatch(/, top conference\.$/);
    expect(schoolLine(s, s.players[s.rosters[s.userTeamId!]!.active[0]!]!)).toBeNull();
    expect(schoolLine(state, Object.values(state.players)[0]!)).toBeNull();
  });
  it('has nothing to say of a man from another franchise', () => {
    expect(whoOf(state, { ...Object.values(state.players)[0]!, id: 'elsewhere' })).toBeNull();
  });
});
