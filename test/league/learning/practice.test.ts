/**
 * Honest practice (src/league/learning/practice.ts): ideas are tried against the calls a staff has met, beside a
 * yardstick on the same snaps, and only fresh snaps decide and count as film.
 */
import { describe, expect, it } from 'vitest';
import { deepMerge, DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { hashNormal } from '../../../src/franchise/trade';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../../src/league/config';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, newAdaptState, practicePrep, type AdaptConfig, type AdaptState, type PracticeMemo } from '../../../src/league/adapt/learn';
import { emptyTape, type Tape } from '../../../src/league/match';
import { baseBook } from '../../../src/league/adapt/program';
import { withSandbox } from '../../../src/league/sandbox';
import type { LearningConfig } from '../../../src/league/learning/config';
import { allCalls, callAt } from '../../../src/league/learning/matrix/calls';
import { callKey } from '../../../src/league/adapt/staff';
import { matrixSnap } from '../../../src/league/learning/matrix/practice';
import { DEFAULT_HONEST, metCalls, practiceIdea, practiceSnaps, type Trial } from '../../../src/league/learning/practice';
import { gapOf } from '../../../src/league/learning/matrix/find';
import { groupOf, learningNow, type LearningNow } from '../../../src/league/learning/state';
import { smallFranchise } from '../fixtures';

const C = DEFAULT_ADAPT_CONFIG, game = DEFAULT_LEAGUE_SIM_CONFIG.game, calls = allCalls(C.caller.maxBlitzers), base = deepMerge(DEFAULT_GAME_CONFIG, game.engine);
/** Practice a few snaps long: what is tested here is not how good the plays are. */
const QUICK: AdaptConfig = { ...C, invent: { ...C.invent, snaps: 4 } };
const f = smallFranchise(11), fresh = (): AdaptState => newAdaptState(f), book = baseBook(), pass = book.find((p) => p.kind === 'pass')!;
const learn = (x: Partial<LearningConfig> = {}, a = fresh()): LearningNow => learningNow({ adapt: a, adaptNew: a, franchise: withSandbox(f, { learning: { system: 'new', ...x } }) }, a)!;
const summer = (x: { learning?: LearningNow; state?: typeof f; a?: AdaptState; cfg?: AdaptConfig; practice?: PracticeMemo; teams?: string[]; tape?: Tape } = {}) =>
  adaptOffseason(x.state ?? f, x.a ?? fresh(), x.tape ?? emptyTape(), 2, {}, game, x.cfg ?? QUICK, { learning: x.learning ?? learn(), ...(x.practice ? { practice: x.practice } : {}), ...(x.teams ? { teams: x.teams } : {}) });

describe('the defense an idea is tried against', () => {
  const two = { ...pass, id: 'two', formation: { ...pass.formation, receivers: ['WR', 'WR', 'TE', 'RB', 'RB'] as typeof pass.formation.receivers } }, a = fresh(), now = { plays: { ...learn().plays, two: { kind: learn().plays[pass.id]!.kind, group: groupOf(two.formation.receivers) } } };
  const at = (shares: number[], k: string): number => shares[calls.findIndex((c) => callKey(c) === k)]!;

  it('is what this staff has met with those men on the field', () => {
    const staff = { ...Object.values(a.staffs)[0]!, defense: { [`cover3+0|${pass.id}`]: [900, 0] as [number, number], 'man+2|two': [300, 0] as [number, number], 'man+2@1-10-mid': [5000, 0] as [number, number] } };
    const met = (g: string): number[] => metCalls(now, staff, g, calls, base, C);
    const mine = met(groupOf(two.formation.receivers)), other = met(groupOf(pass.formation.receivers));
    for (const s of [mine, other]) expect(s.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
    expect(at(mine, 'man+2')).toBeGreaterThan(0.85);
    expect(at(other, 'cover3+0')).toBeGreaterThan(0.95);
    // Men it has never sent out: what it has met with anyone.
    expect(at(met('3-2-0'), 'cover3+0')).toBeCloseTo(0.75, 9);
    // Its offense's own film of the calls it meets, when it keeps one.
    expect(at(metCalls(now, { ...staff, callFilm: { 'trap+1|two': [50, 0] } }, groupOf(two.formation.receivers), calls, base, C), 'trap+1')).toBe(1);
  });

  it('is the coordinator\'s own odds before there is any film', () => {
    const s = metCalls(now, Object.values(a.staffs)[0]!, '1-1-3', calls, base, C);
    expect(s.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
    expect(Math.max(...s)).toBeGreaterThan(0.1);
  });
});

describe('a practice', () => {
  /** Made-up practice: an idea worth `better` more than its yardstick, every snap with as much luck as a real one (about 1.0 EPA each side). */
  const made = (n: number, better: number) => (stage: string, practices: number): Trial => {
    const k = practices * C.invent.snaps, mine = Array.from({ length: k }, (_, i) => better + hashNormal(n, stage, 'mine', i)), g = gapOf(mine, mine.map((_, i) => hashNormal(n, stage, 'yard', i)));
    return { ...g, mine: mine.reduce((x, y) => x + y, 0) / k };
  };
  const keeps = (better: number, tries: number): number => Array.from({ length: tries }, (_, n) => practiceIdea(made(n, better), C.invent.keepMargin)?.kept).filter(Boolean).length / tries;

  it('keeps a play no better than the one it is measured by about 1 time in 20, where classic keeps 1 in 3', () => {
    expect(keeps(0, 1500)).toBeLessThan(0.055);
    const classic = Array.from({ length: 1500 }, (_, n) => made(n, 0)('classic', 1).gap >= C.invent.keepMargin).filter(Boolean).length / 1500;
    expect(classic).toBeGreaterThan(0.25);
  });

  it('still keeps a good one', () => {
    expect(keeps(0.4, 300)).toBeGreaterThan(0.85);
    expect(keeps(0.6, 300)).toBeGreaterThan(0.95);
  });

  it('a play beside itself is exactly level: both take the very same snaps', () => {
    const t = f.league.teams[0]!.id, p = practicePrep(f, t, {}, game), field = { base: p.base, rc: p.rc, pairs: [p.lineups!], lineupId: t, spotX: base.sport.field.widthYds / 2 };
    const side = { program: pass, mastery: 0.5, calls: metCalls(learn(), fresh().staffs[t]!, groupOf(pass.formation.receivers), calls, base, C) };
    const a = practiceSnaps(field, side, calls, 3, 'look', 0, 12, {}, C), b = practiceSnaps(field, { ...side, program: { ...pass, id: 'again' } }, calls, 3, 'look', 0, 12, {}, C);
    expect(gapOf(a, b)).toMatchObject({ gap: 0, error: 0 });
    // The fresh snaps are other ones.
    expect(practiceSnaps(field, side, calls, 3, 'confirm', 0, 12, {}, C)).not.toEqual(a);
    expect(a[5]).toBe(matrixSnap(field, pass, callAt('look', 5, calls, side.calls, 3), 3, 'look', 5, {}, { mastery: 0.5, familiarity: 0.5 }, C.epa));
  });
});

describe('a summer', () => {
  it('every staff draws up something, at every setting of both sliders, however incurious', () => {
    const a = fresh();
    for (const s of Object.values(a.staffs)) s.style = { ...s.style, curiosity: 0 };
    for (const [coaches, players] of [[0, 0], [1, 1], [2, 2]] as const) expect(summer({ a, learning: learn({ coaches, players }) }).report.tried).toBe(f.league.teams.length);
    // An offense that isn't learning draws up nothing.
    expect(summer({ state: withSandbox(f, { speed: { offense: 'off' } }) }).report.tried).toBe(0);
  });

  it('a kept play\'s film is its fresh snaps and nothing else', () => {
    // No bar at all: whatever isn't cut at the first look is kept.
    const easy: AdaptConfig = { ...QUICK, invent: { ...QUICK.invent, keepMargin: -50 } }, before = fresh(), was = structuredClone(before), memo: PracticeMemo = new Map();
    const r = summer({ cfg: easy, a: before, practice: memo });
    expect(before).toEqual(was);
    expect(r.report.tried).toBeGreaterThan(r.report.invented + (r.report.cut ?? 0) - 1);
    const kept = Object.values(r.adapt.staffs).flatMap((s) => s.book.filter((e) => e.origin === 'invented').map((e) => ({ s, e })));
    expect(kept.length).toBe(r.report.invented);
    expect(kept.length).toBeGreaterThan(0);
    for (const { s, e } of kept) {
      const n = DEFAULT_HONEST.confirm * easy.invent.snaps, b = s.beliefs[e.program.id]!;
      expect(b[0]).toBe(n);
      // The memo's fresh score of this very play.
      const own = [...memo].filter(([k]) => k.includes(`|confirm|${n}|`) && k.endsWith('|mine') && k.includes(`"id":"${e.program.id}"`));
      expect(own.map(([, v]) => v * n)).toEqual([b[1]]);
      expect(r.adapt.lore[e.program.id]).toMatchObject({ by: s.teamId, born: 2, parent: e.parent });
    }
  });

  it('comes out the same when other threads practice ahead', () => {
    const cfg: AdaptConfig = { ...QUICK, invent: { ...QUICK.invent, keepMargin: -50 } }, ids = f.league.teams.map((t) => t.id), straight = summer({ cfg });
    const entries = [ids.slice(0, 3), ids.slice(3)].flatMap((teams) => { const m: PracticeMemo = new Map(); summer({ cfg, teams, practice: m }); return [...m]; }), memo: PracticeMemo = new Map(entries);
    expect(summer({ cfg, practice: memo })).toEqual(straight);
    // Nothing was left to practice.
    expect(memo.size).toBe(new Set(entries.map(([k]) => k)).size);
  });

  it('what stood out in the matrix gives ideas, from the summer after it was found', () => {
    const now = learn(), runs = book.filter((p) => p.kind === 'run').map((p) => p.id), gap = { gap: 0.4, error: 0.05, tries: 600 };
    const found = (year: number): LearningNow => ({ ...now, matrix: { v: 1, table: { rules: '{}', year, calls: [], plays: {}, findings: [{ pattern: { play: ['run'], call: [] }, plays: runs, flagged: gap, confirmed: gap, real: true, year }], made: { snaps: 0, weighed: 0, lineups: '', mastery: 0.6, familiarity: 0.5 } } } });
    const tried = (learning: LearningNow): string[] => { const m: PracticeMemo = new Map(); summer({ learning, practice: m }); return [...m.keys()].filter((k) => k.includes('|look|') && k.endsWith('|mine')); }, share = (ks: string[]): number => ks.filter((k) => k.includes('"kind":"run"')).length / ks.length;
    expect(tried(found(2))).toEqual(tried(now));
    expect(share(tried(found(1)))).toBeGreaterThan(share(tried(now)));
  });
});
