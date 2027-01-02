/** One passer v pressure rep: who decides at each look, what it paid, and how it ended. Same loop for training and for the rep on screen. */
import { step, type PlayState, type StepInput } from '../../../../engine/src';
import { LOOK_TICKS } from '../brain';
import { epaOf, madeIt } from '../situation';
import { coverOrders, configOf, IDS, lineUpPressure, snapPressure, type PressureRep } from './lineup';
import { PRESSURE_SEEN, PRESSURE_SIDES, pressureOpen, pressureOrders, pressureView, seePressure, type PressureSide, type View } from './mind';

export type Shares = Record<PressureSide, number | null>;
export type PressureChooser = (s: PlayState, v: View, side: PressureSide, last: number | null) => number;

/** How a rep ended, in football terms. `made`: his man caught it at or past the distance asked for. */
export interface PressureEnd { how: 'caught' | 'incomplete' | 'picked' | 'sack' | 'away' | 'time'; yards: number; made: boolean; sacked: boolean; epa: number }
export function pressureEnd(s: PlayState, r: PressureRep): PressureEnd | null {
  const x = s.result;
  if (!x) return null;
  const q = s.disks.find((d) => d.id === IDS.passer)!, back = Math.min(0, q.pos.y - s.losY);
  const end = (how: PressureEnd['how'], yards: number, lost = false): PressureEnd => ({ how, yards, made: how === 'caught' && madeIt(r.sit, yards), sacked: how === 'sack', epa: epaOf(r.sit, yards, lost) });
  if (x.reason === 'sack') return end('sack', back);
  // Out of time with the ball in his hand is as good as a sack where he stands.
  if (x.reason === 'pocketExpired' || x.reason === 'timeout') return end('time', back);
  if (x.reason === 'throwaway') return end('away', 0);
  if (x.kind === 'receiverWins') return end('caught', x.yards);
  if (x.kind === 'defenderWins') return end('picked', s.ball.status === 'dead' ? s.ball.pos.y - s.losY : 0, true);
  return end('incomplete', 0);
}
/** What a rep pays a man: his share for the job (the passer completes it at the distance, the rusher gets to him with the ball still in his hand), the rest for EPA. Asked nothing, nothing. */
export function pressurePay(e: PressureEnd | null, side: PressureSide, share: number | null): number {
  if (!e || share === null) return 0;
  const job = side === 'passer' ? (e.made ? 1 : 0) : e.sacked ? 1 : 0;
  return share * job + (1 - share) * (side === 'passer' ? e.epa : -e.epa);
}

export interface PressureTrace { n: number; seen: Float32Array; open: Uint16Array; did: Uint8Array; got: Float32Array }
const MAX = 64;
const blank = (): PressureTrace => ({ n: 0, seen: new Float32Array(MAX * PRESSURE_SEEN), open: new Uint16Array(MAX), did: new Uint8Array(MAX), got: new Float32Array(MAX) });

export class PressureDriver {
  readonly traces: Record<PressureSide, PressureTrace> = { passer: blank(), rusher: blank() };
  last: Record<PressureSide, number | null> = { passer: null, rusher: null };
  private ticks = 0;
  constructor(readonly rep: PressureRep, private who: Record<PressureSide, PressureChooser | null>, private shares: Shares) {}
  orders(s: PlayState): StepInput[] {
    if (s.phase !== 'live') return [];
    const out = coverOrders(s, this.rep), config = configOf(this.rep);
    if (this.ticks++ % LOOK_TICKS) return out;
    for (const side of PRESSURE_SIDES) {
      const v = pressureView(this.rep, config, IDS, s, this.shares[side]), open = pressureOpen(s, v, side), d = this.who[side];
      // Nothing to decide: the ball is gone, or he is still in his block.
      if (!d || !open || (side === 'rusher' && (v.held || !v.rusher))) continue;
      const o = d(s, v, side, this.last[side]), t = this.traces[side];
      this.last[side] = o;
      out.push(...pressureOrders(s, v, side, o));
      if (t.n < MAX) { seePressure(s, v, side, t.seen, t.n * PRESSURE_SEEN); t.open[t.n] = open; t.did[t.n] = o; t.got[t.n] = 0; t.n++; }
    }
    return out;
  }
  end(s: PlayState): PressureEnd | null {
    const e = pressureEnd(s, this.rep);
    for (const side of PRESSURE_SIDES) { const t = this.traces[side]; if (t.n > 0) t.got[t.n - 1] = pressurePay(e, side, this.shares[side]); }
    return e;
  }
}

export function playPressure(seed: number, rep: PressureRep, who: Record<PressureSide, PressureChooser | null>, shares: Shares): { state: PlayState; driver: PressureDriver; end: PressureEnd | null } {
  const config = configOf(rep), d = new PressureDriver(rep, who, shares);
  let s = snapPressure(lineUpPressure(rep, seed), rep);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, d.orders(s), config);
  return { state: s, driver: d, end: d.end(s) };
}
