/**
 * Teams practice a rule change (docs/decisions/trait_practice.md; J, 2026-12-28: "How can we construct a scenario to let
 * teams fully test rule changes … We could give them what changed"). Game film shows a league 20-odd men at a position,
 * each different in everything at once, so what a new rule rewards stays under the noise for years. Practice does not
 * count men, it counts snaps.
 *
 * The league's own teams play practice games under its rules, its staffs calling their own books (so runs, passes,
 * catches and what comes after them, in the mix the league plays). Every scrimmage snap is replayed as a pair from one
 * seed: each position on each side has every attribute moved a step up or down by a coin, and the second replay has every
 * coin the other way. What is compared is only what the house rules did to the play: the same finished play valued as the
 * rules ruled it, less the same play valued with no house rules. All the noise of football cancels out of it.
 *
 * Nothing says what to look for. A trait is trusted only when two separate runs of practice both show it, the same way,
 * and the two together stand well clear of their noise. No rule is named here and no trait is.
 *
 * A change to the physics is practiced the same way (docs/decisions/physics_practice.md), with another subtraction: it
 * alters the play itself, so the same nudged snap is played twice from one seed, under the league's physics and under the
 * standard ones, and the difference in what the two plays were worth is what the change did. House rules are out of both.
 *
 * What it does not see: a change to the rulebook that is neither (the downs, the clock, the size of the field).
 */
import { applyPlay, runPlay, type Body, type DeepPartial, type GameConfig, type PlaySetup, type Ratings, type ResolvedConfig, type SimEvent } from '../../engine/src';
import { ratingMapOf } from '../franchise/bridge';
import { POSITION_SPECS, type Position } from '../franchise/positions';
import { deriveSeed } from '../franchise/seeds';
import type { FranchiseState, PlayerId } from '../franchise/types';
import { seeded } from '../teams';
import type { Tendencies } from '../../engine/src';
import { DEFAULT_EPA_CONFIG, rulePoints, snapEpa, type EpModel } from './adapt/epa';
import type { LeagueSimConfig } from './config';
import type { PreparedSnap } from './match';
import { physicsKey, unbender } from './physics_change';
import { gameFranchise, newSeason, startJob, withFilm, type Coaching, type GameContext } from './season';
import { ATTRIBUTE_KEYS, featuresOf, isBodyKey, type AttributeKey } from './usage/attributes';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from './usage/config';
import type { TraitState } from './usage/traits';

type Config = UsageConfig['traits'];
type Series = Parameters<typeof applyPlay>[0];

/** The house rules in force, as the key their practice is kept under; null with none. */
export function traitKey(rules: DeepPartial<GameConfig>): string | null {
  const list = ((rules.customRules?.list ?? []) as GameConfig['customRules']['list']).filter((r) => r && !r.off && r.when.length);
  return list.length ? deriveSeed(0, 'traits', JSON.stringify(list.map((r) => [r.when.map((c) => [c.id, c.n ?? null, c.role ?? null]), r.then.id, r.then.n ?? null]))).toString(36) : null;
}

/** Every attribute, then the man as a whole: all the ratings his overall counts, by their shares of it. */
const WHOLE = ATTRIBUTE_KEYS.length;
const shares = new Map<Position, number[]>();
const sharesOf = (pos: Position): number[] => {
  let s = shares.get(pos);
  if (!s) {
    const o = POSITION_SPECS[pos].overall as Partial<Record<AttributeKey, number>>, sum = Object.values(o).reduce((a, v) => a + v, 0) || 1;
    shares.set(pos, (s = ATTRIBUTE_KEYS.map((k) => (o[k] ?? 0) / sum)));
  }
  return s;
};

/** A cell's sums: Σ D², Σ D·v, Σ (D·v)² (D the nudge in points, v what the rules did for his side). */
type Cell = [number, number, number];
interface Run {
  cells: Map<Position, Cell[]>; snaps: number; paid: number; kinds: Record<string, number>;
  /** Snaps with any replay that paid; then: snaps where the rules ruled on the play as called, and the replays of those that paid, of all their replays; then the same for the rest. */
  paying: number;
  hit: [snaps: number, replays: number, paid: number]; miss: [snaps: number, replays: number, paid: number];
}

/** What the league's change did to one replay of a snap as `setup` lines it up, in points of EPA to the offense; 0 where it did nothing, null where the play never ended (a pass so slow it is still in the air when the snap runs out of time). */
type Worth = (snap: PreparedSnap, series: Series, setup: PlaySetup) => number | null;

