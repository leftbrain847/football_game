/**
 * The learned drill (docs/decisions/learned_matchups.md). Both men start with nothing: every option worth 0 and no
 * assignment, so they stand there. You give each an assignment (a goal, never how to reach it) and practice; you watch
 * what each thinks his options are worth. `Coach` is the learning (a worker runs it on your phone, a script runs the long
 * ones); `LearnedSession` is the rep on your screen. A rep is always played with minds that don't change during it.
 * No DOM, no storage.
 */
import { nextFloat, step, type PlayerInput, type PlayState } from '../../../engine/src';
import { BACK_OPTIONS, DIVE, SEEN, decide, optionsOf, rollFor, wordsOf, type Look, type Side } from './brain';
import { Learner, LEARN } from './learn';
import { lineUpRep, matchupSetup, type LearnedSeat, type Pair } from './matchup';
import { drawRep, sceneOf, type RepSpec, type Scene } from './mode';
import { copyNet, forward, newNet, packNet, scratchOf, unpackNet, type Net, type PackedNet } from './net';
import { brainDriver, gainOf, playRep, RepDriver, type Assignment, type Assignments, type Chooser, type Trace } from './rep';
import { beyondOf, epaOf, GOALS, goalSituation, madeIt, type Situation } from './situation';

export const SIDES: readonly Side[] = ['back', 'tackler'];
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
  /** A point of the curve is this many practice reps. */
  curveReps: number;
}
export const COACH: CoachConfig = { hidden: 48, keep: 60_000, rate: 1e-3, first: 0.6, least: 0.08, settled: 4000, steps: 1.2, earlySteps: 3, earlyReps: 1500, repSteps: 10, stages: [0, 100, 1000, 5000, 20_000], curveReps: 50 };

export interface Stage { reps: number; back: PackedNet; tackler: PackedNet }
/** The option whose worth a rep moved most for a man, on average over what he saw in it. */
export interface Lesson { option: number; from: number; to: number }
/** What the phone keeps between visits. */
export interface Kept { version: number; seed: number; reps: number; asks: Assignments; stages: Stage[]; now: Stage; curve: number[] }
export const KEPT_VERSION = 3;

const fits = (n: Net | null, side: Side): n is Net => !!n && n.inputs === SEEN && n.outputs === optionsOf(side);

/** Two new minds from a seed. */
export function freshNets(seed: number, hidden = COACH.hidden): Nets {
  let r = (seed * 7919) >>> 0;
  const draw = (): number => { const x = nextFloat(r); r = x.state; return x.value; };
  return { back: newNet(SEEN, hidden, optionsOf('back'), draw), tackler: newNet(SEEN, hidden, optionsOf('tackler'), draw) };
}
const unpackStage = (s: Stage): Nets | null => { const back = unpackNet(s.back), tackler = unpackNet(s.tackler); return fits(back, 'back') && fits(tackler, 'tackler') ? { back, tackler } : null; };
/** Something stored, if it is whole and from this version; else null (they start from zero). */
export function readKept(v: unknown): Kept | null {
  const k = v as Kept | null;
  try { return k && k.version === KEPT_VERSION && Array.isArray(k.stages) && Array.isArray(k.curve) && unpackStage(k.now) && k.stages.every((s) => unpackStage(s)) ? k : null; } catch { return null; }
}

/** How often a man tries things at random after `reps` of practice. */
export const wanderAt = (reps: number, c: CoachConfig = COACH): number => Math.max(c.least, c.first * (1 - reps / c.settled));

