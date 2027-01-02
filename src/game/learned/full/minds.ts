/**
 * The trained minds at work in a full play (docs/decisions/learned_matchups.md): at each look, which matchup each man is
 * in (`matchesAt`) and with whom, the drill's mind for it as it was after the reps his dial says, what he sees with his
 * assignment's share, and the option he takes: the drill's own code, handed two of the 22. A man in no matchup, or in one
 * nobody has trained, stands and says so. Two things are today's AI's still and are said out loud: the passer and the
 * back until the ball is handed over.
 */
import { nextFloat, type PlayerInput, type PlayState, type ResolvedConfig, type Stone } from '../../../../engine/src';
import { CHOICE, LOOK_TICKS, decide } from '../brain';
import { inputsOf, paid, seeAll, withStrength, type Drill, type Men, type Scene, type Sent, type Side } from '../drill';
import { AT_THE_BALL } from '../drills/at_the_ball';
import { COVERAGE } from '../drills/coverage';
import { OKLAHOMA } from '../drills/oklahoma';
import { PASSER } from '../drills/passer';
import { PASS_BLOCK } from '../drills/pass_block';
import { RUN_BLOCK } from '../drills/run_block';
import { LEARN, Learner } from '../learn';
import { MATCHUP } from '../matchup';
import { copyNet, newNet, unpackNet, type Net } from '../net';
import { assignmentsOf, matchesAt, type AssignmentFact, type ManMatch, type MatchupId, type Matches, type Why } from '../record';
import type { Trace } from '../rep';
import { COACH, readStages } from '../session';
import type { Situation } from '../situation';
import type { Learning, ManDials } from './dials';
import type { FullMinds, Now } from './session';

const on = (d: Drill | null): Drill | null => (d ? withStrength(d) : null);
/** The drill that trains each of the six (null: not built yet). */
export const FULL_DRILLS: Readonly<Record<MatchupId, Drill | null>> = { run_block: on(RUN_BLOCK), pass_block: on(PASS_BLOCK), coverage: on(COVERAGE), passer: on(PASSER), at_ball: on(AT_THE_BALL), tackle: on(OKLAHOMA) };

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
  handed_off: 'he has handed it off', threw: 'he has thrown it', ball_gone: 'the ball is gone', loose: 'the ball is loose', over: 'the play is over',
};

