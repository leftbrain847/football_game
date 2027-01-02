/**
 * A session in the learned drill (docs/decisions/learned_matchups.md): who you are, how sharp they are, who is still
 * learning, and what they have learned on this phone. They start from the long training (`trained.json`). After each rep
 * the side whose learning is on goes over it, builds a picture of your habits, and runs quick practice reps against that
 * picture until the next snap. A rep itself is always played with brains that don't change during it. No DOM, no storage.
 */
import { nextFloat, step, type PlayerInput, type PlayState, type ResolvedConfig } from '../../../engine/src';
import { CHOICE, LOOK_TICKS, SEEN, YARD_UNIT, openOptions, optionsOf, see, wordsOf, type ChoiceConfig, type Side } from './brain';
import { Learner, LEARN } from './learn';
import { drawPair, lineUpRep, matchupSetup, type LearnedSeat, type Pair } from './matchup';
import { Adam, backward, copyNet, forward, packNet, scratchOf, unpackNet, type Net, type PackedNet, type Scratch } from './net';
import { brainDriver, playRep, RepDriver, standing, type Chooser, type Trace } from './rep';

export type Level = 'easy' | 'normal' | 'hard';
export interface LevelConfig { label: string; lookTicks: number; choice: ChoiceConfig }
export const LEVELS: Record<Level, LevelConfig> = {
  easy: { label: 'Easy', lookTicks: 8, choice: { mixYds: 1.5, stickYds: 0.5 } },
  normal: { label: 'Normal', lookTicks: 4, choice: { mixYds: 0.5, stickYds: 0.2 } },
  hard: { label: 'Hard', lookTicks: LOOK_TICKS, choice: CHOICE },
};
export const SPEEDS = [1, 2, 4] as const;

export interface LearnedSettings { seat: LearnedSeat; level: Level; learn: Record<Side, boolean>; speed: number }
export const DEFAULT_LEARNED: LearnedSettings = { seat: 'carry', level: 'normal', learn: { back: true, tackler: true }, speed: 1 };

/** Read settings someone stored: anything unknown falls back to the default. */
export function readLearned(v: unknown): LearnedSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<LearnedSettings>, D = DEFAULT_LEARNED;
  return {
    seat: o.seat === 'carry' || o.seat === 'tackle' || o.seat === 'watch' ? o.seat : D.seat,
    level: o.level !== undefined && Object.hasOwn(LEVELS, o.level) ? o.level : D.level,
    learn: { back: typeof o.learn?.back === 'boolean' ? o.learn.back : D.learn.back, tackler: typeof o.learn?.tackler === 'boolean' ? o.learn.tackler : D.learn.tackler },
    speed: (SPEEDS as readonly number[]).includes(o.speed as number) ? o.speed! : D.speed,
  };
}

export interface Trained { version: number; reps: number; back: PackedNet; tackler: PackedNet }

export interface PracticeConfig {
  /** Looks of yours kept for the picture of your habits, and passes over them after each rep. */
  habits: number; passes: number; habitRate: number;
  /** Practice reps against that picture; the rest are against the trained man, so he doesn't forget everyone else. */
  againstYou: number;
  wander: number; keep: number; rate: number;
  /** Learning steps after each practice rep. */
  stepsPerRep: number;
  /** Once he has run this many since your last rep he waits for the next (battery). */
  most: number;
  /** Looks ahead a look is taught by, looks a step, and whether only the last layer moves (`LearnConfig`). */
  ahead: number; batch: number; top: boolean;
  /** Reps against the trained man he goes over before the first of yours counts, so a few reps of yours aren't all he knows. */
  warm: number;
  /** Every this many practice reps what he has learned is played against what he plays now, on the same this many reps; it is his only if it did better. */
  checkEvery: number; checkReps: number;
}
export const PRACTICE: PracticeConfig = { habits: 1500, passes: 60, habitRate: 1e-3, againstYou: 0.75, wander: 0.12, keep: 60_000, rate: 5e-4, stepsPerRep: 1.2, most: 1500, ahead: 4, batch: 64, top: false, warm: 60, checkEvery: 400, checkReps: 150 };

