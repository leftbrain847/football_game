/** A new franchise's first draft: who goes is asked when cuts are his, and is his staff's word for word when he says yes. */
import { describe, expect, it } from 'vitest';
import { finishDraft, simRest, startFranchise } from '../../../src/franchise';
import { draftOf } from '../../../src/franchise/draft';
import { generateLeague } from '../../../src/teams';
import { finishWith, firstCuts, STAFF_DECIDES, withDecides, withNewDecides, type SummerMove, type Who } from '../../../src/league/decide';

const league = generateLeague(5), team = league.teams[0]!.id, done = simRest(withNewDecides(startFranchise(5, 'pre_draft', { leagueSpec: league, userTeamId: team })));
const by = (cut: Who) => withDecides(done, { team, who: { ...STAFF_DECIDES, cut }, simming: 'stop' });

describe('the first draft of a new franchise', () => {
  it('asks who goes; yes to his staff is what the draft would have done', () => {
    const q = firstCuts(done)!;
    expect(q.state.rosters[team]!.active.length).toBeGreaterThan(53);
    expect(q.ideas.length).toBeGreaterThan(0);
    expect(JSON.stringify(finishWith(done, q.ideas)) === JSON.stringify(finishDraft(done))).toBe(true);
  });

  it('his staff never suggests a man he gave his word to', () => {
    const d = draftOf(done)!, first = (firstCuts(done)!.ideas[0] as { player: string }).player, held = { ...done, extra: { ...done.extra, draft: { ...d, hold: [first] } } };
    expect(firstCuts(held)!.ideas.map((m) => (m as { player: string }).player)).not.toContain(first);
  });

  it('his own cuts stand; on Me nobody is suggested; on Staff nothing is asked', () => {
    const q = firstCuts(by('me'))!, over = q.state.rosters[team]!.active.length - 53;
    expect(q.ideas).toEqual([]);
    const theirs = new Set(firstCuts(done)!.ideas.map((m) => (m as { player: string }).player)), his = q.state.rosters[team]!.active.filter((id) => !theirs.has(id)).slice(0, over);
    const r = finishWith(by('me'), his.map((player): SummerMove => ({ kind: 'cut', player }))).rosters[team]!;
    expect(r.active.length).toBe(53);
    for (const id of his) expect([...r.active, ...r.practice]).not.toContain(id);
    for (const id of theirs) expect([...r.active, ...r.practice]).toContain(id);
    expect(firstCuts(by('staff'))).toBeNull();
  });
});
