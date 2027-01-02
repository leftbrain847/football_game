/**
 * The trained minds at work in a full play (docs/decisions/learned_matchups.md): at each look, which matchup each man is
 * in (`matchesAt`) and with whom, the drill's mind for it as it was after the reps his dial says, what he sees with his
 * assignment's share, and the option he takes: the drill's own code, handed two of the 22. A man in no matchup, or in one
 * nobody has trained, stands and says so. Today's AI still does two
 * things, said out loud: the handoff (the passer and the back until he has it), and going after a loose ball.
 */
import { nextFloat, type PlayerInput, type PlayResult, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import { CHOICE, LOOK_TICKS, decide } from '../brain';
import { inputsOf, paid, seeAll, type Drill, type Men, type Scene, type Sent, type Side } from '../drill';
import { FITS, passerAt, targetsOf, type Fit, type Jobs } from './fits';
import { LEARN, Learner } from '../learn';
import { copyNet, newNet, unpackNet, type Net } from '../net';
import { matchesAt, type ManMatch, type MatchupId, type Matches, type Why } from '../record';
import type { Trace } from '../rep';
import { COACH, readStages } from '../session';
import type { Situation } from '../situation';
import type { Learning, ManDials } from './dials';
import type { FullMinds, Now } from './session';

/** Plain words for the six, for the offense's man and the defense's. */
export const MATCHUP_WORDS: Record<MatchupId, Record<Side, string>> = {
  run_block: { back: 'Run block', tackler: 'Beat the block' },
  pass_block: { back: 'Pass block', tackler: 'Rush' },
  coverage: { back: 'Get open', tackler: 'Cover' },
  passer: { back: 'Throw or hold', tackler: 'Get the passer' },
  at_ball: { back: 'Catch it', tackler: 'Play the ball' },
  tackle: { back: 'Carry', tackler: 'Tackle' },
};
/** Why a man is in none of the six, as the screen says it. */
const IDLE: Partial<Record<Why, string>> = {
  handed_off: 'he has handed it off', threw: 'he has thrown it', ball_gone: 'the ball is gone', over: 'the play is over',
};

/** A person's inputs as orders for any man (a drill may still press the carrier's and the defender's buttons). Minds' orders pass as they are. */
export function ordersOf(id: string, sent: readonly Sent[]): Sent[] {
  const out: Sent[] = [];
  let pace = 1;
  for (const i of sent as readonly (PlayerInput | Sent)[]) {
    if (i.type === 'pace') { pace = i.share; if (pace === 0) out.push({ type: 'mind', id, go: { x: 0, y: 0 } }); }
    else if (i.type === 'steer' || i.type === 'defSteer') out.push({ type: 'mind', id, go: { x: i.x * pace, y: i.y * pace } });
    else if (i.type === 'move') out.push({ type: 'mind', id, act: { do: 'move', move: i.move, ...(i.dir ? { dir: i.dir } : {}) } });
    else if (i.type === 'defAction') out.push({ type: 'mind', id, act: { do: 'tackle' } });
    else if (i.type === 'mind' || i.type === 'mindOff') out.push(i);
  }
  return out;
}

/** Both men's nets by matchup and stage. */
export type Library = Partial<Record<MatchupId, Map<number, Record<Side, Net | null>>>>;
/** Load what has been trained. A file that is missing or no longer fits its drill leaves the matchup untrained. */
export async function loadLibrary(fits = FITS): Promise<Library> {
  const out: Library = {};
  await Promise.all((Object.keys(fits) as MatchupId[]).map(async (id) => {
    const d = fits[id].drill;
    if (!d?.trained) return;
    const file = await d.trained().catch(() => null), stages = readStages((file as { default?: unknown } | null)?.default ?? file, d);
    if (stages.length) out[id] = new Map(stages.map((x) => [x.reps, { back: unpackNet(x.back), tackler: unpackNet(x.tackler) }]));
  }));
  return out;
}

const MAX_LOOKS = 84;
/** Stands in for a whistle where a job is settled before it. */
const SETTLED: PlayResult = { kind: 'noContest', outcome: 'noContest', reason: 'arrival', points: 0, timeMs: 0, yards: 0, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null };
/** What a man who keeps learning is writing down in one stretch of one matchup. */
interface Note { matchup: MatchupId; side: Side; men: Men; trace: Trace; at: number; d: ManDials; moved?: boolean; settled?: number; closed?: boolean }
interface Busy { matchup: MatchupId; drill: Drill; side: Side; men: Men; option: number; hold: number; /** The man a passer is looking at. */ target?: string }
/** A man's own copy of a mind, once he has learned on his own. */
interface Own { net: Net; learner: Learner; from: Learning; snaps: number }

export class SeatMinds implements FullMinds {
  private seed = 0;
  private rng = 1;
  private matches: Matches | null = null;
  private jobs: Jobs = {};
  private busy = new Map<string, Busy>();
  private taken = new Set<string>();
  private empties = new Map<Drill, Record<Side, Net>>();
  private notes = new Map<string, Note>();
  private left: { id: string; n: Note }[] = [];
  private own = new Map<string, Own>();
  private due: { own: Own; steps: number; looks: number }[] = [];
  constructor(private library: Library, private sit: () => Situation, private fits: Readonly<Record<MatchupId, Fit>> = FITS) {}

  begin(seed: number, jobs: Jobs): void {
    this.seed = seed; this.rng = (seed ^ 0x6d2b79f5) >>> 0;
    this.matches = null; this.jobs = jobs;
    this.busy.clear(); this.taken.clear(); this.notes.clear(); this.left = [];
  }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };

  private at(s: PlayState, config: ResolvedConfig): Matches {
    if (!this.matches || this.matches.tick !== s.tick) this.matches = matchesAt(s, config, this.matches);
    return this.matches;
  }
  private empty(d: Drill, side: Side): Net {
    let n = this.empties.get(d);
    if (!n) { const e = (x: Side): Net => newNet(inputsOf(d), 2, d.options[x].length, () => 0.5); this.empties.set(d, (n = { back: e('back'), tackler: e('tackler') })); }
    return n[side];
  }
  /** His mind for this: empty, his own once he has learned here, or the trained one of his dial; null: nobody has trained it. */
  private netOf(id: string, matchup: MatchupId, drill: Drill, side: Side, d: ManDials): Net | null {
    if (d.strength === 'none') return this.empty(drill, side);
    const mine = this.own.get(`${id}/${matchup}/${side}`);
    if (d.keeps && mine && mine.from === d.learning) return mine.net;
    if (d.learning === 0 || d.learning === 'ai') return this.empty(drill, side);
    const n = this.library[matchup]?.get(d.learning)?.[side] ?? null;
    return n && n.inputs === inputsOf(drill) && n.outputs === drill.options[side].length ? n : null;
  }
  /** Snaps a man has learned from here, over every matchup he was in. */
  learnedHere(id: string): number { let n = 0; for (const [k, o] of this.own) if (k.startsWith(`${id}/`)) n = Math.max(n, o.snaps); return n; }

  private sitOf(s: PlayState, matchup: MatchupId, men: Men): Situation { const sit = this.sit(); return this.fits[matchup].sit?.(s, sit, men, this.jobs) ?? sit; }
  private sceneOf(s: PlayState, config: ResolvedConfig, b: Pick<Busy, 'drill' | 'matchup' | 'side' | 'men'>, d: ManDials): Scene {
    return { config, sit: this.sitOf(s, b.matchup, b.men), drill: b.drill, asks: { back: 'line', tackler: 'line', [b.side]: d.strength } };
  }

  drive(s: PlayState, config: ResolvedConfig, id: string, d: ManDials, look: boolean): { now: Now | null; inputs: readonly Sent[] } {
    // Before the snap he is only taken: from then on nobody decides for him but his mind.
    if (s.phase === 'presnap') { if (this.taken.has(id)) return { now: null, inputs: [] }; this.taken.add(id); return { now: null, inputs: [{ type: 'mind', id }] }; }
    if (!look) {
      const b = this.busy.get(id);
      if (!b?.drill.hold || !this.taken.has(id)) return { now: null, inputs: [] };
      return { now: null, inputs: ordersOf(id, b.drill.hold(this.view(s, config, b), this.sceneOf(s, config, b, d), b.side, b.option, b.men)) };
    }
    const M = this.at(s, config), m: ManMatch | undefined = M.by[id], man = s.disks.find((x) => x.id === id)!;
    if (M.stage === 'mesh' && man.side === 'offense' && (man.role === 'QB' || m?.matchup === 'tackle')) {
      this.close(id);
      return { now: { kind: 'ai', why: man.role === 'QB' ? 'handing it off' : 'taking the handoff' }, inputs: this.taken.delete(id) ? [{ type: 'mindOff', id }] : [] };
    }
    // A ball on the ground is none of the six either: today's AI goes after it.
    if (M.stage === 'loose') { this.close(id); return { now: { kind: 'ai', why: 'the ball is loose' }, inputs: this.taken.delete(id) ? [{ type: 'mindOff', id }] : [] }; }
    const take: Sent[] = this.taken.has(id) ? [] : [{ type: 'mind', id }];
    this.taken.add(id);
    const stand = (now: Now): { now: Now; inputs: Sent[] } => { this.close(id); return { now, inputs: [{ type: 'mind', id, go: { x: 0, y: 0 }, ...(man.side === 'offense' ? { block: false } : {}) }] }; };
    if (!m?.matchup) return stand({ kind: 'idle', why: IDLE[m?.why ?? 'nobody'] ?? 'nobody is matched with him' });
    const side: Side = m.seat === 'first' ? 'back' : 'tackler', words = MATCHUP_WORDS[m.matchup][side], base = this.fits[m.matchup].drill;
    if (!base) return stand({ kind: 'none', why: words.toLowerCase() });
    // A passer with no rush still has his clock, and nobody to watch.
    const vs = m.vs ?? '', men: Men = side === 'back' ? { back: id, tackler: vs } : { back: vs, tackler: id };
    const net = this.netOf(id, m.matchup, base, side, d);
    if (!net) return stand({ kind: 'none', why: words.toLowerCase() });
    const was = this.busy.get(id), same = was && was.matchup === m.matchup && was.side === side ? was : null;
    const b: Busy = { matchup: m.matchup, drill: base, side, men, option: 0, hold: 0 }, v = this.view(s, config, b), scene = this.sceneOf(s, config, b, d), roll = rollOf(this.seed, s.tick, id);
    let l = decide(net, v, scene, side, roll, same?.option ?? null, CHOICE, men);
    // A passer looks at each man he can throw to, prices everything he can do with that man in mind, and takes the best of it all.
    if (m.matchup === 'passer' && side === 'back') {
      let top = -Infinity;
      for (const target of targetsOf(s, id, this.jobs)) {
        const at = this.looking(target), x = decide(net, v, { ...scene, drill: at }, side, roll, same?.target === target ? same.option : null, CHOICE, men), best = Math.max(...x.worth.filter((w) => !Number.isNaN(w)));
        if (best > top) { top = best; l = x; b.drill = at; b.target = target; }
      }
      scene.drill = b.drill;
    }
    const drill = b.drill;
    b.option = l.option;
    // A man who keeps learning tries something at random now and then, as in practice, and writes down what it paid.
    let tried = false;
    if (d.keeps && d.strength !== 'none') {
      const open = l.worth.flatMap((x, i) => (Number.isNaN(x) ? [] : [i]));
      if (same && same.hold > 0 && open.includes(same.option)) { b.option = same.option; b.hold = same.hold - 1; tried = true; }
      else if (this.draw() < COACH.least) { b.option = open[Math.min(open.length - 1, Math.floor(this.draw() * open.length))]!; b.hold = Math.floor(this.draw() * 5); tried = true; }
      this.note(id, s, v, scene, b, d, l.worth);
    }
    this.busy.set(id, b);
    const rows = drill.rows[side].map((r) => ({ label: r.label, worth: r.of.reduce((x, o) => (Number.isNaN(l.worth[o] ?? NaN) ? x : Number.isNaN(x) ? l.worth[o]! : Math.max(x, l.worth[o]!)), NaN) }));
    return {
      now: { kind: 'mind', matchup: words, foe: b.target ?? m.vs, picked: drill.rows[side].findIndex((r) => r.of.includes(b.option)), tried, rows },
      inputs: [...take, ...ordersOf(id, drill.inputs(v, scene, side, b.option, men))],
    };
  }
  private view(s: PlayState, config: ResolvedConfig, b: Pick<Busy, 'matchup' | 'men'>): PlayState { return this.fits[b.matchup].view?.(s, config, b.men) ?? s; }
  private byTarget = new Map<string, Drill>();
  private looking(target: string): Drill { let d = this.byTarget.get(target); if (!d) this.byTarget.set(target, (d = passerAt(target)!)); return d; }

  // --- who keeps learning -------------------------------------------------------------------------------------------
  private pay(n: Note, s: PlayState): number {
    if (n.settled !== undefined) return n.settled;
    const f = this.fits[n.matchup], due = f.dueMs?.(s, n.men, this.jobs) ?? null, sit = this.sitOf(s, n.matchup, n.men);
    if (due === null) return paid(f.drill!, s, sit, n.side, n.d.strength, n.men);
    // His job is over at its own time (open at the spot when the ball should be there): paid then, and only once.
    if (s.timeMs < due && !s.result) return 0;
    return (n.settled = paid(f.drill!, { ...s, result: s.result ?? SETTLED }, sit, n.side, n.d.strength, n.men));
  }
  private note(id: string, s: PlayState, v: PlayState, scene: Scene, b: Busy, d: ManDials, worth: readonly number[]): void {
    let n = this.notes.get(id);
    if (n && (n.matchup !== b.matchup || n.side !== b.side)) { this.close(id); n = undefined; }
    // Another man to beat, the same job: one stretch, and nothing is paid for the change itself.
    if (n && (n.men.back !== b.men.back || n.men.tackler !== b.men.tackler)) { const t = n.trace; if (t.n > 0 && t.n < MAX_LOOKS) t.got[t.n - 1] = this.pay(n, s) - n.at; n.men = b.men; n.at = this.pay(n, s); n.moved = true; }
    const size = inputsOf(b.drill);
    if (!n) this.notes.set(id, (n = { matchup: b.matchup, side: b.side, men: b.men, at: 0, d, trace: { n: 0, seen: new Float32Array(MAX_LOOKS * size), open: new Uint32Array(MAX_LOOKS), did: new Uint8Array(MAX_LOOKS), got: new Float32Array(MAX_LOOKS) } }));
    const t = n.trace, now = this.pay(n, s);
    if (t.n >= MAX_LOOKS) return;
    if (n.settled !== undefined) { if (!n.closed) { n.closed = true; if (t.n > 0) t.got[t.n - 1] = now - n.at; n.at = now; } return; }
    if (t.n > 0 && !n.moved) t.got[t.n - 1] = now - n.at;
    n.moved = false;
    seeAll(v, scene, b.side, b.men, t.seen, t.n * size);
    t.open[t.n] = worth.reduce((m, x, i) => (Number.isNaN(x) ? m : m | (1 << i)), 0);
    t.did[t.n] = b.option;
    t.got[t.n] = 0;
    t.n++;
    n.at = now;
  }
  /** He has left a matchup: what he wrote down waits for the whistle, since what he did there is worth what the play comes to. */
  private close(id: string): void {
    this.busy.delete(id);
    const n = this.notes.get(id);
    if (!n) return;
    this.notes.delete(id);
    if (n.trace.n) this.left.push({ id, n });
  }
  private learn(id: string, n: Note, s: PlayState, counted: Set<Own>): void {
    const t = n.trace, drill = this.fits[n.matchup].drill!, key = `${id}/${n.matchup}/${n.side}`;
    if (!n.closed) t.got[t.n - 1] = this.pay(n, s) - n.at;
    let o = this.own.get(key);
    if (!o || o.from !== n.d.learning) {
      const from = this.netOf(id, n.matchup, drill, n.side, { ...n.d, keeps: false });
      if (!from) return;
      // An empty man needs room to learn in: the drill's own size, every option still worth 0.
      const net = n.d.learning === 0 ? newNet(inputsOf(drill), COACH.hidden, drill.options[n.side].length, this.draw) : copyNet(from);
      this.own.set(key, (o = { net, learner: new Learner(net, n.side, { ...LEARN, keep: KEEP_LOOKS, rate: COACH.rate, refresh: 200 }), from: n.d.learning, snaps: 0 }));
    }
    o.learner.add(t);
    if (!counted.has(o)) { counted.add(o); o.snaps++; }
    this.due.push({ own: o, steps: COACH.repSteps, looks: t.n });
  }
  end(s: PlayState): void {
    for (const id of [...this.notes.keys()]) this.close(id);
    const counted = new Set<Own>();
    for (const { id, n } of this.left) this.learn(id, n, s, counted);
    this.left = [];
  }
  /** Go over what was written down until `until()` says stop (between snaps: a few ms a frame). */
  study(until: () => boolean): boolean {
    while (this.due.length && !until()) {
      const d = this.due[0]!;
      d.own.learner.step(this.draw, d.looks);
      if (--d.steps <= 0) this.due.shift();
    }
    return this.due.length > 0;
  }
  /** Everyone back to his dial: what was learned here is dropped. */
  forget(): void { this.own.clear(); this.due = []; }
}
/** Looks a man keeps of his own snaps here. */
const KEEP_LOOKS = 4000;

/** A roll for a look from the snap's seed, the tick and the man: the same snap again is the same. */
export const rollOf = (seed: number, tick: number, id: string): number => nextFloat((Math.imul(seed ^ 0x51ed27, 0x9e3779b1) + Math.imul(tick + 1, 0x85ebca6b) + Math.imul(Number(id.slice(1)) * 2 + (id[0] === 'd' ? 1 : 0) + 1, 0x1b873593)) >>> 0).value;
export { LOOK_TICKS };