/** A picture of how you play: how likely each option is from what you see, learned from your own reps. */
export class Habits {
  net: Net; n = 0;
  private seen: Float32Array; private open: Uint16Array; private did: Uint8Array; private at = 0;
  private adam: Adam; private g: Float32Array; private err: Float32Array; private s: Scratch;
  constructor(from: Net, readonly side: Side, readonly c: PracticeConfig = PRACTICE) {
    this.net = copyNet(from);
    // The trained man's yards read as leanings: two options half a yard apart are about 1 to 3.
    const O = from.outputs, H = from.hidden, k = this.net.w.length - (H + 1) * O;
    for (let i = k; i < this.net.w.length; i++) this.net.w[i]! *= YARD_UNIT * 2;
    this.seen = new Float32Array(c.habits * SEEN); this.open = new Uint16Array(c.habits); this.did = new Uint8Array(c.habits);
    this.adam = new Adam(this.net.w.length, c.habitRate); this.g = new Float32Array(this.net.w.length); this.err = new Float32Array(O); this.s = scratchOf(from);
  }
  add(t: Trace): void {
    for (let i = 0; i < t.n; i++) {
      this.seen.set(t.seen.subarray(i * SEEN, (i + 1) * SEEN), this.at * SEEN);
      this.open[this.at] = t.open[i]!; this.did[this.at] = t.did[i]!;
      this.at = (this.at + 1) % this.c.habits; this.n = Math.min(this.c.habits, this.n + 1);
    }
  }
  private odds(open: number): Float32Array {
    const q = this.s.out, O = this.net.outputs;
    let top = -Infinity, sum = 0;
    for (let o = 0; o < O; o++) if (open & (1 << o)) top = Math.max(top, q[o]!);
    for (let o = 0; o < O; o++) { const p = open & (1 << o) ? Math.exp(q[o]! - top) : 0; this.err[o] = p; sum += p; }
    for (let o = 0; o < O; o++) this.err[o]! /= sum;
    return this.err;
  }
  study(draw: () => number): void {
    if (this.n === 0) return;
    for (let b = 0; b < 32; b++) {
      const k = Math.min(this.n - 1, Math.floor(draw() * this.n));
      forward(this.net, this.seen, k * SEEN, this.s);
      const e = this.odds(this.open[k]!);
      e[this.did[k]!]! -= 1;
      backward(this.net, this.seen, k * SEEN, this.s, e, this.g);
    }
    this.adam.step(this.net.w, this.g, 1 / 32);
  }
  /** You, as he pictures you. */
  driver(config: ResolvedConfig, draw: () => number): Chooser {
    const x = new Float32Array(SEEN);
    return (s) => {
      see(s, config, x);
      forward(this.net, x, 0, this.s);
      const p = this.odds(openOptions(s, config, this.side));
      let r = draw();
      for (let o = 0; o < p.length; o++) { if (p[o] === 0) continue; r -= p[o]!; if (r < 0) return o; }
      return p.findIndex((v) => v > 0);
    };
  }
}

/** A rep as it can be played again exactly (`replayRep`), small enough to send: its seed (which draws the men too), your inputs at their engine ticks, and what each brain picked at each look (one letter a look). */
export interface RepRecord { seed: number; seat: LearnedSeat; level: Level; yards: number; yours: [number, PlayerInput][]; picks: Record<Side, string> }

/** The same rep again, both men's looks written down as when it was played. */
export function replayRep(config: ResolvedConfig, r: RepRecord): { state: PlayState; traces: Record<Side, Trace> } {
  const y: Side | null = r.seat === 'carry' ? 'back' : r.seat === 'tackle' ? 'tackler' : null, L = LEVELS[r.level].lookTicks, at = { back: 0, tackler: 0 };
  const said = (side: Side): Chooser | null => (side === y ? null : () => Math.max(0, r.picks[side].charCodeAt(at[side]++) - 97));
  const d = new RepDriver(config, { back: said('back'), tackler: said('tackler') }, { back: L, tackler: L });
  let s = step(lineUpRep(config, matchupSetup(config, r.seed, drawPair(r.seed))), [{ type: 'snap' }], config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, d.inputs(s, r.yours.filter(([t]) => t === s.tick).map(([, x]) => x)), config);
  d.end(s);
  return { state: s, traces: d.traces };
}
/** What the share sheet sends. */
export interface SentReps { kind: 'learned_oklahoma'; version: number; trained: number; reps: RepRecord[] }

