import { describe, expect, it } from 'vitest';
import { standingsOf } from '../../src/client/franchise/season';
import { newSeason } from '../../src/league';
import { startFranchise } from '../../src/franchise';

describe('the standings on Team', () => {
  const f = startFranchise(5, 'post_draft'), me = f.league.teams[9]!.id;
  const season = newSeason(f);
  const div = f.league.conferences.flatMap((c) => c.divisions).find((d) => d.teams.includes(me))!;

  it('every team once, your division first', () => {
    const s = standingsOf(f, season, me);
    expect(s[0]!.name).toBe(div.name);
    expect(s.flatMap((d) => d.rows.map((r) => r.team)).sort()).toEqual(f.league.teams.map((t) => t.id).sort());
  });
  it('a division is in the season\'s own order, with its points', () => {
    const last = div.teams[3]!, records = { ...season.records, [last]: { ...season.records[last]!, w: 3, pf: 71, pa: 20 } };
    const s = standingsOf(f, { ...season, records }, me)[0]!;
    expect(s.rows[0]).toEqual({ team: last, pf: 71, pa: 20 });
  });
});