export class Coach {
  nets: Nets; reps: number; asks: Assignments; stages: Stage[]; curve: number[];
  /** Practice reps still to run. */
  left = 0;
  goal: Situation | null = null;
  learn: Record<Side, boolean> = { back: true, tackler: true };
  private learners: Record<Side, Learner>;
  private made = 0; private counted = 0; private due = 0;
  private rng: number;
  constructor(readonly seed: number, kept: Kept | null = null, readonly c: CoachConfig = COACH) {
    this.nets = (kept && unpackStage(kept.now)) || freshNets(seed, c.hidden);
    this.reps = kept?.reps ?? 0;
    this.asks = { ...(kept?.asks ?? { back: 'none', tackler: 'none' }) };
    this.stages = kept ? [...kept.stages] : [this.stage()];
    this.curve = kept ? [...kept.curve] : [];
    this.rng = (Math.imul(seed + 1, 0x9e3779b1) ^ this.reps) >>> 0;
    this.learners = { back: this.learner('back'), tackler: this.learner('tackler') };
  }
  private learner(side: Side): Learner { return new Learner(this.nets[side], side, { ...LEARN, keep: this.c.keep, rate: this.c.rate, refresh: 200 }); }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };
  stage(): Stage { return { reps: this.reps, back: packNet(this.nets.back), tackler: packNet(this.nets.tackler) }; }
  save(): Kept { return { version: KEPT_VERSION, seed: this.seed, reps: this.reps, asks: this.asks, stages: this.stages, now: this.stage(), curve: this.curve }; }

  /** A man's new assignment: what he knows stays, what he was paid for the old one is dropped. */
  ask(asks: Assignments): void {
    for (const s of SIDES) if (asks[s] !== this.asks[s]) this.learners[s].forget();
    this.asks = { ...asks };
  }
  /** Who learns now. A man with no assignment has nothing to learn from. */
  private learns(side: Side): boolean { return this.learn[side] && this.asks[side] !== 'none'; }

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
  /** Run what is left of the practice until `until()` says stop. */
  run(until: () => boolean): void {
    while (this.left > 0 && !until()) {
      const seed = Math.floor(this.draw() * 0xffffffff), rep = drawRep(seed, this.goal), w = wanderAt(this.reps, this.c);
      const x = playRep(seed, rep, (c) => ({ back: brainDriver(this.nets.back, c, seed, this.learns('back') ? w : 0, this.draw), tackler: brainDriver(this.nets.tackler, c, seed, this.learns('tackler') ? w : 0, this.draw) }), this.asks);
      for (const side of SIDES) if (this.learns(side)) this.learners[side].add(x.driver.traces[side]);
      for (this.due += this.reps < this.c.earlyReps ? this.c.earlySteps : this.c.steps; this.due >= 1; this.due--) for (const side of SIDES) if (this.learns(side)) this.learners[side].step(this.draw);
      this.made += madeIt(rep.sit, x.yards) ? 1 : 0;
      if (++this.counted >= this.c.curveReps) { this.curve.push(Math.round((100 * this.made) / this.counted)); this.made = this.counted = 0; }
      this.left--;
      if (SIDES.some((s) => this.learns(s))) this.count(1);
    }
  }
}

/** What he thinks each option is worth, on average over the looks of a rep it was open in. */
function means(net: Net, t: Trace): number[] {
  const s = scratchOf(net), sum = new Array<number>(net.outputs).fill(0), n = new Array<number>(net.outputs).fill(0);
  for (let i = 0; i < t.n; i++) { const q = forward(net, t.seen, i * SEEN, s); for (let o = 0; o < net.outputs; o++) if (t.open[i]! & (1 << o)) { sum[o]! += q[o]!; n[o]!++; } }
  return sum.map((v, o) => (n[o] ? v / n[o]! : NaN));
}

export const SPEEDS = [1, 2, 4] as const;
export interface LearnedSettings {
  seat: LearnedSeat;
  asks: Assignments;
  learn: Record<Side, boolean>;
  /** Yards to the line (`GOALS`), or `any`: any down, distance and spot, a new one each rep. */
  goal: number | 'any';
  speed: number;
  /** The same two men every rep. */
  same: boolean;
  /** A saved stage to play as (an index into `Kept.stages`), or null: as they are now. */
  stage: number | null;
}
export const DEFAULT_LEARNED: LearnedSettings = { seat: 'watch', asks: { back: 'none', tackler: 'none' }, learn: { back: true, tackler: true }, goal: 4, speed: 1, same: true, stage: null };