export interface RepStory { headline: string; detail: string; good: boolean }


const SIDES: readonly Side[] = ['back', 'tackler'];
export type Nets = Record<Side, Net>;
/** What a phone keeps of their learning between visits. */
export interface Kept { trained: number; back: PackedNet; tackler: PackedNet; practiced: number }

/** The trained brains, checked against this build. */
export function trainedNets(t: Trained): Nets {
  const back = unpackNet(t.back), tackler = unpackNet(t.tackler);
  if (!fits(back, 'back') || !fits(tackler, 'tackler')) throw new Error('The trained brains do not fit this build');
  return { back, tackler };
}
/** What was kept, or the training where it was broken, missing or learned on an older one. */
export function netsFrom(t: Trained, kept: Kept | null): Nets {
  const T = trainedNets(t), k = kept && kept.trained === t.version ? kept : null;
  const own = (s: Side): Net => { const n = k?.[s] ? unpackNet(k[s]) : null; return fits(n, s) ? n : T[s]; };
  return { back: own('back'), tackler: own('tackler') };
}

/**
 * The learning between snaps: a rep comes in, he goes over it, then runs practice reps against his picture of you. Runs
 * in a worker where there is one (src/client/game/learned.worker.ts), so the field never waits for it.
 */
export class Practice {
  practiced: number;
  nets: Nets;
  private readonly trained: Nets;
  private learners: Partial<Record<Side, Learner>> = {};
  private habits: Partial<Record<Side, Habits>> = {};
  private yours: Side | null = null;
  private learn: Record<Side, boolean> = { back: false, tackler: false };
  private since = Infinity;
  private owed = 0;
  private steps: Record<Side, number> = { back: 0, tackler: 0 };
  private check: { side: Side; at: number; seed: number; diff: number } | null = null;
  private checks: Side[] = [];
  private sinceCheck = 0;
  /** What he learned passed its check and is how he plays now: how many times, this visit. */
  adopted: Record<Side, number> = { back: 0, tackler: 0 };
  private rng: number;
  constructor(readonly config: ResolvedConfig, trained: Trained, kept: Kept | null, seed: number, readonly c: PracticeConfig = PRACTICE) {
    this.trained = trainedNets(trained);
    this.nets = netsFrom(trained, kept);
    this.practiced = kept?.trained === trained.version ? kept.practiced : 0;
    this.rng = (seed ^ 0x6d2b79f5) >>> 0;
  }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };
  private learner(side: Side): Learner {
    const had = this.learners[side];
    if (had) return had;
    const l = (this.learners[side] = new Learner(copyNet(this.nets[side]), side, { ...LEARN, keep: this.c.keep, rate: this.c.rate, ahead: this.c.ahead, batch: this.c.batch, top: this.c.top, refresh: 200 }));
    for (let i = 0; i < this.c.warm; i++) {
      const seed = Math.floor(this.draw() * 0xffffffff), d = (s: Side): Chooser => brainDriver(this.trained[s], this.config, seed, undefined, this.c.wander, this.draw);
      l.add(playRep(this.config, seed, drawPair(seed), { back: d('back'), tackler: d('tackler') }).driver.traces[side]);
    }
    return l;
  }
  /** A rep that was played: `yours` = the man you drove, `learn` = who learns. */
  saw(traces: Record<Side, Trace>, yours: Side | null, learn: Record<Side, boolean>): void {
    this.yours = yours;
    this.learn = { ...learn };
    if (yours) { (this.habits[yours] ??= new Habits(this.trained[yours], yours, this.c)).add(traces[yours]); this.owed = this.c.passes; }
    let any = false;
    for (const side of SIDES) if (learn[side]) { this.learner(side).add(traces[side]); any = true; }
    this.since = any ? 0 : Infinity;
  }
  /** Is there practice left to do before the next snap? */
  get busy(): boolean { return this.owed > 0 || !!this.check || this.checks.length > 0 || this.since < this.c.most; }

  /** Practice until `until()` says stop. Returns the reps run. */
  run(until: () => boolean): number {
    let n = 0;
    const y = this.yours;
    while (this.busy && !until()) {
      if (this.owed > 0) { this.owed--; if (y) this.habits[y]?.study(this.draw); continue; }
      if (this.check || this.checks.length) { this.checkOne(); continue; }
      const seed = Math.floor(this.draw() * 0xffffffff);
      const drive = (side: Side): Chooser => {
        const h = side === y ? this.habits[side] : undefined;
        if (h && this.draw() < this.c.againstYou) return h.driver(this.config, this.draw);
        // A side that isn't learning is played as he is; one that is tries things.
        return brainDriver(side === y ? this.trained[side] : this.learn[side] ? this.learner(side).net : this.nets[side], this.config, seed, undefined, this.learn[side] ? this.c.wander : 0, this.draw);
      };
      const r = playRep(this.config, seed, drawPair(seed), { back: drive('back'), tackler: drive('tackler') });
      for (const side of SIDES) {
        if (!this.learn[side]) continue;
        const l = this.learner(side);
        // Your own side learns from your reps and the trained man's, not from a picture of you playing.
        if (side !== y) l.add(r.driver.traces[side]);
        this.steps[side] += side !== y ? this.c.stepsPerRep : this.c.stepsPerRep / 4;
        while (this.steps[side] >= 1) { this.steps[side]--; l.step(this.draw); }
      }
      n++; this.since++; this.practiced++;
      if (++this.sinceCheck >= this.c.checkEvery) { this.sinceCheck = 0; this.checks = SIDES.filter((s) => this.learn[s]); }
    }
    return n;
  }
  /** One rep of a check: the same men and the same opponent, once as he plays now and once with what he has learned. */
  private checkOne(): void {
    const k = (this.check ??= { side: this.checks.shift()!, at: 0, seed: Math.floor(this.draw() * 0xffffffff), diff: 0 });
    const { side } = k, other: Side = side === 'back' ? 'tackler' : 'back', seed = (k.seed + Math.imul(k.at, 7919)) >>> 0, h = other === this.yours ? this.habits[other] : undefined;
    const play = (net: Net): number => {
      let r = seed;
      const draw = (): number => { const x = nextFloat(r); r = x.state; return x.value; };
      const foe = h && k.at % 4 !== 3 ? h.driver(this.config, draw) : brainDriver(this.trained[other], this.config, seed), me = brainDriver(net, this.config, seed);
      return playRep(this.config, seed, drawPair(seed), side === 'back' ? { back: me, tackler: foe } : { back: foe, tackler: me }).yards * (side === 'back' ? 1 : -1);
    };
    k.diff += play(this.learner(side).net) - play(this.nets[side]);
    if (++k.at < this.c.checkReps) return;
    if (k.diff > 0) { this.nets[side] = copyNet(this.learner(side).net); this.adopted[side]++; }
    this.check = null;
  }
  reset(): void {
    this.check = null; this.checks = []; this.sinceCheck = 0;
    this.nets = { back: copyNet(this.trained.back), tackler: copyNet(this.trained.tackler) };
    this.learners = {}; this.habits = {}; this.practiced = 0; this.owed = 0; this.since = Infinity;
  }
  /** The brains as they are now, apart from the ones still learning. */
  now(): Nets { return { back: copyNet(this.nets.back), tackler: copyNet(this.nets.tackler) }; }
}

