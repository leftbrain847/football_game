/**
 * The matchup matrix and its pattern finder (src/league/learning/matrix/): similar plays are pooled, what stands out is
 * tried again on fresh snaps, and nothing is told what to look for.
 */
import { describe, expect, it } from 'vitest';
import { deepMerge, runPlay, type GameConfig } from '../../../engine/src';
import { generateFranchise } from '../../../src/franchise';
import { hashNormal } from '../../../src/franchise/trade';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../../src/league/config';
import { refitEp } from '../../../src/league/adapt/epa';
import { epRulesKey } from '../../../src/league/adapt/ep_table';
import { DEFAULT_ADAPT_CONFIG, newAdaptState } from '../../../src/league/adapt/learn';
import { emptyTape } from '../../../src/league/match';
import type { LeagueWorld } from '../../../src/league/world';
import { worthOf } from '../../../src/league/adapt/practice_rep';
import { baseBook, type PlayProgram } from '../../../src/league/adapt/program';
import { callStart, matchupStart, matchupWorth, playStart } from '../../../src/league/learning/matchup';
import { callKey, counterMemo, type TeamStaff } from '../../../src/league/adapt/staff';
import { fullLearning, type LearningConfig } from '../../../src/league/learning/config';
import { findingsFor, matrixAhead, matrixSummer, matrixValue, packCells, polishOf, summerEp, unpackCells, worthTable } from '../../../src/league/learning/matrix';
import { factsOf, groupOf, learningNow, type LearningNow, type LearningState } from '../../../src/league/learning/state';
import { allCalls, callAt, callShares } from '../../../src/league/learning/matrix/calls';
import { DEFAULT_MATRIX_CONFIG as CFG } from '../../../src/league/learning/matrix/config';
import { matrixEdge } from '../../../src/league/learning/matrix/memory';
import { gapOf, nextFlag, patternId, searchOf } from '../../../src/league/learning/matrix/find';
import { fitPool, worthIn } from '../../../src/league/learning/matrix/pool';
import { matrixPrep, matrixRep, matrixSnap } from '../../../src/league/learning/matrix/practice';
import { firstLook, runMatrix, type MatrixInput, type MatrixResult, type PlaySnaps, type Snap } from '../../../src/league/learning/matrix/run';
import { cellsOf, playFacts } from '../../../src/league/learning/matrix/table';
import { decisionOf, targetsOf, throwTo, whatIf } from '../../../src/league/learning/matrix/what_if';

const book = baseBook(), pass = book.find((p) => p.kind === 'pass')!;
/** The standard book, and each of its passes again from a two-back set. */
const twoBack = (p: PlayProgram): PlayProgram => ({ ...p, id: `${p.id}.two`, formation: { ...p.formation, receivers: ['WR', 'WR', 'TE', 'RB', 'RB'] } });
const plays = [...book, ...book.filter((p) => p.kind === 'pass').map(twoBack)];
const input = (seed: number) => ({ plays, year: 1, seed, maxBlitzers: 2 });
/** Snaps that never reach the engine: `true worth + one snap's luck`, the luck its own on every snap. */
const pretend = (seed: number, worth: (s: Snap) => number): PlaySnaps => { let n = 0; return (snaps) => snaps.map((s) => worth(s) + 1.4 * hashNormal(seed, 'luck', n++)); };
const isTwoBackPass = (p: PlayProgram): boolean => p.kind === 'pass' && groupOf(p.formation.receivers) === '2-1-2';

describe('the calls a play meets', () => {
  const calls = allCalls(2);
  it('every one there is, once', () => { expect(new Set(calls.map(callKey)).size).toBe(calls.length); });
  it('as often as staffs make them, and none never', () => {
    const shares = callShares(calls, { 'cover3+0': [900], 'man+1': [100] }, 0.5), at = (id: string): number => shares[calls.findIndex((c) => callKey(c) === id)]!;
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(Math.min(...shares)).toBeGreaterThan(0);
    expect(at('cover3+0')).toBeGreaterThan(5 * at('man+1'));
    const got = new Map<string, number>();
    for (let i = 0; i < 1000; i++) { const k = callKey(callAt(pass.id, i, calls, shares, 3)); got.set(k, (got.get(k) ?? 0) + 1); }
    expect((got.get('cover3+0') ?? 0) / 1000).toBeCloseTo(at('cover3+0'), 1);
  });
});

