/**
 * Balance measurements for Next gameplay (tests and tuning only, never shipped): your snaps on the game screen's path
 * (`nextPlay`, its difficulty and run-realism layers, then the Next features' layers), franchise lineups, a scripted
 * person's inputs. Situations are downs 1-3 from the 20 to the 85, by snap number; the AI's defense is the engine's
 * coordinator (a franchise's own staff calls differently), and on their ball yours is too. Every feature set plays the same snaps from the same seeds, so two rows differ only by the feature.
 */
import {
  DEFAULT_EPA_TABLE,
  applyPlay,
  createPlay,
  deepMerge,
  expectedPoints,
  slotsOf,
  step,
  type CoverageType,
  type DeepPartial,
  type DefenseCall,
  type GameConfig,
  type LayeredConfig,
  type PlayerInput,
  type PlayState,
  type ReceiverSlot,
  type ResolvedConfig,
  type SeriesState,
  type SimEvent,
} from '../../../engine/src';
import { matchLineups } from '../../../src/franchise';
import { nextPlay, type GameState } from '../../../src/game';
import { difficultyLayer, type DifficultyId } from '../../../src/game/difficulty';
import { carrierLayers } from '../../../src/game/line_choices';
import { NEXT_FEATURES } from '../../../src/game/next';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../../src/game/run_realism';
import { base, situation } from '../../game/difficulty_harness';
import { leagueOf } from '../harness';
import { defenderFor, defenseScript, offenseScript, type DefendHabit, type Person } from './person';

/** The layers of a feature set: `''` none, `ready` what a player gets with the master switch on, `all` those plus the unfinished ones, or ids (`tk,bc`). */
export function featureLayers(set: string): DeepPartial<LayeredConfig>[] {
  if (!set) return [];
  const ids = set === 'all' || set === 'ready' ? NEXT_FEATURES.filter((f) => set === 'all' || f.ready).map((f) => f.id) : set.split(',');
  return ids.map((id) => {
    const f = NEXT_FEATURES.find((x) => x.id === id);
    if (!f) throw new Error(`no feature ${id}`);
    return f.layer;
  });
}

/** A feature set as overrides on the engine's defaults, for the AI-v-AI games. */
export const deepMergeAll = (set: string, extra: DeepPartial<LayeredConfig> = {}): DeepPartial<GameConfig> =>
  [...featureLayers(set), extra].reduce((a, l) => deepMerge(a, l as typeof a), {} as DeepPartial<GameConfig>);

export interface Tally {
  n: number; yds: number; epa: number; epa2: number; td: number; firsts: number; big: number; loss: number;
  att: number; cmp: number; int: number; sack: number; keep: number; fumbles: number; broken: number;
  /** The snap numbers of the longest gains, for a replay by seed. */
  best: { i: number; yds: number }[];
  /** Every snap's EPA, in order, so two feature sets can be compared snap by snap. */
  epas: number[];
}
export const emptyTally = (): Tally => ({ n: 0, yds: 0, epa: 0, epa2: 0, td: 0, firsts: 0, big: 0, loss: 0, att: 0, cmp: 0, int: 0, sack: 0, keep: 0, fumbles: 0, broken: 0, best: [], epas: [] });

const TOUCHDOWN_POINTS = 6.95, BIG_YDS = 20, KEEP_BEST = 3;

/** Expected points added by a finished snap, for the team that ran it. */
export function epaOf(before: SeriesState, end: PlayState, config: ResolvedConfig): { epa: number; outcome: string } {
  const after = applyPlay(before, end, config), d0 = before.drive, d1 = after.drive, outcome = after.last?.outcome ?? 'continue';
  const ep0 = expectedPoints(DEFAULT_EPA_TABLE, d0.down, d0.distance, d0.yardsToGoal);
  const ep1 = expectedPoints(DEFAULT_EPA_TABLE, d1.down, d1.distance, d1.yardsToGoal);
  return { epa: (outcome === 'touchdown' ? TOUCHDOWN_POINTS : outcome === 'safety' ? -2 : d1.offense === d0.offense ? ep1 : -ep1) - ep0, outcome };
}

