/**
 * The evidence for every-attribute evaluation and its one rule (evidence is believed by player-seasons and only when
 * clear of its own noise), measured on whole leagues (docs/decisions/every_attribute_evaluated.md). `LONG=1` only: each
 * run plays real seasons and prints one JSON line a season. Nothing is asserted beyond the run having film: the numbers
 * are the report. Every run is the league with everything on (`ALL_ON`: the height bins, body measures in the
 * regression, the regression's standard-error bar, the weight bins kept by players) unless `OFF=1` (as shipped).
 *
 * - `ARM=null`: an ordinary generated league. What do the staffs make of numbers that cannot matter, and how many
 *   starters do those move?
 * - `ARM=signal`: the same league with receivers made any height (54 to 96 inches), where the engine's size laws
 *   (`next.bz`, on in league games and kept on here) act past 64-84 inches. Do the staffs start and draft the heights
 *   that produce?
 * - `ARM=versus`: does it play better? Half the teams' depth charts are built each offseason by the league as shipped
 *   (its own film, folded by the shipped rules), the other half's by everything on; in-season chart changes are off so
 *   the charts stand. Wins and points of each half the next season (`FLIP=1` swaps the halves).
 *
 * - `ARM=replay`: no games. The seasons another run kept (`DUMP=<folder>` on that run; here `SRC=<folder>`,
 *   `FROM=null|signal`) folded again by the rule as it is now, so two rules (or two memories, `MEM`) are compared on
 *   the same film and rosters.
 *
 * `TEAMS` (8 or 16), `YEARS` (default 6), `SEED` (default 11), `QUARTER` (seconds, default 120), `MINZ` (default 2:
 * the bar of all three rules, to try another), `MEM` (`men.decay`), `CENTRE=0` (bins not centred on their position),
 * `MINP` (the men a bin needs before it speaks).
 *
 * The noise floor is measured, not argued: beside the league's own film, films are kept in which a number is swapped
 * for another man's at his position (`phantom`): his height, a rating no snap reads for him (kick accuracy, given a
 * rating's spread), his weight. Whatever the staffs would make of those is what they make of nothing. Each is kept by
 * the rule as it was and by the rule as it is, so the two are compared on the same film.
 *
 * "Starters moved" is counted on one state, not between two leagues (two leagues part ways at the first different
 * game): the same film and rosters are read with and without the thing in question and the depth charts built both ways.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { generateFranchise, type FranchiseState, type Player, type PlayerId, type TeamId } from '../../src/franchise';
import { boardsFor, draftOf, startDraft, withHeightPrefs, withRatingPrefs } from '../../src/franchise/draft';
import { DEPTH_SLOT_SPECS, type DepthSlot } from '../../src/franchise/depth';
import { POSITIONS, type Position } from '../../src/franchise/positions';
import { hashUnit } from '../../src/franchise/trade';
import { newWorld, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { leaguePrefs } from '../../src/league/adapt/prefs';
import { applySandbox } from '../../src/league/sandbox';
import { playSeason } from '../../src/league/season';
import { isBodyKey } from '../../src/league/usage/attributes';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { usageDepthCharts } from '../../src/league/usage/depth';
import { HEIGHT_LINE, barAt, evaluatedKeys, learnUsage, pruneUsage, ratingFit, type UsageState } from '../../src/league/usage/learn';
import { usageModel, type RatingPref, type UsageModel } from '../../src/league/usage/model';
import { afterSeason, coachingOf, usageModelOf, weekStep } from '../../src/league/world';
import { SMALL } from './fixtures';
import { ANY_HEIGHT, heightLine } from './height_measure';

const LONG = !!process.env.LONG;
/** The live defaults: what the league's own offseason reads. Set to everything on for a run, and put back after. */
const C = DEFAULT_USAGE_CONFIG;
const SHIPPED: UsageConfig = structuredClone(DEFAULT_USAGE_CONFIG);
/** The bar every rule keeps (`MINZ` to try another: 2 is what the switch-on sets). */
const MINZ = Number(process.env.MINZ ?? 2);
/** `MEM`: the men's memory (`men.decay`), to try another; `CENTRE=0`: bins not centred on their position. */
const MEN = { ...SHIPPED.men, ...(process.env.MEM ? { decay: Number(process.env.MEM) } : {}), ...(process.env.CENTRE === '0' ? { centre: false } : {}) };
/** `MINP`: the men a bin needs before it speaks (`heights.minPlayers` and the weight bins'), to try another. */
const MINP = process.env.MINP ? { minPlayers: Number(process.env.MINP) } : {};
const ALL_ON: UsageConfig = { ...SHIPPED, men: MEN, heights: { ...SHIPPED.heights, enabled: true, minZ: MINZ, ...MINP }, ratings: { ...SHIPPED.ratings, minZ: MINZ, measures: { ...SHIPPED.ratings.measures, enabled: true } }, bodies: { ...SHIPPED.bodies, byPlayers: { ...SHIPPED.bodies.byPlayers, enabled: true, minZ: MINZ, ...MINP } } };
/** Everything on but one rule as it was: the regression with no bar; the weight bins by snaps. */
const NO_BAR: UsageConfig = { ...ALL_ON, ratings: { ...ALL_ON.ratings, minZ: 0 } };
const BY_SNAPS: UsageConfig = { ...ALL_ON, bodies: { ...ALL_ON.bodies, byPlayers: { ...ALL_ON.bodies.byPlayers, enabled: false } } };
const capped = (cfg: UsageConfig, maxPoints: number): UsageConfig => ({ ...cfg, bodies: { ...cfg.bodies, maxPoints } });
const r2 = (x: number): number => Math.round(x * 100) / 100;
const mean = (xs: number[]): number => (xs.length ? r2(xs.reduce((a, b) => a + b, 0) / xs.length) : NaN);
const SLOTS = (Object.keys(DEPTH_SLOT_SPECS) as DepthSlot[]).filter((s) => DEPTH_SLOT_SPECS[s].side !== 'special');
/** The rating no snap reads for anyone but a kicker or punter, and the positions it is a phantom at. */
const PHANTOM_RATING = 'kickAccuracy';
const kicks = (pos: Position): boolean => pos === 'K' || pos === 'P';

