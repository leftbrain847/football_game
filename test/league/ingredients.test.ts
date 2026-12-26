/**
 * Every ingredient of a play evaluated (src/league/adapt/ingredients.ts; J, 2026-12-26: "EVERY attribute about a
 * player/ play/ formation should always be getting evaluated"): the one list and its guard, the credit and the bar,
 * invention's lean (mutate.ts `leanedIdea`), and the switch (off = the league exactly as before).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, NEXT_ALL_ON, deepMerge, type GameConfig } from '../../engine/src';
import { PB_PLAYS } from '../../engine/src/config/next/pb';
import { hashNormal, hashUnit } from '../../src/franchise/trade';
import { DEFAULT_LEAGUE_SIM_CONFIG, worldOf } from '../../src/league';
import { DEFAULT_ADAPTIVE_CONFIG } from '../../src/league/adapt/choose';
import { conceptProgram } from '../../src/league/adapt/concept';
import { programOf } from '../../src/league/adapt/design';
import {
  CONCEPT_FIELDS, DEFAULT_INGREDIENT_CONFIG, FORMATION_FIELDS, INGREDIENT_TABLES, PASS_FIELDS, PROGRAM_FIELDS, ROUTE_FIELDS, RUN_DESIGN_FIELDS, RUN_FIELDS, SPOT_FIELDS, WAYPOINT_FIELDS,
  addLines, foldResiduals, ingredientLines, ingredientWorth, ingredientsOf, unitLines, worthOf, type FieldUse, type PlayUnit, type Residuals,
} from '../../src/league/adapt/ingredients';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, type AdaptConfig, type AdaptState } from '../../src/league/adapt/learn';
import { programLegal } from '../../src/league/adapt/legality/view';
import { DEFAULT_MUTATE_CONFIG, ideaFrom, leanedIdea, type IdeaLean } from '../../src/league/adapt/mutate';
import { baseBook, slotRoutesOf, type FormationGene, type PlayProgram, type RouteGene } from '../../src/league/adapt/program';
import { emptyTape, type Tape, type TapeLine } from '../../src/league/match';
import { franchiseOf } from '../../src/league/saved';
import { newWorld } from '../../src/league/world';
import { seeded } from '../../src/teams';
import { forestersDesign } from './design_fixtures';
import { smallFranchise } from './fixtures';
import { ingredientsOn } from './ingredients_measure';

const ON: GameConfig = deepMerge(DEFAULT_GAME_CONFIG, NEXT_ALL_ON);
const BOOK = baseBook();
const route = (pts: [number, number][], end: RouteGene['end'] = 'continue'): RouteGene => ({ waypoints: pts.map(([dx, dy]) => ({ dx, dy })), end });
const GO = route([[0, 30]]), SLANT = route([[0, 3], [-8, 9]]), HITCH = route([[0, 6]], 'stop');
/** A program with every optional field set: a drawn bunch with motion, two slot men, a lineman out; and a drawn run by a receiver. */
const DRAWN_SET: FormationGene = {
  receivers: ['WR', 'WR', 'WR', 'TE', 'RB'], qbDepthYds: 5, spots: [{ x: 8, y: 0 }, { x: 9.5, y: 1 }, { x: 10.5, y: 0.5 }, { x: 4, y: 0 }, { x: 0, y: 6 }],
  qbSpot: { x: 1, y: 5 }, unbalanced: 1, line: { spots: [{ x: -4, y: 0 }, { x: -2, y: 0 }, { x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }] },
  jerseys: { qb: 12, men: [80, 81, 82, 85, 22], reported: [false, false, false, false, false] }, motions: ['jet', null, null, null, null],
};
/** Two slot men (H: the first a slant, the second a go), Z and the tight end on hitches, the back in. */
const DRAWN_ROUTES = [SLANT, GO, HITCH, HITCH, null];
const DRAWN_PASS: PlayProgram = {
  id: 'user.1', name: 'Everything', kind: 'pass', origin: 'user', formation: DRAWN_SET,
  pass: { routes: slotRoutesOf(DRAWN_SET, DRAWN_ROUTES), qbSlideId: 'bootWeak', fakeRunId: 'power', reads: ['Y', 'Z', 'H', 'X', 'RB'], depth: 'deep', perPlayer: DRAWN_ROUTES, linePlayer: [null, null, null, null, HITCH] },
};
const DRAWN_RUN: PlayProgram = {
  id: 'user.2', name: 'Wide carry', kind: 'run', formation: { receivers: ['WR', 'WR', 'TE', 'WR', 'RB'], qbDepthYds: 1 },
  run: { runId: 'sweep', side: 'weak', design: { backPath: [{ x: 4, y: -2 }, { x: 9, y: 3 }], hole: { x: 8, y: 0 } }, carrierSpot: 3 },
};
/** Real programs of every sort: the standard book, every new play, the two above, a designed play, and 300 invented ideas. */
function corpus(): PlayProgram[] {
  const out: PlayProgram[] = [...BOOK, ...PB_PLAYS.map((e) => conceptProgram(e, `t.${e.id}`, e.id)), DRAWN_PASS, DRAWN_RUN, programOf(forestersDesign())];
  for (let s = 1; s <= 300; s++) { const q = ideaFrom(out.slice(0, BOOK.length + PB_PLAYS.length), seeded(s), DEFAULT_MUTATE_CONFIG, ON); if (q) out.push(q); }
  return out;
}
const CORPUS = corpus();