describe('the pooled estimate', () => {
  it('is nearer the truth than the snaps themselves, also for a matchup nobody has tried', () => {
    const truth = (s: Pick<Snap, 'play' | 'call'>): number => (isTwoBackPass(s.play) ? 0.3 : 0) + (s.call.coverage === 'man' && s.play.kind === 'pass' ? 0.2 : 0) - (s.call.blitzers === 2 ? 0.1 : 0);
    const snaps = firstLook(input(5), CFG), worth = pretend(5, truth)(snaps), cells = cellsOf(snaps.map((s, i) => ({ play: s.play, call: s.call, epa: worth[i]! }))), pool = fitPool(cells, CFG);
    const miss = (f: (c: (typeof cells)[number]) => number): number => cells.reduce((a, c) => a + (f(c) - truth(c)) ** 2, 0) / cells.length;
    expect(miss((c) => worthIn(pool, c.play, c.call))).toBeLessThan(0.1 * miss((c) => c.sum / c.tries));
    expect(miss((c) => worthIn(pool, c.play, c.call))).toBeLessThan(miss(() => pool.mean));
    const never = allCalls(2).filter((c) => !cells.some((x) => x.play.id === `${pass.id}.two` && callKey(x.call) === callKey(c)));
    expect(never.length).toBeGreaterThan(0);
    const avg = (id: string): number => never.reduce((a, c) => a + worthIn(pool, plays.find((p) => p.id === id)!, c), 0) / never.length;
    expect(avg(`${pass.id}.two`)).toBeGreaterThan(avg(pass.id));
  });
  it('believes nothing without snaps', () => { expect(worthIn(fitPool([], CFG), pass, allCalls(0)[0]!)).toBe(0); });
});

describe('the pattern finder', () => {
  it('finds a planted advantage it was not told about, and it holds on fresh snaps', () => {
    let found = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = runMatrix(input(seed), pretend(seed, (s) => (isTwoBackPass(s.play) ? 0.4 : 0)), CFG);
      if (r.findings.some((f) => f.real && f.plays.length > 0 && f.plays.every((id) => id.endsWith('.two')))) found++;
    }
    expect(found).toBeGreaterThanOrEqual(8);
  });
  it('in a league where every play is as good as the next, hardly ever calls luck real', () => {
    let real = 0, seasons = 0;
    for (let seed = 1; seed <= 60; seed++) { seasons++; real += runMatrix(input(seed), pretend(seed, () => 0), CFG).findings.filter((f) => f.real).length; }
    expect(real / seasons).toBeLessThan(0.1);
  });
  it('finds a smaller pattern inside a bigger one, for what it adds', () => {
    let found = 0;
    for (let seed = 1; seed <= 10; seed++) {
      // One summer has the snaps to see one pattern through; the second finds what the first doesn't explain.
      const worth = (s: Snap): number => (s.play.kind === 'pass' ? 0.4 : 0) + (isTwoBackPass(s.play) ? 0.5 : 0), was = runMatrix(input(seed), pretend(seed, worth), CFG);
      const r = runMatrix({ ...input(seed), year: 2, before: was }, pretend(100 + seed, worth), CFG), real = r.findings.filter((f) => f.real);
      if (real.length >= 2) found++;
    }
    expect(found).toBeGreaterThanOrEqual(8);
  });
  it('names a pattern by facts about the play, never its name', () => {
    expect(playFacts({ ...pass, id: 'x', name: 'Anything' })).toEqual(playFacts(pass));
    const looks = firstLook(input(2), CFG).map((s) => ({ play: s.play, call: s.call, epa: isTwoBackPass(s.play) ? 1 : 0 })), search = searchOf(cellsOf(looks), CFG.find);
    expect(search.sets.length).toBeGreaterThan(50);
    expect(patternId(nextFlag(search, [], CFG.find)!.pattern)).toBe('backs:2');
  });
  it('looks for an answer only to what is real, and reports what it takes off it', () => {
    const r = runMatrix(input(3), pretend(3, (s) => (isTwoBackPass(s.play) ? (s.call.coverage === 'quarters' ? -0.3 : 0.6) : 0)), CFG), f = r.findings.find((x) => x.real && x.pattern.play.includes('backs:2'))!;
    expect(f.answer?.call.startsWith('quarters')).toBe(true);
    expect(f.answer!.gap.gap).toBeGreaterThan(0.3);
    for (const x of r.findings) if (!x.real) expect(x.answer).toBeUndefined();
  });
  it('a set of snaps against itself is no gap', () => { expect(gapOf([1, 2, 3], [1, 2, 3])).toEqual({ gap: 0, error: 0, tries: 3 }); });
});

