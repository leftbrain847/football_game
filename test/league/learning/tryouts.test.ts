import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { coachingOf } from '../../../src/league';
import type { DefenseBookEntry } from '../../../src/league/adapt/defense_book';
import type { DefenseDesign } from '../../../src/league/adapt/defense_design';
import { deepSeats, evoMemo, facedPlays, pickDefense, startingBook } from '../../../src/league/adapt/defense_evo';
import { DEFAULT_EPA_CONFIG } from '../../../src/league/adapt/epa';
import { practicePrep } from '../../../src/league/adapt/learn';
import { baseBook } from '../../../src/league/adapt/program';
import { DEFAULT_CALLER_CONFIG, callKey, type TeamStaff } from '../../../src/league/adapt/staff';
import type { Tape, TapeLine } from '../../../src/league/match';
import { NEW_DEFENSE_EVO } from '../../../src/league/learning/defenses';
import { DEFAULT_TRYOUTS, cellsPlayed, runRounds, tryoutSummer, type TryoutSummer, type TryoutsConfig } from '../../../src/league/learning/tryouts';
import { adaptedWorld } from '../stepper_fixtures';

/** One tryout a summer for the whole league's defenses (src/league/learning/tryouts.ts). */

const line = (n: number, epa = 0): TapeLine => [n, 0, 0, 0, 0, epa];
const plays = facedPlays(baseBook().map((program) => ({ program, snaps: 10 }))), SIT = 'early-long', PKG = 'nickel';
const faced = Object.fromEntries([...new Set(plays.map((p) => p.playKind))].map((k) => [`${SIT}|${k}`, line(10)]));
const w = adaptedWorld(), teams = w.franchise.league.teams.map((t) => t.id).sort(), c = coachingOf(w)!, [A, B] = teams as [string, string];
const nickel = (id: string): DefenseBookEntry => startingBook(0).find((e) => e.design.id === `def.base.${id}`)!;
/** Nobody but the line does anything: every other man watches the passer. Anyone's calls beat it. */
const bare: DefenseDesign = { ...nickel('nickel_quarters').design, id: 'def.bad.1.0', men: nickel('nickel_quarters').design.men.map((m, i) => (deepSeats(DEFAULT_GAME_CONFIG, PKG)[i]!.role !== 'DL' ? { at: null, duty: { kind: 'watch' as const } } : m)) };
const quick: TryoutsConfig = { ...DEFAULT_TRYOUTS, cells: 1, ideas: 0, rounds: [{ snaps: 24, share: 1 }], pairs: 2 };
const summer = (more: Partial<TryoutSummer> = {}, book: (t: string) => DefenseBookEntry[] = () => [nickel('nickel_quarters'), nickel('nickel_sink')], cfg = quick) => tryoutSummer({
  state: w.franchise, staffs: Object.fromEntries(teams.map((t) => [t, { ...c.staffs[t]!, style: { ...c.staffs[t]!.style, copycat: 1, curiosity: 1 }, defenseBook: book(t) } as TeamStaff])), tries: Object.fromEntries(teams.map((t) => [t, { seen: () => 50, proof: 6 }])),
  prep: practicePrep(w.franchise, A, {}, {} as never), tape: { decisions: { [`evo@${SIT}:pass:${PKG}|own`]: line(500), 'evo@late-long:pass:dime|own': line(40) }, faced: { [A]: faced }, defDesigns: {} } as unknown as Tape, plays, year: 5, seed: 3, rate: 1, changed: false,
  ep: {}, ecfg: DEFAULT_EPA_CONFIG, caller: DEFAULT_CALLER_CONFIG, lore: {}, names: new Set(), ...more,
}, cfg, NEW_DEFENSE_EVO);

describe('where the snaps go', () => {
  it('the situations and men a league plays most, from its film', () => {
    expect(cellsPlayed({ 'evo@a:run:nickel|own': line(5), 'evo@a:pass:nickel|def.1': line(9), 'evo@b:pass:dime|own': line(12), 'package@a|nickel': line(99) })).toEqual([{ sit: 'a', packageId: 'nickel', snaps: 14 }, { sit: 'b', packageId: 'dime', snaps: 12 }]);
  });

  it('the rounds: everyone gets the first, the best the rest; the same twice; a hopeless one shows it', { timeout: 60_000 }, () => {
    const prep = practicePrep(w.franchise, A, {}, {} as never), f = { prep, faced: plays.map((p) => ({ sit: SIT, playKind: p.playKind, snaps: 1 })), plays, ep: {}, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.85, caller: DEFAULT_CALLER_CONFIG };
    const arms = [nickel('nickel_quarters').design, nickel('nickel_sink').design, nickel('nickel_robber').design, bare], run = () => runRounds([{ f, staff: c.staffs[B]! }], {}, arms, { sit: SIT, packageId: PKG }, 9, { ...quick, rounds: [{ snaps: 24, share: 1 }, { snaps: 16, share: 0.5 }], atLeast: 1 });
    const got = run();
    expect([...got.values()].map((s) => s.snaps).sort()).toEqual([24, 24, 40, 40]);
    expect(got.get(bare.id)!.snaps).toBe(24);
    expect(got.get(bare.id)!.saved).toBe(Math.min(...[...got.values()].map((s) => s.saved)));
    expect(run()).toEqual(got);
  });
});

