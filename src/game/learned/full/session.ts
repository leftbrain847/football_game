/**
 * The full-play test (J, 2027-01-02; docs/decisions/learned_matchups.md): all 22 men on one of the core plays, each on
 * his own two dials (`dials.ts`). A man on today's AI is left alone. Anyone else is driven by the mind for the matchup he
 * is in at that moment (`FullMinds`); where there is none, he is marked as having none, never quietly handed back to
 * today's AI. Same seed, same dials, same minds: the same snap. No DOM, no storage.
 */
import { applyPlay, applyPresnapInputs, createPlay, defenseLayer, newDrive, resolveConfig, DEFAULT_GAME_CONFIG, type DefenseCall,  type PlaySetup, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import type { Sent } from '../drill';
import { engineLayers } from '../layers';
import { LOOK_TICKS } from '../brain';
import { pointsAt, type Situation } from '../situation';
import table from '../ep_table.json';
import { AI_MAN, dialsOf, readDials, type Dials, type ManDials, type Spot } from './dials';

export interface FullPlay { id: string; words: string; kind: 'run' | 'pass' }
export interface FullDefense { id: string; words: string; call: DefenseCall }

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
  begin(seed: number, config: ResolvedConfig): void;
  drive(s: PlayState, config: ResolvedConfig, id: string, dials: ManDials, look: boolean): { now: Now | null; inputs: readonly Sent[] };
  /** The whistle: whoever goes on learning goes over it. */
  end?(s: PlayState, dials: Dials): void;
  /** Between snaps: go on studying until `until()` says stop; true while there is more. */
  study?(until: () => boolean): boolean;
  /** Snaps this man has learned from here. */
  learnedHere?(id: string): number;
  forget?(): void;
}

export interface FullSettings { play: string; defense: string; down: number; distance: number; same: boolean; speed: number; dials: Dials }
export const SPEEDS = [0.5, 1, 2] as const;
/** The situations you can pick: down, distance. */
export const SITUATIONS: readonly { down: number; distance: number; words: string }[] = [
  { down: 1, distance: 10, words: '1st & 10' }, { down: 3, distance: 4, words: '3rd & 4' }, { down: 3, distance: 1, words: '3rd & 1' }, { down: 3, distance: 15, words: '3rd & 15' },
];
const YARDS_TO_GOAL = 65;

export const FULL_DEFENSES: readonly FullDefense[] = [
  { id: 'zone', words: 'Zone', call: { packageId: 'nickel', coverage: 'zone', blitzers: 0 } },
  { id: 'man', words: 'Man', call: { packageId: 'nickel', coverage: 'man', blitzers: 0 } },
];

/** Settings someone stored: anything unknown falls back to the start (today's AI for everyone). */
export function readFull(v: unknown, plays: readonly FullPlay[]): FullSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<FullSettings>;
  const sit = SITUATIONS.find((x) => x.down === o.down && x.distance === o.distance) ?? SITUATIONS[0]!;
  return {
    play: plays.some((p) => p.id === o.play) ? o.play! : plays[0]!.id,
    defense: FULL_DEFENSES.some((d) => d.id === o.defense) ? o.defense! : FULL_DEFENSES[0]!.id,
    down: sit.down, distance: sit.distance,
    same: typeof o.same === 'boolean' ? o.same : true,
    speed: (SPEEDS as readonly number[]).includes(o.speed as number) ? o.speed! : 1,
    dials: readDials(o.dials),
  };
}

/** The snap's settings for the engine: the games' own, and the defense's call. */
export const fullConfig = (call: DefenseCall): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), defenseLayer(call));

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
  private configs = new Map<string, ResolvedConfig>();
  constructor(readonly settings: FullSettings, readonly plays: readonly FullPlay[], start: number, public minds: FullMinds | null = null, private extra: (s: PlaySetup, fresh: PlayState) => PlaySetup = (s) => s) {
    this.seed = start >>> 0;
    this.line();
  }
  get play(): FullPlay { return this.plays.find((p) => p.id === this.settings.play) ?? this.plays[0]!; }
  get defense(): FullDefense { return FULL_DEFENSES.find((d) => d.id === this.settings.defense) ?? FULL_DEFENSES[0]!; }
  get situation(): Situation { return { down: this.settings.down, distance: this.settings.distance, yardsToGoal: YARDS_TO_GOAL }; }
  get fresh(): PlayState { return applyPresnapInputs(createPlay(this.config, this.setup), [{ type: 'callPlay', playId: this.play.id }], this.config).state; }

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
    const S = this.settings, d = this.defense;
    let config = this.configs.get(d.id);
    if (!config) this.configs.set(d.id, (config = fullConfig(d.call)));
    this.config = config;
    this.setup = { down: S.down, distance: S.distance, yardsToGoal: YARDS_TO_GOAL, seed: this.seed };
    this.setup = this.extra(this.setup, this.fresh);
    this.spots = this.fresh.disks.map((m) => ({ id: m.id, side: m.side, role: m.role, x: m.pos.x, y: m.pos.y }));
    this.now.clear();
    this.lacked.clear();
    this.minds?.begin(this.seed, config);
  }
  driven(id: string): boolean { return dialsOf(this.settings.dials, id).learning !== AI_MAN.learning; }

  /** What to send the engine this tick for every man who isn't today's AI. */
  inputs(s: PlayState): Sent[] {
    const out: Sent[] = [];
    this.running = s.phase === 'live';
    if (s.phase !== 'live' && s.phase !== 'presnap') return out;
    const look = s.phase === 'live' && s.tick % LOOK_TICKS === 0;
    for (const m of this.spots) {
      const d = dialsOf(this.settings.dials, m.id);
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
    this.minds?.end?.(s, this.settings.dials);
    return r;
  }
}
