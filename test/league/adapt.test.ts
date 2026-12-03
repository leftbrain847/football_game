/**
 * Acceptance tests for the adaptive league (the spec's four): a planted exploit is found on film and spreads to teams
 * that fit it while defenses learn to stop it; playbooks churn every offseason; styles stay diverse; and the whole
 * thing replays exactly from a save. Small leagues with short games keep it quick; `LONG=1` runs the 50-season replay.
 */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { newWorld, simYears, type LeagueWorld } from '../../src/league';
import type { PlayLore } from '../../src/league/adapt/learn';
import { SMALL, smallFranchise } from './fixtures';

/** 8 teams, 6 games, 2-minute quarters: enough snaps for film to mean something. */
const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 } } } };

/**
 * An adaptive world where team 0 alone has the play-action boot (the league's best play in this setup, about +0.4 to
 * +0.6 EPA a snap against +0.2 for a typical one) and believes in it as its inventor would; nobody else has it.
 */
function planted(): { w: LeagueWorld; owner: string } {
  let w = newWorld(smallFranchise(11), { adaptive: true });
  const owner = w.franchise.league.teams[0]!.id, a = w.adapt!;
  const base = a.staffs[owner]!.book.find((e) => e.program.id === 'base.paBoot')!.program;
  const program = { ...base, id: 'planted', name: 'Planted Boot' };
  const staffs = Object.fromEntries(Object.entries(a.staffs).map(([t, s]) => [t, {
    ...s, book: [...s.book.filter((e) => e.program.id !== 'base.paBoot'), ...(t === owner ? [{ program, mastery: 1, since: w.franchise.clock.year, origin: 'invented' as const }] : [])],
    beliefs: t === owner ? { ...s.beliefs, planted: [60, 30] as [number, number] } : s.beliefs,
  }]));
  const lore: Record<string, PlayLore> = { ...a.lore, planted: { program, by: owner, born: w.franchise.clock.year, died: null, teams: 1, peakTeams: 1, snaps: 0 } };
  delete lore['base.paBoot'];
  w = { ...w, adapt: { ...a, staffs, lore } };
  return { w, owner };
}

const epaOf = (l: readonly number[] | undefined): number => (l && l[0] ? l[5]! / 100 / l[0] : 0);

describe('the adaptive league', () => {
  it('finds a planted exploit on film, spreads it to teams that fit, and defenses learn to stop it', () => {
    const { w: start } = planted();
    const w = simYears(start, 6, CFG);
    const users = w.history.map((h) => Object.entries(h.tape.teams).filter(([, m]) => (m['planted']?.[0] ?? 0) > 0).length);
    // Copied by real teams from real film: more teams ran it later than the one that had it.
    expect(Math.max(...users)).toBeGreaterThan(1);
    const epa = w.history.map((h) => epaOf(h.tape.plays['planted']));
    const first = epa[0]!, last = Math.min(...epa.slice(-3));
    // It was an exploit, and it stopped being one: defenses counter it (EPA per play falls).
    expect(first).toBeGreaterThan(0);
    expect(last).toBeLessThan(first);
  }, 600_000);

  it('playbooks churn every offseason, and styles stay diverse (no league of identical books)', () => {
    const w = simYears(newWorld(smallFranchise(12), { adaptive: true }), 4, CFG);
    for (const h of w.history) {
      const a = h.adapt!;
      expect(a.tried).toBeGreaterThan(0);
      // Some ideas survive practice, some plays are cut, every year.
      expect(a.invented + a.copied + a.dropped).toBeGreaterThan(0);
    }
    const last = w.history[w.history.length - 1]!.adapt!.books;
    expect(last.overlap).toBeLessThan(0.95);
    expect(last.invented).toBeGreaterThan(0);
  }, 600_000);

  it('replays exactly: 6 seasons straight = 3, saved as JSON, reloaded, then 3 more', () => {
    const start = () => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
    const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
    const straight = simYears(start(), 6, TINY);
    const resumed = simYears(JSON.parse(JSON.stringify(simYears(start(), 3, TINY))) as LeagueWorld, 3, TINY);
    expect(resumed.history).toEqual(straight.history);
    expect(resumed.adapt).toEqual(straight.adapt);
    expect(resumed.franchise).toEqual(straight.franchise);
  }, 600_000);

  it.runIf(process.env.LONG === '1')('replays exactly over 50 seasons (LONG=1)', () => {
    const start = () => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
    const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
    const straight = simYears(start(), 50, TINY);
    const resumed = simYears(JSON.parse(JSON.stringify(simYears(start(), 25, TINY))) as LeagueWorld, 25, TINY);
    expect(resumed.history).toEqual(straight.history);
    expect(resumed.adapt).toEqual(straight.adapt);
  }, 7_200_000);
});
