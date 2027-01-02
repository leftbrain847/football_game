/**
 * The learned drill (docs/decisions/learned_matchups.md). Both men start with nothing: every option worth 0 and no
 * assignment, so they stand there. You give each an assignment (a goal, never how to reach it) and practice; you watch
 * what each thinks his options are worth. `Coach` is the learning (a worker runs it on your phone, a script runs the long
 * ones); `LearnedSession` is the rep on your screen. A rep is always played with minds that don't change during it.
 * No DOM, no storage.
 */
import { nextFloat, step, type PlayerInput, type PlayState } from '../../../engine/src';
import { decide, rollFor, type Look } from './brain';
import { ASSIGNMENTS, SIDES, inputsOf, lineUp, sceneFor, type Assignment, type Assignments, type Drill, type Pair, type RepSpec, type Scene, type Sent, type Side } from './drill';
import { OKLAHOMA } from './drills/oklahoma';
import { Learner, LEARN } from './learn';
import type { LearnedSeat } from './matchup';
import { copyNet, forward, newNet, packNet, scratchOf, unpackNet, type Net, type PackedNet } from './net';
import { brainDriver, playRep, RepDriver, type Chooser, type Trace } from './rep';
import type { Situation } from './situation';

export { SIDES } from './drill';
export type Nets = Record<Side, Net>;

export interface CoachConfig {
  hidden: number; keep: number; rate: number;
  /** How often he tries something at random: this much at his first rep, falling to `least` by `settled` reps. */
  first: number; least: number; settled: number;
  /** Learning steps a practice rep: more while there is little to go over. */
  steps: number; earlySteps: number; earlyReps: number;
  /** Steps spent on a rep you just saw, by itself. */
  repSteps: number;
  /** He is saved as he was at these many reps. */
  stages: readonly number[];
  /** The long training only (`Coach.plan`). `old`: the share of reps one of the two is as he was at an earlier stage, the empty one too, and only the other learns: without it a man forgets how to beat those he no longer meets. `rateLast`: what the learning rate falls to, evenly, by the last stage. */
  old: number; rateLast: number;
  /** A point of the curve is this many practice reps. */
  curveReps: number;
}
export const COACH: CoachConfig = { hidden: 48, keep: 60_000, rate: 1e-3, first: 0.6, least: 0.08, settled: 4000, steps: 1.2, earlySteps: 3, earlyReps: 1500, repSteps: 10, stages: [0, 100, 1000, 5000, 20_000], curveReps: 50, old: 0.25, rateLast: 2e-4 };

export interface Stage { reps: number; back: PackedNet; tackler: PackedNet }
/** The option whose worth a rep moved most for a man, on average over what he saw in it. */
export interface Lesson { option: number; from: number; to: number }
/** What the phone keeps between visits. */
export interface Kept { version: number; seed: number; reps: number; asks: Assignments; stages: Stage[]; now: Stage; curve: number[];
  /** The trained level each man was last set to (`Coach.load`), his reps before the count began, and his own mind put by meanwhile. */
  level?: Partial<Record<Side, number>>; base?: Partial<Record<Side, number>>; own?: Partial<Record<Side, { mind: PackedNet; had: number }>> }
export const KEPT_VERSION = 3;

const fits = (n: Net | null, side: Side, d: Drill): n is Net => !!n && n.inputs === inputsOf(d) && n.outputs === d.options[side].length;

/** Two new minds from a seed. */
export function freshNets(seed: number, hidden = COACH.hidden, d: Drill = OKLAHOMA): Nets {
  let r = (seed * 7919) >>> 0;
  const draw = (): number => { const x = nextFloat(r); r = x.state; return x.value; };
  return { back: newNet(inputsOf(d), hidden, d.options.back.length, draw), tackler: newNet(inputsOf(d), hidden, d.options.tackler.length, draw) };
}
/** One man's mind out of a stage, or null when it isn't this drill's. */
export const mindOf = (p: PackedNet | undefined, side: Side, d: Drill): Net | null => { const n = p ? unpackNet(p) : null; return fits(n, side, d) ? n : null; };
const unpackStage = (s: Stage, d: Drill): Nets | null => { const back = mindOf(s.back, 'back', d), tackler = mindOf(s.tackler, 'tackler', d); return back && tackler ? { back, tackler } : null; };
/** Trained stages as a file holds them, smallest first; anything that isn't this drill's is left out. */
export function readStages(v: unknown, d: Drill): Stage[] {
  const list = Array.isArray(v) ? v : (v as { stages?: unknown } | null)?.stages;
  if (!Array.isArray(list)) return [];
  return (list as Stage[]).filter((s) => { try { return !!s && typeof s.reps === 'number' && !!unpackStage(s, d); } catch { return false; } }).sort((a, b) => a.reps - b.reps);
}
/** Something stored, if it is whole and from this version; else null (they start from zero). */
export function readKept(v: unknown, d: Drill = OKLAHOMA): Kept | null {
  const k = v as Kept | null;
  try { return k && k.version === KEPT_VERSION && Array.isArray(k.stages) && Array.isArray(k.curve) && unpackStage(k.now, d) && k.stages.every((s) => unpackStage(s, d)) ? k : null; } catch { return null; }
}