export interface CellSpec {
  playId: string;
  /** For a play outside the base book (a feature's own): run or pass, which picks the difficulty setting. */
  type?: 'run' | 'pass';
  /** Your ball: who you are. Their ball: how you defend. */
  person?: Person;
  defend?: DefendHabit | null;
  /** The AI's call against you (none: its coordinator's own). */
  coverage?: CoverageType;
  blitzers?: number;
  level?: DifficultyId;
  features?: string;
  /** What you say at the line, every snap (a feature's own pre-snap inputs; an engine without them ignores them). Costs a tick, so compare with `() => []`. */
  atLine?: (s: PlayState) => PlayerInput[];
  /** A script of your own in place of `person`'s habits, fresh for each snap (`person` still says it's your ball). */
  script?: () => (s: PlayState, config: ResolvedConfig) => PlayerInput[];
  /** The spot to play from, in place of the snap's own (any of down, distance, yards to goal, where the ball is across the field). */
  spot?: Partial<Pick<SeriesState['drive'], 'down' | 'distance' | 'yardsToGoal' | 'spotX'>>;
  /** On a run, the man who carries it, by where he lines up (none: the play's own back). */
  carrier?: ReceiverSlot;
  /** The same by his id (a design's own carrier: `carrierIdOf`). */
  carrierId?: string;
  /** The game as it stands before the snap (a real drive); absent: the situation of the snap's number. */
  at?: GameState;
  /** More layers, last (a config to try). */
  extra?: DeepPartial<LayeredConfig>;
}

/** Lineups by pairing: working them out is a quarter of a snap's time. */
const lineupsOf = new Map<string, ReturnType<typeof matchLineups>>();
function lineups(home: string, away: string): ReturnType<typeof matchLineups> {
  const key = `${home}|${away}`;
  if (!lineupsOf.has(key)) lineupsOf.set(key, matchLineups(leagueOf(1), home, away));
  return lineupsOf.get(key)!;
}

/** A snap ready to play: its game, setup and config, a pure function of the spec, `i` and `seed`. */
export function snapOf(c: CellSpec, i: number, seed: number): { g: GameState; n: ReturnType<typeof nextPlay> } {
  const offense: 0 | 1 = c.person ? 0 : 1;
  const own = c.at ?? situation(i, seed, offense), g: GameState = c.spot ? { ...own, series: { ...own.series, drive: { ...own.series.drive, ...c.spot } } } : own, who = c.at ? c.at.seed >>> 0 : i;
  const type = c.type ?? base.plays.entries.find((p) => p.id === c.playId)?.type ?? 'pass';
  const level = c.level ?? 'pro';
  const teams = leagueOf(1).league.teams.map((t) => t.id);
  const home = teams[who % teams.length]!, pick = teams[(who * 7 + 3) % teams.length]!;
  const men = lineups(home, pick === home ? teams[(who + 1) % teams.length]! : pick);
  const layers = [difficultyLayer(base, { run: level, pass: level }, type, offense === 0 ? 'offense' : 'defense'), runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), ...featureLayers(c.features ?? ''), ...(c.carrier && c.carrier !== 'RB' ? carrierLayers(c.carrier, undefined) : []), ...(c.extra ? [c.extra] : [])];
  let call: DefenseCall | undefined;
  if (c.coverage) call = { packageId: nextPlay(g, base).call!.packageId, coverage: c.coverage, blitzers: c.blitzers ?? 0 };
  return { g, n: nextPlay(g, base, null, men, layers, false, call ? { defense: call } : {}) };
}

/** Plays one snap; returns its end, every event and the inputs tick by tick (they replay it). */
export function playSnap(c: CellSpec, i: number, seed: number): { g: GameState; config: ResolvedConfig; end: PlayState; events: SimEvent[]; inputs: PlayerInput[][] } {
  const { g, n } = snapOf(c, i, seed);
  const config = n.config, events: SimEvent[] = [], inputs: PlayerInput[][] = [];
  const script = c.script ? c.script() : c.person ? offenseScript(c.person) : c.defend ? defenseScript(c.defend) : () => [];
  let s = createPlay(config, n.setup);
  const go = (x: PlayerInput[]): void => {
    inputs.push(x);
    s = step(s, x, config);
    events.push(...s.events);
  };
  const me = c.defend ? defenderFor(c.defend, s, config) : null;
  const slots = c.carrier ? slotsOf(s) : null, carrierId = c.carrierId ?? (slots && Object.keys(slots).find((k) => slots[k] === c.carrier));
  go([{ type: 'callPlay', playId: c.playId, ...(carrierId ? { carrierId } : {}) }, ...(me ? [{ type: 'controlDefender' as const, defenderId: me }] : [])]);
  if (c.atLine) go(c.atLine(s));
  go([{ type: 'snap' }]);
  for (let k = 0; k < 1500 && s.phase === 'live'; k++) go(script(s, config));
  return { g, config, end: s, events, inputs };
}

