/**
 * Honest practice (src/league/learning/practice.ts): ideas are tried against the calls a staff has met, beside a
 * yardstick on the same snaps, and only fresh snaps decide and count as film.
 */
import { describe, expect, it } from 'vitest';
import { deepMerge, DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { hashNormal } from '../../../src/franchise/trade';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../../src/league/config';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, newAdaptState, practicePrep, studyFilm, type AdaptConfig, type AdaptState, type PracticeMemo } from '../../../src/league/adapt/learn';
import { emptyTape, type Tape, type TapeLine } from '../../../src/league/match';
import { baseBook } from '../../../src/league/adapt/program';
import { newWorld, type LeagueWorld } from '../../../src/league';
import { applySandbox, withSandbox } from '../../../src/league/sandbox';
import { fullLearning, newLearning, trimLearning, type LearningConfig } from '../../../src/league/learning/config';
import { allCalls, callAt } from '../../../src/league/learning/matrix/calls';
import { callKey } from '../../../src/league/adapt/staff';
import { matrixSnap } from '../../../src/league/learning/matrix/practice';
import { DEFAULT_HONEST, IDEA_BARS, metCalls, metFilm, practiceIdea, practiceSnaps, type Trial } from '../../../src/league/learning/practice';
import { matrixSummer } from '../../../src/league/learning/matrix';
import { DEFAULT_MATRIX_CONFIG } from '../../../src/league/learning/matrix/config';
import { gapOf } from '../../../src/league/learning/matrix/find';
import { ownCamera } from '../../../src/league/learning/film';
import { groupOf, learningNow, withLearning, type LearningNow, type LearningState } from '../../../src/league/learning/state';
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

  it('without film by team, is the staff\'s film of those men on the field', () => {
    const staff = { ...Object.values(a.staffs)[0]!, defense: { [`cover3+0|${pass.id}`]: [900, 0] as [number, number], 'man+2|two': [300, 0] as [number, number], 'man+2@1-10-mid': [5000, 0] as [number, number] } };
    const met = (g: string): number[] => metCalls(now, staff, {}, g, calls, base, C);
    const mine = met(groupOf(two.formation.receivers)), other = met(groupOf(pass.formation.receivers));
    for (const s of [mine, other]) expect(s.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
    expect(at(mine, 'man+2')).toBeGreaterThan(0.85);
    expect(at(other, 'cover3+0')).toBeGreaterThan(0.95);
    // Men it has never sent out: what it has met with anyone.
    expect(at(met('3-2-0'), 'cover3+0')).toBeCloseTo(0.75, 9);
    // Its offense's own film of the calls it meets, when it keeps one.
    expect(at(metCalls(now, { ...staff, callFilm: { 'trap+1|two': [50, 0] } }, {}, groupOf(two.formation.receivers), calls, base, C), 'trap+1')).toBe(1);
  });

  it('is what its own offense was called against, whatever its defense calls and wherever the slider is', () => {
    const [me, them] = f.league.teams.map((t) => t.id) as [string, string], cam = ownCamera(me, them, game.engine), line = (n: number): TapeLine => [n, 0, 0, 0, 0, 0];
    // They sit in cover 3; this team's own defense blitzes all day, more often than it is on offense.
    cam.snap(me, 'matchups', `cover3+0|${pass.id}`, line(160));
    cam.snap(them, 'matchups', `man+2|${pass.id}`, line(190));
    const tape: Tape = { ...emptyTape(), own: cam.tape, matchups: { [`cover3+0|${pass.id}`]: line(160), [`man+2|${pass.id}`]: line(190) } };
    for (const coaches of [0, 1, 2]) {
      const by = learn({ coaches }), staff = studyFilm(f.seed, 2, withLearning(fresh().staffs[me]!, by), tape, C.keep, C);
      // At 1 and up its film of the calls holds both sides of its games.
      if (coaches) expect(staff.defense[`man+2|${pass.id}`]![0]).toBeGreaterThan(0);
      expect(at(metCalls(by, staff, tape, groupOf(pass.formation.receivers), calls, base, C), 'cover3+0')).toBe(1);
    }
  });

  it('a game or two filmed since a late switch isn\'t taken for a season', () => {
    const [me, them] = f.league.teams.map((t) => t.id) as [string, string], cam = ownCamera(me, them, game.engine);
    cam.snap(me, 'matchups', `cover3+0|${pass.id}`, [30, 0, 0, 0, 0, 0]);
    expect(metFilm({ own: cam.tape }, me)).toBeNull();
    expect(metFilm({ own: cam.tape }, me, 30)).toEqual({ [`cover3+0|${pass.id}`]: 30 });
  });

  it('is the coordinator\'s own odds before there is any film', () => {
    const s = metCalls(now, Object.values(a.staffs)[0]!, {}, '1-1-3', calls, base, C);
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
  const keeps = (better: number, tries: number, H = DEFAULT_HONEST): number => Array.from({ length: tries }, (_, n) => practiceIdea(made(n, better), C.invent.keepMargin, H)?.kept).filter(Boolean).length / tries;

  it('keeps a play no better than the one it is measured by about 1 time in 20, where classic keeps 1 in 3', () => {
    expect(keeps(0, 1500)).toBeLessThan(0.055);
    const classic = Array.from({ length: 1500 }, (_, n) => made(n, 0)('classic', 1).gap >= C.invent.keepMargin).filter(Boolean).length / 1500;
    expect(classic).toBeGreaterThan(0.25);
  });

  it('still keeps a good one', () => {
    expect(keeps(0.4, 300)).toBeGreaterThan(0.85);
    expect(keeps(0.6, 300)).toBeGreaterThan(0.95);
  });

  it('the easier bar keeps more good ones, and a no-better one under 15% of the time', () => {
    expect(keeps(0, 1500, IDEA_BARS.easier)).toBeLessThan(0.15);
    expect(keeps(0.2, 600, IDEA_BARS.easier)).toBeGreaterThan(keeps(0.2, 600) + 0.1);
  });

  it('a play beside itself is exactly level: both take the very same snaps', () => {
    const t = f.league.teams[0]!.id, p = practicePrep(f, t, {}, game), field = { base: p.base, rc: p.rc, pairs: [p.lineups!], lineupId: t, spotX: base.sport.field.widthYds / 2 };
    const side = { program: pass, mastery: 0.5, calls: metCalls(learn(), fresh().staffs[t]!, {}, groupOf(pass.formation.receivers), calls, base, C) };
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
    // No margin to beat: what is clearly behind on the fresh snaps still goes.
    const easy: AdaptConfig = { ...QUICK, invent: { ...QUICK.invent, keepMargin: -50 } }, before = fresh(), was = structuredClone(before), memo: PracticeMemo = new Map();
    const r = summer({ cfg: easy, a: before, practice: memo });
    expect(before).toEqual(was);
    expect(r.report.tried).toBeGreaterThanOrEqual(r.report.invented + (r.report.cut ?? 0));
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

  it('threads that haven\'t this summer\'s matrix work on the same ideas as the summer that has', () => {
    const w0 = applySandbox(newWorld(f, { adaptive: true }), { learning: { system: 'new' } }), rules = JSON.stringify(w0.rules), gap = { gap: 0.4, error: 0.05, tries: 600 };
    // A finding from a summer ago, which the matrix carries on.
    const was: LearningState = { ...w0.adapt!, matrix: { v: 1, table: { rules, year: 1, calls: [], plays: {}, findings: [{ pattern: { play: ['run'], call: [] }, plays: [], flagged: gap, confirmed: gap, real: true, answer: null, year: 1 }], made: { snaps: 0, weighed: 0, lineups: '', mastery: 0.6, familiarity: 0.5 } } }, matrixFilm: { rules, plays: [], calls: [], rows: [] } };
    const w: LeagueWorld = { ...w0, adaptNew: was }, now = matrixSummer(was, { world: w, tape: emptyTape(), year: 2, game, config: newLearning(w.franchise)! }, { ...DEFAULT_MATRIX_CONFIG, maxSnaps: 60 });
    expect(now.matrix!.table!.year).toBe(2);
    expect(now.matrix!.table!.findings.map((x) => x.year)).toEqual([1]);
    const memo: PracticeMemo = new Map();
    summer({ a: was, learning: learningNow(w, was)!, practice: memo });
    const ahead = memo.size, real = summer({ a: now, learning: learningNow(w, now)!, practice: memo });
    expect(ahead).toBeGreaterThan(0);
    expect(memo.size).toBe(ahead);
    expect(real).toEqual(summer({ a: now, learning: learningNow(w, now)! }));
  });

  it('goes by the league\'s own bar, strict unless it says otherwise, and keeps at least as many by the easier one', () => {
    expect(trimLearning({ system: 'new', ideaBar: 'strict' })).toEqual({ system: 'new' });
    expect(trimLearning({ system: 'new', ideaBar: 'easier' })).toEqual({ system: 'new', ideaBar: 'easier' });
    expect(fullLearning({ ideaBar: 'none' }).ideaBar).toBe('strict');
    // Both bars judge the same snaps, so the second summer looks up what the first has played.
    const practice: PracticeMemo = new Map();
    const cfg: AdaptConfig = { ...QUICK, invent: { ...QUICK.invent, maxIdeas: 10 } }, born = (ideaBar: 'strict' | 'easier'): string[] => { const r = summer({ cfg, learning: learn({ ideaBar }), practice }); return r.report.born; };
    expect(born('easier').length).toBeGreaterThan(born('strict').length);
  });

  it('what stood out in the matrix gives ideas, from the summer after it was found', () => {
    const now = learn({ matrix: { enabled: true } }), runs = book.filter((p) => p.kind === 'run').map((p) => p.id), gap = { gap: 0.4, error: 0.05, tries: 600 };
    const found = (year: number): LearningNow => ({ ...now, matrix: { v: 1, table: { rules: '{}', year, calls: [], plays: {}, findings: [{ pattern: { play: ['run'], call: [] }, plays: runs, flagged: gap, confirmed: gap, real: true, year }], made: { snaps: 0, weighed: 0, lineups: '', mastery: 0.6, familiarity: 0.5 } } } });
    const tried = (learning: LearningNow): string[] => { const m: PracticeMemo = new Map(); summer({ learning, practice: m }); return [...m.keys()].filter((k) => k.includes('|look|') && k.endsWith('|mine')); }, share = (ks: string[]): number => ks.filter((k) => k.includes('"kind":"run"')).length / ks.length;
    const plain = tried(now);
    expect(tried(found(2))).toEqual(plain);
    expect(share(tried(found(1)))).toBeGreaterThan(share(plain));
  });
});