/** How often a man tries things at random after `reps` of practice. */
export const wanderAt = (reps: number, c: CoachConfig = COACH): number => Math.max(c.least, c.first * (1 - reps / c.settled));
/** How far a step of learning goes after `reps` of the long training. */
export const rateAt = (reps: number, c: CoachConfig = COACH): number => c.rate + (c.rateLast - c.rate) * Math.min(1, reps / c.stages[c.stages.length - 1]!);

export class Coach {
  nets: Nets; reps: number; asks: Assignments; stages: Stage[]; curve: number[];
  /** Practice reps still to run. */
  left = 0;
  goal: Situation | null = null;
  learn: Record<Side, boolean> = { back: true, tackler: true };
  /** A rep's situation and assignments drawn for it instead of `goal` and `asks` (the long training: every goal, every share). */
  plan: ((draw: () => number) => { sit: Situation | null; asks: Assignments }) | null = null;
  level: Partial<Record<Side, number>>; private base: Partial<Record<Side, number>>; private own: NonNullable<Kept['own']>;
  private learners: Record<Side, Learner>;
  private made = 0; private counted = 0; private due = 0;
  private rng: number;
  constructor(readonly seed: number, kept: Kept | null = null, readonly c: CoachConfig = COACH, readonly drill: Drill = OKLAHOMA) {
    this.nets = (kept && unpackStage(kept.now, drill)) || freshNets(seed, c.hidden, drill);
    this.reps = kept?.reps ?? 0;
    this.level = { ...kept?.level }; this.base = { ...kept?.base }; this.own = { ...kept?.own };
    this.asks = { ...(kept?.asks ?? { back: 'none', tackler: 'none' }) };
    this.stages = kept ? [...kept.stages] : [this.stage()];
    this.curve = kept ? [...kept.curve] : [];
    this.rng = (Math.imul(seed + 1, 0x9e3779b1) ^ this.reps) >>> 0;
    this.learners = { back: this.learner('back'), tackler: this.learner('tackler') };
  }
  private learner(side: Side): Learner { return new Learner(this.nets[side], side, { ...LEARN, keep: this.c.keep, rate: this.c.rate, refresh: 200 }); }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };
  stage(): Stage { return { reps: this.reps, back: packNet(this.nets.back), tackler: packNet(this.nets.tackler) }; }
  save(): Kept { return { version: KEPT_VERSION, seed: this.seed, reps: this.reps, asks: this.asks, stages: this.stages, now: this.stage(), curve: this.curve, ...(SIDES.some((s) => s in this.level || s in this.base) ? { level: { ...this.level }, base: { ...this.base }, own: { ...this.own } } : {}) }; }
  /** Reps this man has behind him: a trained level's and what he did since. */
  had(side: Side): number { return Math.max(0, (this.base[side] ?? 0) + this.reps); }
  /** He becomes a trained mind of so many reps, and learns on from there if his learning is on; null: his own again. */
  load(side: Side, level: { reps: number; mind: PackedNet } | null): void {
    const own = this.own[side], to = level ? mindOf(level.mind, side, this.drill) : own ? mindOf(own.mind, side, this.drill) : null;
    if (!to) return;
    if (level) {
      if (!own) this.own[side] = { mind: packNet(this.nets[side]), had: this.had(side) };
      this.level[side] = level.reps; this.base[side] = level.reps - this.reps;
    } else { this.base[side] = own!.had - this.reps; delete this.own[side]; delete this.level[side]; }
    this.nets = { ...this.nets, [side]: to };
    this.learners[side] = this.learner(side);
  }

  /** A man's new assignment: what he knows stays, what he was paid for the old one is dropped. */
  ask(asks: Assignments): void {
    // A man who sees his share keeps what he has: each look was paid by the share he saw in it.
    if (!this.drill.strength) for (const s of SIDES) if (asks[s] !== this.asks[s]) this.learners[s].forget();
    this.asks = { ...asks };
  }
  /** Who learns now. A man with no assignment has nothing to learn from. */
  private learns(side: Side, asks = this.asks): boolean { return this.learn[side] && asks[side] !== 'none'; }

  /** A rep that was played on the screen: each man goes over it by itself, and what moved most is his lesson. */
  saw(traces: Record<Side, Trace>): Partial<Record<Side, Lesson>> {
    const out: Partial<Record<Side, Lesson>> = {};
    for (const side of SIDES) {
      const t = traces[side];
      if (!this.learns(side) || t.n === 0) continue;
      const l = this.learners[side], was = means(this.nets[side], t);
      l.add(t);
      for (let i = 0; i < this.c.repSteps; i++) l.step(this.draw, t.n);
      const is = means(this.nets[side], t);
      let best = -1;
      for (let o = 0; o < was.length; o++) if (!Number.isNaN(was[o]!) && (best < 0 || Math.abs(is[o]! - was[o]!) > Math.abs(is[best]! - was[best]!))) best = o;
      if (best >= 0) out[side] = { option: best, from: was[best]!, to: is[best]! };
    }
    if (SIDES.some((s) => out[s])) this.count(1);
    return out;
  }
  private count(n: number): void {
    this.reps += n;
    if (this.c.stages.some((s) => s > 0 && this.reps >= s && this.reps - n < s)) this.stages.push(this.stage());
  }
  /** One of the two as he was at an earlier stage, now and then. */
  private earlier(): { side: Side; net: Net } | null {
    if (this.draw() >= this.c.old) return null;
    const side = SIDES[this.draw() < 0.5 ? 0 : 1]!, at = this.stages[Math.floor(this.draw() * this.stages.length)]!, net = mindOf(at[side], side, this.drill);
    return net && { side, net };
  }
  /** Run what is left of the practice until `until()` says stop. */
  run(until: () => boolean): void {
    while (this.left > 0 && !until()) {
<<<<<<< HEAD
      const was = this.plan ? this.earlier() : null, learns = (side: Side): boolean => was?.side !== side && this.learns(side, asks);
      const seed = Math.floor(this.draw() * 0xffffffff), p = this.plan?.(this.draw), asks = p?.asks ?? this.asks, rep = this.drill.draw(seed, p ? p.sit : this.goal);
      const d = (side: Side, c: Scene): Chooser => brainDriver(was?.side === side ? was.net : this.nets[side], c, seed, learns(side) ? wanderAt(this.had(side), this.c) : 0, this.draw);
      const x = playRep(seed, rep, (c) => ({ back: d('back', c), tackler: d('tackler', c) }), asks, this.drill);
      for (const side of SIDES) if (learns(side)) this.learners[side].add(x.driver.traces[side]);
      if (this.plan) for (const side of SIDES) this.learners[side].adam.rate = rateAt(this.had(side), this.c);
      for (this.due += this.reps < this.c.earlyReps ? this.c.earlySteps : this.c.steps; this.due >= 1; this.due--) for (const side of SIDES) if (learns(side)) this.learners[side].step(this.draw);
=======
      const seed = Math.floor(this.draw() * 0xffffffff), p = this.plan?.(this.draw), asks = p?.asks ?? this.asks, rep = this.drill.draw(seed, p ? p.sit : this.goal);
      const d = (side: Side, c: Scene): Chooser => brainDriver(this.nets[side], c, seed, this.learns(side, asks) ? wanderAt(this.had(side), this.c) : 0, this.draw);
      const x = playRep(seed, rep, (c) => ({ back: d('back', c), tackler: d('tackler', c) }), asks, this.drill);
      for (const side of SIDES) if (this.learns(side, asks)) this.learners[side].add(x.driver.traces[side]);
      for (this.due += this.reps < this.c.earlyReps ? this.c.earlySteps : this.c.steps; this.due >= 1; this.due--) for (const side of SIDES) if (this.learns(side, asks)) this.learners[side].step(this.draw);
>>>>>>> origin/main
      this.made += x.made ? 1 : 0;
      if (++this.counted >= this.c.curveReps) { this.curve.push(Math.round((100 * this.made) / this.counted)); this.made = this.counted = 0; }
      this.left--;
      if (SIDES.some((s) => this.learns(s, asks))) this.count(1);
    }
  }
}