describe('one list of a play\'s ingredients, built from the types', () => {
  it('classifies every field a real program carries, at every level', () => {
    const check = (o: object | null | undefined, table: Record<string, FieldUse<never>>, what: string): void => { for (const k of Object.keys(o ?? {})) expect(table[k], `${what}.${k} is not classified in ingredients.ts`).toBeDefined(); };
    const routes = (rs: readonly (RouteGene | null | undefined)[]): void => { for (const r of rs) { check(r, ROUTE_FIELDS, 'RouteGene'); for (const w of r?.waypoints ?? []) check(w, WAYPOINT_FIELDS, 'Waypoint'); } };
    for (const p of CORPUS) {
      check(p, PROGRAM_FIELDS, 'PlayProgram');
      check(p.formation, FORMATION_FIELDS, 'FormationGene');
      for (const s of [...(p.formation.spots ?? []), ...(p.formation.line?.spots ?? []), ...(p.formation.qbSpot ? [p.formation.qbSpot] : [])]) check(s, SPOT_FIELDS, 'Spot');
      check(p.pass, PASS_FIELDS, 'PassGene');
      routes([...Object.values(p.pass?.routes ?? {}), ...(p.pass?.perPlayer ?? []), ...(p.pass?.linePlayer ?? [])]);
      check(p.run, RUN_FIELDS, 'RunGene');
      check(p.run?.design, RUN_DESIGN_FIELDS, 'RunDesign');
      check(p.concept, CONCEPT_FIELDS, 'ConceptGene');
    }
    // The corpus really holds every optional field (so the walk above saw them all).
    for (const [name, o] of [['PlayProgram', [DRAWN_PASS, DRAWN_RUN, CORPUS.find((p) => p.concept)!]], ['FormationGene', [DRAWN_PASS.formation]], ['PassGene', [DRAWN_PASS.pass!]], ['RunGene', [DRAWN_RUN.run!]], ['ConceptGene', [{ play: 'jetSweep', slot: 'X' }]]] as const)
      expect(new Set(o.flatMap((x) => Object.keys(x))), name).toEqual(new Set(Object.keys(INGREDIENT_TABLES[name])));
  });

  it('every field is evaluated or has a written reason; the exclusions are exactly these', () => {
    const excluded: string[] = [];
    for (const [type, table] of Object.entries(INGREDIENT_TABLES)) for (const [k, u] of Object.entries(table as Record<string, FieldUse<never>>)) {
      if (u.evaluated) expect(u.how.length, `${type}.${k}`).toBeGreaterThan(10);
      else { expect(u.why.length, `${type}.${k}`).toBeGreaterThan(3); excluded.push(`${type}.${k}`); }
    }
    // Changing this list is a decision: a new exclusion needs its reason in ingredients.ts and its line here.
    expect(excluded.sort()).toEqual(['FormationGene.jerseys', 'PassGene.depth', 'PlayProgram.id', 'PlayProgram.name', 'PlayProgram.origin', 'RouteGene.mirror', 'Waypoint.breakAtMs', 'Waypoint.speed']);
  });

  it('every evaluated gene field has a reader, and each reader finds its ingredient on a real program', () => {
    for (const [type, table, parts] of [
      ['FormationGene', FORMATION_FIELDS, (p: PlayProgram) => p.formation], ['PassGene', PASS_FIELDS, (p: PlayProgram) => p.pass], ['RunGene', RUN_FIELDS, (p: PlayProgram) => p.run], ['ConceptGene', CONCEPT_FIELDS, (p: PlayProgram) => p.concept],
    ] as const) for (const [k, u] of Object.entries(table as Record<string, FieldUse<unknown>>)) {
      if (!u.evaluated) continue;
      expect(u.read, `${type}.${k} is evaluated but nothing reads it`).toBeDefined();
      const found = [DRAWN_PASS, DRAWN_RUN, ...CORPUS, { ...conceptProgram(PB_PLAYS.find((e) => e.id === 'jetSweep')!, 'x', 'x'), concept: { play: 'jetSweep', slot: 'X' as const } }].some((p) => { const part = parts(p); return !!part && u.read!(p, DEFAULT_INGREDIENT_CONFIG, part).length > 0; });
      expect(found, `${type}.${k}'s reader found nothing on any program`).toBe(true);
    }
  });

  it('reads a program as its parts', () => {
    expect(ingredientsOf(DRAWN_PASS).sort()).toEqual([
      'pass/bunch', 'pass/depth.H=medium', 'pass/depth.H.2=deep', 'pass/depth.Y=medium', 'pass/depth.Z=medium', 'pass/fake', 'pass/first=Y', 'pass/line=drawn', 'pass/lineOut', 'pass/motion', 'pass/motion=jet',
      'pass/pers=11', 'pass/qb=bootWeak', 'pass/qbDepth=5', 'pass/qbSpot=drawn', 'pass/route.H=slant', 'pass/route.H.2=go', 'pass/route.RB=none', 'pass/route.X=none', 'pass/route.Y=curl', 'pass/route.Z=curl',
      'pass/set=drawn', 'pass/trips', 'pass/unbalanced',
    ].sort());
    expect(ingredientsOf(DRAWN_RUN).sort()).toEqual(['run/carrier=WR', 'run/hole=wide', 'run/path=drawn', 'run/pers=11', 'run/qbDepth=1', 'run/scheme=sweep', 'run/side=weak']);
    const jet = ingredientsOf(conceptProgram(PB_PLAYS.find((e) => e.id === 'jetSweep')!, 'x', 'x'));
    expect(jet).toEqual(expect.arrayContaining(['run/concept=jetSweep', 'run/design=wide']));
    expect(ingredientsOf(conceptProgram(PB_PLAYS.find((e) => e.id === 'rbScreen')!, 'x', 'x'))).toEqual(expect.arrayContaining(['pass/concept=rbScreen', 'pass/design=screen', 'pass/route.RB=none']));
    // Every program has ingredients, all of its own kind; no doubles.
    for (const p of CORPUS) { const t = ingredientsOf(p); expect(t.length).toBeGreaterThan(2); expect(new Set(t).size).toBe(t.length); expect(t.every((x) => x.startsWith(`${p.kind}/`))).toBe(true); }
    // A changed part is a changed ingredient: motion added, a route swapped, the other side.
    const base = BOOK.find((p) => p.kind === 'pass')!, run = BOOK.find((p) => p.kind === 'run')!;
    expect(ingredientsOf({ ...base, formation: { ...base.formation, motions: ['orbit', null, null, null, null] } })).toContain('pass/motion=orbit');
    expect(ingredientsOf(base)).not.toContain('pass/motion');
    expect(ingredientsOf({ ...base, pass: { ...base.pass!, routes: { ...base.pass!.routes, H: GO } } })).toEqual(expect.arrayContaining(['pass/route.H=go', 'pass/depth.H=deep']));
    expect(ingredientsOf({ ...run, run: { ...run.run!, side: run.run!.side === 'weak' ? 'strong' : 'weak' } })).not.toEqual(ingredientsOf(run));
  });
});