/** First-string scrimmage slots that differ between the charts two models build from one state. */
function startersMoved(f: FranchiseState, a: UsageModel, b: UsageModel): number {
  const year = f.clock.year, x = usageDepthCharts(f, a, year).state.depthCharts, y = usageDepthCharts(f, b, year).state.depthCharts;
  let k = 0;
  for (const t of f.league.teams) for (const s of SLOTS) if (x[t.id]!.slots[s][0] !== y[t.id]!.slots[s][0]) k++;
  return k;
}
/** The most a thing moves a rostered man at his own position, over every position, and the mean of the positions' means. */
function swing(f: FranchiseState, of: (pos: Position, p: Player) => number): [number, number] {
  const rostered = Object.values(f.rosters).flatMap((r) => r.active).map((id) => f.players[id]!);
  let max = 0;
  const means: number[] = [];
  for (const pos of POSITIONS) { const v = rostered.filter((p) => p.position === pos).map((p) => Math.abs(of(pos, p))); if (v.length) { max = Math.max(max, ...v); means.push(mean(v)); } }
  return [r2(max), mean(means)];
}
/** The model with one attribute of a man read as his position's average in the regression (its term taken out). */
function withoutTerms(m: UsageModel, state: UsageState | undefined, cfg: UsageConfig, terms: readonly string[]): UsageModel['ratingPoints'] {
  const keys = evaluatedKeys(cfg.ratings) as readonly string[];
  return (t, pos, p) => {
    const fit = ratingFit(state?.ratings?.[pos], cfg.ratings);
    if (!fit) return m.ratingPoints(t, pos, p);
    const q = { ...p, ratings: { ...p.ratings } } as Player;
    for (const k of terms) { const i = keys.indexOf(k); if (i < 0) continue; if (isBodyKey(k)) q[k] = fit.mean[i]!; else (q.ratings as unknown as Record<string, number>)[k] = fit.mean[i]!; }
    return m.ratingPoints(t, pos, q);
  };
}
/** A board's rating preferences with the body's terms taken out (the base keeps the ratings' part). */
function ratingsOnly(prefs: Partial<Record<Position, RatingPref>>, w: LeagueWorld): Partial<Record<Position, RatingPref>> {
  const keys = evaluatedKeys(C.ratings), out: Partial<Record<Position, RatingPref>> = {};
  for (const [pos, p] of Object.entries(prefs) as [Position, RatingPref][]) {
    const f = ratingFit(w.usage?.ratings?.[pos], C.ratings)!, wts = { ...p.w };
    let base = p.base;
    for (const k of Object.keys(wts)) if (isBodyKey(k)) { base += wts[k]! * f.mean[keys.indexOf(k)]!; delete wts[k]; }
    out[pos] = { ...p, base, w: wts };
  }
  return out;
}

