/**
 * The full-play test (J, 2027-01-02; docs/decisions/learned_matchups.md): all 22 men on one of the core plays, each on
 * his own two dials (`dials.ts`). A man on today's AI is left alone. Anyone else is driven by the mind for the matchup he
 * is in at that moment (`team.ts`); where nobody has trained one, he stands and the screen says so. Same seed, same dials, same minds: the same snap. No DOM, no storage.
 */
import { applyPlay, newDrive, resolveConfig, DEFAULT_GAME_CONFIG, type DefenseCall, type PlaySetup, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import { CORE, CORE_LOOKS, CORE_MEN, CORE_PLAYS, coreJobs, coreLayer, coreMenOf, corePlay, lineUpCore, partsOf, type CoreDefenseId, type CoreJob, type CoreLook, type CorePart, type CorePlay } from '../core_plays';
import type { Sent } from '../drill';
import { engineLayers } from '../layers';
import type { DialMinds } from './minds';
import type { Situation } from '../situation';
import { outcomeOf } from '../record';
import { ZONE_TAUGHT } from './trained';
import { dialsOf, readDials, type Dials, type Spot } from './dials';

/** `part`: who is on the field. Every part is the full play with men left out. `look`: how they line up (`core_plays.ts`). */
export interface FullSettings { play: string; defense: CoreDefenseId; part: CorePart; look: CoreLook; down: number; distance: number; same: boolean; speed: number; dials: Dials }
export const SPEEDS = [0.5, 1, 2] as const;
/** The situations you can pick: down, distance. */
export const SITUATIONS: readonly { down: number; distance: number; words: string }[] = [
  { down: 1, distance: 10, words: '1st & 10' }, { down: 3, distance: 4, words: '3rd & 4' }, { down: 3, distance: 1, words: '3rd & 1' }, { down: 3, distance: 15, words: '3rd & 15' },
];
/** The one it opens on: near enough to the line to gain that a man can do his job, which is where learning shows. */
const OPENS_ON = SITUATIONS[1]!;
const YARDS_TO_GOAL = 65;

export const DEFENSE_IDS = Object.keys(CORE.defenses) as CoreDefenseId[];
/** Who is on the field on a play you open: the smallest test first (J, 2027-01-02, 05:10). */
const firstPart = (play: string): CorePart => partsOf(corePlay(play))[0]!;

/** Settings someone stored: anything unknown falls back to the start (today's AI for everyone). */
export function readFull(v: unknown): FullSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<FullSettings>;
  const sit = SITUATIONS.find((x) => x.down === o.down && x.distance === o.distance) ?? OPENS_ON;
  const play = CORE_PLAYS.some((p) => p.id === o.play) ? o.play! : CORE_PLAYS[0]!.id;
  return {
    play,
    defense: DEFENSE_IDS.includes(o.defense!) ? o.defense! : 'zone',
    part: partsOf(corePlay(play)).includes(o.part!) ? o.part! : firstPart(play),
    look: CORE_LOOKS.includes(o.look!) ? o.look! : 'core',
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
/** The snap's settings for the engine: the games' own, and the play from its look against this defense. Made once each. */
function configOf(x: Pick<FullSettings, 'play' | 'defense' | 'part' | 'look'>): ResolvedConfig {
  const key = `${x.play}/${x.defense}/${x.part}/${x.look}`;
  let c = configs.get(key);
  if (!c) configs.set(key, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(x.play, x.defense, x.part, x.look))));
  return c;
}

/** What a finished snap was worth to the offense (the same EPA its men are paid), and the series' own word for it. */
export function epaOfPlay(s: PlayState, setup: PlaySetup, config: ResolvedConfig): { epa: number; yards: number; outcome: string } {
  const ytg = setup.yardsToGoal!, down = setup.down ?? 1, distance = setup.distance ?? 10;
  const drive = { ...newDrive(0, ytg, config), down, distance };
  const next = applyPlay({ score: [0, 0], drive, plays: 0, last: null }, s, config), last = next.last!;
  return { epa: outcomeOf(s, { down, distance, yardsToGoal: ytg }).epa, yards: last.yards, outcome: last.outcome };
}

export class FullSession {
  rep = 0;
  /** From the snap to the whistle. */
  running = false;
  private taken = false;
  seed: number;
  /** What the next engine step runs under: read it again after `inputs`, which can change it. */
  config!: ResolvedConfig;
  setup!: PlaySetup;
  spots: Spot[] = [];
  tally: { epa: number; yards: number }[] = [];
  jobs: Record<string, CoreJob> = {};
  constructor(readonly settings: FullSettings, start: number, readonly minds: DialMinds, private extra: (s: PlaySetup, fresh: PlayState) => PlaySetup = (s) => s) {
    this.seed = start >>> 0;
    this.line();
  }
  get play(): CorePlay { return corePlay(this.settings.play, this.settings.look); }
  /** A learned man on the field has an area to guard, which nobody has been taught. */
  get zoneUntaught(): boolean {
    return !ZONE_TAUGHT && this.spots.some((x) => { const d = dialsOf(this.settings.dials, x.place); return this.jobs[x.id]?.kind === 'zone' && d.learning !== 'ai' && d.learning !== 0 && d.strength !== 'none'; });
  }
  get situation(): Situation { return { down: this.settings.down, distance: this.settings.distance, yardsToGoal: YARDS_TO_GOAL }; }
  get fresh(): PlayState { return lineUpCore(this.config, this.setup, this.settings.play, this.settings.look); }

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
    this.config = configOf(S);
    this.setup = { down: S.down, distance: S.distance, yardsToGoal: YARDS_TO_GOAL, seed: this.seed };
    this.setup = this.extra(this.setup, this.fresh);
    const s = this.fresh, ids = coreMenOf(s);
    this.spots = CORE_MEN.flatMap((place) => { const m = s.disks.find((d) => d.id === ids[place]); return m ? [{ place, id: m.id, side: m.side, role: m.role, x: m.pos.x, y: m.pos.y }] : []; });
    this.jobs = coreJobs(s, this.config);
    this.taken = false;
    this.minds.begin({ seed: this.seed, config: this.config, sit: this.situation, spots: this.spots, dials: S.dials });
  }

  /** What to send the engine this tick for every man who isn't today's AI. */
  inputs(s: PlayState): Sent[] {
    this.running = s.phase === 'live';
    // Whistled dead there. A new config, not a changed one: the engine keeps its own reading of each for a man on orders.
    if (this.atLine(s) && this.config.yac.maxMs > 0) this.config = { ...this.config, yac: { ...this.config.yac, maxMs: 0 } };
    const first = !this.taken;
    this.taken = true;
    return this.minds.inputs(s, first);
  }

  /** With only the lines nobody is left past the line to gain: a run that gets there has done all it can show. */
  private atLine(s: PlayState): boolean {
    const P = this.settings.part, id = s.yac?.carrierId;
    if (!this.running || (P !== 'lines' && P !== 'lines_backers')) return false;
    const who = s.disks.find((d) => d.id === id);
    return !!who && who.pos.y - s.losY >= s.situation.distance;
  }

  end(s: PlayState): { epa: number; yards: number; outcome: string } {
    this.running = false;
    const r = epaOfPlay(s, this.setup, this.config);
    this.tally.push({ epa: r.epa, yards: r.yards });
    this.minds.end(s);
    return r;
  }
}