const line = (n: number, epa: number): TapeLine => [n, 0, 0, 0, 0, Math.round(epa * 100)];
/** `n` pass programs (ids `p0`…), each a copy of a standard pass. */
const passes = (n: number): Record<string, PlayProgram> => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, { ...BOOK.find((p) => p.kind === 'pass')!, id: `p${i}` }]));

describe('the credit: a program\'s film against its kind, by situation', () => {
  const progs: Record<string, PlayProgram> = { a: { ...BOOK.find((p) => p.kind === 'pass')!, id: 'a' }, b: { ...BOOK.find((p) => p.kind === 'pass')!, id: 'b' }, r: { ...BOOK.find((p) => p.kind === 'run')!, id: 'r' } };
  const of = (pid: string) => progs[pid];

  it('is what the play earned past what its kind earned in the same situations', () => {
    // Passes earn 0.2 a snap early and -0.4 late across the league. `b` is called only late and does the kind's mean there.
    const res = foldResiduals(undefined, { 'a@early-long': line(100, 30), 'b@early-long': line(100, 10), 'a@late-long': line(50, -20), 'b@late-long': line(150, -60), 'r@early-long': line(80, -8), 'a@try': line(5, 10), 'gone@early-long': line(40, 40) }, of, 0.5);
    // a: early 30 - 100 x 0.2 = +10; late -20 - 50 x -0.4 = 0. b: 10 - 20 = -10; late 0. The run is its kind's only play: 0.
    expect(res).toEqual({ a: [150, 1000], b: [250, -1000], r: [80, 0] });
    // A kind's residuals sum to nothing: no ingredient is paid for being a pass, or for the down it is called on.
    expect(res['a']![1] + res['b']![1]).toBe(0);
  });

  it('fades like the beliefs, forgets thin film and programs the league no longer remembers', () => {
    const prev: Residuals = { a: [100, 500], b: [4, 40], gone: [500, 900] };
    expect(foldResiduals(prev, {}, of, 0.5)).toEqual({ a: [50, 250] });
    expect(foldResiduals(prev, { 'a@early-long': line(10, 1), 'b@early-long': line(10, 3) }, of, 0.5)).toEqual({ a: [60, 150], b: [10, 100] });
  });
});

