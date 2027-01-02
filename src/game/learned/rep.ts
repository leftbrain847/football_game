/**
 * A learned rep on the engine: who is driving each man, and the record of what each of them saw, did and got. The same
 * loop trains the brains, runs the practice between your snaps and (through `RepDriver`) plays the rep you see.
 */
import { step, type PlayerInput, type PlayState } from '../../../engine/src';
import { LOOK_TICKS, decide, rollFor, type Look } from './brain';
import { SIDES, inputsOf, paid, sceneFor, seeAll, lineUp, type Assignment, type Assignments, type Drill, type Men, type RepSpec, type Scene, type Sent, type Side } from './drill';
import { OKLAHOMA, gainOf } from './drills/oklahoma';
import type { Situation } from './situation';
import type { Net } from './net';

export { gainOf };
export type { Assignment, Assignments } from './drill';

/** Picks an option for a man at a look (null: a person is driving him). */
export type Chooser = (s: PlayState, side: Side, last: number | null) => number;
export type Drivers = Record<Side, Chooser | null>;

/** One man's rep as his learner reads it: what he saw at each look, what was open, what he did, and what it paid him. */
export interface Trace { n: number; seen: Float32Array; open: Uint32Array; did: Uint8Array; /** Paid from this look to the next, the last look's with the whistle's. */ got: Float32Array }
const MAX_LOOKS = 84;
const newTrace = (inputs: number): Trace => ({ n: 0, seen: new Float32Array(MAX_LOOKS * inputs), open: new Uint32Array(MAX_LOOKS), did: new Uint8Array(MAX_LOOKS), got: new Float32Array(MAX_LOOKS) });

/** What a rep has paid him so far. */
export const payOf = (s: PlayState, sit: Situation, side: Side, a: Assignment, drill: Drill = OKLAHOMA): number => paid(drill, s, sit, side, a);

/** A brain as a driver. `wander`: how often he tries something at random instead, sticking with it for up to half a second. */
export function brainDriver(net: Net, scene: Scene, seed: number, wander = 0, draw: () => number = () => 1, seen?: (l: Look, tried: boolean) => void): Chooser {
  let hold = 0, held = 0;
  return (s, side, last) => {
    const mask = scene.drill.open(s, scene, side, scene.drill.men(s));
    const look = seen || !(wander > 0) ? decide(net, s, scene, side, rollFor(seed, s.tick, side), last) : null;
    let option = look?.option ?? -1, tried = false;
    if (wander > 0) {
      if (hold > 0 && mask & (1 << held)) { hold--; option = held; tried = true; }
      else if (draw() < wander) {
        const open: number[] = [];
        for (let i = 0; i < net.outputs; i++) if (mask & (1 << i)) open.push(i);
        option = held = open[Math.min(open.length - 1, Math.floor(draw() * open.length))]!;
        hold = Math.floor(draw() * 5);
        tried = true;
      } else { hold = 0; if (option < 0) option = decide(net, s, scene, side, rollFor(seed, s.tick, side), last).option; }
    }
    if (look) seen?.(look, tried);
    return option;
  };
}

/**
 * Drives one rep tick by tick. Before each engine step call `inputs(state, yours)`; after it, `after(state)`. Every look
 * is written down for both men (yours read off your thumbs), so either brain can learn from it.
 */
export class RepDriver {
  readonly traces: Record<Side, Trace>;
  private last: Record<Side, number | null> = { back: null, tackler: null };
  private at: Record<Side, number> = { back: 0, tackler: 0 };
  private ticks = 0;
  private took = false;
  private d: Drill;
  constructor(private scene: Scene, private drivers: Drivers, private asks: Assignments) {
    this.d = scene.drill;
    this.traces = { back: newTrace(inputsOf(this.d)), tackler: newTrace(inputsOf(this.d)) };
  }

  /** The snap itself, with whatever the drill sends with it. */
  snap(s: PlayState): Sent[] { return [...(this.d.snap?.(s, this.d.men(s)) ?? []), { type: 'snap' }]; }
  /** What to send the engine this tick, yours included. */
  inputs(s: PlayState, yours: readonly PlayerInput[] = []): Sent[] {
    const D = this.d, men = D.men(s), you = SIDES.find((x) => !this.drivers[x]);
    const out: Sent[] = you && D.mine && yours.length ? [...yours.filter((i) => i.type === 'snap'), ...D.mine(s, this.scene, you, yours.filter((i) => i.type !== 'snap'), men)] : [...yours];
    if (D.snap && yours.some((i) => i.type === 'snap')) out.unshift(...D.snap(s, men));
    if (!this.took) { this.took = true; out.unshift(...(D.start?.(s, men) ?? [])); }
    // Before there is anything to decide, whoever isn't learning still has his part (a route run, a ball thrown).
    if (!D.live(s)) { if (D.extra && s.phase === 'live') out.push(...D.extra(s, this.scene, men)); return out; }
    const book = this.ticks % LOOK_TICKS === 0, pressed = D.pressed ? D.pressed(yours) : yours.some((i) => i.type === 'move' || i.type === 'defAction');
    for (const side of SIDES) {
      const d = this.drivers[side];
      if (d && book) {
        const o = d(s, side, this.last[side]);
        this.last[side] = o;
        out.push(...D.inputs(s, this.scene, side, o, men));
      } else if (d && this.last[side] !== null) out.push(...(D.hold?.(s, this.scene, side, this.last[side]!, men) ?? []));
      else if (!d) { const did = D.read(s, this.scene, side, yours, men); if (book || pressed) this.last[side] = did; }
      if (book) this.write(s, side, men);
      else if (!d && this.traces[side].n > 0 && pressed) this.traces[side].did[this.traces[side].n - 1] = this.last[side]!;
    }
    if (D.extra) out.push(...D.extra(s, this.scene, men));
    if (book) for (const side of SIDES) this.at[side] = this.pay(s, side);
    this.ticks++;
    return out;
  }

  private pay(s: PlayState, side: Side): number { return paid(this.d, s, this.scene.sit, side, this.asks[side]); }
  private write(s: PlayState, side: Side, men: Men): void {
    const t = this.traces[side];
    if (t.n >= MAX_LOOKS) return;
    if (t.n > 0) t.got[t.n - 1] = this.pay(s, side) - this.at[side];
    const did = this.last[side]!;
    seeAll(s, this.scene, side, men, t.seen, t.n * inputsOf(this.d));
    t.open[t.n] = this.d.open(s, this.scene, side, men) | (1 << did);
    t.did[t.n] = did;
    t.got[t.n] = 0;
    t.n++;
  }

  /** The whistle: the last look gets the rest. */
  end(s: PlayState): void {
    for (const side of SIDES) { const t = this.traces[side]; if (t.n > 0) t.got[t.n - 1] = this.pay(s, side) - this.at[side]; }
  }
}

/** A whole rep with no screen: both men driven, both records kept. */
export function playRep(seed: number, spec: RepSpec, drivers: (scene: Scene) => Drivers, asks: Assignments, drill: Drill = OKLAHOMA): { state: PlayState; driver: RepDriver; epa: number; yards: number; made: boolean } {
  const scene = sceneFor(drill, spec.sit, asks), { config } = scene;
  let s = lineUp(drill, config, drill.setup(config, seed, spec));
  const driver = new RepDriver(scene, drivers(scene), asks);
  s = step(s, driver.snap(s), config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, driver.inputs(s), config);
  driver.end(s);
  const men = drill.men(s), told = drill.tell(s, spec.sit, men);
  return { state: s, driver, epa: drill.epa(s, spec.sit, men), yards: told.yards, made: told.made };
}
