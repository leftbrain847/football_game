/**
 * The trained minds at work in a full play (docs/decisions/learned_matchups.md): at each look, which matchup each man is
 * in (`matchesAt`), the mind for it as it was after the reps his dial says, what he sees with his share, and the option he
 * takes. A man in no matchup, or in one nobody has trained, stands and says so. Two things are still today's AI's and are
 * said out loud: the passer and the back until the ball is handed over.
 */
import { nextFloat, type PlayState, type ResolvedConfig, type StepInput } from '../../../../engine/src';
import { assignmentsOf, matchesAt, type AssignmentFact, type MatchupId, type Matches, type Why } from '../record';
import { forward, newNet, scratchOf, type Net } from '../net';
import type { Situation } from '../situation';
import type { Dials, ManDials } from './dials';
import type { FullMinds, Now } from './session';
import type { FullSeat, Where } from './seat';

/** Plain words for the six. */
export const MATCHUP_WORDS: Record<MatchupId, { first: string; second: string }> = {
  run_block: { first: 'Run block', second: 'Beat the block' },
  pass_block: { first: 'Pass block', second: 'Rush' },
  coverage: { first: 'Get open', second: 'Cover' },
  passer: { first: 'Throw or hold', second: 'Get the passer' },
  at_ball: { first: 'Catch it', second: 'Play the ball' },
  tackle: { first: 'Carry', second: 'Tackle' },
};
/** Why a man is in none of the six, as the screen says it. */
const IDLE: Partial<Record<Why, string>> = {
  handed_off: 'he has handed it off', threw: 'he has thrown it', ball_gone: 'the ball is gone', loose: 'the ball is loose', over: 'the play is over', nobody: 'nobody is matched with him',
};

/** How even two options must be before he mixes them, and what changing his mind must be worth (as in the drills). */
export const CHOOSE = { mix: 0.03, stick: 0.015 };
/** The option he takes: the best, near ties settled by `roll`; nothing worth more than anything else, he stands. */
export function choose(q: ArrayLike<number>, n: number, mask: number, roll: number, last: number | null, c = CHOOSE): number {
  let top = -Infinity, first = NaN, even = true;
  for (let i = 0; i < n; i++) {
    if (!(mask & (1 << i))) continue;
    if (Number.isNaN(first)) first = q[i]!; else if (q[i] !== first) even = false;
    top = Math.max(top, q[i]! + (i === last ? c.stick : 0));
  }
  if (even) return 0;
  const odds: number[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const gap = mask & (1 << i) ? (top - q[i]! - (i === last ? c.stick : 0)) / c.mix : Infinity, p = gap > 4 ? 0 : 1 / (1 + gap * gap * gap * gap);
    odds.push(p);
    sum += p;
  }
  let r = roll * sum, option = 0;
  for (let i = 0; i < n; i++) { if (odds[i]! <= 0) continue; option = i; r -= odds[i]!; if (r < 0) break; }
  return option;
}

/** The trained nets: a seat's at a stage, or null when nobody has trained it (or the drill has changed since). */
export type NetsFor = (seat: FullSeat, reps: number) => Net | null;

interface Busy { seat: FullSeat; option: number; him: string | null }

export class SeatMinds implements FullMinds {
  private seed = 0;
  private matches: Matches | null = null;
  private jobs: Record<string, AssignmentFact> = {};
  private busy = new Map<string, Busy>();
  private taken = new Set<string>();
  private seen = new Float32Array(512);
  private empties = new Map<FullSeat, Net>();
  /** Nets this man has changed by himself (`keeps`), by seat. */
  constructor(private seats: readonly FullSeat[], private nets: NetsFor, private sit: () => Situation) {}

  begin(seed: number): void { this.seed = seed; this.matches = null; this.jobs = {}; this.busy.clear(); this.taken.clear(); }

  private at(s: PlayState, config: ResolvedConfig): Matches {
    if (!this.matches || this.matches.tick !== s.tick) {
      this.matches = matchesAt(s, config, this.matches);
      if (s.phase === 'live') this.jobs = assignmentsOf(s, config);
    }
    return this.matches;
  }
  private empty(seat: FullSeat): Net {
    let n = this.empties.get(seat);
    if (!n) this.empties.set(seat, (n = newNet(seat.inputs, 1, seat.options.length, () => 0.5)));
    return n;
  }
  /** Whoever the ball is with, or meant for. */
  private ballOf(s: PlayState): string | null {
    const b = s.ball;
    return b.status === 'inFlight' ? b.targetId : s.yac?.carrierId ?? (b.status === 'held' ? b.carrierId : null);
  }