/**
 * The franchise with numbers that cannot matter in place of real ones, each drawn from his position's own values of it
 * (the same draw for a man every year): `height` his height, `weight` his weight, `rating` his kick accuracy (given
 * the position's spread of speed; kickers and punters keep theirs).
 */
function phantom(f: FranchiseState, what: { height?: boolean; weight?: boolean; rating?: boolean }): FranchiseState {
  const lists = new Map<string, number[]>();
  const list = (pos: Position, k: string, of: (p: Player) => number): number[] => { let l = lists.get(`${pos}|${k}`); if (!l) { l = Object.values(f.players).filter((p) => p.position === pos).map(of).sort((a, b) => a - b); lists.set(`${pos}|${k}`, l); } return l; };
  const draw = (p: Player, k: string, of: (p: Player) => number): number => { const l = list(p.position, k, of); return l[Math.min(l.length - 1, Math.floor(hashUnit(f.seed, `phantom-${k}`, p.id) * l.length))]!; };
  const players = Object.fromEntries(Object.entries(f.players).map(([id, p]) => [id, {
    ...p,
    ...(what.height ? { heightIn: draw(p, 'height', (x) => x.heightIn) } : {}),
    ...(what.weight ? { weightLb: draw(p, 'weight', (x) => x.weightLb) } : {}),
    ...(what.rating && !kicks(p.position) ? { ratings: { ...p.ratings, [PHANTOM_RATING]: draw(p, 'rating', (x) => x.ratings.speed) } } : {}),
  }]));
  return { ...f, players };
}
/**
 * Every size of a film as a staff reads it (the bin and half of each neighbour's) that has the men to speak: how many,
 * each one's distance from zero in its own standard errors (`z`), how many are past 2 and past their own bar, and the
 * ones past the bar by position with their sign (do a position's bins clear together, on one side?).
 */
