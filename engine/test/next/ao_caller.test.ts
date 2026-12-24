import { describe, expect, it } from 'vitest';
import { AO_MODES, aoChecks, aoLook, aoBite, aoBook, aoCall, aoMode, aoWeights, callOffense, COVERAGE_TYPES, createPlay, DEFAULT_GAME_CONFIG, defenseLayer, habitEdges, matchupEdges, openingScript, readDefense, type AoMan, type AoPlay, resolveConfig, type AoSnap, type AoView, type PlayState, type CoverageType, type ReceiverSlot, aoKickNow } from '../../src';
import { DEFAULT_NEXT_AO as C } from '../../src/config/next/ao';

const base = DEFAULT_GAME_CONFIG, D = base.defenseCaller;
const book = (distance = 10): AoPlay[] => aoBook(base.plays.entries, distance, base.offenseCaller, D);
const view = (over: Partial<AoView> = {}): AoView => ({ seed: 7, gameSeed: 3, down: 1, distance: 10, yardsToGoal: 70, lead: 0, clock: null, kicks: true, drivePlays: 3, suddenChange: false, history: [], ...over });
const snap = (id: string, coverage: CoverageType, over: Partial<AoSnap> = {}): AoSnap => {
  const p = book().find((x) => x.id === id)!;
  return { id, key: id, kind: p.kind, ...(p.depth ? { depth: p.depth } : {}), coverage, blitzers: 0, down: 1, distance: 10, yards: 4, epa: 0, ...over };
};
/** Twelve different calls against one coverage (past the opening script, nothing repeated just now). */
const seen = (coverage: CoverageType, blitzers = 0): AoSnap[] =>
  ['insideZone', 'slants', 'outsideZone', 'smash', 'power', 'stick', 'sweep', 'drive', 'toss', 'curlFlat', 'insideZone', 'drive'].map((id) => snap(id, coverage, { blitzers }));
const share = (v: AoView, pick: (p: AoPlay) => boolean): number => {
  const plays = book(v.distance), w = aoWeights(v, plays, C, D).weights;
  return plays.reduce((a, p, i) => a + (pick(p) ? w[i]! : 0), 0);
};
const clock = (half: number, over: Partial<NonNullable<AoView['clock']>> = {}): AoView['clock'] => ({ half, game: half, secondHalf: true, timeouts: 2, ...over });

