/**
 * The full-play screen's side of a learned team (docs/decisions/learned_matchups.md): which trained mind each man has by
 * his dial, his own copy once he goes on learning here, and in plain words what he is doing. How they decide and what
 * they are paid is `team.ts`, the same class the long training runs.
 */
import { nextFloat, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import { inputsOf, type Drill, type Sent, type Side } from '../drill';
import { LEARN, Learner } from '../learn';
import { copyNet, newNet, type Net } from '../net';
import type { MatchupId } from '../record';
import { COACH, mindOf, readStages, type Stage } from '../session';
import type { Situation } from '../situation';
import { dialsOf, type Dials, type Learning, type Spot } from './dials';
import { IN_PLAY } from './in_play';
import { TOGETHER } from './trained';
import { Team, rowsOf, type Learned } from './team';

/** Plain words for the six, for the offense's man and the defense's. */
export const MATCHUP_WORDS: Record<MatchupId, Record<Side, string>> = {
  run_block: { back: 'Run block', tackler: 'Beat the block' },
  pass_block: { back: 'Pass block', tackler: 'Rush' },
  coverage: { back: 'Get open', tackler: 'Cover' },
  passer: { back: 'Throw or hold', tackler: 'Get the passer' },
  at_ball: { back: 'Catch it', tackler: 'Play the ball' },
  tackle: { back: 'Carry', tackler: 'Tackle' },
};

/** What a man is doing right now, as the screen tells it. */
export type Now =
  /** His mind priced his options and took one. `foe`: who he is up against; `to`: who a passer would throw to. */
  | { kind: 'mind'; matchup: string; foe: string | null; to: string | null; rows: readonly { label: string; worth: number }[]; picked: number; tried: boolean }
  /** Nobody has trained him for what he is in the middle of: he stands. `why` in plain words. */
  | { kind: 'none'; why: string }
  /** Nothing for a mind to decide at this moment; `why` says what is going on. */
  | { kind: 'idle'; why: string }
  /** What nobody is taught, and the engine does for him: the handoff, a loose ball. */
  | { kind: 'engine'; why: string };

/** Both men's nets by matchup and stage. */
export type Library = Partial<Record<MatchupId, Map<number, Record<Side, Net | null>>>>;
/** Load what has been trained. A file that is missing or no longer fits its drill leaves the matchup untrained. */
export async function loadLibrary(): Promise<Library> {
  const out: Library = {};
  await Promise.all((Object.keys(IN_PLAY) as MatchupId[]).map(async (id) => {
    const d = IN_PLAY[id]?.drill;
    if (!d) return;
    const read = async (from?: () => Promise<unknown>): Promise<Stage[]> => { const file = await from?.().catch(() => null); return readStages((file as { default?: unknown } | null)?.default ?? file, d); };
    const both = await read(TOGETHER[id]), stages = both.length ? both : await read(d.trained);
    if (stages.length) out[id] = new Map(stages.map((x) => [x.reps, { back: mindOf(x.back, 'back', d), tackler: mindOf(x.tackler, 'tackler', d) }]));
  }));
  return out;
}

export interface Snap { seed: number; config: ResolvedConfig; sit: Situation; spots: readonly Spot[]; dials: Dials }
/** A man's own copy of a mind, once he has learned here on his own. */
interface Own { net: Net; learner: Learner; from: Learning; snaps: number }
/** Looks a man keeps of his own snaps here. */
const KEEP_LOOKS = 4000;

export class DialMinds {
  private team: Team | null = null;
  private snap: Snap | null = null;
  private rng = 1;
  /** Matchups a man was in this snap with no mind for it, by id. */
  readonly lacked = new Map<string, string>();
  private empties = new Map<Drill, Record<Side, Net>>();
  private own: Map<string, Own>;
  private due: { own: Own; steps: number; looks: number }[] = [];
  /** `from`: the men of another `DialMinds`, sharing what each has learned there. `still`: they play with it and learn nothing more. */
  constructor(private library: Library, from: DialMinds | null = null, private still = false) { this.own = from?.own ?? new Map(); }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };

  /** A snap is lined up with these dials. */
  begin(snap: Snap): void {
    this.snap = snap;
    this.rng = (snap.seed ^ 0x6d2b79f5) >>> 0;
    this.lacked.clear();
    const men: Record<string, Learned> = {};
    for (const s of snap.spots) {
      const d = dialsOf(snap.dials, s.place);
      if (d.learning === 'ai') continue;
      const keeps = d.keeps && d.strength !== 'none', learns = keeps && !this.still;
      men[s.id] = { ask: d.strength, learns, wander: learns ? COACH.least : 0, mind: (m, side) => this.netOf(s.id, m, side, d.strength === 'none' ? 0 : d.learning, keeps) };
    }
    this.team = new Team(snap.config, snap.sit, men, snap.seed, this.draw);
  }
  private empty(d: Drill, side: Side): Net {
    let n = this.empties.get(d);
    if (!n) { const e = (x: Side): Net => newNet(inputsOf(d), 2, d.options[x].length, () => 0.5); this.empties.set(d, (n = { back: e('back'), tackler: e('tackler') })); }
    return n[side];
  }
  /** His mind for a matchup: his own once he has learned here, empty, or the trained one of his dial; null (and noted): nobody has trained it. */
  private netOf(id: string, matchup: MatchupId, side: Side, learning: Learning, own: boolean): Net | null {
    const drill = IN_PLAY[matchup]?.drill, mine = own ? this.own.get(`${id}/${matchup}/${side}`) : undefined;
    const net = !drill ? null : mine && mine.from === learning ? mine.net : learning === 0 ? this.empty(drill, side) : this.library[matchup]?.get(learning as number)?.[side] ?? null;
    if (!net) this.lacked.set(id, MATCHUP_WORDS[matchup][side].toLowerCase());
    return net;
  }

  /** What to send the engine this tick: the men taken as they line up, then their orders. */
  inputs(s: PlayState, first: boolean): Sent[] {
    if (!this.team) return [];
    if (s.phase === 'presnap') return first ? this.team.take(s) : [];
    return this.team.orders(s);
  }
  nowOf(id: string): Now | null {
    const d = this.team?.doing.get(id);
    if (!d) return null;
    if (d.kind === 'none') { const w = this.lacked.get(id); return w && d.why === UNTAUGHT ? { kind: 'none', why: w } : { kind: 'idle', why: d.why }; }
    if (d.kind === 'engine') return d;
    return { kind: 'mind', matchup: MATCHUP_WORDS[d.matchup][d.side], foe: d.foe, to: d.target ?? null, tried: d.tried, ...rowsOf(d) };
  }

  /** The whistle: whoever goes on learning takes his own snap to his own mind. */
  end(s: PlayState): void {
    const snap = this.snap;
    if (!this.team || !snap) return;
    const counted = new Set<Own>(), by = new Map(snap.spots.map((x) => [x.id, dialsOf(snap.dials, x.place)]));
    for (const { id, matchup, side, trace } of this.team.end(s)) {
      const d = by.get(id)!, drill = IN_PLAY[matchup]!.drill, key = `${id}/${matchup}/${side}`;
      if (!d.keeps || d.strength === 'none' || !trace.n) continue;
      let o = this.own.get(key);
      if (!o || o.from !== d.learning) {
        const from = this.netOf(id, matchup, side, d.learning, false);
        if (!from) continue;
        // An empty man needs room to learn in: the drill's own size, every option still worth 0.
        const net = d.learning === 0 ? newNet(inputsOf(drill), COACH.hidden, drill.options[side].length, this.draw) : copyNet(from);
        this.own.set(key, (o = { net, learner: new Learner(net, side, { ...LEARN, keep: KEEP_LOOKS, rate: COACH.rate, refresh: 200 }), from: d.learning, snaps: 0 }));
      }
      o.learner.add(trace);
      if (!counted.has(o)) { counted.add(o); o.snaps++; }
      this.due.push({ own: o, steps: COACH.repSteps, looks: trace.n });
    }
  }
  /** Go over what was written down until `until()` says stop (between snaps: a few ms a frame); true while there is more. */
  study(until: () => boolean): boolean {
    while (this.due.length && !until()) {
      const d = this.due[0]!;
      d.own.learner.step(this.draw, d.looks);
      if (--d.steps <= 0) this.due.shift();
    }
    return this.due.length > 0;
  }
  /** Snaps a man has learned from here. */
  learnedHere(id: string): number { let n = 0; for (const [k, o] of this.own) if (k.startsWith(`${id}/`)) n = Math.max(n, o.snaps); return n; }
  /** Everyone back to his dial: what was learned here is dropped. */
  forget(): void { this.own.clear(); this.due = []; }
}
/** `Team`'s words for a man with no mind for his matchup. */
const UNTAUGHT = 'nobody has taught him this';