export function addSnap(t: Tally, i: number, r: ReturnType<typeof playSnap>): void {
  const res = r.end.result;
  if (!res) throw new Error(`snap ${i} never ended`);
  const { epa, outcome } = epaOf(r.g.series, r.end, r.config);
  t.n++;
  t.yds += res.yards;
  t.epa += epa;
  t.epa2 += epa * epa;
  t.epas.push(epa);
  if (outcome === 'touchdown') t.td++;
  if (outcome === 'touchdown' || outcome === 'firstDown') t.firsts++;
  if (res.yards >= BIG_YDS) t.big++;
  if (res.yards < 0) t.loss++;
  if (outcome === 'fumbleLost') t.fumbles++;
  t.broken += r.events.filter((e) => e.type === 'brokenTackle').length;
  // From the events, not the result: a man who caught it (or tucked it) and fumbled still caught it (or tucked it).
  if (r.end.call.type === 'pass') {
    const did = (type: SimEvent['type']): boolean => r.events.some((e) => e.type === type);
    if (res.reason === 'sack') t.sack++;
    else if (did('throw') || res.reason === 'throwaway') {
      t.att++;
      if (did('catch')) t.cmp++;
      if (outcome === 'interception') t.int++;
    } else t.keep++;
  }
  t.best.push({ i, yds: Math.round(res.yards) });
  t.best.sort((a, b) => b.yds - a.yds || a.i - b.i);
  t.best.length = Math.min(t.best.length, KEEP_BEST);
}

export function measureCell(c: CellSpec, snaps: number, seed: number, from = 0): Tally {
  const t = emptyTally();
  for (let i = from; i < from + snaps; i++) addSnap(t, i, playSnap(c, i, seed));
  return t;
}

/** Sums tallies (one row over many plays). */
export function sum(ts: readonly Tally[]): Tally {
  const o = emptyTally();
  for (const t of ts) {
    for (const k of Object.keys(o) as (keyof Tally)[]) if (k !== 'best' && k !== 'epas') o[k] += t[k];
    o.epas.push(...t.epas);
  }
  return o;
}

/** One line of a report. `±` is one standard error of the EPA. */
export function row(label: string, t: Tally): string {
  const n = Math.max(1, t.n), p = (x: number, of = n): string => ((100 * x) / Math.max(1, of)).toFixed(1).padStart(5);
  const mean = t.epa / n, se = Math.sqrt(Math.max(0, t.epa2 / n - mean * mean) / n);
  return `${label.padEnd(34)} n ${String(t.n).padStart(5)}  yd ${(t.yds / n).toFixed(2).padStart(6)}  EPA ${mean.toFixed(3).padStart(6)} ±${se.toFixed(3)}  1st ${p(t.firsts)}%  20+ ${p(t.big)}%  loss ${p(t.loss)}%  cmp ${p(t.cmp, t.att)}%  int ${p(t.int, t.att)}%  sack ${p(t.sack)}%  keep ${p(t.keep)}%  fum ${p(t.fumbles)}%  broken ${(t.broken / n).toFixed(2)}`;
}

/** The EPA a snap `b` has over `a`, the same snaps played twice, and its standard error (much tighter than two separate rows). */
export function paired(a: Tally, b: Tally): { diff: number; se: number } {
  const d = b.epas.map((x, i) => x - a.epas[i]!), n = d.length;
  if (n !== a.epas.length) throw new Error('not the same snaps');
  const diff = d.reduce((x, y) => x + y, 0) / n;
  return { diff, se: Math.sqrt(d.reduce((x, y) => x + (y - diff) * (y - diff), 0) / n / n) };
}
