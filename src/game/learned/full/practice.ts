/**
 * The men learn together on the core plays (docs/learned_stages.md). They come with what their drills taught them and
 * go on learning the same way: same learner, same pay, same share of random tries, a quarter of the snaps against a
 * side that still has only its drills. Every man of a matchup shares one mind, as in the drills.
 */
import { DEFAULT_GAME_CONFIG, nextFloat, resolveConfig, step, type Body, type PlayState, type PlaySetup, type Ratings, type ResolvedConfig } from '../../../../engine/src';
import { CORE_PLAYS, coreLayer, lineUpCore, type CoreDefenseId, type CorePart } from '../core_plays';
import { SIDES, type Assignment, type Side } from '../drill';
import { engineLayers } from '../layers';
import { LEARN, Learner } from '../learn';
import { copyNet, type Net } from '../net';
import { outcomeOf, type MatchupId } from '../record';
import { COACH, rateAt, wanderAt, type CoachConfig, type Nets } from '../session';
import { GOALS, drawSituation, goalSituation, type Situation } from '../situation';
import { PAID } from '../training';
import { Team, type Learned } from './team';

export type Library = Partial<Record<MatchupId, Nets>>;
/** One snap: the play, who is on the field, the call, the situation, and the seed that draws the men. */
export interface Snap { play: string; part: CorePart; defense: CoreDefenseId; sit: Situation; seed: number }
/**
 * What is practiced: the six passes, the inside run and the toss. `parts` in turn: passes without the lines, runs with only
 * the lines (J, 05:10), runs with the linebackers too (with only the lines there is nobody left to beat past them), and one
 * time in four all 22, so the same minds hold up there.
 */
const PARTS: Record<'pass' | 'run', readonly CorePart[]> = { pass: ['no_lines', 'no_lines', 'no_lines', 'full'], run: ['lines', 'lines_backers', 'lines', 'full'] };
export const PRACTICED: readonly { play: string; parts: readonly CorePart[] }[] = CORE_PLAYS.slice(0, 8).map((p) => ({ play: p.id, parts: PARTS[p.type] }));

/** Typical bodies by position, inches and pounds; ratings are drawn on their own, as in the drills. */
const BODIES: Record<string, [number, number, number, number]> = { QB: [71, 78, 195, 245], WR: [68, 77, 165, 225], TE: [74, 79, 230, 270], RB: [67, 74, 185, 240], OL: [74, 80, 290, 340], DL: [73, 79, 250, 335], LB: [71, 77, 220, 255], CB: [68, 75, 175, 210], S: [69, 76, 185, 220] };
const RATED: readonly (keyof Ratings)[] = ['speed', 'acceleration', 'agility', 'strength', 'passBlock', 'runBlock', 'passRush', 'blockShedding', 'tackling', 'hands', 'routeRunning', 'coverage', 'awareness', 'throwPower', 'throwAccuracy', 'elusiveness', 'ballSecurity', 'jumping'];
const made = new Map<string, ResolvedConfig>();
export function snapConfig(x: Pick<Snap, 'play' | 'defense' | 'part'>): ResolvedConfig {
  const key = `${x.play}|${x.defense}|${x.part}`;
  let c = made.get(key);
  if (!c) made.set(key, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(x.play, x.defense, x.part))));
  return c;
}
/** Lined up, every man's ratings and body his own. */
export function lineUpSnap(x: Snap): PlayState {
  let r = (x.seed ^ 0x3c6ef372) >>> 0;
  const u = (): number => { const n = nextFloat(r); r = n.state; return n.value; };
  u();
  const config = snapConfig(x), at: PlaySetup = { ...x.sit, seed: x.seed }, ratings: Record<string, Partial<Ratings>> = {}, bodies: Record<string, Body> = {};
  for (const d of lineUpCore(config, at, x.play).disks) {
    ratings[d.id] = Object.fromEntries(RATED.map((k) => [k, Math.round(15 + u() * 80)]));
    const [a, b, c, e] = BODIES[d.role] ?? BODIES.WR!;
    bodies[d.id] = { heightIn: Math.round(a + u() * (b - a)), weightLb: Math.round(c + u() * (e - c)) };
  }
  return lineUpCore(config, { ...at, ratings, bodies }, x.play);
}
/** Play it with the minds given: `of(id, side)` says who each man is (null: today's AI). */
export function playSnap(x: Snap, of: (id: string, side: Side) => Learned | null, draw?: () => number): { team: Team; state: PlayState; epa: number; yards: number; how: string } {
  const config = snapConfig(x);
  let s = lineUpSnap(x);
  const men = Object.fromEntries(s.disks.flatMap((d) => { const m = of(d.id, d.side === 'offense' ? 'back' : 'tackler'); return m ? [[d.id, m]] : []; }));
  const team = new Team(config, x.sit, men, x.seed, draw);
  s = step(s, [...team.take(s), { type: 'snap' }], config);
  for (let i = 0; i < 600 && s.phase !== 'resolved'; i++) s = step(s, team.orders(s), config);
  team.end(s);
  const o = outcomeOf(s, x.sit);
  return { team, state: s, epa: o.epa, yards: o.yards, how: o.how };
}

