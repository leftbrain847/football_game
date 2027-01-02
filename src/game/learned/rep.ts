/**
 * A learned rep on the engine: who is driving each man, and the record of what each of them saw, did and got. The same
 * loop trains the brains, runs the practice between your snaps and (through `RepDriver`) plays the rep you see.
 */
import { step, type PlayerInput, type PlayState, type ResolvedConfig } from '../../../engine/src';
import { LOOK_TICKS, SEEN, YARD_UNIT, decide, inputsFor, openOptions, optionsOf, readPerson, rollFor, see, type ChoiceConfig, type Side } from './brain';
import { idsOf, lineUpRep, MATCHUP, matchupSetup, type Pair } from './matchup';
import type { Net } from './net';

/** Picks an option for a man at a look (null: a person is driving him). */
export type Chooser = (s: PlayState, side: Side, last: number | null) => number;
export type Drivers = Record<Side, Chooser | null>;

/** One man's rep as his learner reads it: what he saw at each look, what was open, what he did, and the yards it was worth. */
export interface Trace { n: number; seen: Float32Array; open: Uint16Array; did: Uint8Array; /** Yards gained (÷ `YARD_UNIT`) from this look to the next, the last look's with the whistle's. */ got: Float32Array }
const MAX_LOOKS = 84;
const newTrace = (): Trace => ({ n: 0, seen: new Float32Array(MAX_LOOKS * SEEN), open: new Uint16Array(MAX_LOOKS), did: new Uint8Array(MAX_LOOKS), got: new Float32Array(MAX_LOOKS) });

/** Losing the ball costs the back this many yards on top. */
export const FUMBLE_YDS = 8;

/** Where the rep stands for the back, yards past the line (the whistle's spot once it is over, held to the lane's end). */
export function standing(s: PlayState): number {
  const b = s.disks.find((d) => d.id === idsOf(s).back)!;
  if (!s.result) return Math.min(MATCHUP.yardsToGoal, b.pos.y - s.losY);
  const lost = s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId);
  return Math.min(MATCHUP.yardsToGoal, s.result.yards) - (lost ? FUMBLE_YDS : 0);
}

/** A brain as a driver. `wander`: how often he tries something at random (training only). */
export function brainDriver(net: Net, config: ResolvedConfig, seed: number, choice?: ChoiceConfig, wander = 0, draw: () => number = () => 1): Chooser {
  return (s, side, last) => {
    if (wander > 0 && draw() < wander) {
      const mask = openOptions(s, config, side), open: number[] = [];
      for (let i = 0; i < optionsOf(side); i++) if (mask & (1 << i)) open.push(i);
      return open[Math.min(open.length - 1, Math.floor(draw() * open.length))]!;
    }
    return decide(net, s, config, side, rollFor(seed, s.tick, side), last, choice).option;
  };
}

/**
 * Drives one rep tick by tick. Before each engine step call `inputs(state, yours)`; after it, `after(state)`. Every look
 * is written down for both men (yours read off your thumbs), so either brain can learn from it.
 */
export class RepDriver {
  readonly traces: Record<Side, Trace> = { back: newTrace(), tackler: newTrace() };
  private last: Record<Side, number | null> = { back: null, tackler: null };
  private at = 0;
  private ticks = 0;
  private took = false;
  constructor(private config: ResolvedConfig, private drivers: Drivers, private lookTicks: Record<Side, number> = { back: LOOK_TICKS, tackler: LOOK_TICKS }) {}

  /** What to send the engine this tick, yours included. */
  inputs(s: PlayState, yours: readonly PlayerInput[] = []): PlayerInput[] {
    const out = [...yours];
    if (!this.took) { this.took = true; if (s.human?.id !== idsOf(s).tackler) out.unshift({ type: 'controlDefender', defenderId: idsOf(s).tackler }); }
    if (s.phase !== 'live' || !s.yac) return out;
    const book = this.ticks % LOOK_TICKS === 0;
    for (const side of ['back', 'tackler'] as const) {
      const d = this.drivers[side];
      if (d && this.ticks % this.lookTicks[side] === 0) {
        const o = d(s, side, this.last[side]);
        this.last[side] = o;
        out.push(...inputsFor(s, this.config, side, o));
      } else if (d && side === 'tackler' && this.last.tackler !== null && this.last.tackler !== 6) out.push(...inputsFor(s, this.config, side, this.last.tackler));
      else if (!d) { const did = readPerson(s, side, yours); if (book || yours.some((i) => i.type === 'move' || i.type === 'defAction')) this.last[side] = did; }
      if (book) this.write(s, side);
      else if (!d && this.traces[side].n > 0 && yours.some((i) => i.type === 'move' || i.type === 'defAction')) this.traces[side].did[this.traces[side].n - 1] = this.last[side]!;
    }
    if (book) this.at = standing(s);
    this.ticks++;
    return out;
  }

  private write(s: PlayState, side: Side): void {
    const t = this.traces[side];
    if (t.n >= MAX_LOOKS) return;
    if (t.n > 0) t.got[t.n - 1] = (standing(s) - this.at) / YARD_UNIT;
    const did = this.last[side]!;
    see(s, this.config, t.seen, t.n * SEEN);
    t.open[t.n] = openOptions(s, this.config, side) | (1 << did);
    t.did[t.n] = did;
    t.got[t.n] = 0;
    t.n++;
  }

  /** The whistle: the last look gets the rest. */
  end(s: PlayState): void {
    const g = (standing(s) - this.at) / YARD_UNIT;
    for (const side of ['back', 'tackler'] as const) { const t = this.traces[side]; if (t.n > 0) t.got[t.n - 1] = g; }
  }
}

/** A whole rep with no screen: both men driven, both records kept. */
export function playRep(config: ResolvedConfig, seed: number, pair: Pair, drivers: Drivers): { state: PlayState; driver: RepDriver; yards: number } {
  let s = lineUpRep(config, matchupSetup(config, seed, pair));
  const driver = new RepDriver(config, drivers);
  s = step(s, [{ type: 'snap' }], config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, driver.inputs(s), config);
  driver.end(s);
  return { state: s, driver, yards: standing(s) };
}