const ASKS: readonly string[] = ['none', 'line', 'epa'];
/** Read settings someone stored: anything unknown falls back to the default. */
export function readLearned(v: unknown): LearnedSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<LearnedSettings>, D = DEFAULT_LEARNED;
  const ask = (s: Side): Assignment => (typeof o.asks?.[s] === 'string' && ASKS.includes(o.asks[s]) ? o.asks[s] : D.asks[s]);
  const on = (s: Side): boolean => (typeof o.learn?.[s] === 'boolean' ? o.learn[s] : D.learn[s]);
  return {
    seat: o.seat === 'carry' || o.seat === 'tackle' || o.seat === 'watch' ? o.seat : D.seat,
    asks: { back: ask('back'), tackler: ask('tackler') }, learn: { back: on('back'), tackler: on('tackler') },
    goal: o.goal === 'any' || (GOALS as readonly unknown[]).includes(o.goal) ? o.goal! : D.goal,
    speed: (SPEEDS as readonly number[]).includes(o.speed as number) ? o.speed! : D.speed,
    same: typeof o.same === 'boolean' ? o.same : D.same,
    stage: null,
  };
}

/** A rep as it can be played again exactly (`replayRep`): its seed (which draws the men), your inputs at their engine ticks, and what each mind picked at each look (one letter a look). */
export interface RepRecord { seed: number; seat: LearnedSeat; asks: Assignments; sit: Situation; yards: number; epa: number; yours: [number, PlayerInput][]; picks: Record<Side, string> }
/** What the share sheet sends. */
export interface SentReps { kind: 'learned_oklahoma'; version: number; seed: number; practiced: number; reps: RepRecord[] }
const yourSide = (seat: LearnedSeat): Side | null => (seat === 'carry' ? 'back' : seat === 'tackle' ? 'tackler' : null);

