/**
 * The full-play test (J, 2027-01-02; docs/decisions/learned_matchups.md): all 22 men on one of the core plays, each on
 * his own two dials (`dials.ts`). A man on today's AI is left alone. Anyone else is driven by the mind for the matchup he
 * is in at that moment (`FullMinds`); where there is none, he is marked as having none, never quietly handed back to
 * today's AI. Same seed, same dials, same minds: the same snap. No DOM, no storage.
 */
import { applyPlay, newDrive, resolveConfig, DEFAULT_GAME_CONFIG, type DefenseCall, type PlaySetup, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import { CORE, CORE_MEN, CORE_PLAYS, coreJobs, coreLayer, coreMenOf, corePlay, lineUpCore, partsOf, type CoreDefenseId, type CoreJob, type CorePart, type CorePlay } from '../core_plays';
import type { Sent } from '../drill';
import { engineLayers } from '../layers';
import { LOOK_TICKS } from '../brain';
import { pointsAt, type Situation } from '../situation';
import table from '../ep_table.json';
import { dialsOf, readDials, type Dials, type ManDials, type Spot } from './dials';

/** What a man is doing right now, as the screen tells it. */
export type Now =
  /** His mind priced his options and took one. */
  | { kind: 'mind'; matchup: string; foe: string | null; rows: readonly { label: string; worth: number }[]; picked: number; tried: boolean }
  /** Nobody has trained him for what he is in the middle of: he stands. `why` in plain words. */
  | { kind: 'none'; why: string }
  /** He is in none of the six matchups at this moment: he stands. */
  | { kind: 'idle'; why: string }
  /** Today's AI moves him for this moment, and the screen says so. */
  | { kind: 'ai'; why: string };

/** Whoever holds the trained minds. One call a man a tick: what to send the engine for him, and (on a look) what he thinks. */
export interface FullMinds {
  /** A new snap lines up: forget what everyone was doing. */
  begin(seed: number, jobs: Readonly<Record<string, CoreJob>>): void;
  drive(s: PlayState, config: ResolvedConfig, id: string, dials: ManDials, look: boolean): { now: Now | null; inputs: readonly Sent[] };
  /** The whistle: whoever goes on learning goes over it. */
  end?(s: PlayState): void;
  /** Between snaps: go on studying until `until()` says stop; true while there is more. */
  study?(until: () => boolean): boolean;
  /** Snaps this man has learned from here. */
  learnedHere?(id: string): number;
  forget?(): void;
}

/** `part`: who is on the field. Every part is the full play with men left out (`core_plays.ts`). */
export interface FullSettings { play: string; defense: CoreDefenseId; part: CorePart; down: number; distance: number; same: boolean; speed: number; dials: Dials }
export const SPEEDS = [0.5, 1, 2] as const;
/** The situations you can pick: down, distance. */
export const SITUATIONS: readonly { down: number; distance: number; words: string }[] = [
  { down: 1, distance: 10, words: '1st & 10' }, { down: 3, distance: 4, words: '3rd & 4' }, { down: 3, distance: 1, words: '3rd & 1' }, { down: 3, distance: 15, words: '3rd & 15' },
];
const YARDS_TO_GOAL = 65;

export const DEFENSE_IDS = Object.keys(CORE.defenses) as CoreDefenseId[];
/** Who is on the field on a play you open: the smallest test first (J, 2027-01-02, 05:10). */
const firstPart = (play: string): CorePart => partsOf(corePlay(play))[0]!;

/** Settings someone stored: anything unknown falls back to the start (today's AI for everyone). */
export function readFull(v: unknown): FullSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<FullSettings>;
  const sit = SITUATIONS.find((x) => x.down === o.down && x.distance === o.distance) ?? SITUATIONS[0]!;
  const play = CORE_PLAYS.some((p) => p.id === o.play) ? o.play! : CORE_PLAYS[0]!.id;
  return {
    play,
    defense: DEFENSE_IDS.includes(o.defense!) ? o.defense! : 'zone',
    part: partsOf(corePlay(play)).includes(o.part!) ? o.part! : firstPart(play),
    down: sit.down, distance: sit.distance,
    same: typeof o.same === 'boolean' ? o.same : true,
    speed: (SPEEDS as readonly number[]).includes(o.speed as number) ? o.speed! : 1,
    dials: readDials(o.dials),
  };
}
/** Another play: the same men stay on the field if it has them, else its smallest part. All 22 stay all 22. */
export function pickPlay(s: FullSettings, play: string): void {
  s.play = play;
  if (!partsOf(corePlay(play)).includes(s.part)) s.part = firstPart(play);
}