describe('practice counts too: every idea tried, against the other ideas of its kind', () => {
  const pass = BOOK.find((p) => p.kind === 'pass')!, run = BOOK.find((p) => p.kind === 'run')!;
  const fake = { ...pass, pass: { ...pass.pass!, fakeRunId: 'power' } }, plain = { ...pass, pass: { ...pass.pass!, fakeRunId: null } };
  // Ideas with a fake earned 0.25 a snap in practice, those without -0.25 (32 snaps each); a run idea is its kind's only one.
  const units: PlayUnit[] = [...Array.from({ length: 8 }, (_, i) => ({ p: fake, w: 32, e: 32 * (25 + i) })), ...Array.from({ length: 8 }, (_, i) => ({ p: plain, w: 32, e: -32 * (25 + i) })), { p: run, w: 12, e: -900 }];
  const only = (p: PlayProgram): string[] => ingredientsOf(p).filter((t) => t === 'pass/fake' || t.startsWith('run/side='));

  it('credits each ingredient with what the ideas carrying it did past the average idea', () => {
    const l = unitLines(units, only);
    expect(l['pass/fake']![0]).toBe(256);
    expect(l['pass/fake']![1]).toBeCloseTo(32 * (8 * 25 + 28), 6);
    expect(l['pass/fake']![2]).toBeCloseTo(8, 6);
    // The one run idea is the average of its kind: nothing, however badly it went.
    expect(l[`run/side=${run.run!.side}`]![1]).toBe(0);
    // Believed once enough ideas stand behind it; not from three.
    expect(ingredientWorth(l)['pass/fake']).toBeGreaterThan(0.05);
    expect(ingredientWorth(unitLines([...units.slice(0, 3), ...units.slice(8)], only))['pass/fake']).toBeUndefined();
  });

  it('adds to the film\'s lines number by number, old practice fading', () => {
    const l = unitLines(units, only), twice = addLines(l, l, 0.5);
    expect(twice['pass/fake']).toEqual(l['pass/fake']!.map((x) => Math.round(x * 1.5 * 100) / 100));
    expect(addLines({ 'pass/x': [4, 10, 1, 100] }, {}, 0.5, 3)).toEqual({});
    expect(addLines(undefined, l)).toEqual(Object.fromEntries(Object.entries(l).map(([t, x]) => [t, x.map((v) => Math.round(v * 100) / 100)])));
  });
});

