/** A whole snap written down (`SnapRecord`): once a snap, once a man, every tick, every look, and how it ended. */
import { distance, diskOf, engagementOf, passerOf, playDefOf, slotsOf, step, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import { beyondOf, type Situation } from '../situation';
import { assignmentsOf } from './assign';
import { RECORD, type RecordConfig } from './config';
import { eligibleOf } from './eligible';
import { outcomeOf } from './epa';
import { matchesAt, reachS } from './match';
import { measureTargets } from './measure';
import { targetsAt, type MeasureOptions, type Sent } from './targets';
import { MATCHUP_IDS, SNAP_RECORD_VERSION, type AssignmentFact, type Choice, type ManFacts, type Matches, type SnapFacts, type SnapRecord, type TickFacts } from './types';

export interface RecorderOptions {
  seed: number;
  game?: SnapFacts['game'];
  /** Each man's two dials, by id. */
  dials?: Readonly<Record<string, { reps: number | null; strength: 'off' | 'epa' | number }>>;
  /** What each man was asked, by id, where the play says it better than the engine does (`coreJobs`). */
  jobs?: Readonly<Record<string, AssignmentFact>>;
  /** Play out the throws at every so many ticks (practice only); absent: never. */
  measureEvery?: number;
  measure?: MeasureOptions;
  config?: RecordConfig;
}
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** `tick(state)` after every engine step from the snap on; `choice` for every look a mind takes; `done()` at the whistle. */
export class SnapRecorder {
  matches: Matches | null = null;
  private snap: SnapFacts | null = null;
  private men: ManFacts[] = [];
  private at = new Map<string, number>();
  private ticks: TickFacts[] = [];
  private choices: Choice[] = [];
  private end: SnapRecord['end'] = null;
  private c: RecordConfig;
  constructor(private config: ResolvedConfig, private sit: Situation, private o: RecorderOptions) { this.c = o.config ?? RECORD; }

  choice(x: Choice): void { this.choices.push(x); }

  /** `learned`: what the passer's mind thinks each man is worth now, by id. */
  tick(s: PlayState, learned?: Readonly<Record<string, number>>): TickFacts | null {
    if (s.phase === 'presnap' || this.end) return null;
    if (!this.snap) this.open(s);
    const m = (this.matches = matchesAt(s, this.config, this.matches, this.c)), from = s.snapTimeMs ?? s.timeMs, place = (id: string | null | undefined): number => (id ? this.at.get(id) ?? -1 : -1);
    let targets = targetsAt(s, this.config, this.sit, learned);
    if (targets.length && this.o.measureEvery && this.ticks.length % this.o.measureEvery === 0) {
      const got = measureTargets(s, this.config, this.sit, this.o.measure, this.c);
      targets = targets.map((t) => (got[t.id] ? { ...t, measured: got[t.id]! } : t));
    }
    const qb = passerOf(s), pass = qb ? m.by[qb.id] : undefined, rusher = pass?.matchup === 'passer' && pass.vs ? diskOf(s.disks, pass.vs) : undefined, b = s.ball;
    const row: TickFacts = {
      tick: s.tick, ms: s.timeMs - from, stage: m.stage,
      men: this.men.map(({ id }) => {
        const d = diskOf(s.disks, id)!, x = m.by[id]!, e = engagementOf(s.line, id);
        const block = e ? (e.rusherId === id ? e.blockerIds[0] : e.rusherId) : d.block && d.block.untilMs > s.timeMs ? d.block.withId : null;
        return [r2(d.pos.x), r2(d.pos.y), r2(d.vel.x), r2(d.vel.y), r2(d.facing), x.matchup ? MATCHUP_IDS.indexOf(x.matchup) : -1, place(x.vs), place(block), d.stunUntilMs !== null && d.stunUntilMs > s.timeMs ? 1 : 0, d.pos.y > s.losY ? 1 : 0];
      }),
      ball: b.status === 'held' ? { held: b.carrierId } : b.status === 'dead' ? { dead: b.pos } : { from: b.from, to: b.to, targetId: b.targetId, landsMs: b.arriveMs - from },
      ...(qb && rusher ? { passer: { rusherId: rusher.id, yds: r2(distance(qb.pos, rusher.pos)), seconds: r2(reachS(rusher, qb.pos, this.config, this.c)) } } : {}),
      ...(targets.length ? { targets } : {}),
    };
    this.ticks.push(row);
    if (s.phase === 'resolved' && s.result) { const r = outcomeOf(s, this.sit); this.end = { result: s.result, yards: r.yards, epa: r.epa, beyond: r.turnover ? 0 : beyondOf(this.sit, r.yards), turnover: r.turnover, how: r.how }; }
    return row;
  }

  private open(s: PlayState): void {
    const { config } = this, jobs = assignmentsOf(s, config, this.c), who = eligibleOf(s, this.c), slots = slotsOf(s);
    const count = (side: string, ...roles: string[]): number => s.disks.filter((d) => d.side === side && roles.includes(d.role)).length;
    this.men = s.disks.map((d) => {
      const dial = this.o.dials?.[d.id], body = d.body ?? config.body.neutral[d.role];
      return { id: d.id, side: d.side, role: d.role, ...(slots[d.id] ? { slot: slots[d.id] } : {}), start: { ...d.home }, ratings: { ...d.ratings } as Record<string, number>, heightIn: body.heightIn, weightLb: body.weightLb, ...(who[d.id] ? { eligible: who[d.id]! } : {}), assignment: { ...jobs[d.id]!, ...this.o.jobs?.[d.id], ...(dial ? { reps: dial.reps, strength: dial.strength } : {}) } };
    });
    this.men.forEach((d, i) => this.at.set(d.id, i));
    this.snap = {
      seed: this.o.seed, down: this.sit.down, distance: this.sit.distance, yardsToGoal: this.sit.yardsToGoal, losY: s.losY, spotX: s.spotX, ...(this.o.game ? { game: this.o.game } : {}),
      play: { id: s.playId, label: (s.playId ? playDefOf(config, s.playId)?.label : undefined) ?? (s.call.type === 'run' ? s.call.runId : 'pass'), type: s.call.type },
      defense: { coverage: config.defense.coverage, package: config.formation.defensePackageId, rushers: s.call.type === 'pass' ? s.line?.rushers.length ?? 0 : config.defense.rush.blitzers + count('defense', 'DL') },
      personnel: { offense: `${count('offense', 'RB')}${count('offense', 'TE')}`, defense: `${count('defense', 'DL')}-${count('defense', 'LB')}-${count('defense', 'CB', 'S')}` },
    };
  }

  done(): SnapRecord {
    if (!this.snap) throw new Error('Nothing was recorded: call tick from the snap on');
    return { version: SNAP_RECORD_VERSION, snap: this.snap, men: this.men, ticks: this.ticks, choices: this.choices, end: this.end };
  }
}

/** Play a lined-up snap to the whistle and write it down. `drive`: inputs for each tick (absent: the config's own AI). */
export function recordSnap(ready: PlayState, config: ResolvedConfig, sit: Situation, o: RecorderOptions, drive?: (s: PlayState, r: SnapRecorder) => readonly Sent[]): { state: PlayState; record: SnapRecord } {
  const r = new SnapRecorder(config, sit, o), max = (o.config ?? RECORD).maxTicks;
  let s = step(ready, [{ type: 'snap' }], config);
  r.tick(s);
  for (let i = 0; i < max && s.phase !== 'resolved'; i++) { s = step(s, [...(drive?.(s, r) ?? [])], config); r.tick(s); }
  return { state: s, record: r.done() };
}
