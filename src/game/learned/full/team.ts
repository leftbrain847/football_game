/**
 * Every learned man of a play at once (docs/decisions/learned_matchups.md). Ten times a second each man asks who he is up
 * against and in which of the six matchups (`matchesAt`), and decides with the mind for it, as in its drill: he sees, he
 * puts a worth on each thing he can do, he takes the best. The long training, "keeps learning" on the phone and the
 * play on screen all run this. Nothing here knows a position or says what to choose.
 */
import { nextFloat, type PlayState, type ResolvedConfig, type StepInput } from '../../../../engine/src';
import { decide } from '../brain';
import { coreJobs, type CoreJob } from '../core_plays';
import { inputsOf, paid, seeAll, SHARE, type Assignment, type Drill, type Men, type MindRow, type Scene, type Side } from '../drill';
import type { Net } from '../net';
import { matchesAt, outcomeOf, type Matches, type MatchupId } from '../record';
import type { Trace } from '../rep';
import type { Situation } from '../situation';
import { IN_PLAY, type InPlay, type Play } from './in_play';

/** Engine ticks between two looks, as in the drills. */
const LOOK_TICKS = 2;
const MAX_LOOKS = 90;
/** The back's job on a called run is to take it through his gap: where he crosses the line may be this far off it, yards. */
const GAP_YDS = 3.5;

/** Who a man is this snap. `ask`: how strongly he follows his assignment. */
export interface Learned {
  ask: Assignment;
  /** His mind for a matchup, or null: nobody has taught him it. */
  mind(matchup: MatchupId, side: Side): Net | null;
  /** How often he tries something at random (0: never). */
  wander: number;
  /** He goes on learning: what he did is written down for him (`end`). */
  learns: boolean;
}
/** What he is doing now: the matchup, who he is looking at, what each option is worth to him and his pick; or why there is none. */
export type Doing =
  | { kind: 'mind'; matchup: MatchupId; side: Side; drill: Drill; foe: string | null; worth: number[]; option: number; tried: boolean; /** The passer's: who he would throw to. */ target?: string }
  | { kind: 'none'; why: string }
  /** Two things nobody is taught and the engine does for him: the handoff, and going after a loose ball. Say it on the screen. */
  | { kind: 'engine'; why: string };
/** A stretch of a snap a man spent in one matchup, as his learner reads it. */
export interface Stretch { id: string; matchup: MatchupId; side: Side; trace: Trace }

interface Running { matchup: MatchupId; side: Side; on: InPlay; men: Men; sit: Situation; trace: Trace; at: number; last: number | null; held: number; hold: number; due: number | null; graded: number | null }

const sideOf = (s: PlayState, id: string): Side => (s.disks.find((d) => d.id === id)!.side === 'offense' ? 'back' : 'tackler');
const hash = (id: string): number => { let h = 7; for (let i = 0; i < id.length; i++) h = Math.imul(h, 31) + id.charCodeAt(i); return h; };
/** Why a man has no matchup, in words. */
const WHY: Partial<Record<string, string>> = { threw: 'he has thrown it', handed_off: 'the ball is out of his hands', handing_off: 'he hands it off', ball_gone: 'the ball is away', nobody: 'nobody is near him' };

export class Team {
  readonly doing = new Map<string, Doing>();
  /** Everything the snap taught, filled in at the whistle (`end`). */
  stretches: Stretch[] = [];
  private jobs: Record<string, CoreJob> = {};
  private runs = new Map<string, Running>();
  private done: { id: string; r: Running; ask: Assignment }[] = [];
  /** Men the engine has for the handoff or a loose ball. */
  private lent = new Set<string>();
  /** Where the ball crossed the line on a called run, yards across; null: it hasn't. */
  private crossed: number | null = null;
  private matches: Matches | null = null;
  constructor(readonly config: ResolvedConfig, readonly sit: Situation, readonly men: Readonly<Record<string, Learned>>, private seed: number, private draw: () => number = () => 1) {}