describe('the bar: believed by programs, and only when clear of its own noise', () => {
  const RULE = DEFAULT_INGREDIENT_CONFIG.rule;
  /** Residuals for `n` programs of `w` snaps each: `tag` programs earn `lift` more a snap than the rest, all with a seeded spread `sd`. */
  const world = (n: number, w: (i: number) => number, has: (i: number) => boolean, lift: number, sd: number, seed = 1): { res: Residuals; tags: (p: PlayProgram) => string[] } => {
    const res: Residuals = {};
    for (let i = 0; i < n; i++) res[`p${i}`] = [w(i), Math.round(w(i) * ((has(i) ? lift : 0) + sd * hashNormal(seed, 'r', i)) * 100)];
    return { res, tags: (p) => (has(Number(p.id.slice(1))) ? ['pass/x'] : ['pass/not']) };
  };
  const worth = (n: number, x: ReturnType<typeof world>, rule = RULE): Record<string, number> => { const ps = passes(n); return ingredientWorth(ingredientLines(x.res, (pid) => ps[pid], x.tags), rule); };

  it('an ingredient that pays across many programs is believed, shrunk by how many', () => {
    const x = world(40, () => 100, (i) => i % 2 === 0, 0.3, 0.1), ps = passes(40);
    const l = ingredientLines(x.res, (pid) => ps[pid], x.tags)['pass/x']!;
    expect(l[0]).toBe(2000);
    expect(l[2]).toBeCloseTo(20, 6);
    const v = worth(40, x), has = v['pass/x']!, not = v['pass/not']!;
    // Against the average play of its kind (half carry it): about +0.15 x 20 / (20 + 12), a little under (the bar's fade).
    expect(has).toBeGreaterThan(0.07);
    expect(has).toBeLessThan(0.15 * 20 / (20 + RULE.priorPlayers) + 0.01);
    // …and the plays without it are worth that much less than the average.
    expect(not).toBeCloseTo(-has, 2);
    expect(worthOf(['pass/x', 'pass/other'], { 'pass/x': has })).toBe(has);
  });

  it('an ingredient every play carries is worth exactly nothing, however good the plays', () => {
    const x = world(30, () => 100, () => true, 0.5, 0.1), ps = passes(30);
    const l = ingredientLines(x.res, (pid) => ps[pid], x.tags)['pass/x']!;
    expect(l[1]).toBeCloseTo(0, 6);
    expect(worth(30, x)).toEqual({});
  });

  it('a play counts by its snaps up to the cap: the standard book does not drown the plays invented since', () => {
    // Two standard plays of 3,000 snaps without the ingredient's lift, ten invented ones of 40 snaps with it, twenty others.
    const x = world(32, (i) => (i < 2 ? 3000 : 40), (i) => i < 12, 0, 0.02), ps = passes(32);
    for (let i = 2; i < 12; i++) x.res[`p${i}`] = [40, x.res[`p${i}`]![1] + 40 * 0.3 * 100];
    const raw = ingredientLines(x.res, (pid) => ps[pid], x.tags)['pass/x']!, capped = ingredientLines(x.res, (pid) => ps[pid], x.tags, DEFAULT_INGREDIENT_CONFIG.capSnaps)['pass/x']!;
    // By snaps alone the twelve plays count as about two; capped, as about ten.
    expect(raw[2]).toBeLessThan(2.5);
    expect(capped[2]).toBeGreaterThan(8);
    expect(ingredientWorth({ 'pass/x': raw }, RULE)).toEqual({});
    expect(ingredientWorth({ 'pass/x': capped }, RULE)['pass/x']).toBeGreaterThan(0.01);
  });

  it('one or two plays are not a verdict, whatever their snaps', () => {
    // Two programs with 5,000 snaps each at +0.5 among forty small ones: two programs' word.
    const x = world(40, (i) => (i < 2 ? 5000 : 20), (i) => i < 8, 0.5, 0.05), ps = passes(40);
    expect(ingredientLines(x.res, (pid) => ps[pid], x.tags)['pass/x']![2]).toBeLessThan(RULE.minPlayers);
    expect(worth(40, x)['pass/x']).toBeUndefined();
    // Five programs, however alike: under `minPlayers`.
    expect(worth(40, world(40, () => 100, (i) => i < 5, 0.5, 0.01))['pass/x']).toBeUndefined();
  });

  it('luck alone finds almost nothing: a phantom ingredient over seeded noise', () => {
    let believed = 0, tried = 0, most = 0;
    for (let s = 1; s <= 400; s++) {
      const x = world(60, (i) => 20 + 200 * hashUnit(s, 'w', i), (i) => hashUnit(s, 'has', i) < 0.4, 0, 0.25, s), v = worth(60, x);
      for (const t of ['pass/x', 'pass/not']) { tried++; if (v[t]) { believed++; most = Math.max(most, Math.abs(v[t]!)); } }
    }
    // Measured 6%: a little over the 5% a bar of 2 would let through if the errors were exact (with a couple of dozen
    // programs the tails are a little fatter). What gets through is small: the bar's fade.
    expect(believed / tried).toBeLessThan(0.08);
    expect(most).toBeLessThan(0.1);
    // The same noise with no bar is believed every time.
    const x = world(60, (i) => 20 + 200 * hashUnit(3, 'w', i), (i) => hashUnit(3, 'has', i) < 0.4, 0, 0.25, 3);
    expect(Object.keys(worth(60, x, { ...RULE, minZ: 0 })).length).toBe(2);
  });
});