/** The play as a drill knows it: its two men under the roles and on the field it was trained with. */
export type ViewOf = (s: PlayState, config: ResolvedConfig, men: Men) => PlayState;
/** The play moved `dx` yards across. Positions only, so what it costs is a copy of each man. */
const across = (s: PlayState, dx: number): PlayState => (dx === 0 ? s : { ...s, disks: s.disks.map((d): Stone => ({ ...d, pos: { x: d.pos.x + dx, y: d.pos.y } })) });
/** How far to move the field across so a spot sits in a lane `laneYds` wide: in its middle, or as near a sideline as he really is. */
export const laneShift = (x: number, fieldYds: number, laneYds: number): number => (x < laneYds / 2 ? 0 : fieldYds - x < laneYds / 2 ? laneYds - fieldYds : laneYds / 2 - x);
/** Oklahoma is played in a narrow lane: in a full play the lane goes with the carrier. The tackler he is matched with is the one he reads. */
const VIEWS: Partial<Record<MatchupId, ViewOf>> = {
  tackle(s, config, men) {
    const b = s.disks.find((d) => d.id === men.back);
    const near = { ...s, disks: s.disks.filter((d) => d.id === men.back || d.id === men.tackler) };
    return b ? across(near, laneShift(b.pos.x, config.sport.field.widthYds, MATCHUP.lane.widthYds)) : near;
  },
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

/** What the drill's goal is in this play, for the man and his matchup (`Situation.ask`: seconds, yards of air, the gap). */
export type AskOf = (s: PlayState, config: ResolvedConfig, men: Men, job: AssignmentFact | null) => number | undefined;

/** Both men's nets by matchup and stage. */
export type Library = Partial<Record<MatchupId, Map<number, Record<Side, Net | null>>>>;
/** Load what has been trained. A file that is missing or no longer fits its drill leaves the matchup untrained. */
export async function loadLibrary(drills = FULL_DRILLS): Promise<Library> {
  const out: Library = {};
  await Promise.all((Object.keys(drills) as MatchupId[]).map(async (id) => {
    const d = drills[id];
    if (!d?.trained) return;
    const file = await d.trained().catch(() => null), stages = readStages((file as { default?: unknown } | null)?.default ?? file, d);
    if (stages.length) out[id] = new Map(stages.map((x) => [x.reps, { back: unpackNet(x.back), tackler: unpackNet(x.tackler) }]));
  }));
  return out;
}

const MAX_LOOKS = 84;
/** What a man who keeps learning is writing down in one stretch of one matchup. */
interface Note { matchup: MatchupId; side: Side; men: Men; trace: Trace; at: number; d: ManDials; moved?: boolean }
interface Busy { matchup: MatchupId; drill: Drill; side: Side; men: Men; option: number; hold: number }
/** A man's own copy of a mind, once he has learned on his own. */
interface Own { net: Net; learner: Learner; from: Learning; snaps: number }

export class SeatMinds implements FullMinds {
  private seed = 0;
  private rng = 1;
  private matches: Matches | null = null;
  private jobs: Record<string, AssignmentFact> = {};
  private busy = new Map<string, Busy>();
  private taken = new Set<string>();
  private empties = new Map<Drill, Record<Side, Net>>();
  private notes = new Map<string, Note>();
  private left: { id: string; n: Note }[] = [];
  private own = new Map<string, Own>();
  private due: { own: Own; steps: number; looks: number }[] = [];
  constructor(private library: Library, private sit: () => Situation, private drills = FULL_DRILLS, private asks: Partial<Record<MatchupId, AskOf>> = {}) {}

  begin(seed: number): void {
    this.seed = seed; this.rng = (seed ^ 0x6d2b79f5) >>> 0;
    this.matches = null; this.jobs = {};
    this.busy.clear(); this.taken.clear(); this.notes.clear(); this.left = [];
  }
  private draw = (): number => { const r = nextFloat(this.rng); this.rng = r.state; return r.value; };

  private at(s: PlayState, config: ResolvedConfig): Matches {
    if (!this.matches || this.matches.tick !== s.tick) {
      this.matches = matchesAt(s, config, this.matches);
      if (s.phase === 'live') this.jobs = assignmentsOf(s, config);
    }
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

  private sceneOf(s: PlayState, config: ResolvedConfig, drill: Drill, matchup: MatchupId, side: Side, men: Men, me: string, d: ManDials): Scene {
    const ask = this.asks[matchup]?.(s, config, men, this.jobs[me] ?? null), sit = this.sit();
    return { config, sit: ask === undefined ? sit : ({ ...sit, ask } as Situation), drill, asks: { back: 'line', tackler: 'line', [side]: d.strength } };
  }

  drive(s: PlayState, config: ResolvedConfig, id: string, d: ManDials, look: boolean): { now: Now | null; inputs: readonly Sent[] } {
    // Before the snap he is only taken: from then on nobody decides for him but his mind.
    if (s.phase === 'presnap') { if (this.taken.has(id)) return { now: null, inputs: [] }; this.taken.add(id); return { now: null, inputs: [{ type: 'mind', id }] }; }
    if (!look) {
      const b = this.busy.get(id);
      if (!b?.drill.hold || !this.taken.has(id)) return { now: null, inputs: [] };
      return { now: null, inputs: ordersOf(id, b.drill.hold(this.view(s, config, b), this.sceneOf(s, config, b.drill, b.matchup, b.side, b.men, id, d), b.side, b.option, b.men)) };
    }
    const M = this.at(s, config), m: ManMatch | undefined = M.by[id], man = s.disks.find((x) => x.id === id)!;
    if (M.stage === 'mesh' && man.side === 'offense' && (man.role === 'QB' || m?.matchup === 'tackle')) {
      this.close(id);
      return { now: { kind: 'ai', why: man.role === 'QB' ? 'handing it off' : 'taking the handoff' }, inputs: this.taken.delete(id) ? [{ type: 'mindOff', id }] : [] };
    }
    const take: Sent[] = this.taken.has(id) ? [] : [{ type: 'mind', id }];
    this.taken.add(id);
    const stand = (now: Now): { now: Now; inputs: Sent[] } => { this.close(id); return { now, inputs: [{ type: 'mind', id, go: { x: 0, y: 0 }, ...(man.side === 'offense' ? { block: false } : {}) }] }; };
    if (!m?.matchup) return stand({ kind: 'idle', why: IDLE[m?.why ?? 'nobody'] ?? 'nobody is matched with him' });
    const side: Side = m.seat === 'first' ? 'back' : 'tackler', words = MATCHUP_WORDS[m.matchup][side], drill = this.drills[m.matchup];
    if (!drill) return stand({ kind: 'none', why: words.toLowerCase() });
    // A passer nobody is near still has the clock: the nearest man of the rush, or anyone, stands in for the one he watches.
    const vs = m.vs ?? m.also[0] ?? s.disks.find((x) => x.side !== man.side)!.id, men: Men = side === 'back' ? { back: id, tackler: vs } : { back: vs, tackler: id };
    const net = this.netOf(id, m.matchup, drill, side, d);
    if (!net) return stand({ kind: 'none', why: words.toLowerCase() });
    const was = this.busy.get(id), same = was && was.drill === drill && was.side === side ? was : null;
    const b: Busy = { matchup: m.matchup, drill, side, men, option: 0, hold: 0 }, v = this.view(s, config, b), scene = this.sceneOf(s, config, drill, m.matchup, side, men, id, d);
    const l = decide(net, v, scene, side, rollOf(this.seed, s.tick, id), same?.option ?? null, CHOICE, men);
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
      now: { kind: 'mind', matchup: words, foe: m.vs, picked: drill.rows[side].findIndex((r) => r.of.includes(b.option)), tried, rows },
      inputs: [...take, ...ordersOf(id, drill.inputs(v, scene, side, b.option, men))],
    };
  }
  private view(s: PlayState, config: ResolvedConfig, b: Pick<Busy, 'matchup' | 'men'>): PlayState { return VIEWS[b.matchup]?.(s, config, b.men) ?? s; }

  // --- who keeps learning -------------------------------------------------------------------------------------------
  private pay(n: Note, s: PlayState): number { const d = this.drills[n.matchup]!; return paid(d, s, this.sit(), n.side, n.d.strength, n.men); }
  private note(id: string, s: PlayState, v: PlayState, scene: Scene, b: Busy, d: ManDials, worth: readonly number[]): void {
    let n = this.notes.get(id);
    if (n && (n.matchup !== b.matchup || n.side !== b.side)) { this.close(id); n = undefined; }
    // Another man to beat, the same job: one stretch, and nothing is paid for the change itself.
    if (n && (n.men.back !== b.men.back || n.men.tackler !== b.men.tackler)) { const t = n.trace; if (t.n > 0 && t.n < MAX_LOOKS) t.got[t.n - 1] = this.pay(n, s) - n.at; n.men = b.men; n.at = this.pay(n, s); n.moved = true; }
    const size = inputsOf(b.drill);
    if (!n) this.notes.set(id, (n = { matchup: b.matchup, side: b.side, men: b.men, at: 0, d, trace: { n: 0, seen: new Float32Array(MAX_LOOKS * size), open: new Uint32Array(MAX_LOOKS), did: new Uint8Array(MAX_LOOKS), got: new Float32Array(MAX_LOOKS) } }));
    const t = n.trace, now = this.pay(n, s);
    if (t.n >= MAX_LOOKS) return;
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
    const t = n.trace, drill = this.drills[n.matchup]!, key = `${id}/${n.matchup}/${n.side}`;
    t.got[t.n - 1] = this.pay(n, s) - n.at;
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