describe('the budget', () => {
  const seen = { cells: cellsOf(book.map((play) => ({ play, call: allCalls(0)[0]!, epa: 0 }))), findings: [] };
  it('a new play gets a full look, one seen before a shorter one, all cut alike when there are too many', () => {
    const each = (cfg: typeof CFG): number[] => { const n = new Map<string, number>(); for (const s of firstLook({ ...input(1), before: seen }, cfg)) n.set(s.play.id, (n.get(s.play.id) ?? 0) + 1); return plays.map((p) => n.get(p.id) ?? 0); };
    expect(each(CFG)).toEqual(plays.map((p) => (book.includes(p) ? CFG.again : CFG.looks)));
    const full = book.length * CFG.again + (plays.length - book.length) * CFG.looks;
    expect(each({ ...CFG, maxSnaps: full, lookShare: 0.5 }).slice(0, 1)).toEqual([Math.floor(CFG.again / 2)]);
  });
  it('most of it goes to the plays defenses face most, and none goes without', () => {
    const ran = (id: string): number => (id === pass.id ? 700 : 300 / (plays.length - 1)), n = new Map<string, number>();
    const look = firstLook({ ...input(1), ran }, CFG);
    for (const s of look) n.set(s.play.id, (n.get(s.play.id) ?? 0) + 1);
    expect(n.get(pass.id)! / look.length).toBeGreaterThan(0.45);
    expect(plays.every((p) => (n.get(p.id) ?? 0) >= Math.floor(CFG.looks * (1 - CFG.byUse)))).toBe(true);
  });
  it('is never overrun', () => { for (const maxSnaps of [100, 700, 1500, CFG.maxSnaps]) expect(runMatrix({ ...input(1), ran: (id) => id.length ** 3 }, pretend(1, (s) => (isTwoBackPass(s.play) ? 0.5 : 0)), { ...CFG, maxSnaps }).snaps).toBeLessThanOrEqual(maxSnaps); });
});

describe('from one summer to the next', () => {
  const truth = (s: Snap): number => (isTwoBackPass(s.play) ? 0.25 : 0), summer = (year: number, seed: number, before?: MatrixInput['before']): MatrixResult => runMatrix({ ...input(seed), year, ...(before ? { before } : {}) }, pretend(seed * 100 + year, truth), CFG);
  it('a pattern found real stands for a few years, then has to be found again; one that was luck does not stand', () => {
    const was = runMatrix(input(4), pretend(4, (s) => (isTwoBackPass(s.play) ? 0.6 : 0)), CFG), real = was.findings.filter((f) => f.real);
    expect(real.length).toBeGreaterThan(0);
    const next = (year: number): number => runMatrix({ ...input(4), year, before: { cells: [], findings: was.findings } }, pretend(year, () => 0), CFG).findings.filter((f) => f.year === 1).length;
    expect(next(2)).toBe(real.length);
    expect(next(1 + CFG.stands)).toBe(0);
  });
  it('an answer there were no snaps for is looked for the next summer', () => {
    const worth = (s: Snap): number => (isTwoBackPass(s.play) ? (s.call.coverage === 'quarters' ? -0.3 : 0.6) : 0), tight = { ...CFG, lookShare: 1, maxSnaps: plays.length * CFG.looks + 2 * CFG.find.confirmMost };
    const was = runMatrix(input(3), pretend(3, worth), tight), f = was.findings.find((x) => x.real)!;
    expect(f.answer).toBeUndefined();
    const next = runMatrix({ ...input(3), year: 2, before: was }, pretend(33, worth), tight).findings.find((x) => patternId(x.pattern) === patternId(f.pattern))!;
    expect(next.year).toBe(1);
    expect(next.answer?.call.startsWith('quarters')).toBe(true);
  });
  it('what was seen before still counts, for a little less, and a play nobody runs any more is forgotten', () => {
    const a = summer(1, 7), b = runMatrix({ ...input(7), plays: book, year: 2, before: a }, pretend(8, truth), CFG), tries = (r: MatrixResult, id: string): number => r.cells.filter((c) => c.play.id === id).reduce((n, c) => n + c.tries, 0);
    expect(tries(b, pass.id)).toBeGreaterThanOrEqual(tries(a, pass.id) * CFG.keep + CFG.again - 1e-6);
    expect(b.cells.some((c) => c.play.id.endsWith('.two'))).toBe(false);
  });
  it('a small advantage one summer may miss is found by the third', () => {
    let found = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let r = summer(1, seed);
      for (const y of [2, 3]) r = summer(y, seed, r);
      if (r.findings.some((f) => f.real && f.plays.every((id) => id.endsWith('.two')))) found++;
    }
    expect(found).toBeGreaterThanOrEqual(6);
  });
});