/** What he thinks each option is worth, on average over the looks of a rep it was open in. */
function means(net: Net, t: Trace): number[] {
  const s = scratchOf(net), sum = new Array<number>(net.outputs).fill(0), n = new Array<number>(net.outputs).fill(0);
  for (let i = 0; i < t.n; i++) { const q = forward(net, t.seen, i * net.inputs, s); for (let o = 0; o < net.outputs; o++) if (t.open[i]! & (1 << o)) { sum[o]! += q[o]!; n[o]!++; } }
  return sum.map((v, o) => (n[o] ? v / n[o]! : NaN));
}

export const SPEEDS = [1, 2, 4] as const;
export interface LearnedSettings {
  seat: LearnedSeat;
  asks: Assignments;
  learn: Record<Side, boolean>;
  /** One of the drill's goals, or `any`: any situation at all, a new one each rep. */
  goal: number | 'any';
  speed: number;
  /** The same two men every rep. */
  same: boolean;
  /** A saved stage to play as (an index into `Kept.stages`), or null: as they are now. */
  stage: number | null;
}
export const DEFAULT_LEARNED: LearnedSettings = { seat: 'watch', asks: { back: 'none', tackler: 'none' }, learn: { back: true, tackler: true }, goal: 4, speed: 1, same: true, stage: null };

