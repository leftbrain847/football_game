import { describe, expect, it } from 'vitest';
import { DEFAULT_DRAFT_CONFIG, draftOf, finishDraft, simRest, startFranchise, validateFranchise, type FranchiseState, type Player } from '../../src/franchise';
import { fillContracts, overallPick } from '../../src/franchise/contracts/contracts';

const small = { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 4 };
const men = (s: FranchiseState): Player[] => Object.values(s.players);
const teamOf = (s: FranchiseState): Map<string, string> => new Map(Object.values(s.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve].map((id) => [id, r.teamId] as const)));

describe.each([['small', { league: small }], ['32 teams', {}]] as const)('one draft a year in a new league (%s)', (_, o) => {
  const before = startFranchise(5, 'post_draft', { ...o }), after = startFranchise(5, 'post_draft', { ...o, pastDrafts: 'held' }), n = after.league.teams.length;

  it('uses every pick once, in its own round, one owner a place', () => {
    const seen = new Set<string>(), owner = new Map<string, string>();
    for (const p of men(after)) {
      const d = p.draft;
      if (!d) continue;
      expect(seen.has(`${d.year}:${d.pick}`)).toBe(false);
      seen.add(`${d.year}:${d.pick}`);
      expect(d.round).toBe(Math.ceil(d.pick / n));
      expect(d.round).toBeLessThanOrEqual(7);
      expect(overallPick(d, n)).toBe(d.pick);
      const place = `${d.year}:${(d.pick - 1) % n}`;
      expect(owner.get(place) ?? d.teamId).toBe(d.teamId);
      owner.set(place, d.teamId);
      // The summer before his first season, as the league's own drafts say it.
      expect(d.year).toBe(after.clock.year - 1 - p.experience);
    }
  });

  it('changes nothing about the men but their picks and the deals made from them', () => {
    for (const p of men(before)) {
      const q = after.players[p.id]!;
      expect({ ...q, draft: null, contract: null }).toEqual({ ...p, draft: null, contract: null });
      if (!p.draft) expect(q.draft).toBeNull();
      else if (q.draft) expect(q.draft.round).toBeGreaterThanOrEqual(p.draft.round);
    }
    expect(after.rosters).toEqual(before.rosters);
    expect(after.depthCharts).toEqual(before.depthCharts);
    expect(validateFranchise(after).errors).toEqual([]);
  });

  it('puts most young men on the team that drafted them', () => {
    const on = teamOf(after), young = men(after).filter((p) => p.draft && p.experience < 4);
    expect(young.filter((p) => p.draft!.teamId === on.get(p.id)).length / young.length).toBeGreaterThan(0.5);
  });
});

describe('the summer a league begins in', () => {
  it('leaves this summer’s picks to the draft that is still to come', () => {
    const s = startFranchise(5, 'pre_draft', { league: small, pastDrafts: 'to_come' }), year = draftOf(s)!.year;
    expect(men(s).some((p) => p.draft && p.draft.year >= year)).toBe(false);
    const done = finishDraft(simRest(s)), mine = men(done).filter((p) => p.draft?.year === year);
    expect(new Set(mine.map((p) => p.draft!.pick)).size).toBe(mine.length);
    expect(mine.length).toBe(DEFAULT_DRAFT_CONFIG.rookieRounds * done.league.teams.length);
  });

  it('a draft of everyone keeps each man’s pick, and says who nobody took', () => {
    const s = startFranchise(5, 'full_draft', { league: small }), d = draftOf(simRest(s))!, done = finishDraft(simRest(s));
    for (const k of d.picks) expect(done.players[k.playerId]!.startup).toEqual({ year: d.year, round: k.round, pick: k.no, teamId: k.teamId });
    const took = new Set(d.picks.map((k) => k.playerId)), left = d.pool.filter((id) => !took.has(id));
    for (const id of left) expect(done.players[id]!.startup).toBeNull();
    // No rookie draft: how he came into the league before it, and what he is paid by it, stand.
    for (const p of men(s)) expect(done.players[p.id]!.draft).toEqual(p.draft);
    const bare = { ...done, players: Object.fromEntries(men(done).map(({ startup: _s, ...p }) => [p.id, { ...p, contract: null } as Player])) }, held = { ...done, players: Object.fromEntries(men(done).map((p) => [p.id, { ...p, contract: null }])) };
    expect(men(fillContracts(held, done.clock.year)).map((p) => p.contract)).toEqual(men(fillContracts(bare, done.clock.year)).map((p) => p.contract));
    expect(validateFranchise(JSON.parse(JSON.stringify(done))).errors).toEqual([]);
  });

  it('a rookie draft writes no start-up pick', () => {
    expect(men(finishDraft(simRest(startFranchise(5, 'pre_draft', { league: small })))).some((p) => 'startup' in p)).toBe(false);
  });
});