describe('smarter offense: the caller', () => {
  it('gives the usual caller’s odds as its starting point', () => {
    const plays = book(10), n = 4000, count = new Map<string, number>();
    for (let s = 0; s < n; s++) { const id = callOffense({ down: 1, distance: 10, yardsToGoal: 70 }, base, s * 2654435761); count.set(id, (count.get(id) ?? 0) + 1); }
    expect(plays.reduce((a, p) => a + p.prior, 0)).toBeCloseTo(1, 10);
    for (const p of plays) expect((count.get(p.id) ?? 0) / n).toBeCloseTo(p.prior, 1);
  });
  it('is seeded: the same view, the same call; odds add up to one', () => {
    for (let s = 0; s < 50; s++) {
      const v = view({ seed: s, history: seen('man') }), a = aoCall(v, book(), C, D);
      expect(aoCall(v, book(), C, D)).toEqual(a);
      expect(a.weights.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
      expect(AO_MODES).toContain(a.mode);
    }
  });
  it('reads your habits: man and run blitzes are punished with what beats them', () => {
    const quiet = seen('zone');
    // Man's worst matchups in the table: the drive concept and four verticals.
    const beatsMan = (p: AoPlay): boolean => p.id === 'drive' || p.id === 'fourVerticals';
    expect(share(view({ history: seen('man') }), beatsMan)).toBeGreaterThan(share(view({ history: quiet }), beatsMan) * 1.5);
    expect(share(view({ history: seen('runBlitz') }), (p) => p.kind === 'run')).toBeLessThan(share(view({ history: quiet }), (p) => p.kind === 'run') * 0.8);
  });
  it('knows nothing before a snap is seen, and believes recent snaps and like distances most', () => {
    expect(readDefense(view(), C, D).sure).toBe(0);
    expect(habitEdges(book(), readDefense(view(), C, D), C).every((e) => e === 0 || Object.is(e, -0))).toBe(true);
    const old = readDefense(view({ history: [...seen('man'), ...seen('cover3')] }), C, D);
    expect(old.coverage.cover3).toBeGreaterThan(old.coverage.man);
    const third = seen('man').map((h) => ({ ...h, distance: 1 }));
    expect(readDefense(view({ history: third }), C, D).coverage.man).toBeLessThan(readDefense(view({ history: seen('man') }), C, D).coverage.man);
  });
  it('can always surprise: no play in its usual odds is ever ruled out, whatever it has read', () => {
    const plays = book(), w = aoWeights(view({ history: seen('runBlitz', 2) }), plays, C, D).weights;
    plays.forEach((p, i) => expect(w[i]!).toBeGreaterThanOrEqual(C.surprise * p.prior * 0.999));
  });
  it('goes back to what is working, not straight back to the same call', () => {
    const good = seen('zone').map((h) => (h.id === 'power' ? { ...h, epa: 2 } : h)), bad = seen('zone').map((h) => (h.id === 'power' ? { ...h, epa: -2 } : h));
    const power = (p: AoPlay): boolean => p.id === 'power';
    expect(share(view({ history: good }), power)).toBeGreaterThan(share(view({ history: bad }), power));
    expect(share(view({ history: [...seen('zone'), snap('power', 'zone')] }), power)).toBeLessThan(share(view({ history: seen('zone') }), power));
  });
  it('sets play action up with the run it fakes', () => {
    const pass = Array.from({ length: 9 }, (_, i) => snap(['slants', 'smash', 'drive'][i % 3]!, 'zone')), run = [...pass, snap('outsideZone', 'zone'), snap('insideZone', 'zone'), snap('smash', 'zone')];
    const boot = (p: AoPlay): boolean => p.id === 'paBoot';
    expect(share(view({ history: run }), boot)).toBeGreaterThan(share(view({ history: pass }), boot) * 2);
    // Used: it has to be set up again.
    expect(share(view({ history: [...run, snap('paBoot', 'zone'), snap('smash', 'zone'), snap('drive', 'zone')] }), boot)).toBeLessThan(share(view({ history: run }), boot));
  });
  it('opens with a script of its own each game, the same lines in another order', () => {
    expect(aoMode(view(), C)).toBe('script');
    expect([...openingScript(1, C)].sort()).toEqual([...C.script.lines].sort());
    expect(new Set(Array.from({ length: 20 }, (_, s) => openingScript(s, C).join())).size).toBeGreaterThan(10);
    expect(aoMode(view({ down: 3, distance: 8 }), C)).toBe('normal');
  });
  it('takes its shots at sensible times, and rests between them', () => {
    const h = seen('zone');
    expect(aoMode(view({ history: h, down: 2, distance: 1, yardsToGoal: 45 }), C)).toBe('shot');
    expect(aoMode(view({ history: h, suddenChange: true, yardsToGoal: 45 }), C)).toBe('shot');
    expect(aoMode(view({ history: h, down: 2, distance: 1, yardsToGoal: 90 }), C)).toBe('normal');
    // A big gain counts on its own drive only.
    const big = [...h.slice(0, -1), snap('drive', 'zone', { yards: 30 })];
    expect(aoMode(view({ history: big, yardsToGoal: 45 }), C)).toBe('shot');
    expect(aoMode(view({ history: big, yardsToGoal: 45, drivePlays: 0 }), C)).toBe('normal');
    expect(aoMode(view({ history: [...h, snap('fourVerticals', 'zone')], down: 2, distance: 1, yardsToGoal: 45 }), C)).toBe('normal');
    const deep = (p: AoPlay): boolean => p.depth === 'deep';
    expect(share(view({ history: h, down: 2, distance: 2, yardsToGoal: 45 }), deep)).toBeGreaterThan(share(view({ history: h, down: 2, distance: 2, yardsToGoal: 90 }), deep) * 2);
  });
  it('runs a two-minute drill: passes, deeper the more it needs, everyone deep on the last play', () => {
    const h = seen('zone'), v = (half: number, over: Partial<AoView> = {}): AoView => view({ history: h, lead: -7, clock: clock(half), ...over });
    expect(aoMode(v(100), C)).toBe('twoMinute');
    expect(share(v(100, { clock: clock(100, { timeouts: 0 }) }), (p) => p.kind === 'run')).toBeLessThan(0.15);
    expect(share(v(30, { clock: clock(30, { timeouts: 0 }) }), (p) => p.depth === 'deep')).toBeGreaterThan(share(v(115, { yardsToGoal: 30 }), (p) => p.depth === 'deep') * 2);
    expect(aoMode(v(5), C)).toBe('lastPlay');
    expect(share(v(5), (p) => p.depth === 'deep')).toBeCloseTo(1, 10);
    // No kick follows a snap (it kicks on the last down only): in range with one play left it still goes deep.
    expect(aoMode(v(5, { lead: -3, yardsToGoal: 25 }), C)).toBe('lastPlay');
    // Down three with a kicker, a few yards will do; without one it needs them all.
    const three = (kicks: boolean): number => share(v(50, { lead: -3, yardsToGoal: 45, kicks, clock: clock(50, { timeouts: 1 }) }), (p) => p.depth === 'deep');
    expect(three(false)).toBeGreaterThan(three(true) * 1.5);
    // Seconds left at the goal line: throw, whatever timeouts it has.
    for (const yardsToGoal of [3, 10]) expect(share(v(2, { yardsToGoal, down: 2, distance: Math.min(yardsToGoal, 1) }), (p) => p.kind === 'run')).toBeLessThan(0.25);
    // Before halftime only with a score in reach.
    const first = clock(60, { secondHalf: false, game: 660 });
    expect(aoMode(view({ history: h, lead: 10, clock: first, yardsToGoal: 60 }), C)).toBe('twoMinute');
    expect(aoMode(view({ history: h, lead: 10, clock: first, yardsToGoal: 95 }), C)).toBe('normal');
  });
  it('protects a late lead on the ground, and still throws on third and long', () => {
    const h = seen('zone'), v = view({ history: h, lead: 4, clock: clock(100) });
    expect(aoMode(v, C)).toBe('milk');
    expect(share(v, (p) => p.kind === 'run')).toBeGreaterThan(share(view({ history: h, lead: 4 }), (p) => p.kind === 'run'));
    const pass = (p: AoPlay): boolean => p.kind === 'pass';
    for (const down of [3, 4]) expect(share({ ...v, down, distance: 12 }, pass)).toBeCloseTo(share(view({ history: h, down, distance: 12 }), pass), 10);
  });
  it('throws at the weak man, and keeps going back to whoever is winning today', () => {
    const h = seen('zone'), man = (slot: ReceiverSlot, weak = 0, star = 0): AoMan => ({ slot, id: slot, weak, star }), all = (h: number, z = 0): AoMan[] => [man('X'), man('Z', 0, z), man('Y'), man('H', h), man('RB')];
    // A weak man in the slot: stick. A star at Z: the drive concept.
    const stick = (p: AoPlay): boolean => p.id === 'stick', drive = (p: AoPlay): boolean => p.id === 'drive';
    expect(share(view({ history: h, men: all(1) }), stick)).toBeGreaterThan(share(view({ history: h, men: all(0) }), stick) * 1.5);
    expect(share(view({ history: h, men: all(0, 1) }), drive)).toBeGreaterThan(share(view({ history: h, men: all(0) }), drive) * 1.5);
    expect(share(view({ history: h, men: all(-1) }), stick)).toBeLessThan(share(view({ history: h, men: all(0) }), stick));
    const thrown = (epa: number): AoSnap[] => h.map((x) => (x.kind === 'pass' ? { ...x, target: 'Z', epa: 0 } : x)).map((x, i) => (x.target && i % 2 ? { ...x, epa } : x));
    expect(share(view({ history: thrown(2), men: all(0) }), (p) => p.id === 'drive')).toBeGreaterThan(share(view({ history: thrown(-2), men: all(0) }), (p) => p.id === 'drive'));
  });
  it('a pass nobody measured shares its throws down its reads', () => {
    const p: AoPlay = { id: 'x', key: '', kind: 'pass', depth: 'short', reads: ['H', 'X'], prior: 1 }, men: AoMan[] = [{ slot: 'H', id: 'h', weak: 0, star: 0 }, { slot: 'X', id: 'x', weak: 0, star: 0 }];
    const history = [{ ...snap('stick', 'zone'), target: 'h', epa: 2 }], [pass, run] = matchupEdges([p, { ...p, kind: 'run' }], { men, history }, C);
    expect(pass).toBeCloseTo((C.readShare[0]! * C.matchup.results * 2) / (1 + C.matchup.priorThrows), 10);
    expect(run).toBe(0);
    expect(matchupEdges([p], { men: [{ ...men[0]!, weak: 1 }], history: [] }, C)[0]).toBe(C.man['any']!.weak.H);
  });
  it('takes the points when there is time for a kick and nothing else', () => {
    const v = (half: number, over: Partial<AoView> = {}): AoView => view({ down: 2, lead: -2, clock: clock(half), ...over });
    expect(aoKickNow(v(6), 0.9, C)).toBe(true);
    expect(aoKickNow(v(30), 0.9, C)).toBe(false);
    expect(aoKickNow(v(6), 0.3, C)).toBe(false);
    // On the last down too; no clock, no hurry; at the goal line a play still fits.
    expect(aoKickNow(v(6, { down: 4 }), 0.9, C)).toBe(true);
    expect(aoKickNow(v(8, { yardsToGoal: 1 }), 0.9, C)).toBe(false);
    expect(aoKickNow(v(4, { yardsToGoal: 1 }), 0.9, C)).toBe(true);
    expect(aoKickNow(v(6, { clock: null }), 0.9, C)).toBe(false);
    // Late in the game only when three points help; before halftime always.
    for (const lead of [-4, 1]) expect(aoKickNow(v(6, { lead }), 0.9, C)).toBe(false);
    for (const lead of [-14, 14]) expect(aoKickNow(v(6, { lead, clock: clock(6, { secondHalf: false }) }), 0.9, C)).toBe(true);
  });
  it('a fake is bitten on as hard as the runs before it earned, and the next one starts over', () => {
    const runs = (yards: number, n: number): AoSnap[] => Array.from({ length: n }, () => snap('outsideZone', 'zone', { yards }));
    expect(aoBite([snap('slants', 'zone')], C)).toBe(C.bite.cold);
    expect(aoBite(runs(6, 3), C)).toBeGreaterThan(aoBite(runs(2, 3), C));
    expect(aoBite(runs(2, 3), C)).toBeGreaterThan(aoBite(runs(0, 3), C));
    expect(aoBite(runs(9, 30), C)).toBe(C.bite.most);
    expect(aoBite([...runs(9, 9), snap('paBoot', 'zone')], C)).toBe(C.bite.cold);
  });
  it('checks out of a run into a loaded box, only by where your men stand', () => {
    const line = (coverage: CoverageType, blitzers = 0, yardsToGoal = 60): PlayState => createPlay(resolveConfig(base, defenseLayer({ packageId: 'base43', coverage, blitzers })), { seed: 1, down: 1, distance: 10, yardsToGoal });
    expect(aoLook(line('runBlitz'), C)).toBe('runBlitz');
    // Every other call lines up alike: nothing to see, a blitz included.
    for (const cov of COVERAGE_TYPES) if (cov !== 'runBlitz') for (const b of [0, 2]) expect(aoLook(line(cov, b), C)).toBeNull();
    expect(aoLook(line('runBlitz', 0, 3), C)).toBeNull();
    const often = Array.from({ length: 400 }, (_, s) => aoChecks({ kind: 'run' }, 'runBlitz', 'normal', s * 7919, C)).filter(Boolean).length / 400;
    expect(often).toBeGreaterThan(C.check.chance - 0.1);
    expect(often).toBeLessThan(C.check.chance + 0.1);
    expect(aoChecks({ kind: 'pass' }, 'runBlitz', 'normal', 1, C)).toBe(false);
    for (let s = 0; s < 50; s++) expect(aoChecks({ kind: 'run' }, null, 'normal', s, C) || aoChecks({ kind: 'run' }, 'runBlitz', 'milk', s, C)).toBe(false);
  });
});