export class LearnedSession {
  rep = 0;
  seed: number;
  pair: Pair;
  readonly reps: RepRecord[] = [];
  /** Yards of the reps in each seat this session. */
  tally: Record<LearnedSeat, number[]> = { carry: [], tackle: [], watch: [] };
  /** Practice reps run since the long training. */
  practiced: number;
  /** Times practice found something better this visit, and they changed. */
  changes = 0;
  /** The brains the next rep is played with (handed over by the practice between reps). */
  nets: Nets;
  private driver: RepDriver | null = null;
  private log: [number, PlayerInput][] = [];
  private picks: Record<Side, string> = { back: '', tackler: '' };
  constructor(readonly config: ResolvedConfig, readonly trained: Trained, readonly settings: LearnedSettings, start: number, kept: Kept | null = null) {
    this.nets = netsFrom(trained, kept);
    this.practiced = kept?.trained === trained.version ? kept.practiced : 0;
    this.seed = start >>> 0;
    this.pair = drawPair(this.seed);
  }
  /** The man you drive, if any. */
  get yours(): Side | null { return this.settings.seat === 'carry' ? 'back' : this.settings.seat === 'tackle' ? 'tackler' : null; }

  /** The next rep: its men, and the brains as they are now. */
  begin(): void {
    this.rep++;
    this.seed = (this.seed + 0x9e3779b9) >>> 0;
    this.pair = drawPair(this.seed);
    this.line();
  }
  /** The same rep lined up again (a setting changed before the snap). */
  line(): void {
    const L = LEVELS[this.settings.level], y = this.yours;
    this.picks = { back: '', tackler: '' };
    const d = (side: Side): Chooser | null => {
      if (side === y) return null;
      const b = brainDriver(this.nets[side], this.config, this.seed, L.choice);
      return (s, x, last) => { const o = b(s, x, last); this.picks[side] += String.fromCharCode(97 + o); return o; };
    };
    this.driver = new RepDriver(this.config, { back: d('back'), tackler: d('tackler') }, { back: L.lookTicks, tackler: L.lookTicks });
    this.log = [];
  }
  inputs(s: PlayState, yours: readonly PlayerInput[]): PlayerInput[] {
    if (s.phase !== 'presnap') for (const i of yours) this.log.push([s.tick, i]);
    return this.driver!.inputs(s, yours);
  }