function binZs(lines: Readonly<Record<string, readonly number[]>> | undefined, rule: { minPlayers: number; minZ: number }) {
  const z: number[] = [], past: Record<string, string> = {};
  let past2 = 0, pastBar = 0;
  for (const k of Object.keys(lines ?? {}).sort()) {
    const pos = k.split(':')[0]!, line = lines![k]!;
    if (line.length !== HEIGHT_LINE || line[1]! < rule.minPlayers || !(line[4]! > 0)) continue;
    z.push(r2(line[3]!));
    if (Math.abs(line[3]!) > 2) past2++;
    if (Math.abs(line[3]!) > barAt(rule.minZ, line[4]!)) { pastBar++; past[pos] = (past[pos] ?? '') + (line[3]! > 0 ? '+' : '-'); }
  }
  const sd = Math.sqrt(z.reduce((a, x) => a + x * x, 0) / Math.max(1, z.length));
  return { n: z.length, spread: r2(sd), past2, pastBar, past };
}
/** The phantom films a run keeps, each folded by its own rule. */
interface Phantoms { size?: UsageState; sizeNoBar?: UsageState; weight?: UsageState; weightBySnaps?: UsageState }
const PHANTOM_SIZE = { height: true, rating: true }, PHANTOM_WEIGHT = { weight: true };
function foldPhantoms(ph: Phantoms, tape: Parameters<typeof learnUsage>[1], before: FranchiseState): Phantoms {
  const size = phantom(before, PHANTOM_SIZE), weight = phantom(before, PHANTOM_WEIGHT);
  return {
    size: learnUsage(ph.size, tape, size, size, ALL_ON), sizeNoBar: learnUsage(ph.sizeNoBar, tape, size, size, NO_BAR),
    weight: learnUsage(ph.weight, tape, weight, weight, ALL_ON), weightBySnaps: learnUsage(ph.weightBySnaps, tape, weight, weight, BY_SNAPS),
  };
}
/** What the staffs would make of the phantoms: [most points, mean points, starters moved] for each. */
function phantomMeasure(w: LeagueWorld, ph: Phantoms) {
  const fs = phantom(w.franchise, PHANTOM_SIZE), fw = phantom(w.franchise, PHANTOM_WEIGHT), t0 = w.franchise.league.teams[0]!.id;
  const term = (state: UsageState, cfg: UsageConfig, key: string): [number, number, number] => {
    const m = usageModel(state, {}, cfg), bare = withoutTerms(m, state, cfg, [key]);
    return [...swing(fs, (pos, p) => (key === PHANTOM_RATING && kicks(pos) ? 0 : m.ratingPoints(null, pos, p) - bare(null, pos, p))), startersMoved(fs, m, { ...m, ratingPoints: bare })];
  };
  const heightBins = (state: UsageState): [number, number, number] => { const m = usageModel(state, {}, ALL_ON); return [...swing(fs, (pos, p) => m.heightPoints(t0, pos, p.heightIn)), startersMoved(fs, m, { ...m, heightPoints: () => 0 })]; };
  const weightBins = (state: UsageState, cfg: UsageConfig): [number, number, number] => { const m = usageModel(state, {}, cfg); return [...swing(fw, (pos, p) => m.bodyPoints(t0, pos, p.weightLb)), startersMoved(fw, m, { ...m, bodyPoints: () => 0 })]; };
  // How far from zero the phantoms' slopes sit, in their own standard errors (if the errors are right: spread 1, one in twenty past 2).
  const keys = evaluatedKeys(ALL_ON.ratings) as readonly string[], z: number[] = [];
  for (const pos of POSITIONS) { const fit = ratingFit(ph.size!.ratings?.[pos], ALL_ON.ratings); if (!fit?.z) continue; z.push(r2(fit.z[keys.indexOf('heightIn')]!)); if (!kicks(pos)) z.push(r2(fit.z[keys.indexOf(PHANTOM_RATING)]!)); }
  return {
    z, zBar: r2(Math.max(0, ...POSITIONS.map((pos) => ratingFit(ph.size!.ratings?.[pos], ALL_ON.ratings)?.bar ?? 0))),
    heightBinZ: binZs(ph.size!.heights, ALL_ON.heights), weightBinZ: binZs(ph.weight!.bodies, ALL_ON.bodies.byPlayers),
    heightBins: heightBins(ph.size!),
    heightTerm: term(ph.size!, ALL_ON, 'heightIn'), heightTermNoBar: term(ph.sizeNoBar!, NO_BAR, 'heightIn'),
    ratingTerm: term(ph.size!, ALL_ON, PHANTOM_RATING), ratingTermNoBar: term(ph.sizeNoBar!, NO_BAR, PHANTOM_RATING),
    weightBins: weightBins(ph.weight!, ALL_ON), weightBinsCap10: weightBins(ph.weight!, capped(ALL_ON, 10)),
    weightBySnaps: weightBins(ph.weightBySnaps!, BY_SNAPS), weightBySnapsCap10: weightBins(ph.weightBySnaps!, capped(BY_SNAPS, 10)),
  };
}