  drive(s: PlayState, config: ResolvedConfig, id: string, d: ManDials, look: boolean): { now: Now | null; inputs: readonly StepInput[] } {
    // Before the snap he is only taken: from then on nobody decides for him but his mind.
    if (s.phase === 'presnap') { if (this.taken.has(id)) return { now: null, inputs: [] }; this.taken.add(id); return { now: null, inputs: [{ type: 'mind', id }] }; }
    const M = look ? this.at(s, config) : this.matches;
    if (!M) return { now: null, inputs: [] };
    const m = M.by[id];
    if (!look) {
      const b = this.busy.get(id);
      return { now: null, inputs: b && this.taken.has(id) ? b.seat.orders(this.where(s, config, id, d, b), b.option, false) : [] };
    }
    const man = s.disks.find((x) => x.id === id);
    if (M.stage === 'mesh' && man?.side === 'offense' && (man.role === 'QB' || m?.matchup === 'tackle')) {
      this.busy.delete(id);
      const back = this.taken.delete(id);
      return { now: { kind: 'ai', why: man.role === 'QB' ? 'handing it off' : 'taking the handoff' }, inputs: back ? [{ type: 'mindOff', id }] : [] };
    }
    const take: StepInput[] = this.taken.has(id) ? [] : [{ type: 'mind', id }];
    this.taken.add(id);
    const stand = (now: Now): { now: Now; inputs: StepInput[] } => { this.busy.delete(id); return { now, inputs: [{ type: 'mind', id, go: { x: 0, y: 0 }, ...(man?.side === 'offense' ? { block: false } : {}) }] }; };
    if (!m?.matchup) return stand({ kind: 'idle', why: IDLE[m?.why ?? 'nobody'] ?? 'nobody is matched with him' });
    const words = MATCHUP_WORDS[m.matchup][m.seat], seat = this.seats.find((x) => x.matchup === m.matchup && x.seat === m.seat);
    if (!seat) return stand({ kind: 'none', why: words.toLowerCase() });
    // Nothing asked and nothing paid, or nothing learned: every option is worth exactly 0 to him.
    const net = d.strength === 'off' || d.learning === 0 || d.learning === 'ai' ? this.empty(seat) : this.nets(seat, d.learning);
    if (!net) return stand({ kind: 'none', why: words.toLowerCase() });
    const was = this.busy.get(id), last = was && was.seat === seat ? was.option : null;
    const w = this.where(s, config, id, d, { seat, option: 0, him: m.vs }), mask = seat.open(w) | 1;
    this.seen.fill(0, 0, seat.inputs);
    if (net.hidden > 1) seat.see(w, this.seen, 0);
    const q = forward(net, this.seen, 0, scratch(net)), option = choose(q, seat.options.length, mask, rollOf(this.seed, s.tick, id), last);
    const b: Busy = { seat, option, him: m.vs };
    this.busy.set(id, b);
    return {
      now: { kind: 'mind', matchup: words, foe: m.vs, picked: option, tried: false, rows: seat.options.map((o, i) => ({ label: o.label, worth: mask & (1 << i) ? q[i]! : NaN })) },
      inputs: [...take, ...seat.orders(w, option, true)],
    };
  }
  private where(s: PlayState, config: ResolvedConfig, me: string, d: ManDials, b: Busy): Where {
    return { s, config, sit: this.sit(), me, him: b.him, also: this.matches?.by[me]?.also ?? [], ball: this.ballOf(s), job: this.jobs[me] ?? null, share: d.strength === 'off' ? 0 : d.strength };
  }
  end(_s: PlayState, _dials: Dials): void { /* whoever keeps learning: with the learner */ }
}

const spaces = new Map<string, ReturnType<typeof scratchOf>>();
const scratch = (n: Net): ReturnType<typeof scratchOf> => { const k = `${n.hidden}/${n.outputs}`; let s = spaces.get(k); if (!s) spaces.set(k, (s = scratchOf(n))); return s; };
/** A roll for a look from the snap's seed, the tick and the man: the same snap again is the same. */
export const rollOf = (seed: number, tick: number, id: string): number => nextFloat((Math.imul(seed ^ 0x51ed27, 0x9e3779b1) + Math.imul(tick + 1, 0x85ebca6b) + Math.imul(Number(id.slice(1)) * 2 + (id[0] === 'd' ? 1 : 0) + 1, 0x1b873593)) >>> 0).value;