describe('what a staff goes by', () => {
  const r = runMatrix(input(6), pretend(6, (s) => (isTwoBackPass(s.play) ? 0.6 : 0)), CFG), calls = [...new Set(r.cells.map((c) => callKey(c.call)))], two = `${pass.id}.two`;
  const even = calls.map(() => 1 / calls.length), { plays: table, sorts, gains } = worthTable(r.pool, plays, calls, () => 1, even, CFG.inGames), config = fullLearning({ system: 'new', matrix: { enabled: true } });
  const now = (over: Partial<LearningConfig> = {}): LearningNow => ({ config: { ...config, ...over }, plays: {}, matrix: { v: 1, table: { rules: '{}', year: 1, calls, plays: table, sorts, findings: r.findings, made: { snaps: 0, weighed: 0, lineups: '', mastery: 0, familiarity: 0 } } } });
  const fresh = { book: [], beliefs: {} };
  it('is over the call\'s own average: across the plays, as they are run, it adds nothing', () => {
    calls.forEach((_, k) => expect(plays.reduce((a, p) => a + table[p.id]![k]!, 0)).toBeCloseTo(0, 1));
    expect(matrixValue(now(), fresh, calls[0]!, pass.id, 0.3)! - matrixValue(now(), fresh, calls[0]!, pass.id, 0)!).toBeCloseTo(0.3, 9);
  });
  it('is only the plays it knows, until everything is on', () => {
    // The standard book is everybody's.
    expect(matrixValue(now(), fresh, calls[0]!, pass.id, 0)).not.toBeNull();
    const own = { ...pass, id: 'a.1.0' }, t = now(), m = { ...t, matrix: { v: 1 as const, table: { ...t.matrix!.table!, plays: { ...table, [own.id]: table[two]! } } } };
    expect(matrixValue(m, fresh, calls[0]!, own.id, 0)).toBeNull();
    expect(matrixValue(m, { ...fresh, beliefs: { [own.id]: [3, 0] } }, calls[0]!, own.id, 0)).toBe(table[two]![0]);
    expect(matrixValue({ ...m, config: { ...config, everything: true } }, fresh, calls[0]!, own.id, 0)).toBe(table[two]![0]);
    expect(matrixValue(m, fresh, calls[0]!, 'nobody has it', 0)).toBeNull();
    expect(matrixValue({ ...m, matrix: { v: 1 } }, fresh, calls[0]!, pass.id, 0)).toBeNull();
  });
  it('a play\'s own worth counts for less than practice says, a call\'s edge against it for more', () => {
    const plain = worthTable(r.pool, plays, calls, () => 1, even, { play: 1, matchup: 1, call: 1 }), id = two, mean = (t: Record<string, number[]>): number => t[id]!.reduce((a, b) => a + b, 0) / calls.length;
    expect(mean(table)).toBeCloseTo(CFG.inGames.play * mean(plain.plays), 2);
    expect(gains[id]).toBeCloseTo(mean(table), 2);
    calls.forEach((_, k) => expect(table[id]![k]! - mean(table)).toBeCloseTo(CFG.inGames.matchup * (plain.plays[id]![k]! - mean(plain.plays)), 2));
  });
  it('a play drawn up since is read by its sort; one of no known sort is not', () => {
    const t = now(), idea = 'a.2.0', as = (p: PlayProgram): LearningNow => ({ ...t, plays: { [idea]: factsOf(p) } }), knows = { ...fresh, beliefs: { [idea]: [1, 0] as [number, number] } }, avg = (n: LearningNow): number => calls.reduce((a, c) => a + matrixValue(n, knows, c, idea, 0)!, 0);
    expect(avg(as(twoBack(pass)))).toBeGreaterThan(avg(as(pass)));
    expect(matrixValue(as(pass), fresh, calls[0]!, idea, 0)).toBeNull();
    expect(matrixValue(as({ ...pass, formation: { ...pass.formation, receivers: ['TE', 'TE', 'TE', 'TE', 'TE'] } }), knows, calls[0]!, idea, 0)).toBeNull();
  });
  it('a call is worth what it allows the league\'s plays; a defense starts from that, and holds to the tries against thin film', () => {
    const levels = calls.map((_, k) => k / 10), t = now(), m: LearningNow = { ...t, matrix: { v: 1, table: { ...t.matrix!.table!, levels } } }, staff = { ...fresh, defense: {}, learning: { ...m, config: { ...config, borrow: { enabled: false } } } } as unknown as TeamStaff;
    expect(callStart(staff, calls[2]!, 0.1)).toBeCloseTo(0.3, 9);
    expect(callStart(staff, 'nobody calls it', 0.1)).toBe(0.1);
    expect(callStart(fresh, calls[2]!, 0.1)).toBe(0.1);
    const tried = matrixValue(m, staff, calls[0]!, pass.id, 0.1)!;
    expect(matchupWorth(staff, [20, 20], calls[0]!, pass.id, 0.1, 20, counterMemo())).toBeCloseTo((20 + CFG.filmWorth * tried) / (20 + CFG.filmWorth), 9);
    // Nothing tried, and a league on classic: as it always was.
    expect(matchupWorth(staff, [20, 20], calls[0]!, 'untried', 0.1, 20, counterMemo())).toBeCloseTo(0.55, 9);
    expect(matchupWorth({ ...staff, learning: undefined } as unknown as TeamStaff, [20, 20], calls[0]!, pass.id, 0.1, 20, counterMemo())).toBeCloseTo(0.55, 9);
  });
  it('a staff averages a call over the plays it has met: one it never saw tells it nothing, even about the call', () => {
    const row = calls.map(() => 0), t = now(), new1 = 'a.1.0', c0 = calls[0]!;
    // The new play beats the first call; the standard one does not.
    const m: LearningNow = { ...t, matrix: { v: 1, table: { ...t.matrix!.table!, levels: row, used: calls.map((_, k) => (k === 1 ? 1 : 0)), ran: { [pass.id]: 0.5, [new1]: 0.5 }, plays: { [pass.id]: [-0.3, ...row.slice(1)], [new1]: [0.3, ...row.slice(1)] } } } }, has = { book: [], beliefs: { [new1]: [5, 0] as [number, number] } };
    expect(callStart({ ...fresh, beliefs: {}, learning: m }, c0, 0.1)).toBeCloseTo(-0.2, 9);
    expect(callStart({ ...has, learning: m }, c0, 0.1)).toBeCloseTo(0.1, 9);
    expect(callStart({ ...fresh, beliefs: {}, learning: { ...m, config: { ...config, everything: true } } }, c0, 0.1)).toBeCloseTo(0.1, 9);
    // And the play itself is weighed once: from the call's own average for this staff.
    expect(matrixValue(m, { book: [], beliefs: {} }, c0, pass.id, -0.2)).toBeCloseTo(-0.2, 9);
    expect(matrixValue(m, has, c0, pass.id, 0.1)).toBeCloseTo(-0.2, 9);
  });
  it('what a staff has met is not counted twice: easier plays all round are already in its own average', () => {
    const t = now(), even0 = calls.map(() => 1 / calls.length), m: LearningNow = { ...t, matrix: { v: 1, table: { ...t.matrix!.table!, levels: calls.map(() => 0), used: even0, ran: { [pass.id]: 0.5, 'a.1.0': 0.5 }, plays: { [pass.id]: calls.map(() => -0.2), 'a.1.0': calls.map(() => 0.2) } } } };
    expect(callStart({ ...fresh, beliefs: {}, learning: m }, calls[0]!, -0.2)).toBeCloseTo(-0.2, 9);
    expect(matrixValue(m, { book: [], beliefs: {} }, calls[0]!, pass.id, -0.2)).toBeCloseTo(-0.2, 9);
  });
  it('a play put in its book counts from then on, its film the same as before', () => {
    const t = now(), idea = { ...pass, id: 'a.1.0' }, m: LearningNow = { ...t, matrix: { v: 1, table: { ...t.matrix!.table!, levels: calls.map(() => 0), used: calls.map(() => 0), ran: { [pass.id]: 0.5, [idea.id]: 0.5 }, plays: { [pass.id]: calls.map(() => -0.2), [idea.id]: calls.map(() => 0.2) } } } }, beliefs = {};
    expect(callStart({ book: [], beliefs, learning: m }, calls[0]!, 0)).toBeCloseTo(-0.2, 9);
    expect(callStart({ book: [{ program: idea, mastery: 1, since: 1, origin: 'user' }], beliefs, learning: m }, calls[0]!, 0)).toBeCloseTo(0, 9);
  });
  it('a table saved before these parts were in it still reads', () => {
    const t = now(), { sorts: _s, ...old } = t.matrix!.table!, m: LearningNow = { ...t, plays: { 'a.9.0': factsOf(pass) }, matrix: { v: 1, table: old } }, knows = { book: [], beliefs: { 'a.9.0': [1, 0] as [number, number] } };
    expect(matrixValue(m, knows, calls[0]!, 'a.9.0', 0)).toBeNull();
    expect(matrixValue(m, knows, calls[0]!, pass.id, 0)).toBe(table[pass.id]![0]);
    expect(callStart({ ...knows, learning: m }, calls[0]!, 0.1)).toBe(0.1);
  });
  it('beside borrowed film, the tries say what a call does, and the film what the play makes', () => {
    const t = now(), c = calls.length, used = calls.map(() => 1 / c), levels = calls.map((_, k) => (k === 0 ? -0.2 : 0)), m: LearningNow = { ...t, config: { ...config, everything: true, borrow: { enabled: true } }, matrix: { v: 1, table: { ...t.matrix!.table!, levels, used, plays: { [pass.id]: calls.map((_, k) => 0.5 + (k === 0 ? -0.3 : 0.3 / (c - 1))) } } } };
    // Every play makes 0.1 on this film, none of it against the first call.
    const staff = { ...fresh, defense: { [`${calls[1]!}|${pass.id}`]: [200, 20], [`${calls[1]!}|other`]: [200, 20] }, learning: m } as unknown as TeamStaff, at = (k: number): number => matchupStart(staff, calls[k]!, pass.id, 0.1, counterMemo());
    expect(matrixEdge(m, staff, calls[0]!, pass.id)).toBeCloseTo(-0.3, 9);
    expect(at(0)).toBeCloseTo(0.1 - 0.2 - 0.3, 2);
    expect(at(2)).toBeCloseTo(0.1 + 0.3 / (c - 1), 2);
  });
  it('an offense starts a play from what it gained in the tries; without them from its book\'s average', () => {
    const t = now(), m: LearningNow = { ...t, matrix: { v: 1, table: { ...t.matrix!.table!, gains: { [pass.id]: 0.2 } } } };
    expect(playStart({ learning: m }, pass.id, 0.1)).toBeCloseTo(0.3, 9);
    expect(playStart({ learning: m }, 'untried', 0.1)).toBe(0.1);
    expect(playStart({ learning: t }, pass.id, 0.1)).toBe(0.1);
    expect(playStart({}, pass.id, 0.1)).toBe(0.1);
    expect(playStart({ learning: { ...m, config: { ...config, matrix: { enabled: false } } } }, pass.id, 0.1)).toBe(0.1);
  });
  it('only findings that held up, about a play it knows, while the part is on', () => {
    const t = now(), real = r.findings.find((f) => f.real)!, about = (plays: string[]): LearningNow => ({ ...t, matrix: { v: 1, table: { ...t.matrix!.table!, findings: [{ ...real, plays }, { ...real, real: false }] } } });
    expect(findingsFor(about(['a.1.0']), fresh)).toEqual([]);
    expect(findingsFor(about(['a.1.0']), { ...fresh, beliefs: { 'a.1.0': [3, 0] } })).toHaveLength(1);
    const off = about(['a.1.0', pass.id]);
    expect(findingsFor(off, fresh)).toHaveLength(1);
    expect(findingsFor({ ...off, config: { ...config, matrix: { enabled: false } } }, fresh)).toEqual([]);
  });
  it('is kept small and comes back whole', () => {
    const back = unpackCells(JSON.parse(JSON.stringify(packCells(r.cells, 'k'))), new Map(plays.map((p) => [p.id, p])));
    expect(back.map((c) => [c.play.id, callKey(c.call), c.tries])).toEqual(r.cells.map((c) => [c.play.id, callKey(c.call), c.tries]));
    back.forEach((c, i) => expect(c.sum).toBeCloseTo(r.cells[i]!.sum, 1));
    expect(unpackCells(packCells(r.cells, 'k'), new Map([[pass.id, pass]])).every((c) => c.play.id === pass.id)).toBe(true);
  });
});