/** A lean that pays for one ingredient. */
const leanOn = (tag: string, worth: number, over: Partial<IdeaLean> = {}): IdeaLean => ({ value: (p) => worthOf(ingredientsOf(p), { [tag]: worth }), candidates: DEFAULT_INGREDIENT_CONFIG.candidates, who: { trust: 1 }, adaptive: DEFAULT_ADAPTIVE_CONFIG, ...over });
const SEEDS = 400;

describe('invention leans on what the ingredients have earned', () => {
  const share = (tag: string, lean?: IdeaLean): { has: number; none: number } => {
    let has = 0, none = 0;
    for (let s = 1; s <= SEEDS; s++) { const q = leanedIdea(BOOK, seeded(s), DEFAULT_MUTATE_CONFIG, ON, lean); if (!q) none++; else if (ingredientsOf(q).includes(tag)) has++; }
    return { has, none };
  };

  it('without a lean it is `ideaFrom`: the same idea from the same draws, every seed', () => {
    for (let s = 1; s <= SEEDS; s++) {
      const a = seeded(s), b = seeded(s);
      expect(leanedIdea(BOOK, a, DEFAULT_MUTATE_CONFIG, ON)).toEqual(ideaFrom(BOOK, b, DEFAULT_MUTATE_CONFIG, ON));
      // …and the draws after it are the same.
      expect(a()).toBe(b());
    }
  });

  it('leans toward an ingredient believed to pay and away from one believed to cost', { timeout: 120_000 }, () => {
    const plain = share('pass/fake'), toward = share('pass/fake', leanOn('pass/fake', 0.2)), away = share('pass/fake', leanOn('pass/fake', -0.2));
    expect(toward.has).toBeGreaterThan(plain.has * 1.5);
    expect(away.has).toBeLessThan(plain.has * 0.7);
    // The exploration floor: an ingredient the film is dead against is still tried.
    expect(share('pass/fake', leanOn('pass/fake', -5)).has).toBeGreaterThan(0);
    // How often a staff has an idea at all does not change.
    expect(toward.none).toBe(plain.none);
    expect(away.none).toBe(plain.none);
  });

  it('every leaned idea is one the usual draw made: on the field, legal, never an unusable one', { timeout: 120_000 }, () => {
    const lean = leanOn('run/concept=jetSweep', 1), n = lean.candidates;
    let moved = 0;
    for (let s = 1; s <= SEEDS; s++) {
      const got = leanedIdea(BOOK, seeded(s), DEFAULT_MUTATE_CONFIG, ON, lean);
      // The candidates, drawn again the usual way from the same seed.
      const rand = seeded(s), drawn = Array.from({ length: n }, () => ideaFrom(BOOK, rand, DEFAULT_MUTATE_CONFIG, ON));
      if (!drawn[0]) { expect(got).toBeNull(); continue; }
      expect(drawn.some((d) => JSON.stringify(d) === JSON.stringify(got)), `seed ${s}`).toBe(true);
      expect(programLegal(got!, ON)).toBe(true);
      if (JSON.stringify(got) !== JSON.stringify(drawn[0])) moved++;
    }
    expect(moved).toBeGreaterThan(20);
    // An idea the staff could not use is never picked over the first draw.
    const noRuns: IdeaLean = { ...leanOn('run/side=weak', 5), usable: (p) => p.kind === 'pass' };
    for (let s = 1; s <= 150; s++) {
      const first = ideaFrom(BOOK, seeded(s), DEFAULT_MUTATE_CONFIG, ON), got = leanedIdea(BOOK, seeded(s), DEFAULT_MUTATE_CONFIG, ON, noRuns);
      if (!first || first.kind === 'run') expect(got).toEqual(first);
      else expect(got!.kind).toBe('pass');
    }
  });

  it('with nothing believed (equal values) the pick is the draw: no ingredient is favoured', () => {
    const flat = share('pass/fake', { ...leanOn('pass/fake', 0) }), plain = share('pass/fake');
    expect(Math.abs(flat.has - plain.has)).toBeLessThan(SEEDS * 0.05);
  });
});