/** One season's numbers on the real film, read after its offseason: [most points, mean points, starters moved] for each part. */
function measure(w: LeagueWorld, before: LeagueWorld) {
  const f = w.franchise, teams = f.league.teams.map((t) => t.id), m = usageModel(w.usage), t0 = teams[0]!;
  const bareBody = withoutTerms(m, w.usage, C, ['heightIn', 'weightLb']);
  const part = (of: (pos: Position, p: Player) => number, without: UsageModel): [number, number, number] => [...swing(f, of), startersMoved(f, m, without)];
  // Draft boards for a real class, with and without the body's preferences: each team's first choice at each position.
  const open = startDraft(f, 'rookie');
  const rp = Object.fromEntries(teams.map((t) => [t, m.ratingPrefs(t)])), rpBare = Object.fromEntries(teams.map((t) => [t, ratingsOnly(m.ratingPrefs(t), w)]));
  const withBody = withHeightPrefs(withRatingPrefs(open, rp), Object.fromEntries(teams.map((t) => [t, m.heightPrefs(t)])), C.heights.binIn), noBody = withRatingPrefs(open, rpBare);
  const ba = boardsFor(withBody, draftOf(withBody)!).teams, bb = boardsFor(noBody, draftOf(noBody)!).teams;
  let firsts = 0, firstsMoved = 0;
  for (const t of teams) for (const pos of POSITIONS) { const x = ba[t]!.byPos[pos], y = bb[t]!.byPos[pos]; if (!x.length) continue; firsts++; if (x[0]!.id !== y[0]!.id) firstsMoved++; }
  // The carriers' tape beliefs (adapt/prefs.ts): each staff's preference by `<position>:<weight bin>`, counted in carries.
  const carried = w.adapt ? Object.values(leaguePrefs(w.adapt.staffs, null)).flatMap((x) => Object.values(x).map(Math.abs)) : [];
  const m10 = usageModel(w.usage, {}, capped(C, 10));
  return {
    year: f.clock.year - 1, starters: teams.length * SLOTS.length,
    heightBins: part((pos, p) => m.heightPoints(t0, pos, p.heightIn), { ...m, heightPoints: () => 0 }),
    bodyTerms: part((pos, p) => m.ratingPoints(null, pos, p) - bareBody(null, pos, p), { ...m, ratingPoints: bareBody }),
    regression: part((pos, p) => m.ratingPoints(null, pos, p), { ...m, ratingPoints: () => 0 }),
    weightBins: part((pos, p) => m.bodyPoints(t0, pos, p.weightLb), { ...m, bodyPoints: () => 0 }),
    weightBinsCap10: [...swing(f, (pos, p) => m10.bodyPoints(t0, pos, p.weightLb)), startersMoved(f, m10, { ...m10, bodyPoints: () => 0 })],
    firsts, firstsMoved,
    heightBinZ: binZs(w.usage?.heights, C.heights), weightBinZ: binZs(w.usage?.bodies, C.bodies.byPlayers),
    wrBins: wrBins(w), wrHeightZ: wrHeightZ(w), men: Object.keys(w.usage?.men ?? {}).length,
    carriers: { prefs: carried.length, max: r2(Math.max(0, ...carried)), mean: mean(carried), atCap: carried.filter((v) => v >= 0.25).length },
    wr: heightLine(w, before),
  };
}