/** Read settings someone stored: anything unknown falls back to the default. */
export function readLearned(v: unknown, d: Drill = OKLAHOMA): LearnedSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<LearnedSettings>, D = DEFAULT_LEARNED, goals: readonly unknown[] = d.goals;
  // Shares of his job are for a man who sees them.
  const asks: readonly string[] = d.strength ? ASSIGNMENTS : ['none', 'line', 'epa'];
  const ask = (s: Side): Assignment => (typeof o.asks?.[s] === 'string' && asks.includes(o.asks[s]) ? o.asks[s] : D.asks[s]);
  const on = (s: Side): boolean => (typeof o.learn?.[s] === 'boolean' ? o.learn[s] : D.learn[s]);
  return {
    seat: o.seat === 'carry' || o.seat === 'tackle' || o.seat === 'watch' ? o.seat : D.seat,
    asks: { back: ask('back'), tackler: ask('tackler') }, learn: { back: on('back'), tackler: on('tackler') },
    goal: o.goal === 'any' || goals.includes(o.goal) ? o.goal! : d.goals.includes(D.goal as number) ? D.goal : d.goals[0]!,
    speed: (SPEEDS as readonly number[]).includes(o.speed as number) ? o.speed! : D.speed,
    same: typeof o.same === 'boolean' ? o.same : D.same,
    stage: null,
  };
}

/** A rep as it can be played again exactly (`replayRep`): its seed (which draws the men), your inputs at their engine ticks, and what each mind picked at each look (one letter a look). */
export interface RepRecord { seed: number; seat: LearnedSeat; asks: Assignments; sit: Situation; yards: number; epa: number; yours: [number, PlayerInput][]; picks: Record<Side, string> }
/** What the share sheet sends. */
export interface SentReps { kind: string; version: number; seed: number; practiced: number; reps: RepRecord[] }
const yourSide = (seat: LearnedSeat): Side | null => (seat === 'carry' ? 'back' : seat === 'tackle' ? 'tackler' : null);

/** The same rep again, both men's looks written down as when it was played. */
export function replayRep(r: RepRecord, drill: Drill = OKLAHOMA): { state: PlayState; traces: Record<Side, Trace> } {
  const y = yourSide(r.seat), at = { back: 0, tackler: 0 }, scene = sceneFor(drill, r.sit, r.asks), { config } = scene;
  const said = (side: Side): Chooser | null => (side === y ? null : () => Math.max(0, r.picks[side].charCodeAt(at[side]++) - 97));
  const d = new RepDriver(scene, { back: said('back'), tackler: said('tackler') }, r.asks);
  let s = lineUp(drill, config, drill.setup(config, r.seed, drill.draw(r.seed, r.sit)));
  s = step(s, d.snap(s), config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, d.inputs(s, r.yours.filter(([t]) => t === s.tick).map(([, x]) => x)), config);
  d.end(s);
  return { state: s, traces: d.traces };
}

export interface RepStory { headline: string; detail: string; good: boolean }
/** What a man is thinking this moment. `tried`: he is trying something at random. */
export interface Mind extends Look { tried: boolean }