/** Snap number `n` of the practice: every play against both calls, over and over; the drills' goals in turn, then any situation every other time round. */
export function snapAt(n: number, seed: number): Snap {
  const P = PRACTICED[n % PRACTICED.length]!, k = Math.floor(n / PRACTICED.length), round = Math.floor(k / 2), turn = Math.floor(round / P.parts.length);
  return { play: P.play, part: P.parts[round % P.parts.length]!, defense: k % 2 ? 'man' : 'zone', sit: turn % 2 ? drawSituation(seed) : goalSituation(GOALS[(turn >> 1) % GOALS.length]!), seed };
}

export class TeamCoach {
  reps = 0;
  readonly minds: Library;
  private was: Library;
  private learners = new Map<Net, Learner>();
  private rng: number;
  private due = new Map<Net, number>();
  epa = 0;
  /** `had`: the practice reps the minds come with. */
  constructor(readonly seed: number, start: Library, readonly had: number, readonly c: CoachConfig = COACH) {
    this.was = start;
    this.minds = Object.fromEntries(Object.entries(start).map(([m, n]) => [m, { back: copyNet(n.back), tackler: copyNet(n.tackler) }]));
    for (const n of Object.values(this.minds)) for (const side of SIDES) this.learners.set(n[side], new Learner(n[side], side, { ...LEARN, keep: c.keep, rate: c.rate, refresh: 200 }));
    this.rng = (Math.imul(seed + 11, 0x9e3779b1) ^ had) >>> 0;
  }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };
  /** One snap, everyone learning but the side that plays as it came. */
  snap(): void {
    const c = this.c, at = this.had + this.reps, x = snapAt(this.reps, Math.floor(this.draw() * 0xffffffff)), old: Side | null = this.draw() < c.old ? SIDES[this.draw() < 0.5 ? 0 : 1]! : null;
    const of = (_id: string, side: Side): Learned => ({ ask: PAID[Math.min(PAID.length - 1, Math.floor(this.draw() * PAID.length))] as Assignment, wander: side === old ? 0 : wanderAt(at, c), learns: side !== old, mind: (m, d) => (side === old ? this.was : this.minds)[m]?.[d] ?? null });
    const r = playSnap(x, of, this.draw);
    this.epa += r.epa;
    const busy = new Set<Learner>();
    for (const t of r.team.stretches) {
      const l = this.learners.get(this.minds[t.matchup]![t.side])!;
      l.add(t.trace);
      busy.add(l);
    }
    for (const l of busy) {
      l.adam.rate = rateAt(at, c);
      let n = (this.due.get(l.net) ?? 0) + (at < c.earlyReps ? c.earlySteps : c.steps);
      for (; n >= 1; n--) l.step(this.draw);
      this.due.set(l.net, n);
    }
    this.reps++;
  }
}
