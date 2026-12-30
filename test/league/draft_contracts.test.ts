/** A new league's drafted men keep their deals, whatever was saved in the file before its first draft ended. */
import { describe, expect, it } from 'vitest';
import { draftOf, finishDraft, simRest, startFranchise, type FranchiseState } from '../../src/franchise';
import { lastYearOf } from '../../src/franchise/contracts';
import { expireContracts } from '../../src/league/cap';
import { contracted, leagueFor, withLeague, worldOf } from '../../src/league/saved';

const START = startFranchise(41, 'pre_draft', { year: 2026 });
const DRAFT = simRest(START);
/** The file as its rules (or its practice games) leave it: the league saved while the draft is on. */
const SAVED = finishDraft(withLeague(DRAFT, leagueFor(DRAFT)));
const rostered = (s: FranchiseState): string[] => Object.values(s.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]);
const drafted = new Set(draftOf(DRAFT)!.picks.map((p) => p.playerId));

describe('contracts after the first draft', () => {
  it('a league saved before its first draft ends gives every drafted man a deal', () => {
    const f = worldOf(SAVED).franchise, rookies = rostered(f).filter((id) => drafted.has(id));
    expect(rookies.length).toBeGreaterThan(100);
    expect(rostered(f).filter((id) => !f.players[id]!.contract)).toEqual([]);
    // Active rookies are signed past their first year; before, all of them were free to walk after it.
    const active = new Set(Object.values(f.rosters).flatMap((r) => r.active));
    const next = f.clock.year + 1, signed = rookies.filter((id) => active.has(id));
    for (const id of signed) expect(lastYearOf(f.players[id]!.contract!)).toBeGreaterThanOrEqual(next);
    const walked = new Set(expireContracts(f, next).moves.filter((m) => m.kind === 'expire').map((m) => m.player));
    expect(signed.filter((id) => walked.has(id))).toEqual([]);
  });

  it('leaves a franchise where everyone is signed exactly as it is', () => {
    const f = contracted(SAVED);
    expect(f).not.toBe(SAVED);
    expect(contracted(f)).toBe(f);
  });
});