describe('the switch', () => {
  const GAME = DEFAULT_LEAGUE_SIM_CONFIG.game;
  const w = (() => { const x = newWorld(smallFranchise(5), { adaptive: true }); return worldOf(franchiseOf(x, x.franchise.league.teams[0]!.id)); })();
  const a0 = w.adapt!, f = w.franchise, year = f.clock.year + 1;
  const quick = (cfg: AdaptConfig): AdaptConfig => ({ ...cfg, invent: { ...cfg.invent, snaps: 6, screen: { snaps: 2, margin: 0.5 } } });
  /** A season's film in which every standard pass with a tight end as first read earned more than the rest. */
  const film = (): Tape => {
    const t = emptyTape();
    BOOK.forEach((p, i) => { const e = (ingredientsOf(p).includes('pass/first=Y') ? 0.4 : -0.1) + 0.02 * (i % 3); t.plays[p.id] = line(100, e * 100); t.sits[`${p.id}@early-long`] = line(100, e * 100); });
    return t;
  };

  it('ships off, and off keeps no evidence: the offseason is the one before', () => {
    expect(DEFAULT_INGREDIENT_CONFIG.enabled).toBe(false);
    expect(DEFAULT_ADAPT_CONFIG.ingredients).toBe(DEFAULT_INGREDIENT_CONFIG);
    const { ingredients: _none, ...before } = DEFAULT_ADAPT_CONFIG;
    const off = adaptOffseason(f, a0, film(), year, {}, GAME, quick(DEFAULT_ADAPT_CONFIG)), was = adaptOffseason(f, a0, film(), year, {}, GAME, quick(before));
    expect(off).toEqual(was);
    expect(off.adapt.residuals).toBeUndefined();
    // Residuals left in a save by a league that had it on are not read, and not carried.
    expect(off.adapt.practiced).toBeUndefined();
    const stale = adaptOffseason(f, { ...a0, residuals: { 'base.x': [900, 90000] }, practiced: { 'pass/fake': [900, 90000, 30, 1] } }, film(), year, {}, GAME, quick(DEFAULT_ADAPT_CONFIG));
    expect(stale).toEqual(off);
  });

  it('on: an older state (no residuals) loads, the film is folded, and with nothing believed the ideas are the same', { timeout: 120_000 }, () => {
    expect(a0.residuals).toBeUndefined();
    const empty = adaptOffseason(f, a0, emptyTape(), year, {}, GAME, quick(ingredientsOn())), off = adaptOffseason(f, a0, emptyTape(), year, {}, GAME, quick(DEFAULT_ADAPT_CONFIG));
    expect(empty.adapt.residuals).toEqual({});
    expect({ ...empty.adapt, residuals: undefined, practiced: undefined }).toEqual({ ...off.adapt, residuals: undefined, practiced: undefined });
    expect(empty.report).toEqual(off.report);
    // Its practice is kept by ingredient: every idea tried, against the other ideas of its kind (so a kind's lines of one field sum to nothing).
    const lines = empty.adapt.practiced!, tried: PlayUnit[] = [];
    adaptOffseason(f, a0, emptyTape(), year, {}, GAME, quick(ingredientsOn()), { onIdea: (_t, idea, _kept, pr) => tried.push({ p: idea, w: pr.snaps, e: pr.epa * 100 }) });
    expect(tried.length).toBe(empty.report.tried);
    expect(lines).toEqual(addLines(undefined, unitLines(tried, (p) => ingredientsOf(p)), 1, DEFAULT_INGREDIENT_CONFIG.forgetSnaps));
    const sides = Object.entries(lines).filter(([t]) => t.startsWith('run/side='));
    expect(sides.length).toBe(2);
    expect(sides.reduce((x, [, l]) => x + l[1], 0)).toBeCloseTo(0, 0);
    // Practice left out (`practice: false`): the film alone, nothing kept of practice.
    expect(adaptOffseason(f, a0, emptyTape(), year, {}, GAME, quick(ingredientsOn({ practice: false }))).adapt.practiced).toBeUndefined();
    // With film: every program called has its residual, and the state survives a save (JSON) unchanged.
    const on = adaptOffseason(f, a0, film(), year, {}, GAME, quick(ingredientsOn()));
    expect(Object.keys(on.adapt.residuals!).sort()).toEqual(BOOK.map((p) => p.id).sort());
    expect(JSON.parse(JSON.stringify(on.adapt))).toEqual(on.adapt);
    expect(adaptOffseason(f, a0, film(), year, {}, GAME, quick(ingredientsOn()))).toEqual(on);
  });

  it('on, with an ingredient the film believes in: more of the ideas taken to practice carry it', { timeout: 240_000 }, () => {
    // Believed here with a rule the standard book's few programs can meet (the shipped rule needs more programs than one book holds).
    const cfg = (enabled: boolean): AdaptConfig => ({ ...quick(ingredientsOn({ enabled, rule: { priorPlayers: 2, minPlayers: 2, minZ: 2 } })), invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 2, screen: { snaps: 0, margin: 0 }, maxIdeas: 16 } });
    const seen = (enabled: boolean): { all: number; has: number } => {
      const out = { all: 0, has: 0 };
      adaptOffseason(f, a0, film(), year, {}, GAME, cfg(enabled), { onIdea: (_t, idea) => { if (idea.kind === 'pass') { out.all++; if (ingredientsOf(idea).includes('pass/first=Y')) out.has++; } } });
      return out;
    };
    const on = seen(true), off = seen(false);
    expect(off.all).toBeGreaterThan(20);
    expect(on.has / on.all).toBeGreaterThan(off.has / off.all + 0.1);
  });
});
