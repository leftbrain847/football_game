/** What an offseason did to a team (src/league/summer.ts), checked against the rosters either side of it, and its words. */
import { describe, expect, it } from 'vitest';
import type { FranchiseState, PlayerId, TeamId } from '../../src/franchise';
import { capSpace } from '../../src/franchise/contracts';
import { newWorld, simYear } from '../../src/league';
import { franchiseOf } from '../../src/league/saved';
import { summerOf } from '../../src/league/summer';
import { joinedWords, leftWords, SUMMER_WORDS } from '../../src/client/franchise/summer';
import { SMALL, smallFranchise } from './fixtures';

const f0 = smallFranchise(31), w0 = newWorld(f0, { adaptive: true });
const on = (s: FranchiseState, t: TeamId): Set<PlayerId> => { const r = s.rosters[t]!; return new Set([...r.active, ...r.practice, ...r.reserve]); };
const after = franchiseOf(simYear(w0, SMALL), null), teams = f0.league.teams.map((t) => t.id);

describe('what the offseason did to a team', () => {
  it('names every man who came and every man who left, and nobody else', () => {
    let kept = 0;
    for (const t of teams) {
      const s = summerOf(after, t)!, was = on(w0.franchise, t), now = on(after, t);
      expect(s.year).toBe(f0.clock.year + 1);
      expect(s.came.map((m) => m.id).sort()).toEqual([...now].filter((id) => !was.has(id)).sort());
      expect(s.left.map((m) => m.id).sort()).toEqual([...was].filter((id) => !now.has(id)).sort());
      for (const m of s.kept) expect(was.has(m.id) && now.has(m.id)).toBe(true);
      for (const m of s.left) expect(m.to).toBe(teams.find((x) => on(after, x).has(m.id)) ?? null);
      expect(s.cap.room).toBe(capSpace(after, t, s.year));
      kept += s.kept.length;
    }
    expect(kept).toBeGreaterThan(0);
  });

  it('is nothing before a league\'s first offseason', () => {
    expect(summerOf(f0, teams[0]!)).toBeNull();
    expect(summerOf(franchiseOf(w0, null), teams[0]!)).toBeNull();
  });
});

describe('the words', () => {
  const abbr = (t: TeamId): string => t.toUpperCase();
  it('say how, for how much, and where he is now', () => {
    expect(joinedWords({ id: 'a', how: 'resign', apy: 12_400, years: 3 }, abbr)).toBe('3 years, $12.4M a year');
    expect(joinedWords({ id: 'a', how: 'draft', round: 2, apy: 850, years: 4 }, abbr)).toBe('Drafted in round 2 · 4 years, $850K a year');
    expect(joinedWords({ id: 'a', how: 'trade', from: 'chi' }, abbr)).toBe('Trade with CHI');
    expect(leftWords({ id: 'a', how: 'expire', to: 'dal' }, abbr)).toBe('Contract ended, now with DAL');
    expect(leftWords({ id: 'a', how: 'release', to: null, dead: 3_100 }, abbr)).toBe('Cut, no team yet · still counts $3.1M on your cap');
    expect(leftWords({ id: 'a', how: 'retire', to: null }, abbr)).toBe('Retired');
    expect(SUMMER_WORDS.why()).toContain('top 60%');
  });
});
