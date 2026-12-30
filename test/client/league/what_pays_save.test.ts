/** Measuring takes a while and is saved at the end: whatever changed in the franchise meanwhile stays (src/client/league/what_pays.ts). */
import { describe, expect, it } from 'vitest';
import { toggleFollow } from '../../../src/franchise';
import { isFollowed } from '../../../src/franchise/career/record';
import { withMeasurement } from '../../../src/client/league/what_pays';
import { leagueOf, worldOf, type LeagueWorld } from '../../../src/league';
import { smallFranchise } from '../../league/fixtures';

const from = { ...smallFranchise(), userTeamId: smallFranchise().league.teams[0]!.id }, id = Object.keys(from.players)[0]!;
const adjusted = { v: 1, seasons: [] } as unknown as NonNullable<LeagueWorld['adjusted']>, measured: LeagueWorld = { ...worldOf(from), adjusted };

describe('saving a measurement', () => {
  it('nothing changed meanwhile: the measured league, and your team is still yours', () => {
    const next = withMeasurement(from, from, measured)!;
    expect(leagueOf(next)!.adjusted).toBe(adjusted);
    expect(next.userTeamId).toBe(from.userTeamId);
  });
  it('something changed meanwhile: it stays, with the measurement beside it', () => {
    const now = toggleFollow(from, id), next = withMeasurement(now, from, measured)!;
    expect(isFollowed(next, id)).toBe(true);
    expect(leagueOf(next)!.adjusted).toBe(adjusted);
    expect(next.players).toBe(now.players);
  });
  it('another season by now: not kept', () => {
    expect(withMeasurement({ ...from, clock: { ...from.clock, year: from.clock.year + 1 } }, from, measured)).toBeNull();
  });
});