/** The same rep again, both men's looks written down as when it was played. */
export function replayRep(r: RepRecord): { state: PlayState; traces: Record<Side, Trace> } {
  const y = yourSide(r.seat), at = { back: 0, tackler: 0 }, scene = sceneOf(r.sit), { config } = scene;
  const said = (side: Side): Chooser | null => (side === y ? null : () => Math.max(0, r.picks[side].charCodeAt(at[side]++) - 97));
  const d = new RepDriver(scene, { back: said('back'), tackler: said('tackler') }, r.asks);
  let s = step(lineUpRep(config, matchupSetup(config, r.seed, drawRep(r.seed, r.sit).pair, r.sit)), [{ type: 'snap' }], config);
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
  constructor(readonly settings: LearnedSettings, start: number, nets: Nets) {
    this.nets = nets;
    this.seed = start >>> 0;
    this.rng = (start ^ 0x6d2b79f5) >>> 0;
    this.spec = drawRep(this.seed, this.goal);
  }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };
  get yours(): Side | null { return yourSide(this.settings.seat); }
  get goal(): Situation | null { return this.settings.goal === 'any' ? null : goalSituation(this.settings.goal); }
  get pair(): Pair { return this.spec.pair; }
  get scene(): Scene { return sceneOf(this.spec.sit); }
  private get playing(): Nets { const st = this.settings.stage === null ? undefined : this.stages[this.settings.stage]; return (st && unpackStage(st)) || this.nets; }

  /** The next rep: its men, its situation, and the minds as they are now. */
  begin(): void {
    this.rep++;
    if (!this.settings.same || this.rep === 1) this.seed = (this.seed + 0x9e3779b9) >>> 0;
    this.line();
  }
  /** The same rep lined up again (a setting changed before the snap). */
  line(): void {
    const S = this.settings, y = this.yours, nets = this.playing;
    this.spec = drawRep(this.seed, this.goal);
    const scene = this.scene;
    this.picks = { back: '', tackler: '' };
    this.mind = {};
    const d = (side: Side): Chooser | null => {
      const tries = side !== y && S.stage === null && S.learn[side] && S.asks[side] !== 'none' ? wanderAt(this.reps) : 0;
      if (side === y) return null;
      const b = brainDriver(nets[side], scene, this.seed, tries, this.draw, (l, tried) => { this.mind[side] = { ...l, option: l.option, tried }; });
      return (s, x, last) => { const o = b(s, x, last); this.mind[side]!.option = o; this.picks[side] += String.fromCharCode(97 + o); return o; };
    };
    this.driver = new RepDriver(scene, { back: d('back'), tackler: d('tackler') }, S.asks);
    this.log = [];
  }
  inputs(s: PlayState, yours: readonly PlayerInput[]): PlayerInput[] {
    // Lined up before the last practice ended: he plays with what he knows at the snap.
    if (yours.some((i) => i.type === 'snap')) this.line();
    if (s.phase !== 'presnap') for (const i of yours) this.log.push([s.tick, i]);
    const out = this.driver!.inputs(s, yours), y = this.yours;
    // Your own man's mind is shown too: what he would be thinking in your shoes.
    if (y && s.phase === 'live' && s.yac) this.mind[y] = { ...decide(this.playing[y], s, this.scene, y, rollFor(this.seed, s.tick, y), null), option: -1, tried: false };
    return out;
  }
  /** The whistle: the rep is told and kept to send; its looks are for the coach (`Coach.saw`). */
  end(s: PlayState): { story: RepStory; traces: Record<Side, Trace> } {
    const d = this.driver!, y = this.yours;
    d.end(s);
    const sit = this.spec.sit, { yards, lost } = gainOf(s), epa = epaOf(sit, yards, lost), made = madeIt(sit, yards) && !lost, beyond = beyondOf(sit, yards), n = Math.round(yards);
    this.tally.push({ made, epa });
    this.played.push({ seed: this.seed, seat: this.settings.seat, asks: { ...this.settings.asks }, sit, yards, epa, yours: this.log, picks: this.picks });
    const stood = SIDES.every((x) => x !== y && [...this.picks[x]].every((c) => c === 'a'));
    const headline = stood ? 'Nobody moved' : lost ? 'Fumble!' : made ? 'Reached the line' : 'Stopped short';
    const detail = stood ? 'Nothing is worth anything to them yet' : `${n} yard${Math.abs(n) === 1 ? '' : 's'}${beyond >= 1 ? ` · ${Math.round(beyond)} beyond` : ''} · ${epa >= 0 ? '+' : ''}${epa.toFixed(1)} EPA`;
    return { story: { headline, detail, good: y === 'tackler' ? !made : made }, traces: d.traces };
  }
  /** The reps you played yourself, to send. */
  toSend(seed: number): SentReps | null {
    const reps = this.played.filter((r) => r.seat !== 'watch');
    return reps.length ? { kind: 'learned_oklahoma', version: KEPT_VERSION, seed, practiced: this.reps, reps } : null;
  }
}

/** A man's options as the mind panel groups them: what it is called, and which options it is the best of. */
export const MIND_ROWS: Record<Side, readonly { label: string; of: readonly number[] }[]> = {
  back: [
    { label: 'Stand', of: [0] }, { label: 'Run upfield', of: [2, 3, 4] }, { label: 'Run wide', of: [1, 5] },
    ...(['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as const).map((m) => ({ label: { juke: 'Juke', spin: 'Spin', stiffArm: 'Stiff-arm', truck: 'Truck', hurdle: 'Hurdle' }[m], of: BACK_OPTIONS.flatMap((o, i) => (o.move === m ? [i] : [])) })),
  ],
  tackler: [{ label: 'Stand', of: [0] }, { label: 'Attack', of: [1] }, { label: 'Cut him off', of: [2] }, { label: 'Take a side', of: [3, 4] }, { label: 'Give ground', of: [5] }, { label: 'Dive', of: [DIVE] }],
};
export { copyNet, wordsOf };