type Ruled = ReturnType<typeof applyPlay>;
const outcomeOf = (x: Ruled): string => x.last?.outcome ?? 'continue';
const valueOf = (snap: PreparedSnap, series: Series, x: Ruled, ep: EpModel): number =>
  snapEpa(ep, series.drive, outcomeOf(x), { down: x.drive.down, distance: x.drive.distance, yardsToGoal: x.drive.yardsToGoal, sameOffense: x.drive.offense === snap.offense });
/** The snap played out under `pc`: how it ended, and the same end ruled with no house rules. */
function playedOut(snap: PreparedSnap, series: Series, setup: PlaySetup, pc: ResolvedConfig): { ruled: () => Ruled; plain: () => Ruled } | null {
  const events: SimEvent[] = [];
  const r = runPlay({ config: pc, setup, inputs: [...snap.inputs], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  events.push(...r.state.events);
  if (!r.state.result) return null;
  return { ruled: () => applyPlay(series, r.state, pc, events), plain: () => applyPlay(series, r.state, { ...pc, customRules: { ...pc.customRules, list: [] } }, events) };
}

/** House rules: one finished play, valued as they ruled it, less the same play valued without them. */
const houseWorth = (ep: EpModel): Worth => (snap, series, setup) => {
  const x = playedOut(snap, series, setup, snap.config);
  if (!x) return null;
  const ruled = x.ruled(), plain = x.plain();
  return valueOf(snap, series, ruled, ep) - valueOf(snap, series, plain, ep) + rulePoints(series.score, { score: ruled.score, outcome: outcomeOf(ruled) }, { score: plain.score, outcome: outcomeOf(plain) }, snap.offense, DEFAULT_EPA_CONFIG);
};

/** Physics: the snap played under the league's, less the same snap from the same seed under the standard ones; no house rules in either. */
function physicsWorth(ep: EpModel, unbend: (pc: ResolvedConfig) => ResolvedConfig): Worth {
  // A snap's settings are worked out once, for all its replays.
  let last: [ResolvedConfig, ResolvedConfig] | null = null;
  return (snap, series, setup) => {
    if (last?.[0] !== snap.config) last = [snap.config, unbend(snap.config)];
    const now = playedOut(snap, series, setup, snap.config), std = now && playedOut(snap, series, setup, last[1]);
    return now && std ? valueOf(snap, series, now.plain(), ep) - valueOf(snap, series, std.plain(), ep) : null;
  };
}

/** One snap replayed as a pair, added to `run`. */
function pair(run: Run, snap: PreparedSnap, series: Series, seed: number, worth: Worth, map: { scale: number; min: number; max: number }, cfg: Config, weight: number): number {
  const rnd = seeded(seed), units = new Map<string, { pos: Position; sign: number; coins: number[]; d: number[] }>();
  const sides = [1, -1].map(() => ({ ratings: {} as Record<string, Ratings>, bodies: { ...snap.setup.bodies } as Record<string, Body> }));
  for (const spot of Object.keys(snap.onField).sort()) {
    const p = snap.onField[spot]!, name = `${spot[0]}|${p.position}`;
    let u = units.get(name);
    if (!u) units.set(name, (u = { pos: p.position, sign: spot[0] === 'o' ? 1 : -1, coins: ATTRIBUTE_KEYS.map(() => (rnd() < 0.5 ? -1 : 1)), d: ATTRIBUTE_KEYS.map(() => 0) }));
    const base = (snap.setup.ratings?.[spot] ?? p.ratings) as Ratings, body = snap.setup.bodies?.[spot];
    const men = [1, -1].map(() => ({ r: { ...base } as Ratings, b: body ? { ...body } : null }));
    for (let k = 0; k < ATTRIBUTE_KEYS.length; k++) {
      const key = ATTRIBUTE_KEYS[k]!, c = u.coins[k]!;
      if (isBodyKey(key)) {
        if (!body) continue;
        men.forEach((m, j) => { m.b![key] = body[key] + (j ? -c : c) * cfg.step[key]; });
        u.d[k]! += men[0]!.b![key] - men[1]!.b![key];
      } else if (typeof base[key] === 'number') {
        men.forEach((m, j) => { m.r[key] = Math.min(map.max, Math.max(map.min, base[key] + (j ? -c : c) * cfg.step.rating * map.scale)); });
        u.d[k]! += (men[0]!.r[key] - men[1]!.r[key]) / map.scale;
      }
    }
    sides.forEach((s, j) => { s.ratings[spot] = men[j]!.r; if (men[j]!.b) s.bodies[spot] = men[j]!.b!; });
  }
  const [a, b] = sides.map((s) => worth(snap, series, { ...snap.setup, ...s }));
  // A pair with a play that never ended says nothing.
  if (a === null || a === undefined || b === null || b === undefined) return 0;
  const paid = (a ? 1 : 0) + (b ? 1 : 0);
  run.paid += paid;
  for (const u of units.values()) {
    const c = cellsOf(run, u.pos), v = u.sign * (a - b);
    [...u.d, u.d.reduce((s, d, k) => s + d * sharesOf(u.pos)[k]!, 0)].forEach((d, k) => { const x = c[k]!; x[0] += weight * d * d; x[1] += weight * d * v; x[2] += (weight * d * v) ** 2; });
  }
  return paid;
}
const cellsOf = (run: Run, pos: Position): Cell[] => { let c = run.cells.get(pos); if (!c) run.cells.set(pos, (c = Array.from({ length: WHOLE + 1 }, () => [0, 0, 0] as Cell))); return c; };

export interface TraitInput {
  franchise: FranchiseState;
  /** The league's sim settings with its rules merged in. */
  ruled: LeagueSimConfig;
  /** The rulebook alone (`LeagueWorld.rules`). */
  rules: DeepPartial<GameConfig>;
  /** The engine settings of `ruled` had the league changed no physics (`standardPhysics`): what its physics are practiced against. */
  plain?: DeepPartial<GameConfig> | undefined;
  coaching?: Coaching | undefined;
  tendencies?: Record<PlayerId, Tendencies> | undefined;
  /** The season before's practice: added to where it was under the same rules. */
  before?: TraitState | undefined;
}

/** What a practice is about: the league's house rules, or the physics it changed. */
export type Practiced = 'rules' | 'physics';

const emptyRun = (): Run => ({ cells: new Map(), snaps: 0, paid: 0, kinds: {}, hit: [0, 0, 0], miss: [0, 0, 0], paying: 0 });

/**
 * Will this rule miss `minPaid` payments by `maxSnaps` even if it has been unlucky so far? Payments come in clumps (one
 * snap can pay in several replays), so it is the snaps that paid that are counted: two spreads and one more than were
 * seen, each paying as many times as they have (three, before any has).
 */
export const paysTooSeldom = (r: { snaps: number; paying: number; paid: number }, cfg: Pick<Config, 'maxSnaps' | 'minPaid'>): boolean =>
  ((r.paying + 2 * Math.sqrt(r.paying + 1) + 1) * (r.paying ? r.paid / r.paying : 3) * cfg.maxSnaps) / r.snaps < cfg.minPaid;

/** Practice the league's house rules (or, `what`, its physics) for `year`, a snap at a time (yields the share done); undefined with none. Seeded: the same league and rules give the same answer. */
export function* practicingTraits(input: TraitInput, year: number, cfg: Config = DEFAULT_USAGE_CONFIG.traits, what: Practiced = 'rules'): Generator<number, TraitState | undefined, void> {
  const key = what === 'rules' ? traitKey(input.rules) : physicsKey(input.rules);
  if (!key || !cfg.enabled) return undefined;
  const { franchise, ruled } = input, ids = franchise.league.teams.map((t) => t.id);
  if (ids.length < 2) return undefined;
  const ctx: GameContext = withFilm({ franchise: gameFranchise(franchise), game: ruled.game, ...(input.coaching ? { coaching: input.coaching } : {}), learnBase: input.tendencies ?? {} }, newSeason(franchise, ruled));
  const m = ratingMapOf(franchise), map = { scale: m.scale, min: m.min ?? 0, max: m.max }, ep = input.coaching?.ep ?? {};
  const worth = what === 'rules' ? houseWorth(ep) : physicsWorth(ep, unbender(ruled.game.engine ?? {}, input.plain ?? {}));
  const runs: Run[] = [], snaps = input.before?.key === key && input.before.sums ? cfg.snaps : cfg.firstSnaps;
  for (let half = 0; half < 2; half++) {
    const run = emptyRun(), seedOf = (...x: (string | number)[]): number => deriveSeed(franchise.seed, 'traits', key, year, half, ...x);
    const order = [...ids].sort((a, b) => seedOf('order', a) - seedOf('order', b) || (a < b ? -1 : 1));
    // Enough snaps, and for a rule that seldom fires as many more as it takes to have paid often enough, up to the cap.
    const hopeless = (): boolean => run.snaps > 0 && run.snaps % cfg.lookEvery === 0 && paysTooSeldom(run, cfg);
    const enough = (): boolean => run.snaps >= cfg.maxSnaps || (run.snaps >= snaps && run.paid >= cfg.minPaid) || hopeless();
    for (let g = 0; !enough(); g++) {
      const n = order.length, home = order[g % n]!, away = order[(g + 1 + (Math.floor(g / n) % (n - 1))) % n]!;
      const game = startJob(ctx, { home, away, seed: seedOf('game', g), injuries: [] });
      let taken = 0, next = game.peek();
      while (next && next.kind !== 'over' && taken < cfg.snapsPerGame && !enough()) {
        const snap = next.kind === 'snap' && next.snap.kind === 'scrimmage' ? next : null, done = game.step().done;
        next = done ? null : game.peek();
        if (snap) {
          taken++;
          run.snaps++;
          const def = snap.snap.config.plays.entries.find((e) => e.id === snap.snap.playId)?.type ?? 'pass';
          run.kinds[def] = (run.kinds[def] ?? 0) + 1;
          // A snap the rules ruled on (the series after it says so) is replayed more than the rest; its replays together
          // count as one snap, so what is found is worth what it is worth over all of football, not only where the rule fires.
          const hit = what === 'rules' && (next?.series.last?.houseRule ?? -1) >= 0, line = hit ? run.hit : run.miss, draws = hit ? cfg.hitDraws : 1;
          line[0]++;
          const paidBefore = run.paid;
          for (let r = 0; r < draws; r++) { line[1] += 2; line[2] += pair(run, snap.snap, snap.series, seedOf('pair', g, snap.n, r), worth, map, cfg, 1 / draws); }
          if (run.paid > paidBefore) run.paying++;
          yield (half + Math.min(1, run.snaps / snaps)) / 2;
        }
      }
      if (!taken) break;
    }
    runs.push(run);
    // Both runs have to show a trait: with nothing from other seasons, a rule one run gave up on is not worth a second.
    if (run.snaps < snaps && !input.before?.sums) { runs.push(emptyRun()); break; }
  }
  // The seasons before, under the same rules, fade and add up: a rule that stands is known better every year.
  const before = input.before?.key === key ? input.before.sums : undefined;
  if (before) runs.forEach((run, half) => { for (const [pos, cells] of Object.entries(before[half] ?? {}) as [Position, number[]][]) { const c = cellsOf(run, pos); if (cells.length === c.length * 3) c.forEach((x, i) => { x[0] += cells[i * 3]! * cfg.memory; x[1] += cells[i * 3 + 1]! * cfg.memory; x[2] += cells[i * 3 + 2]! * cfg.memory; }); } });
  return found(runs as [Run, Run], input.franchise, key, year, cfg);
}

/** What both runs show: the same way, each `minZ` of its own standard errors clear. The worth is the two read together. */
function found([a, b]: [Run, Run], franchise: FranchiseState, key: string, year: number, cfg: Config): TraitState {
  const kinds: Record<string, number> = {}, by: TraitState['by'] = {}, whole: TraitState['whole'] = {};
  /** The worth both runs agree on, in millionths; 0 where they don't. */
  const both = (p: Cell, q: Cell): number => {
    const [u, v] = [p, q].map((c) => (c[2] > 0 ? c[1] / Math.sqrt(c[2]) : 0)) as [number, number];
    const w = (p[1] + q[1]) / Math.sqrt(p[2] + q[2] || 1);
    return Math.abs(u) < cfg.minEach || Math.abs(v) < cfg.minEach || u * v <= 0 || Math.abs(w) < cfg.minZ ? 0 : Math.round((1e6 * (p[1] + q[1])) / (p[0] + q[0]));
  };
  for (const r of [a, b]) for (const [k, n] of Object.entries(r.kinds)) kinds[k] = (kinds[k] ?? 0) + n;
  const rostered = Object.values(franchise.rosters).flatMap((r) => r.active).map((id) => franchise.players[id]!).filter(Boolean);
  for (const pos of [...a.cells.keys()].sort()) {
    const x = a.cells.get(pos)!, y = b.cells.get(pos);
    if (!y) continue;
    const men = rostered.filter((p) => p.position === pos);
    ATTRIBUTE_KEYS.forEach((k: AttributeKey, i) => {
      const w = men.length ? both(x[i]!, y[i]!) : 0;
      if (w) (by[pos] ??= {})[k] = { w, mean: Math.round((100 * men.reduce((s, p) => s + featuresOf(p, [k])[0]!, 0)) / men.length) / 100 };
    });
    const w = both(x[WHOLE]!, y[WHOLE]!);
    if (w) whole[pos] = w;
  }
  // Given up on after one run: nothing to add to, so the next season starts afresh.
  if (cfg.trace) cfg.trace({ a, b });
  return { version: 1, key, year, snaps: a.snaps + b.snaps, kinds, paid: a.paid + b.paid, by, whole, ...(b.snaps ? { sums: [a, b].map((r) => Object.fromEntries([...r.cells].map(([p, c]) => [p, c.flatMap((x) => x.map((v) => Math.round(v * 100) / 100))]))) as NonNullable<TraitState['sums']> } : {}) };
}

export function practiceTraits(input: TraitInput, year: number, cfg: Config = DEFAULT_USAGE_CONFIG.traits, what: Practiced = 'rules'): TraitState | undefined {
  const run = practicingTraits(input, year, cfg, what);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}
