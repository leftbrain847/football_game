/** The franchise loop's wiring: depth chart edits and explorer views survive a save, games use the saved chart, trades move players and picks. */
import { describe, expect, it } from 'vitest';
import {
  chartIssues, cutsFor, executeTrade, overall, validateFranchise, FRANCHISE_VERSION, generateFranchise, matchLineups, pickAsset, pickOwner, picksOwnedBy, placePlayer, playerAsset,
  readSave, teamChart, whereIs, writeSave, DEFAULT_TRADE_CONFIG, type FranchiseState,
} from '../../src/franchise';
import { deleteSavedView, PRESETS, savedViewsOf, storeSavedView } from '../../src/franchise/explore';

const AT = '2026-12-02T12:00:00.000Z';
const F = generateFranchise(33, { year: 2026 });
const ME = F.league.teams[0]!.id, THEM = F.league.teams[5]!.id;
const base: FranchiseState = { ...F, userTeamId: ME };
const de = (s: FranchiseState, team: string): string => s.rosters[team]!.active.filter((id) => s.players[id]!.position === 'DE').at(-1)!;
const roundTrip = (s: FranchiseState): FranchiseState => { const r = readSave(writeSave(s, 'loop', AT)); if (!r.ok) throw new Error(r.error); return r.state; };

describe('saved franchise', () => {
  it('keeps depth chart edits, and games use them', () => {
    const id = de(base, ME), edited = placePlayer(base, ME, 'off_base', 'RB', id, 0);
    const back = roundTrip(edited);
    expect(teamChart(back, ME)).toEqual(teamChart(edited, ME));
    expect(teamChart(back, ME).packages.off_base.RB?.[0]).toBe(id);
    const [home] = matchLineups(back, ME, THEM)!;
    expect(home.packages?.off_base?.slots.RB[0]?.id).toBe(id);
  });

  it('keeps explorer saved views (version 2), and drops ones that fail the check', () => {
    const v = { ...PRESETS[0]!.view, name: 'Trucks' };
    const s = storeSavedView(base, v);
    expect(savedViewsOf(roundTrip(s)).map((x) => x.name)).toEqual(['Trucks']);
    expect(savedViewsOf(deleteSavedView(s, 'Trucks'))).toEqual([]);
    const bad = { ...s, extra: { ...s.extra, explore: { views: [{ v: 999 }, v] } } };
    expect(savedViewsOf(bad).map((x) => x.name)).toEqual(['Trucks']);
  });

  it('migrates a version 1 save: views start empty, nothing else changes', () => {
    const v1 = { ...base, version: 1, extra: { depth: { teams: {}, reps: {} } } };
    const r = readSave(JSON.stringify(v1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.version).toBe(FRANCHISE_VERSION);
    expect(FRANCHISE_VERSION).toBe(7);
    expect(r.state.extra).toEqual({ depth: { teams: {}, reps: {} }, explore: { views: [] }, career: { games: [], players: {}, follow: [] }, draft: null, league: null, cap: { dead: {} } });
    expect(savedViewsOf(r.state)).toEqual([]);
  });
});

describe('executeTrade', () => {
  // Their DE is on their (stored, edited) chart, so the trade has to take him off it.
  const target = de(base, THEM);
  const s0 = placePlayer(base, THEM, 'def_base', 'LE', target, 0);
  const pick = picksOwnedBy(s0, ME, DEFAULT_TRADE_CONFIG).find((p) => p.round === 4 && p.originalTeamId === ME)!;
  const mine = s0.rosters[ME]!.active.find((id) => s0.players[id]!.position === 'WR')!;
  const sides = { teamId: THEM, otherTeamId: ME, gives: [playerAsset(target)], gets: [pickAsset(pick.year, pick.round, ME), playerAsset(mine)] };

  it('moves players and picks, and survives a save', () => {
    const s = roundTrip(executeTrade(s0, sides));
    expect(whereIs(s, target)).toEqual({ teamId: ME, list: 'active' });
    expect(whereIs(s, mine)).toEqual({ teamId: THEM, list: 'active' });
    expect(pickOwner(s, pick)).toBe(THEM);
    expect(picksOwnedBy(s, ME, DEFAULT_TRADE_CONFIG)).not.toContainEqual(pick);
    expect(s.rosters[ME]!.active).toHaveLength(s0.rosters[ME]!.active.length);
  });

  it("takes the player off his old team's chart and refills it legally", () => {
    const s = executeTrade(s0, sides);
    const chart = teamChart(s, THEM);
    for (const pc of Object.values(chart.packages)) for (const ids of Object.values(pc)) expect(ids).not.toContain(target);
    expect(chart.packages.def_base.LE?.length).toBeGreaterThan(0);
    expect(chartIssues(s, THEM).filter((i) => i.level === 'error' && i.message.includes('active'))).toEqual([]);
  });

  it('a pick traded back goes home, and assets a side does not hold are refused', () => {
    const s = executeTrade(s0, sides);
    const back = executeTrade(s, { teamId: ME, otherTeamId: THEM, gives: [playerAsset(target)], gets: [pickAsset(pick.year, pick.round, ME)] });
    expect(pickOwner(back, pick)).toBe(ME);
    expect(back.extra?.['trade']).toEqual({ pickOwners: {} });
    expect(() => executeTrade(s, sides)).toThrow();
  });

  it('a full roster releases on accept: your pick, else your lowest-rated player; the save stays valid', () => {
    const one = { teamId: THEM, otherTeamId: ME, gives: [playerAsset(target)], gets: [pickAsset(pick.year, pick.round, ME)] };
    expect(s0.rosters[ME]!.active).toHaveLength(53);
    const auto = executeTrade(s0, one), lowest = [...s0.rosters[ME]!.active].sort((a, b) => overall(s0.players[a]!) - overall(s0.players[b]!))[0]!;
    expect(auto.rosters[ME]!.active).toHaveLength(53);
    expect(auto.rosters[ME]!.active).toContain(target);
    expect(whereIs(auto, lowest)).toBeNull();
    expect(validateFranchise(roundTrip(auto)).ok).toBe(true);
    const chosen = executeTrade(s0, one, DEFAULT_TRADE_CONFIG, { [ME]: [mine] });
    expect(whereIs(chosen, mine)).toBeNull();
    expect(cutsFor(s0, ME, [])).toEqual([]);
  });
});
