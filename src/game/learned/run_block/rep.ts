/**
 * A run block rep on the engine: who drives each man, and what each of them saw, did and was paid. The back runs his own
 * way (`lineup.ts` `backInputs`). The same loop trains, practices and plays the rep you see.
 */
import { nextFloat, step, type PlayState, type StepInput } from '../../../../engine/src';
import { epaOf, LANE_YDS, madeIt, type Situation } from '../situation';
import { BLOCK_SEEN, blockInputs, blockOptions, openBlock, seeBlock, type BlockScene } from './options';
import { backInputs, blockConfig, blockIds, lineUpBlock, type BlockRep, type BlockSide } from './lineup';

/** Ticks between two looks (50 ms each). */
export const BLOCK_LOOK = 2;
const MAX_LOOKS = 72;
export const BLOCK_SIDES: readonly BlockSide[] = ['blocker', 'defender'];

/** What pays a man: nothing at all (`null`), or this share for his job and the rest in EPA (0: EPA only, 1: his job only). */
export type Pay = number | null;
export type Pays = Record<BlockSide, Pay>;
export interface BlockTrace { n: number; seen: Float32Array; open: Uint16Array; did: Uint8Array; got: Float32Array }
/** Picks an option at a look: what he sees, what is open to him, and what he was doing. */
export type BlockChooser = (seen: Float32Array, at: number, open: number, last: number | null, s: PlayState) => number;
export type BlockDrivers = Record<BlockSide, BlockChooser>;

const newTrace = (): BlockTrace => ({ n: 0, seen: new Float32Array(MAX_LOOKS * BLOCK_SEEN), open: new Uint16Array(MAX_LOOKS), did: new Uint8Array(MAX_LOOKS), got: new Float32Array(MAX_LOOKS) });

/** Yards the back has past the line (the whistle's spot once it is over). */
export function backGain(s: PlayState): number {
  const b = s.disks.find((d) => d.role === 'RB')!;
  if (!s.result) return b.pos.y - s.losY;
  return s.result.reason === 'touchdown' ? Math.max(s.result.yards, Math.round(b.pos.y - s.losY)) : s.result.yards;
}

/** What the rep has paid him so far. His job: the back reaches the line to gain (the blocker), or goes down short of it (the defender). */
export function blockPay(s: PlayState, sit: Situation, side: BlockSide, pay: Pay): number {
  if (pay === null) return 0;
  const g = backGain(s), made = madeIt(sit, g), job = side === 'blocker' ? (made ? 1 : 0) : s.result && !made ? 1 : 0;
  return pay * job + (1 - pay) * (pay < 1 ? epaOf(sit, g) * (side === 'blocker' ? 1 : -1) : 0);
}

export class BlockDriver {
  readonly traces: Record<BlockSide, BlockTrace> = { blocker: newTrace(), defender: newTrace() };
  private last: Record<BlockSide, number | null> = { blocker: null, defender: null };
  private at: Record<BlockSide, number> = { blocker: 0, defender: 0 };
  private ticks = 0;
  constructor(readonly scene: BlockScene, private drivers: BlockDrivers, private pays: Pays) {}

  /** What to send the engine this tick. */
  inputs(s: PlayState): StepInput[] {
    if (s.phase === 'presnap') { const id = blockIds(s); return BLOCK_SIDES.map((x) => ({ type: 'mind', id: id[x] })); }
    if (s.phase !== 'live') return [];
    const out: StepInput[] = [...backInputs(s, this.scene.gapX)], look = this.ticks % BLOCK_LOOK === 0;
    const was: Partial<Record<BlockSide, number>> = {};
    for (const side of BLOCK_SIDES) {
      const t = this.traces[side], open = openBlock(s, this.scene.config, side), last = this.last[side];
      let o = last ?? 0;
      if (look && t.n < MAX_LOOKS) {
        seeBlock(s, this.scene, side, this.pays[side] ?? 0, t.seen, t.n * BLOCK_SEEN);
        o = this.drivers[side](t.seen, t.n * BLOCK_SEEN, open, last, s);
        const paid = blockPay(s, this.scene.sit, side, this.pays[side]);
        if (t.n > 0) t.got[t.n - 1] = paid - this.at[side];
        this.at[side] = paid;
        t.open[t.n] = open; t.did[t.n] = o; t.n++;
        this.last[side] = o;
      // A block began or ended between looks: what he was doing may not be open now, so he stands until he looks.
      } else if (!(open & (1 << o)) && !(blockOptions(side)[o]!.shed || blockOptions(side)[o]!.dive)) o = -1;
      was[side] = o;
    }
    for (const side of BLOCK_SIDES) if (was[side]! >= 0) out.push(...blockInputs(s, this.scene, side, was[side]!, look));
    this.ticks++;
    return out;
  }
  /** The whistle: the last look gets the rest. */
  end(s: PlayState): void { for (const side of BLOCK_SIDES) { const t = this.traces[side]; if (t.n > 0) t.got[t.n - 1] = blockPay(s, this.scene.sit, side, this.pays[side]) - this.at[side]; } }
}

/** A whole rep with no screen. It ends at the whistle, or when the back is clean away. */
export function playBlock(seed: number, rep: BlockRep, sit: Situation, drivers: BlockDrivers, pays: Pays): { state: PlayState; driver: BlockDriver; yards: number } {
  const config = blockConfig(rep), driver = new BlockDriver({ config, sit, gapX: rep.gapX }, drivers, pays);
  let s = lineUpBlock(config, seed, rep, sit);
  s = step(s, [...driver.inputs(s), { type: 'snap' }], config);
  for (let i = 0; i < 300 && s.phase !== 'resolved'; i++) s = step(s, driver.inputs(s), config);
  driver.end(s);
  return { state: s, driver, yards: Math.min(LANE_YDS, backGain(s)) };
}
/** A roll in [0, 1) for a look: the same rep replays the same. */
export const blockRoll = (seed: number, tick: number, side: BlockSide): number => nextFloat((Math.imul(seed ^ 0x3c6ef372, 0x9e3779b1) + Math.imul(tick + 1, 0x85ebca6b) + (side === 'blocker' ? 0 : 0x1b873593)) >>> 0).value;