  /** Lined up: read the call, and take every learned man from the engine. */
  take(s: PlayState): StepInput[] {
    this.jobs = coreJobs(s, this.config);
    const run = s.call.type === 'run', first = matchesAt(s, this.config);
    // On a run the passer and the back are taken once the ball is handed over.
    for (const id of Object.keys(this.men)) if (run && sideOf(s, id) === 'back' && (first.by[id]!.matchup === 'tackle' || first.by[id]!.why === 'handing_off')) this.lent.add(id);
    return Object.keys(this.men).filter((id) => !this.lent.has(id)).map((id) => ({ type: 'mind', id }));
  }

  /** What to send the engine this tick. */
  orders(s: PlayState): StepInput[] {
    if (s.phase !== 'live' || s.tick % LOOK_TICKS !== 0) return [];
    this.matches = matchesAt(s, this.config, this.matches);
    const ball = this.crossed === null && s.call.type === 'run' && s.yac ? s.disks.find((d) => d.id === s.yac!.carrierId) : undefined;
    if (ball && ball.pos.y >= s.losY) this.crossed = ball.pos.x;
    const p: Play = { s, config: this.config, sit: this.sit, jobs: this.jobs }, out: StepInput[] = [];
    for (const id of Object.keys(this.men)) {
      const m = this.matches.by[id]!, side = sideOf(s, id), now = this.runs.get(id);
      const why = this.matches.stage === 'mesh' && side === 'back' && (m.matchup === 'tackle' || m.why === 'handing_off') ? 'the handoff' : this.matches.stage === 'loose' ? 'the ball is loose' : null;
      if (why) { if (now) this.leave(id, s); if (!this.lent.has(id)) { this.lent.add(id); out.push({ type: 'mindOff', id }); } this.doing.set(id, { kind: 'engine', why }); continue; }
      if (this.lent.delete(id)) out.push({ type: 'mind', id });
      const on = m.matchup ? IN_PLAY[m.matchup] : null, alone = m.matchup === 'passer' && side === 'back';
      if (now && (now.matchup !== m.matchup || !on || (!m.vs && !alone))) this.leave(id, s);
      if (!on || (!m.vs && !alone)) { this.stand(id, out, WHY[m.why] ?? 'nothing he has practiced'); continue; }
      const men: Men = side === 'back' ? { back: id, tackler: m.vs ?? '' } : { back: m.vs!, tackler: id };
      this.look(id, side, m.matchup!, on, men, p, out);
    }
    return out;
  }
  private stand(id: string, out: StepInput[], why: string): void { this.doing.set(id, { kind: 'none', why }); out.push({ type: 'mind', id, go: { x: 0, y: 0 } }); }

  private scene(on: InPlay, sit: Situation, side: Side, ask: Assignment): Scene { return { config: this.config, sit, drill: on.drill, asks: { back: ask, tackler: ask, [side]: ask } }; }