export class LearnedSession {
  rep = 0;
  seed: number;
  spec: RepSpec;
  nets: Nets;
  reps = 0;
  /** Reps each man has behind him, and the trained level he was set to, if any. */
  had: Partial<Record<Side, number>> = {};
  level: Partial<Record<Side, number>> = {};
  stages: Stage[] = [];
  curve: number[] = [];
  /** Practice reps still running. */
  left = 0;
  mind: Partial<Record<Side, Mind>> = {};
  readonly played: RepRecord[] = [];
  tally: { made: boolean; epa: number }[] = [];
  private driver: RepDriver | null = null;
  private log: [number, PlayerInput][] = [];
  private picks: Record<Side, string> = { back: '', tackler: '' };
  private rng: number;
  constructor(readonly settings: LearnedSettings, start: number, nets: Nets, readonly drill: Drill = OKLAHOMA) {
    this.nets = nets;
    this.seed = start >>> 0;
    this.rng = (start ^ 0x6d2b79f5) >>> 0;
    this.spec = this.drill.draw(this.seed, this.goal);
  }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };
  get yours(): Side | null { return yourSide(this.settings.seat); }
  get goal(): Situation | null { return this.settings.goal === 'any' ? null : this.drill.goal(this.settings.goal); }
  get pair(): Pair { return this.spec.pair; }
  get scene(): Scene { return sceneFor(this.drill, this.spec.sit, this.settings.asks); }
  private get playing(): Nets { const st = this.settings.stage === null ? undefined : this.stages[this.settings.stage]; return (st && unpackStage(st, this.drill)) || this.nets; }

  /** The next rep: its men, its situation, and the minds as they are now. */
  begin(): void {
    this.rep++;
    if (!this.settings.same || this.rep === 1) this.seed = (this.seed + 0x9e3779b9) >>> 0;
    this.line();
  }
  /** The same rep lined up again (a setting changed before the snap). */
  line(): void {
    const S = this.settings, y = this.yours, nets = this.playing;
    this.spec = this.drill.draw(this.seed, this.goal);
    const scene = this.scene;
    this.picks = { back: '', tackler: '' };
    this.mind = {};
    const d = (side: Side): Chooser | null => {
      const tries = side !== y && S.stage === null && S.learn[side] && S.asks[side] !== 'none' ? wanderAt(this.had[side] ?? this.reps) : 0;
      if (side === y) return null;
      const b = brainDriver(nets[side], scene, this.seed, tries, this.draw, (l, tried) => { this.mind[side] = { ...l, option: l.option, tried }; });
      return (s, x, last) => { const o = b(s, x, last); this.mind[side]!.option = o; this.picks[side] += String.fromCharCode(97 + o); return o; };
    };
    this.driver = new RepDriver(scene, { back: d('back'), tackler: d('tackler') }, S.asks);
    this.log = [];
  }
  inputs(s: PlayState, yours: readonly PlayerInput[]): Sent[] {
    // Lined up before the last practice ended: he plays with what he knows at the snap.
    if (yours.some((i) => i.type === 'snap')) this.line();
    if (s.phase !== 'presnap') for (const i of yours) this.log.push([s.tick, i]);
    const out = this.driver!.inputs(s, yours), y = this.yours;
    // Your own man's mind is shown too: what he would be thinking in your shoes.
    if (y && this.drill.live(s)) this.mind[y] = { ...decide(this.playing[y], s, this.scene, y, rollFor(this.seed, s.tick, y), null), option: -1, tried: false };
    return out;
  }
  /** The whistle: the rep is told and kept to send; its looks are for the coach (`Coach.saw`). */
  end(s: PlayState): { story: RepStory; traces: Record<Side, Trace> } {
    const d = this.driver!, y = this.yours;
    d.end(s);
    const sit = this.spec.sit, men = this.drill.men(s), told = this.drill.tell(s, sit, men), { made, yards } = told, epa = this.drill.epa(s, sit, men);
    this.tally.push({ made, epa });
    this.played.push({ seed: this.seed, seat: this.settings.seat, asks: { ...this.settings.asks }, sit, yards, epa, yours: this.log, picks: this.picks });
    const stood = SIDES.every((x) => x !== y && [...this.picks[x]].every((c) => c === 'a'));
    const headline = stood ? 'Nobody moved' : told.headline;
    const detail = stood ? 'Nothing is worth anything to them yet' : `${told.detail} · ${epa >= 0 ? '+' : ''}${epa.toFixed(1)} EPA`;
    return { story: { headline, detail, good: y === 'tackler' ? !made : made }, traces: d.traces };
  }
  /** The reps you played yourself, to send. */
  toSend(seed: number): SentReps | null {
    const reps = this.played.filter((r) => r.seat !== 'watch');
    return reps.length ? { kind: this.drill.id, version: KEPT_VERSION, seed, practiced: this.reps, reps } : null;
  }
}

/** Learned Oklahoma's panel lines. */
export const MIND_ROWS = OKLAHOMA.rows;
export { copyNet };
