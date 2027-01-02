/**
 * A learned rep on the engine: who is driving each man, and the record of what each of them saw, did and got. The same
 * loop trains the brains, runs the practice between your snaps and (through `RepDriver`) plays the rep you see.
 */
import { step, type PlayerInput, type PlayState } from '../../../engine/src';
import { DIVE, LOOK_TICKS, SEEN, decide, inputsFor, openOptions, optionsOf, readPerson, rollFor, see, type Look, type Side } from './brain';
import { idsOf, lineUpRep, matchupSetup } from './matchup';
import { sceneOf, type RepSpec, type Scene } from './mode';
import { epaOf, madeIt, type Situation } from './situation';
import type { Net } from './net';

/** Picks an option for a man at a look (null: a person is driving him). */
export type Chooser = (s: PlayState, side: Side, last: number | null) => number;
export type Drivers = Record<Side, Chooser | null>;

/** One man's rep as his learner reads it: what he saw at each look, what was open, what he did, and the EPA it was worth. */
export interface Trace { n: number; seen: Float32Array; open: Uint16Array; did: Uint8Array; /** EPA gained from this look to the next, the last look's with the whistle's. */ got: Float32Array }
const MAX_LOOKS = 84;
const newTrace = (): Trace => ({ n: 0, seen: new Float32Array(MAX_LOOKS * SEEN), open: new Uint16Array(MAX_LOOKS), did: new Uint8Array(MAX_LOOKS), got: new Float32Array(MAX_LOOKS) });

/** Yards past the line so far (the whistle's spot once it is over), and whether the back lost the ball. */
export function gainOf(s: PlayState): { yards: number; lost: boolean } {
  const b = s.disks.find((d) => d.id === idsOf(s).back)!;
  if (!s.result) return { yards: b.pos.y - s.losY, lost: false };
  return { yards: s.result.reason === 'touchdown' ? Math.max(s.result.yards, Math.round(b.pos.y - s.losY)) : s.result.yards, lost: s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId) };
}
/**
 * What a man is asked to do, which is only ever a goal, never how (J, 2027-01-02). `none`: nothing is worth anything to
 * him. `line`: the back reaches the line to gain, the tackler keeps him from it, worth 1, nothing else worth anything.
 * `epa`: the same rep, scored in EPA.
 */
export type Assignment = 'none' | 'line' | 'epa';
export type Assignments = Record<Side, Assignment>;

/** What the rep has paid him so far. */
export function payOf(s: PlayState, sit: Situation, side: Side, a: Assignment): number {
  if (a === 'none') return 0;
  const g = gainOf(s), made = madeIt(sit, g.yards) && !g.lost;
  if (a === 'line') return side === 'back' ? (made ? 1 : 0) : s.result && !made ? 1 : 0;
  return epaOf(sit, g.yards, g.lost) * (side === 'back' ? 1 : -1);
}

/** A brain as a driver. `wander`: how often he tries something at random instead, sticking with it for up to half a second. */
export function brainDriver(net: Net, scene: Scene, seed: number, wander = 0, draw: () => number = () => 1, seen?: (l: Look, tried: boolean) => void): Chooser {
  let hold = 0, held = 0;
  return (s, side, last) => {
    const mask = openOptions(s, scene.config, side);
    const look = seen || !(wander > 0) ? decide(net, s, scene, side, rollFor(seed, s.tick, side), last) : null;
    let option = look?.option ?? -1, tried = false;
    if (wander > 0) {
      if (hold > 0 && mask & (1 << held)) { hold--; option = held; tried = true; }
      else if (draw() < wander) {
        const open: number[] = [];
        for (let i = 0; i < optionsOf(side); i++) if (mask & (1 << i)) open.push(i);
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
  readonly traces: Record<Side, Trace> = { back: newTrace(), tackler: newTrace() };
  private last: Record<Side, number | null> = { back: null, tackler: null };
  private at: Record<Side, number> = { back: 0, tackler: 0 };
  private ticks = 0;
  private took = false;
  constructor(private scene: Scene, private drivers: Drivers, private asks: Assignments) {}

  /** What to send the engine this tick, yours included. */
  inputs(s: PlayState, yours: readonly PlayerInput[] = []): PlayerInput[] {
    const out = [...yours];
    if (!this.took) { this.took = true; if (s.human?.id !== idsOf(s).tackler) out.unshift({ type: 'controlDefender', defenderId: idsOf(s).tackler }); }
    if (s.phase !== 'live' || !s.yac) return out;
    const book = this.ticks % LOOK_TICKS === 0;
    for (const side of ['back', 'tackler'] as const) {
      const d = this.drivers[side];
      if (d && book) {
        const o = d(s, side, this.last[side]);
        this.last[side] = o;
        out.push(...inputsFor(s, this.scene.config, side, o));
      } else if (d && side === 'tackler' && this.last.tackler !== null && this.last.tackler !== DIVE) out.push(...inputsFor(s, this.scene.config, side, this.last.tackler));
      else if (!d) { const did = readPerson(s, side, yours); if (book || yours.some((i) => i.type === 'move' || i.type === 'defAction')) this.last[side] = did; }
      if (book) this.write(s, side);
      else if (!d && this.traces[side].n > 0 && yours.some((i) => i.type === 'move' || i.type === 'defAction')) this.traces[side].did[this.traces[side].n - 1] = this.last[side]!;
    }
    if (book) for (const side of ['back', 'tackler'] as const) this.at[side] = this.pay(s, side);
    this.ticks++;
    return out;
  }

  private pay(s: PlayState, side: Side): number { return payOf(s, this.scene.sit, side, this.asks[side]); }
  private write(s: PlayState, side: Side): void {
    const t = this.traces[side];
    if (t.n >= MAX_LOOKS) return;
    if (t.n > 0) t.got[t.n - 1] = this.pay(s, side) - this.at[side];
    const did = this.last[side]!;
    see(s, this.scene, t.seen, t.n * SEEN);
    t.open[t.n] = openOptions(s, this.scene.config, side) | (1 << did);
    t.did[t.n] = did;
    t.got[t.n] = 0;
    t.n++;
  }

  /** The whistle: the last look gets the rest. */
  end(s: PlayState): void {
    for (const side of ['back', 'tackler'] as const) { const t = this.traces[side]; if (t.n > 0) t.got[t.n - 1] = this.pay(s, side) - this.at[side]; }
  }
}

/** A whole rep with no screen: both men driven, both records kept. */
export function playRep(seed: number, { pair, sit }: RepSpec, drivers: (scene: Scene) => Drivers, asks: Assignments): { state: PlayState; driver: RepDriver; epa: number; yards: number } {
  const scene = sceneOf(sit), { config } = scene;
  let s = lineUpRep(config, matchupSetup(config, seed, pair, sit));
  const driver = new RepDriver(scene, drivers(scene), asks);
  s = step(s, [{ type: 'snap' }], config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, driver.inputs(s), config);
  driver.end(s);
  return { state: s, driver, epa: epaOf(sit, gainOf(s).yards, gainOf(s).lost), yards: gainOf(s).yards };
}