  private look(id: string, side: Side, matchup: MatchupId, on: InPlay, men: Men, p: Play, out: StepInput[]): void {
    const L = this.men[id]!, net = L.mind(matchup, side), s = p.s;
    if (!net) return this.stand(id, out, 'nobody has taught him this');
    const size = inputsOf(on.drill);
    let r = this.runs.get(id);
    if (!r) {
      const sit = on.sit(p, men, side);
      r = { matchup, side, on, men, sit, trace: { n: 0, seen: new Float32Array(L.learns ? MAX_LOOKS * size : 0), open: new Uint32Array(MAX_LOOKS), did: new Uint8Array(MAX_LOOKS), got: new Float32Array(MAX_LOOKS) }, at: 0, last: null, held: 0, hold: 0, due: on.due?.(p, men) ?? null, graded: null };
      this.runs.set(id, r);
    } else if (r.men.back !== men.back || r.men.tackler !== men.tackler) { r.men = men; r.sit = on.sit(p, men, side); r.due = on.due?.(p, men) ?? r.due; }
    if (r.due !== null && r.graded === null && s.timeMs - (s.snapTimeMs ?? 0) >= r.due) r.graded = on.drill.job(over(s), r.sit, side, men);
    const roll = nextFloat((Math.imul(this.seed ^ hash(id), 0x9e3779b1) + Math.imul(s.tick + 1, 0x85ebca6b)) >>> 0).value;
    let sit = r.sit, scene = this.scene(on, sit, side, L.ask), got = decide(net, s, scene, side, roll, r.last, undefined, men);
    // More than one thing to look at: the best of them all.
    for (const v of on.views?.(p, r.sit) ?? []) {
      const sc = this.scene(on, v, side, L.ask), g = decide(net, s, sc, side, roll, r.last, undefined, men);
      if (sit === r.sit || g.worth[g.option]! > got.worth[got.option]!) { sit = v; scene = sc; got = g; }
    }
    let option = got.option, tried = false;
    if (L.wander > 0) {
      const open = got.worth.flatMap((v, i) => (Number.isNaN(v) ? [] : [i]));
      if (r.hold > 0 && open.includes(r.held)) { r.hold--; option = r.held; tried = true; }
      else if (this.draw() < L.wander) { option = r.held = open[Math.min(open.length - 1, Math.floor(this.draw() * open.length))]!; r.hold = Math.floor(this.draw() * 5); tried = true; }
      else r.hold = 0;
    }
    const target = (sit as { target?: string }).target;
    this.doing.set(id, { kind: 'mind', matchup, side, drill: on.drill, foe: men[side === 'back' ? 'tackler' : 'back'] || null, worth: got.worth, option, tried, ...(target ? { target } : {}) });
    if (L.learns && r.trace.n < MAX_LOOKS) {
      const t = r.trace, now = paid(on.drill, s, r.sit, side, L.ask, men);
      if (t.n > 0) t.got[t.n - 1] = now - r.at;
      r.at = now;
      seeAll(s, scene, side, men, t.seen, t.n * size);
      t.open[t.n] = got.worth.reduce((m, v, i) => (Number.isNaN(v) ? m : m | (1 << i)), 1 << option);
      t.did[t.n++] = option;
    }
    r.last = option;
    out.push(...on.drill.inputs(s, scene, side, option, men));
  }
  /** He is out of that matchup: his job in it is judged as things stand. The snap's EPA is added at the whistle. */
  private leave(id: string, s: PlayState): void {
    const r = this.runs.get(id)!;
    this.runs.delete(id);
    if (r.trace.n === 0) return;
    this.done.push({ id, r, ask: this.men[id]!.ask });
    if (r.graded === null && r.due !== null) r.graded = r.on.drill.job(over(s), r.sit, r.side, r.men);
  }

  /** A back who was given a gap did his job only if he took the ball through it. Running somewhere else is for EPA. */
  private byTheCall(id: string, r: Running): boolean {
    const gap = r.matchup === 'tackle' && r.side === 'back' && this.jobs[id]?.kind === 'carry' ? this.jobs[id]!.spot?.x : undefined;
    return gap === undefined || (this.crossed !== null && Math.abs(this.crossed - gap) <= GAP_YDS);
  }

  /** The whistle: everyone is paid, his job as it was judged and his share of the snap's EPA. */
  end(s: PlayState): Stretch[] {
    for (const id of [...this.runs.keys()]) this.leave(id, s);
    if (!this.done.length) return [];
    const epa = outcomeOf(s, this.sit).epa;
    this.stretches = this.done.map(({ id, r, ask }) => {
      const share = SHARE[ask], job = share > 0 && this.byTheCall(id, r) ? (r.graded ?? r.on.drill.job(s, r.sit, r.side, r.men)) : 0;
      const all = ask === 'none' ? 0 : share * job + (1 - share) * epa * (r.side === 'back' ? 1 : -1);
      r.trace.got[r.trace.n - 1] = all - r.at;
      return { id, matchup: r.matchup, side: r.side, trace: r.trace };
    });
    return this.stretches;
  }
}
/** A drill that judges a job at the whistle, asked before it: the same field, over. */
const over = (s: PlayState): PlayState => (s.result ? s : { ...s, result: { kind: 'noContest', reason: 'incomplete', yards: 0 } as unknown as NonNullable<PlayState['result']> });

/** A man's options as his panel shows them: the best of each line, and the line he is on. */
export function rowsOf(d: Extract<Doing, { kind: 'mind' }>): { rows: { label: string; worth: number }[]; picked: number } {
  const lines: readonly MindRow[] = d.drill.rows[d.side];
  return {
    rows: lines.map((l) => { const open = l.of.map((i) => d.worth[i]!).filter((v) => !Number.isNaN(v)); return { label: l.label, worth: open.length ? Math.max(...open) : NaN }; }),
    picked: lines.findIndex((l) => l.of.includes(d.option)),
  };
}