  /** The whistle: the rep is told and kept to send; its looks are for the practice (`Practice.saw`). */
  end(s: PlayState): { story: RepStory; traces: Record<Side, Trace> } {
    const d = this.driver!, seat = this.settings.seat, y = this.yours;
    d.end(s);
    const yards = standing(s), got = s.result?.yards ?? 0, td = s.result?.reason === 'touchdown';
    this.tally[seat].push(got);
    this.reps.push({ seed: this.seed, seat, level: this.settings.level, yards: got, yours: this.log, picks: this.picks });
    const headline = td ? 'Gone!' : yards < got ? 'Fumble!' : `${Math.round(got)} yard${Math.round(got) === 1 ? '' : 's'}`;
    const words = SIDES.filter((x) => x !== y).map((x) => `${x === 'back' ? 'The back' : 'The tackler'} ${lastWords(d.traces[x], x)}`).filter((w) => !w.endsWith(' '));
    return { story: { headline, detail: words.join(' · '), good: y === 'tackler' ? !td && got < 5 : td || got >= 5 }, traces: d.traces };
  }

  /** What this phone keeps between visits. */
  save(): Kept { return { trained: this.trained.version, back: packNet(this.nets.back), tackler: packNet(this.nets.tackler), practiced: this.practiced }; }
  /** The reps you played yourself, to send (watched ones teach nothing new). */
  toSend(): SentReps | null {
    const reps = this.reps.filter((r) => r.seat !== 'watch');
    return reps.length ? { kind: 'learned_oklahoma', version: 1, trained: this.trained.version, reps } : null;
  }
}

function fits(n: Net | null, side: Side): n is Net { return !!n && n.inputs === SEEN && n.outputs === optionsOf(side); }

/** What he did that mattered: his last move (or dive), else what he did most over the last looks. */
function lastWords(t: Trace, side: Side): string {
  const isMove = (o: number): boolean => (side === 'back' ? o >= 5 : o === 6);
  for (let i = t.n - 1; i >= 0; i--) if (isMove(t.did[i]!)) return wordsOf(side, t.did[i]!);
  const from = Math.max(0, t.n - 8), count = new Map<number, number>();
  for (let i = from; i < t.n; i++) count.set(t.did[i]!, (count.get(t.did[i]!) ?? 0) + 1);
  const best = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  return best ? wordsOf(side, best[0]) : '';
}
