import { describe, expect, it } from 'vitest';
import { changePosition, draftOf, finishDraft, makePick, simRest, startFranchise, type FranchiseState, type Player } from '../../src/franchise';
import { draftedLine } from '../../src/franchise/draft';

const o = { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 4 }, pastDrafts: 'held' } as const;
const state = startFranchise(5, 'post_draft', o), all = Object.values(state.players), abbr = (s: FranchiseState, id: string): string => s.league.teams.find((t) => t.id === id)!.abbreviation;
const as = (p: Player, x: Partial<Player>): Player => ({ ...p, ...x });
const line = (s: FranchiseState, id: string): string => draftedLine(s, s.players[id]!);

describe('how a man came into the league, in one line', () => {
  const wr = all.find((p) => p.position === 'WR' && p.draft)!, t = state.league.teams[0]!;
  it('says year, round, overall pick, team and position', () => {
    expect(draftedLine(state, as(wr, { draft: { year: 2031, round: 2, pick: 14, teamId: t.id } }))).toBe(`2031 · Rd 2, 14th overall · ${t.abbreviation} · Drafted as a WR`);
  });
  it('a man on the chart elsewhere since', () => {
    const s = changePosition(state, wr.id, 'RB');
    expect(line(s, wr.id)).toMatch(/ · Drafted as a WR, now a RB$/);
    expect(line(changePosition(s, wr.id, 'WR'), wr.id)).toBe(line(state, wr.id));
  });
  it('a saved league’s pick within the round reads as an overall one', () => {
    expect(draftedLine(state, as(wr, { draft: { year: 2024, round: 3, pick: 5, teamId: t.id } }))).toContain('Rd 3, 21st overall');
  });
  it('says so of a man nobody drafted', () => {
    expect(draftedLine(state, as(wr, { draft: null }))).toBe('Undrafted · Came in as a WR');
    expect(draftedLine(state, as(wr, { draft: null, trainedAt: 'WR', position: 'TE' }))).toBe('Undrafted · Came in as a WR, now a TE');
  });
  it('a prospect is in the draft until he is taken, then says by whom at once', () => {
    const s = startFranchise(5, 'pre_draft', { ...o, pastDrafts: 'to_come' }), d = draftOf(s)!, id = d.pool[0]!;
    expect(line(s, id)).toBe(`In the ${d.year} draft, not picked yet`);
    const taken = makePick(s, id), said = `${d.year} · Rd 1, 1st overall · ${abbr(s, d.order[0]!)} · Drafted as a${/^[AEIOU]/.test(s.players[id]!.position) ? 'n' : ''} ${s.players[id]!.position}`;
    expect(line(taken, id)).toBe(said);
    expect(line(finishDraft(simRest(taken)), id)).toBe(said);
  });
  it('a full draft’s pick is the one told, during it and after', () => {
    const s = simRest(startFranchise(5, 'full_draft', o)), d = draftOf(s)!, k = d.picks[70]!, done = finishDraft(s);
    expect(line(done, k.playerId)).toMatch(new RegExp(`^${d.year} full draft · Rd ${k.round}, 71st overall · ${abbr(s, k.teamId)} · Drafted as an? `));
    expect(line(done, k.playerId)).toBe(line(s, k.playerId));
    const took = new Set(d.picks.map((x) => x.playerId)), left = d.pool.find((x) => !took.has(x));
    if (left) expect(line(done, left)).toMatch(/^Nobody took him in the full draft · Came in as an? /);
  });
});