describe('what a staff takes from it', { timeout: 120_000 }, () => {
  const star = nickel('nickel_robber'), always = { ...quick, margin: -9, errors: -99 };
  it('how its own did; another team\'s it copies only once it has met it, and never from a tryout it lost', () => {
    const holds = (t: string): DefenseBookEntry[] => [nickel('nickel_quarters'), ...(t === A ? [star] : [])], has = (r: ReturnType<typeof summer>, t: string): boolean => r.staffs[t]!.defenseBook!.some((e) => e.design.id === star.design.id);
    const met = summer({}, holds, always), not = summer({ tries: Object.fromEntries(teams.map((t) => [t, { seen: () => 5, proof: 6 }])) }, holds, always), lost = summer({}, holds, { ...quick, margin: 9 });
    expect(has(met, B)).toBe(true);
    expect(has(not, B)).toBe(false);
    expect(has(lost, B)).toBe(false);
    expect(not.staffs[A]!.defenseBook!.every((e) => e.tried![SIT]![0] === 24)).toBe(true);
    expect(met.staffs[B]!.defenseBook!.find((e) => e.design.id === star.design.id)).toMatchObject({ origin: 'copied', turns: true, tried: { [SIT]: [24, expect.any(Number)] } });
  });

  it('ideas: kept only by the staff that drew them, with what they showed; none past a bar nobody clears', () => {
    const more = { ...always, ideas: 8 }, got = summer({}, undefined, more), none = summer({}, undefined, { ...more, margin: 9 });
    expect(got.report.kept).toBeGreaterThan(0);
    for (const l of got.born) expect(Object.entries(got.staffs).filter(([, s]) => s.defenseBook!.some((e) => e.design.id === l.design.id)).map(([t]) => t)).toEqual([l.by]);
    expect(got.born.every((l) => l.design.name && l.parent?.startsWith('def.base.'))).toBe(true);
    expect(none.report).toMatchObject({ kept: 0, copied: 0 });
    expect(none.report.tried).toBe(got.report.tried);
    expect(summer({}, undefined, more)).toEqual(got);
  });

  it('what earlier tryouts said fades, and a changed game forgets it', () => {
    const was = (n: number): ((t: string) => DefenseBookEntry[]) => () => [{ ...nickel('nickel_quarters'), tried: { [SIT]: [n, 0.5], 'late-long': [100, 0.2] } }], e = (r: ReturnType<typeof summer>) => r.staffs[A]!.defenseBook![0]!.tried!;
    const kept = e(summer({}, was(100))), fresh = e(summer({ changed: true }, was(100)));
    expect(kept[SIT]![0]).toBe(24 + 30);
    expect(kept['late-long']).toEqual([30, 0.2]);
    expect(fresh[SIT]![0]).toBe(24);
    expect(fresh['late-long']).toBeUndefined();
  });

  it('a user\'s gift is left alone, and a staff with nothing of its own gets what it starts with', () => {
    const gift: DefenseBookEntry = { design: { ...star.design, id: 'def.1' }, since: 1, origin: 'user' }, got = summer({}, () => [gift]);
    expect(got.staffs[A]!.defenseBook![0]).toEqual(gift);
    expect(got.staffs[A]!.defenseBook!.length).toBeGreaterThan(5);
  });
});

describe('on a snap', () => {
  it('a tryout says how much it is called there, and nowhere else; a season\'s film can still say otherwise', () => {
    const style = { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, all = startingBook(0).filter((e) => e.design.packageId === PKG), id = 'def.base.nickel_robber';
    const share = (saved: number, sit = SIT, decisions: TeamStaff['decisions'] = {}): number => {
      const book = all.map((e) => (e.design.id === id ? { ...e, tried: { [SIT]: [250, saved] as [number, number] } } : e)), memo = evoMemo(), odds = new Map(all.map((e) => [callKey(e.design.call!), 1]));
      let n = 0;
      for (let i = 0; i < 500; i++) if (pickDefense({ defenseBook: book, decisions, defense: {}, style }, { packageId: PKG }, sit, null, odds, new Map(), [], (i + 0.5) / 500, () => true, NEW_DEFENSE_EVO, undefined, memo).entry?.design.id === id) n++;
      return n / 500;
    };
    expect(share(0.5)).toBeGreaterThan(3 * share(0));
    expect(share(-0.5)).toBeLessThan(share(0));
    expect(share(0.5, 'late-long')).toBe(share(0, 'late-long'));
    const cell = (o: string): string => `evo@${SIT}:pass:${PKG}|${o}`;
    expect(share(0.5, SIT, { [cell('own')]: [800, 0], [cell(id)]: [400, 200] })).toBeLessThan(share(0.5) / 2);
  });
});
