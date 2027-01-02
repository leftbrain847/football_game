/**
 * The men learn together on the core plays (docs/learned_stages.md). They come with what their drills taught them and
 * go on learning the same way: same learner, same pay, same share of random tries, a quarter of the snaps against a
 * side that still has only its drills. Every man of a matchup shares one mind, as in the drills.
 */
import { DEFAULT_GAME_CONFIG, nextFloat, resolveConfig, step, type Body, type PlayState, type PlaySetup, type Ratings, type ResolvedConfig } from '../../../../engine/src';
import { CORE_PLAYS, coreLayer, lineUpCore, type CoreDefenseId, type CorePart } from '../core_plays';
import { SIDES, type Assignment, type Side } from '../drill';
import { DRILLS } from '../drills';
import { engineLayers } from '../layers';
import { LEARN, Learner } from '../learn';
import { copyNet, type Net } from '../net';
import { outcomeOf, type MatchupId } from '../record';
import { COACH, rateAt, wanderAt, type CoachConfig, type Nets } from '../session';
import { GOALS, drawSituation, goalSituation, type Situation } from '../situation';
import { brainDriver, playRep } from '../rep';
import { GOALS_ONLY, lessonAt, PAID } from '../training';
import { IN_PLAY } from './in_play';
import { Team, type Learned } from './team';

export type Library = Partial<Record<MatchupId, Nets>>;
/** One snap: the play, who is on the field, the call, the situation, and the seed that draws the men. */
export interface Snap { play: string; part: CorePart; defense: CoreDefenseId; sit: Situation; seed: number }
/**
 * What is practiced: the six passes, the inside run and the toss. `parts` in turn: passes without the lines three times in
 * four, else all 22; runs with only the lines one time in four (J, 05:10), else with the linebackers or all 22: with only
 * the lines nobody is out wide, and a back who practiced mostly there ran round everyone (lane RP, 2027-01-02).
 */
const PARTS: Record<'pass' | 'run', readonly CorePart[]> = { pass: ['no_lines', 'no_lines', 'no_lines', 'full'], run: ['lines', 'lines_backers', 'full', 'lines_backers'] };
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

/** How the men practice together. */
export interface PracticeConfig {
  /** The share of men who try things at random on a snap (each as often as `wanderAt` says); the rest play what they think best, so nobody learns to play among men doing anything at all. */
  few: number;
  /** Drill reps beside every snap, the six drills in turn: what his drill taught him is kept while he learns his part of a play. */
  drillReps: number;
  /** The most a step of learning goes: these men know their drills already. */
  rate: number;
}
export const PRACTICE: PracticeConfig = { few: 0.25, drillReps: 1, rate: 2e-4 };
const IDS = Object.keys(IN_PLAY) as MatchupId[];

export class TeamCoach {
  reps = 0;
  readonly minds: Library;
  private was: Library;
  private learners = new Map<Net, Learner>();
  private rng: number;
  private due = new Map<Net, number>();
  epa = 0;
  /** `had`: the practice reps the minds come with. */
  constructor(readonly seed: number, start: Library, readonly had: number, readonly c: CoachConfig = COACH, readonly p: PracticeConfig = PRACTICE) {
    this.was = start;
    this.minds = Object.fromEntries(Object.entries(start).map(([m, n]) => [m, { back: copyNet(n.back), tackler: copyNet(n.tackler) }]));
    for (const n of Object.values(this.minds)) for (const side of SIDES) this.learners.set(n[side], new Learner(n[side], side, { ...LEARN, keep: c.keep, rate: c.rate, refresh: 200 }));
    this.rng = (Math.imul(seed + 11, 0x9e3779b1) ^ had) >>> 0;
  }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };
  /** One snap, everyone learning but the side that plays as it came, and the drill reps beside it. */
  snap(): void {
    const at = this.had + this.reps, x = snapAt(this.reps, this.seedOf()), old = this.old();
    const of = (_id: string, side: Side): Learned => ({ ask: PAID[Math.min(PAID.length - 1, Math.floor(this.draw() * PAID.length))] as Assignment, wander: side === old || this.draw() >= this.p.few ? 0 : wanderAt(at, this.c), learns: side !== old, mind: (m, d) => (side === old ? this.was : this.minds)[m]?.[d] ?? null });
    const r = playSnap(x, of, this.draw), busy = new Set<Net>();
    this.epa += r.epa;
    for (const t of r.team.stretches) { const net = this.minds[t.matchup]![t.side]; this.learners.get(net)!.add(t.trace); busy.add(net); }
    this.study(busy, at);
    for (let k = 0; k < this.p.drillReps; k++) this.drill(this.reps * this.p.drillReps + k, at);
    this.reps++;
  }
  /** A rep of one of the drills, as in the long training. */
  private drill(n: number, at: number): void {
    const m = IDS[n % IDS.length]!, d = DRILLS.find((x) => x.id === IN_PLAY[m]?.drill.id), minds = this.minds[m], was = this.was[m];
    if (!d || !minds || !was) return;
    const { sit, asks } = lessonAt(Math.floor(n / IDS.length) + GOALS_ONLY * 2, d), seed = this.seedOf(), old = this.old();
    const r = playRep(seed, d.draw(seed, sit), (c) => { const man = (s: Side) => brainDriver((s === old ? was : minds)[s], c, seed, s === old ? 0 : wanderAt(at, this.c), this.draw); return { back: man('back'), tackler: man('tackler') }; }, asks, d);
    const busy = new Set<Net>();
    for (const s of SIDES) if (s !== old) { this.learners.get(minds[s])!.add(r.driver.traces[s]); busy.add(minds[s]); }
    this.study(busy, at);
  }
  private seedOf(): number { return Math.floor(this.draw() * 0xffffffff); }
  private old(): Side | null { return this.draw() < this.c.old ? SIDES[this.draw() < 0.5 ? 0 : 1]! : null; }
  private study(busy: ReadonlySet<Net>, at: number): void {
    for (const net of busy) {
      const l = this.learners.get(net)!;
      l.adam.rate = Math.min(this.p.rate, rateAt(at, this.c));
      let n = (this.due.get(net) ?? 0) + (at < this.c.earlyReps ? this.c.earlySteps : this.c.steps);
      for (; n >= 1; n--) l.step(this.draw);
      this.due.set(net, n);
    }
  }
}