/** The receivers' height film at the end: [height, snaps, player-seasons, points]. */
const wrBins = (w: LeagueWorld): [number, number, number, number][] => {
  const m = usageModel(w.usage), t = w.franchise.league.teams[0]!.id, out: [number, number, number, number][] = [];
  for (let h = 50; h <= 100; h += C.heights.binIn) if (m.heightSnaps('WR', h) > 0) out.push([h, Math.round(m.heightSnaps('WR', h)), r2(m.heightPlayers('WR', h)), m.heightPoints(t, 'WR', h)]);
  return out;
};
/** The receivers' height slope in the regression: its distance from zero in its own standard errors, and the bar it had to clear. */
const wrHeightZ = (w: LeagueWorld): [number, number] | null => {
  const fit = ratingFit(w.usage?.ratings?.WR, C.ratings), i = (evaluatedKeys(C.ratings) as readonly string[]).indexOf('heightIn');
  return fit?.z && i >= 0 ? [r2(fit.z[i]!), r2(fit.bar ?? 0)] : null;
};
/** The receivers who start (X, Z, H) by height band: how many, of how many. */
const starterBands = (f: FranchiseState): Record<string, number> => {
  const out: Record<string, number> = { '<64': 0, '64-84': 0, '>84': 0 };
  for (const t of f.league.teams) for (const s of ['X', 'Z', 'H'] as const) { const id = f.depthCharts[t.id]?.slots[s][0]; if (!id) continue; const h = f.players[id]!.heightIn; out[h < 64 ? '<64' : h > 84 ? '>84' : '64-84']!++; }
  return out;
};

