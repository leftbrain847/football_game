import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, type CustomRule } from '../../engine/src';
import { newWorld, setRules, simYears, type LeagueWorld } from '../../src/league';
import { SMALL, smallFranchise } from './fixtures';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL;
const JUKE = 0;
/** Points to the offense when a juke causes a broken tackle. */
const jukesPay = (n: number): CustomRule => ({ when: [{ id: 'moveBeat', n: JUKE }], then: { id: 'offensePoints', n } });
const leagueOf = (seed: number, ...list: CustomRule[]): LeagueWorld => setRules(newWorld(smallFranchise(seed), { adaptive: true }), list.length ? { customRules: { list } } : {});

/**
 * J's test (2026-12-28), in place of tall receivers: a house rule on a small league, looked at after 5, 7 and 10 seasons;
 * the men with what it rewards going meaningfully earlier by any of those is a pass. Read against the same league with
 * no rule: every year's class is the same men, so each man's pick is set beside his own.
 */
describe('drafts follow what a rule rewards', () => {
  const DRAFT = { seed: 12, looks: [5, 7, 10], picks: 5 };
  it('the backs who fit it best go earlier than the backs who fit it worst', { timeout: 3_600_000 }, () => {
    const start = [leagueOf(DRAFT.seed, jukesPay(3)), leagueOf(DRAFT.seed)] as const;
    let worlds: [LeagueWorld, LeagueWorld] = [...start], years = 0, gap = 0;
    const men: { fit: number; earlier: number }[] = [];
    for (const look of DRAFT.looks) {
      for (; years < look; years++) {
        const before = worlds;
        worlds = worlds.map((w) => simYears(w, 1, CFG)) as [LeagueWorld, LeagueWorld];
        const drafts = worlds.map((w, i) => {
          const year = w.franchise.clock.year - 1, all = Object.values(w.franchise.players), last = 1 + Math.max(0, ...all.map((p) => (p.draft?.year === year ? p.draft.pick : 0)));
          return new Map(all.filter((p) => p.position === 'RB' && !before[i]!.franchise.players[p.id]).map((p) => [p.id, { p, pick: p.draft?.year === year && p.draft.round > 0 ? p.draft.pick : last }]));
        });
        for (const [id, x] of drafts[0]!) { const y = drafts[1]!.get(id); if (y) men.push({ fit: x.p.ratings.elusiveness + x.p.ratings.agility, earlier: y.pick - x.pick }); }
      }
      const by = [...men].sort((a, b) => a.fit - b.fit), n = Math.floor(by.length / 3), mean = (xs: typeof men): number => xs.reduce((a, m) => a + m.earlier, 0) / xs.length;
      gap = mean(by.slice(-n)) - mean(by.slice(0, n));
      console.log(`after ${look} seasons: the best third ${mean(by.slice(-n)).toFixed(1)} picks earlier, the worst third ${mean(by.slice(0, n)).toFixed(1)}; ${men.length} backs`);
      if (gap >= DRAFT.picks) break;
    }
    expect(men.length).toBeGreaterThan(20);
    expect(gap).toBeGreaterThanOrEqual(DRAFT.picks);
  });
});