describe('a league\'s summer', () => {
  const franchise = generateFranchise(7), adapt = newAdaptState(franchise), small = { ...CFG, maxSnaps: 60 }, downs = { sport: { series: { downsPerSeries: 3 } } };
  const game = (rules: object) => ({ ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, rules) });
  // Snaps that never reach the engine, and how many a play had behind it.
  const summer = (state: LearningState, year: number, rules: object = {}): LearningState => matrixSummer(state, { world: { franchise, rules } as unknown as LeagueWorld, tape: emptyTape(), year, game: game(rules), config: fullLearning({ system: 'new', matrix: { enabled: true } }), play: pretend(year, () => 0) }, small);
  const tries = (s: LearningState): number => { const f = s.matrixFilm!.rows; let n = 0; for (let i = 2; i < f.length; i += 5) n += f[i]!; return n; };
  it('leaves what it was handed alone, and is the same from a save', () => {
    const before = JSON.stringify(adapt), one = summer(adapt, 1);
    expect(JSON.stringify(adapt)).toBe(before);
    expect(one.matrix!.table!.made.snaps).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(one.matrixFilm))).toEqual(one.matrixFilm);
    expect(summer(JSON.parse(JSON.stringify(one)) as LearningState, 2).matrix).toEqual(summer(one, 2).matrix);
  });
  it('comes out the same with its look at every play shared out over threads, each snap played once', () => {
    const x = { world: { franchise, rules: {} } as unknown as LeagueWorld, tape: emptyTape(), year: 1, game: game({}), config: fullLearning({ system: 'new', matrix: { enabled: true } }) }, teams = franchise.league.teams.map((t) => t.id);
    const parts = [teams.slice(0, 5), teams.slice(5)].map((t) => matrixAhead(adapt, x, t, small)), ahead = new Map(parts.flat());
    expect(parts.every((p) => p.length > 0)).toBe(true);
    expect(ahead.size).toBe(parts[0]!.length + parts[1]!.length);
    const straight = matrixSummer(adapt, x, small);
    expect(straight.matrix!.table!.made.snaps).toBe(ahead.size);
    expect(matrixSummer(adapt, { ...x, ahead }, small)).toEqual(straight);
    // And they are what it goes by: none is played again.
    expect(matrixSummer(adapt, { ...x, ahead: new Map([...ahead].map(([k]) => [k, 1])) }, small).matrixFilm!.rows.filter((_, i) => i % 5 === 3).every((v, i, all) => v === 100 * straight.matrixFilm!.rows[i * 5 + 2]! && all.length > 0)).toBe(true);
  });
  it('tries each play as well as the league runs it and as well as its defenses know it, and says so', () => {
    const teams = Object.keys(adapt.staffs), own = { ...pass, id: 'a.1.0' }, half = teams.slice(0, teams.length / 2);
    const st: LearningState = { ...adapt, staffs: Object.fromEntries(Object.entries(adapt.staffs).map(([t, s]) => [t, half.includes(t) ? { ...s, book: [...s.book.map((e) => ({ ...e, mastery: 1 })), { program: own, mastery: 0.3, since: 1, origin: 'invented' as const }] } : { ...s, book: s.book.map((e) => ({ ...e, mastery: 0.5 })) }])) };
    const x = { world: { franchise, rules: {} } as unknown as LeagueWorld, tape: emptyTape(), game: game({}) }, at = polishOf(st, x, [pass, own], CFG);
    expect(at[pass.id]!.mastery).toBeCloseTo(0.75, 2);
    expect(at[own.id]!.mastery).toBeCloseTo(0.3, 2);
    // Everybody knows the standard book; nobody has film of the new play, until the season's.
    expect(at[own.id]!.familiarity).toBe(0);
    expect(at[pass.id]!.familiarity).toBeGreaterThan(0.3);
    const seen = polishOf(st, { ...x, tape: { ...emptyTape(), plays: { [own.id]: [4000, 0, 0, 0, 0, 0] } } }, [own], CFG);
    expect(seen[own.id]!.familiarity).toBeGreaterThan(0.3);
    expect(summer(st, 1).matrix!.table!.polish).toMatchObject(at);
  });
  it('a league with no plays keeps what it had', () => { const none = { ...adapt, staffs: {} }; expect(summer(none, 1)).toBe(none); });
  it('a changed rulebook drops what was tried, for the coming season and the next summer', () => {
    const one = summer(adapt, 1), now = (rules: object) => learningNow({ adapt, adaptNew: one, rules, franchise: { extra: { sandbox: { learning: { system: 'new', matrix: { enabled: true } } } } } })!.matrix;
    expect(now({})!.table).toBeDefined();
    expect(now(downs)!.table).toBeUndefined();
    expect(tries(summer(one, 2, downs))).toBe(tries(summer(adapt, 2, downs)));
    expect(tries(summer(one, 2))).toBeGreaterThan(tries(summer(adapt, 2)));
  });
  it('spots are worth what this game\'s film says: nothing is read from another game\'s', () => {
    const g = game({}), key = epRulesKey(g.engine), ep = { spot: [100, 300] as [number, number] }, tape = { ...emptyTape(), epBy: { [key]: { spot: [50, 50] as [number, number] } } };
    expect(summerEp({ ep, epKey: key }, tape, g)).toEqual(refitEp(ep, { spot: [50, 50] }, DEFAULT_ADAPT_CONFIG.keep));
    expect(summerEp({ ep, epKey: 'another game' }, tape, g)).toEqual(refitEp({}, { spot: [50, 50] }, DEFAULT_ADAPT_CONFIG.keep));
  });
});