describe('every attribute evaluated: the evidence on whole leagues', () => {
  it.runIf(LONG && !!process.env.ARM)('report', { timeout: 14_400_000 }, () => {
    const arm = process.env.ARM!, years = Number(process.env.YEARS ?? 6), seed = Number(process.env.SEED ?? 11), off = !!process.env.OFF, n = Number(process.env.TEAMS ?? 8), flip = !!process.env.FLIP;
    const versus = arm === 'versus';
    const cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: { ...NEXT_ALL_ON, clock: { quarterSeconds: Number(process.env.QUARTER ?? 120) } } }, ...(versus ? { inSeason: { enabled: false } } : {}) };
    if (!off) Object.assign(C, structuredClone(ALL_ON));
    try {
      if (arm === 'replay') {
        // The seasons another run kept (`DUMP`), folded again by the rule as it is now: the same film, the same rosters.
        const [dir, from] = [process.env.SRC!, process.env.FROM ?? 'null'], tag = `replay ${from} teams=${n} seed=${seed}${process.env.MEM ? ` mem=${MEN.decay}` : ''}${MEN.centre ? '' : ' uncentred'}${MINZ === 2 ? '' : ` minZ=${MINZ}`}${process.env.MINP ? ` minPlayers=${process.env.MINP}` : ''}`;
        let u: UsageState | undefined, ph: Phantoms = {};
        for (let i = 0; i < years; i++) {
          const d = JSON.parse(readFileSync(`${dir}/${from}_${n}_${seed}_on_${i}.json`, 'utf8')) as { before: FranchiseState; tape: Parameters<typeof learnUsage>[1]; after: FranchiseState };
          u = pruneUsage(learnUsage(u, d.tape, d.before, d.before), d.after.players);
          ph = foldPhantoms(ph, d.tape, d.before);
          const w = { franchise: d.after, usage: u } as LeagueWorld;
          // eslint-disable-next-line no-console
          console.log(`EVIDENCE ${tag} ${JSON.stringify({ ...measure(w, { franchise: d.before } as LeagueWorld), phantom: phantomMeasure(w, ph) })}`);
        }
        expect(u!.seasons).toBe(years);
        return;
      }
      const franchise = generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: n / 2 } });
      let w = newWorld(franchise, { adaptive: true });
      if (arm === 'signal') w = applySandbox(w, { players: ANY_HEIGHT }, { reshapeNow: true });
      const tag = `${arm} teams=${n} seed=${seed} ${off ? 'off' : 'on'}${flip ? ' flip' : ''}${MINZ === 2 ? '' : ` minZ=${MINZ}`}`;
      // versus: the teams whose charts the shipped rules build (every other team; `FLIP` the others), and the shipped fold of the same film.
      const asShipped = new Set<TeamId>(w.franchise.league.teams.map((t) => t.id).filter((_, i) => (i % 2 === 0) !== flip));
      let shippedFilm: UsageState | undefined, ph: Phantoms = {};
      const tally = { on: [0, 0, 0, 0], shipped: [0, 0, 0, 0] };
      for (let i = 0; i < years; i++) {
        const before = w;
        // `simYear`, a step at a time, to keep the season's usage film.
        const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } };
        const season = playSeason(w.franchise, ruled, undefined, coachingOf(w), w.tendencies ?? {}, weekStep(w, cfg));
        w = afterSeason(w, season, ruled, cfg);
        // `DUMP=<folder>`: keep the season (rosters before and after, the usage film) for `ARM=replay`.
        if (process.env.DUMP) { mkdirSync(process.env.DUMP, { recursive: true }); writeFileSync(`${process.env.DUMP}/${arm}_${n}_${seed}_${off ? 'off' : 'on'}_${i}.json`, JSON.stringify({ before: before.franchise, tape: season.tape.usage, after: w.franchise })); }
        let line: object;
        if (versus) {
          // The season just played, by half (from the second season on the halves' charts differ).
          const half = (shipped: boolean): number[] => { const x = [0, 0, 0, 0]; for (const [t, r] of Object.entries(season.records)) if (asShipped.has(t) === shipped) { x[0]! += r.w; x[1]! += r.l; x[2]! += r.pf; x[3]! += r.pa; } return x; };
          const on = half(false), shipped = half(true);
          if (i > 0) for (let k = 0; k < 4; k++) { tally.on[k]! += on[k]!; tally.shipped[k]! += shipped[k]!; }
          // Next season's charts for the shipped half: the same film folded by the shipped rules, the same rosters.
          shippedFilm = learnUsage(shippedFilm, season.tape.usage, before.franchise, before.franchise, SHIPPED);
          const old = usageDepthCharts(w.franchise, usageModelOf({ ...w, usage: shippedFilm }, SHIPPED), w.franchise.clock.year).state.depthCharts;
          let differ = 0;
          const depthCharts = { ...w.franchise.depthCharts };
          for (const t of asShipped) { for (const s of SLOTS) if (old[t]!.slots[s][0] !== depthCharts[t]!.slots[s][0]) differ++; depthCharts[t] = old[t]!; }
          w = { ...w, franchise: { ...w.franchise, depthCharts } };
          line = { year: season.year, counted: i > 0, on, shipped, startersDifferNext: differ, of: asShipped.size * SLOTS.length };
        } else if (off) line = { year: w.franchise.clock.year - 1, wr: heightLine(w, before) };
        else { ph = foldPhantoms(ph, season.tape.usage, before.franchise); line = { ...measure(w, before), phantom: phantomMeasure(w, ph) }; }
        // eslint-disable-next-line no-console
        console.log(`EVIDENCE ${tag} ${JSON.stringify({ ...line, wrStarters: starterBands(w.franchise) })}`);
      }
      const m = usageModel(w.usage);
      // eslint-disable-next-line no-console
      console.log(`EVIDENCE-END ${tag} ${JSON.stringify(versus ? tally : { wrBins: off ? [] : wrBins(w), wrHeightValue: m.ratingValues('WR').find(([k]) => k === 'heightIn') ?? null, wrTop: m.ratingValues('WR').slice(0, 4) })}`);
      expect(w.usage!.seasons).toBe(years);
    } finally {
      Object.assign(C, structuredClone(SHIPPED));
    }
  });
});