const configs = new Map<string, ResolvedConfig>();
/** The snap's settings for the engine: the games' own, and the core look against this defense. Made once each. */
export function fullConfig(defense: CoreDefenseId, part: CorePart): ResolvedConfig {
  const key = `${defense}/${part}`;
  let c = configs.get(key);
  if (!c) configs.set(key, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(defense, part))));
  return c;
}

/** What a finished snap was worth to the offense, EPA, by the same table the drills pay from. */
export function epaOfPlay(s: PlayState, setup: PlaySetup, config: ResolvedConfig): { epa: number; yards: number; outcome: string } {
  const ytg = setup.yardsToGoal!, down = setup.down ?? 1, distance = setup.distance ?? 10, start = pointsAt(down, distance, ytg);
  const drive = { ...newDrive(0, ytg, config), down, distance };
  const next = applyPlay({ score: [0, 0], drive, plays: 0, last: null }, s, config), last = next.last!;
  const after = last.outcome === 'touchdown' ? table.touchdown : last.outcome === 'safety' ? -2 : (next.drive.offense === 0 ? 1 : -1) * pointsAt(next.drive.down, next.drive.distance, next.drive.yardsToGoal);
  return { epa: after - start, yards: last.yards, outcome: last.outcome };
}

export class FullSession {
  rep = 0;
  /** From the snap to the whistle. */
  running = false;
  seed: number;
  config!: ResolvedConfig;
  setup!: PlaySetup;
  spots: Spot[] = [];
  /** What each driven man is doing now (today's AI men have no entry). */
  readonly now = new Map<string, Now>();
  /** Men who stood at some point this snap because nobody has trained them for what they were in, and what that was. */
  readonly lacked = new Map<string, string>();
  tally: { epa: number; yards: number }[] = [];
  jobs: Record<string, CoreJob> = {};
  constructor(readonly settings: FullSettings, start: number, public minds: FullMinds | null = null, private extra: (s: PlaySetup, fresh: PlayState) => PlaySetup = (s) => s) {
    this.seed = start >>> 0;
    this.line();
  }
  get play(): CorePlay { return corePlay(this.settings.play); }
  get situation(): Situation { return { down: this.settings.down, distance: this.settings.distance, yardsToGoal: YARDS_TO_GOAL }; }
  get fresh(): PlayState { return lineUpCore(this.config, this.setup, this.play.id); }

  /** The next snap: the same one again, or a new one. */
  begin(): void {
    this.rep++;
    if (!this.settings.same && this.rep > 1) this.seed = (this.seed + 0x9e3779b9) >>> 0;
    this.line();
  }
  /** A different snap of the same play. */
  reroll(): void { this.seed = (this.seed + 0x9e3779b9) >>> 0; this.line(); }
  /** The snap lined up (again: a setting changed before it). */
  line(): void {
    const S = this.settings;
    this.config = fullConfig(S.defense, S.part);
    this.setup = { down: S.down, distance: S.distance, yardsToGoal: YARDS_TO_GOAL, seed: this.seed };
    this.setup = this.extra(this.setup, this.fresh);
    const s = this.fresh, ids = coreMenOf(s);
    this.spots = CORE_MEN.flatMap((place) => { const m = s.disks.find((d) => d.id === ids[place]); return m ? [{ place, id: m.id, side: m.side, role: m.role, x: m.pos.x, y: m.pos.y }] : []; });
    this.jobs = coreJobs(s, this.config);
    this.now.clear();
    this.lacked.clear();
    this.minds?.begin(this.seed, this.jobs);
  }

  /** What to send the engine this tick for every man who isn't today's AI. */
  inputs(s: PlayState): Sent[] {
    const out: Sent[] = [];
    this.running = s.phase === 'live';
    if (s.phase !== 'live' && s.phase !== 'presnap') return out;
    const look = s.phase === 'live' && s.tick % LOOK_TICKS === 0;
    for (const m of this.spots) {
      const d = dialsOf(this.settings.dials, m.place);
      if (d.learning === 'ai') continue;
      if (!this.minds) { this.lack(m.id, 'no minds loaded'); continue; }
      const r = this.minds.drive(s, this.config, m.id, d, look);
      out.push(...r.inputs);
      if (r.now) { this.now.set(m.id, r.now); if (r.now.kind === 'none') this.lacked.set(m.id, r.now.why); }
    }
    return out;
  }
  private lack(id: string, why: string): void { this.now.set(id, { kind: 'none', why }); this.lacked.set(id, why); }

  end(s: PlayState): { epa: number; yards: number; outcome: string } {
    this.running = false;
    const r = epaOfPlay(s, this.setup, this.config);
    this.tally.push({ epa: r.epa, yards: r.yards });
    this.minds?.end?.(s);
    return r;
  }
}