describe('snaps on the field', () => {
  const state = generateFranchise(7), prep = matrixPrep(state, {}, DEFAULT_LEAGUE_SIM_CONFIG.game, CFG), call = allCalls(0).find((c) => callKey(c) === 'cover3+0')!;
  it('are the same every time, and every play gets the same downs, men and luck', () => {
    expect(matrixSnap(prep, pass, call, 1, 'look', 4, {}, CFG)).toBe(matrixSnap(prep, pass, call, 1, 'look', 4, {}, CFG));
    const a = matrixRep(prep, pass, call, 1, 'look', 4, CFG)!, b = matrixRep(prep, book.find((p) => p.kind === 'run')!, call, 1, 'look', 4, CFG)!;
    expect([b.setup.seed, b.setup.down, b.setup.distance, b.setup.yardsToGoal]).toEqual([a.setup.seed, a.setup.down, a.setup.distance, a.setup.yardsToGoal]);
    expect(matrixRep(prep, pass, call, 1, 'confirm 0', 4, CFG)!.setup.seed).not.toBe(a.setup.seed);
    expect(prep.lineupId.split(',')).toHaveLength(CFG.lineups);
  });
  it('what if: every man out on a route may get the ball, on the same luck; the snap up to his decision is untouched', () => {
    let seen = 0;
    for (let i = 0; i < 12 && seen < 3; i++) {
      const rep = matrixRep(prep, pass, call, 2, 'what if', i, CFG)!, d = decisionOf(rep);
      if (!d) continue;
      seen++;
      const men = targetsOf(d), all = whatIf(rep, d, 9, 2, {});
      expect(men).toContain(d.targetId);
      expect(all.map((x) => x.targetId)).toEqual(men);
      expect(all.filter((x) => x.chosen)).toHaveLength(1);
      expect(all.every((x) => x.tries === 2)).toBe(true);
      expect(throwTo(rep, d, men[0]!, 9, 0, {})).toBe(throwTo(rep, d, men[0]!, 9, 0, {}));
      expect(throwTo(rep, d, 'nobody', 9, 0, {})).toBeNull();
    }
    expect(seen).toBe(3);
  });
  it('the same throw again is worth what it was, on average', { timeout: 60_000 }, () => {
    const gaps: number[] = [];
    for (let i = 0; i < 200; i++) {
      const rep = matrixRep(prep, plays.filter((p) => p.kind === 'pass')[i % 8]!, call, 4, 'again', i, CFG)!, d = decisionOf(rep);
      if (!d) continue;
      const real = worthOf(rep, runPlay({ config: rep.config, setup: rep.setup, inputs: rep.inputs, log: false }).state, [], {});
      const again = [0, 1, 2, 3].map((k) => throwTo(rep, d, d.targetId, i, k, {})!);
      gaps.push(again.reduce((a, b) => a + b, 0) / 4 - real);
    }
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length, error = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / (gaps.length - 1) / gaps.length);
    expect(gaps.length).toBeGreaterThan(100);
    expect(Math.abs(mean)).toBeLessThan(3 * error);
  });
});
