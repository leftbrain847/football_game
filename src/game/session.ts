/**
 * A game: you (team 0) against the AI (team 1), a fixed number of possessions each. Wraps the engine's series
 * (`startSeries`, `playSetupOf`, `applyPlay`) and coordinators (`callDefense`, `callOffense`). Pure and seeded: same
 * seed and same inputs, same game.
 */
import {
  afterPlay,
  aiSnapSeconds,
  aiWantsTimeout,
  beforeSnap,
  callTimeout,
  callContext,
  clockEventOfKick,
  fieldGoal,
  kickoff,
  punt,
  scoreboard,
  clockEventOfPlay,
  startClock,
  applyPlay,
  houseRuling,
  type HouseRuling,
  applyTwoPoint,
  tryOptions,
  xflTryCall,
  conversionCall,
  extraPoint,
  twoPointSetup,
  tryMark,
  callDefense,
  callOffense,
  defenseLayer,
  resolveConfig,
  runPlay,
  startSeries,
  playSetupOf,
  type ConversionOption,
  type DeepPartial,
  type DefenseCall,
  type FourthDownCall,
  type GameClock,
  type GameConfig,
  type KickResult,
  type LayeredConfig,
  type PlayResult,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
  type SeriesOutcome,
  type SeriesState,
  type SimEvent,
  type StruckPunt,
  type Team,
  kickUnitsOn,
} from '../../engine/src';
import { emptyBox, kickersOf, lineupFor, shortName, tallyKick, tallyPlay, withLongs, withPersonnel, type GameBox, type LineupPlayer, type TeamLineup } from '../franchise';
import type { BookEntry } from '../league/adapt/staff';
import type { FlowConfig } from './config';
import { weatherBlurb } from './next/wx_weather';
import type { LiveLog } from './live_log';

/** One play in the game log. */
export interface PlayRecord {
  offense: Team;
  playId: string;
  outcome: SeriesOutcome;
  yards: number;
  headline: string;
  detail: string;
  /** A kick that was blocked (a league game's record, whose words don't say it). */
  blocked?: true;
}

export interface GameState {
  seed: number;
  series: SeriesState;
  /** Possessions started by each team. */
  drives: [number, number];
  over: boolean;
  log: PlayRecord[];
  /** Franchise box score (careers): stat lines of the players on the field, from the engine's events. Empty in quick play. */
  box: GameBox;
  /** A try under way: an XFL try (`specialTeams.tries.mode` = `xfl`), or with `kickTries` the extra point or two. None otherwise. */
  try?: PendingTry | null;
  /**
   * Standard tries on the screen (`specialTeams.tries.mode` = `kick`): after a touchdown the scorer kicks the extra
   * point or goes for two, as a league game does (`newGame`'s `kickTries`: league games). Absent: under `kick` a
   * touchdown is six and there is no try, as quick play's "None" setting has it.
   */
  kickTries?: boolean;
  /**
   * A clocked game (`FlowConfig.clocked`): the engine's game clock, run by the league's rules (`afterPlay`, the AI's
   * timeouts and tempo, `beforeSnap`); the game ends at its final whistle instead of after the drives. None: the
   * drive-count game, as before.
   */
  clock?: GameClock | null;
  /** What the clock did between the last snap and the next (`betweenSnaps`): for the screen's words. */
  clockNote?: ClockNote | null;
  /**
   * Your hurry-up (`setHurry`): on your ball you skip the huddle and snap with the least play clock the rules allow (the
   * AI tempo's fast end, `hurrySnapSeconds`) in place of your coach's tempo. It ends when you turn it off or the clock
   * stops. Absent: off.
   */
  hurry?: boolean;
  /** A league game: this gap ran with the hurry-up that you have since turned off (its clock is saved; stamina rests as hurried). */
  hurried?: boolean;
  /**
   * The game as it stood before the last `betweenSnaps` (and what you chose in it), so your timeout or hurry-up pressed
   * while you call the next play runs that gap again with your choice in place of your coach's rule. None: no gap yet.
   */
  gap?: ClockGap | null;
}

/** Your own clock choices for one gap between snaps (`betweenSnaps`); each one given replaces your coach's rule for it. */
export interface YourClock {
  /** Call one of your timeouts (when you have one left); `false`: your coach calls none. */
  timeout?: boolean;
  /** Hurry-up for this gap (on your ball). */
  hurry?: boolean;
  /** The slow snap for this gap, as after your kneel. Your hurry-up wins over it. */
  slow?: true;
}

/** The game before a gap between snaps, and your choices in it. */
export interface ClockGap { series: SeriesState; clock: GameClock; drives: [number, number]; over: boolean; hurry: boolean | undefined; managed: readonly Team[]; you: YourClock }

/** Timeouts called before the next snap (in order) and the period that ended, if one did. */
export interface ClockNote { timeouts: Team[]; ended: 'quarter' | 'half' | 'game' | null }

/** A try: who scored, the game as it stands after the touchdown (their kickoff to come), and the option once picked. */
export interface PendingTry {
  team: Team;
  after: SeriesState;
  option: TryChoice | null;
}

/** A try's option: points and the snap's spot, or the extra point's kick (`kick`: no snap, `kickTry` kicks it). */
export interface TryChoice extends ConversionOption { kick?: boolean }

/**
 * The try's options on the screen, in order: XFL's tiers (`tryOptions`), or under the standard rules the extra point
 * (index 0) and the two-point snap (index 1), the order the league's staffs call them in (`tryOptionsOf`).
 */
export function tryChoices(cfg: ResolvedConfig): readonly TryChoice[] {
  if (cfg.specialTeams.tries.mode === 'xfl') return tryOptions(cfg);
  const X = cfg.specialTeams.extraPoint, T = cfg.specialTeams.twoPoint;
  return [{ points: X.points, yardsToGoal: X.distanceYds, kick: true }, { points: T.points, yardsToGoal: T.yardsToGoal }];
}

/**
 * The AI's brain on the game screen when it isn't the engine's callers (src/game/staff_calls.ts `staffCaller`: an
 * adaptive league's staff). Each part absent: the engine's caller decides, as before.
 */
export interface AiCaller {
  /** Its play on its ball: an engine play id, or a program from its book with the layer that runs it. */
  play(g: GameState, base: GameConfig): AiPlay;
  /** Its defensive call against the offense lined up as `offense` (the play's layer: its formation sets the package). */
  defense(g: GameState, base: GameConfig, offense: DeepPartial<LayeredConfig>): DefenseCall;
  /** Its fourth-down call (go, punt, field goal). */
  fourth(g: GameState, cfg: ResolvedConfig): FourthDownCall;
  /** A field goal before the last down, with the half running out (Smarter offense, src/game/next/ao_calls.ts). Absent: never. */
  early?(g: GameState, cfg: ResolvedConfig): boolean;
  /** Its XFL try (an index into `tryOptions`). */
  tryPick(g: GameState, cfg: ResolvedConfig): number;
}

/** An AI play: the id the engine runs, and for a book program its layer, entry and the seed it was compiled with (the play log's). */
export interface AiPlay { playId: string; layer?: DeepPartial<LayeredConfig>; entry?: BookEntry; layerSeed?: number }

/**
 * The AI picks its try when one is waiting to be chosen: its staff, else the engine's rule (XFL: `xflTryCall`; the
 * standard try: `conversionCall`'s trailing-by list), by the score and the time left in a clocked game.
 */
export function aiTry(g: GameState, base: GameConfig, ai: AiCaller | null = null): GameState {
  if (!g.try || g.try.option) return g;
  const cfg = resolveConfig(base), ctx = g.clock ? callContext(g.clock, cfg) : undefined;
  const rule = cfg.specialTeams.tries.mode === 'xfl' ? xflTryCall(g.try.after, cfg, ctx) : conversionCall(g.try.after, cfg, ctx) === 'two' ? 1 : 0;
  return chooseTry(g, cfg, ai ? ai.tryPick(g, cfg) : rule);
}

/** Pick the try (an index into `tryChoices`): the scorer lines up for one snap from its spot, or (the extra point) kicks it with `kickTry`. */
export function chooseTry(g: GameState, cfg: ResolvedConfig, index: number): GameState {
  const option = tryChoices(cfg)[index];
  if (!g.try || g.try.option || !option) return g;
  if (option.kick) return { ...g, try: { ...g.try, option } };
  const s = twoPointSetup(g.try.after, cfg, 0, option.yardsToGoal);
  const drive = { offense: g.try.team, down: s.down, distance: s.distance, yardsToGoal: s.yardsToGoal, spotX: s.spotX ?? g.try.after.drive.spotX, plays: 0 };
  return { ...g, series: { ...g.try.after, drive }, try: { ...g.try, option } };
}

/** On your snaps you throw the passes and steer the ball carrier (with no input he follows his blocks on a run, or runs straight upfield after a catch). */
export const YOU_PLAY: DeepPartial<LayeredConfig> = { qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } };

/** A new game; `clocked`: with the engine's game clock (`GameState.clock`). */
export function newGame(seed: number, base: GameConfig, clocked = false, kickTries = false): GameState {
  const cfg = resolveConfig(base), series = startSeries(cfg);
  return { seed, series, drives: [1, 0], over: false, log: [], box: emptyBox(), ...(clocked ? { clock: startClock(series, cfg), clockNote: null } : {}), ...(kickTries ? { kickTries: true } : {}) };
}

/** The clock words for the situation line: "Q2 3:41 · TO 3–2" (timeouts yours–theirs), and `hurry` (your hurry-up's word) while it's on. */
export function clockWords(series: SeriesState, clock: GameClock, cfg: ResolvedConfig, hurry: string | null = null): string {
  const b = scoreboard(series, clock, cfg);
  return `${b.period} ${b.clock} · TO ${b.timeouts[0]}–${b.timeouts[1]}${hurry ? ` · ${hurry}` : ''}`;
}

/** What the clock did before the next snap, in words ("Timeout, AWY · End of the half"); empty: nothing to say. */
export function clockNoteWords(note: ClockNote | null | undefined, abbr: readonly [string, string]): string {
  if (!note) return '';
  const parts = note.timeouts.map((t) => `Timeout, ${abbr[t]}`);
  if (note.ended) parts.push(note.ended === 'game' ? 'End of the game' : note.ended === 'half' ? 'End of the half' : 'End of the quarter');
  return parts.join(' · ');
}

const otherTeam = (t: Team): Team => (t === 0 ? 1 : 0);

/**
 * Between two snaps of a clocked game, as a league game runs it (src/league/match.ts): each team the rule manages
 * (defense first, then offense) may call a timeout (`aiWantsTimeout`), then the offense uses the play clock by the
 * AI's tempo (`aiSnapSeconds`: milk it ahead late, hurry behind late) and `beforeSnap` takes that time off, ending
 * the quarter, the half (the other team receives), regulation or overtime when it runs out. `managed`: the teams whose
 * clock the rule runs (both by default: your coach manages yours). Not while a try waits, nor in a drive-count game.
 */
export function betweenSnaps(g: GameState, cfg: ResolvedConfig, managed: readonly Team[] = [0, 1], you: YourClock = {}): GameState {
  if (!g.clock || g.over || g.try || g.clock.phase === 'final') return g;
  let clock = g.clock;
  const timeouts: Team[] = [];
  const offense = g.series.drive.offense;
  for (const team of [otherTeam(offense), offense]) {
    // Your timeout, pressed: your choice in place of the rule (`callTimeout` ignores it with none left).
    const wants = team === 0 && you.timeout !== undefined ? you.timeout && clock.timeouts[0] > 0 : managed.includes(team) && aiWantsTimeout(g.series, clock, team, cfg);
    if (wants) {
      clock = callTimeout(clock, team, cfg);
      timeouts.push(team);
    }
  }
  // Your hurry-up holds while the clock runs: a gap that starts with it stopped (an incompletion, out of bounds, a
  // score, a change of possession) ends it, unless you pressed it in this gap.
  const hurry = you.hurry ?? (!!g.hurry && g.clock.running);
  const before = clock;
  const r = beforeSnap(g.series, clock, offense === 0 && hurry ? hurrySnapSeconds(clock, cfg) : offense === 0 && you.slow ? slowSnapSeconds(clock, cfg) : aiSnapSeconds(g.series, clock, cfg), cfg);
  const halfQ = Math.ceil(cfg.clock.quarters / 2);
  const ended: ClockNote['ended'] = r.clock.phase === 'final' ? 'game' : r.clock.quarter === before.quarter ? null : before.quarter === halfQ ? 'half' : 'quarter';
  const drives: [number, number] = [...g.drives];
  if (r.series.drive.offense !== offense) drives[r.series.drive.offense] += 1;
  const gap: ClockGap = { series: g.series, clock: g.clock, drives: g.drives, over: g.over, hurry: g.hurry, managed, you };
  // `hurry` is written only once you have used it, so a game nobody presses in carries no flag.
  const yours = hurry || g.hurry !== undefined ? { hurry } : {};
  return { ...g, series: r.series, clock: r.clock, drives, over: r.clock.phase === 'final', clockNote: { timeouts, ended }, ...yours, gap };
}

/** The slow snap's play clock: the AI tempo's slow end (`clock.ai.milkSeconds`), never more than is on the play clock. */
export const slowSnapSeconds = (clock: GameClock, cfg: ResolvedConfig): number => Math.max(0, Math.min(cfg.clock.ai.milkSeconds, clock.playClock - 1));

/** The hurry-up's play clock: the AI tempo's fast end (`clock.ai.hurrySeconds`), never more than is on the play clock. */
export const hurrySnapSeconds = (clock: GameClock, cfg: ResolvedConfig): number => Math.max(0, Math.min(cfg.clock.ai.hurrySeconds, clock.playClock - 1));

/** The gap before the next snap is still open to your choice: a clocked game, no try waiting, no period ended in it. */
const gapOpen = (g: GameState): boolean => !!g.clock && !g.over && !g.try && g.clock.phase !== 'final' && !g.clockNote?.ended;

/** You can call a timeout before this snap: a clocked game, one left, and none of yours called in this gap yet. */
export function canCallTimeout(g: GameState): boolean {
  return gapOpen(g) && g.clock!.timeouts[0] > 0 && !g.clockNote?.timeouts.includes(0);
}

/**
 * Your timeout before the next snap: the gap since the last whistle runs again with your timeout in place of your
 * coach's rule (`betweenSnaps`: the same `callTimeout` the AI's timeouts take, so the clock stops and the play clock
 * resets), or, before the game's first gap, the timeout is taken on the clock as it stands. Unchanged when you can't.
 */
export function yourTimeout(g: GameState, cfg: ResolvedConfig): GameState {
  if (!canCallTimeout(g)) return g;
  if (!g.gap) return { ...g, clock: callTimeout(g.clock!, 0, cfg), clockNote: { timeouts: [...(g.clockNote?.timeouts ?? []), 0], ended: null } };
  return rerunGap(g, cfg, { ...g.gap.you, timeout: true }, g.hurry);
}

/** Hurry-up is on offer: a clocked game, your ball, the gap still open. */
export const canHurry = (g: GameState): boolean => gapOpen(g) && g.series.drive.offense === 0;

/**
 * Turn your hurry-up on or off. On: this gap runs again with the hurry-up's play clock (fewer seconds than any other
 * tempo, so it can't end a period the gap didn't), and it holds until the clock stops. Off: from the next gap on (this
 * snap keeps the time already saved).
 */
export function setHurry(g: GameState, cfg: ResolvedConfig, on: boolean): GameState {
  if (!on) return g.hurry ? { ...g, hurry: false } : g;
  if (!canHurry(g)) return g;
  if (!g.gap) return { ...g, hurry: true };
  return rerunGap(g, cfg, { ...g.gap.you, hurry: true }, true);
}

/**
 * The last gap again from the game before it, with `you` (the AI's choices in it come out the same: same rules, same
 * state), and your hurry-up as it now stands (`hurryAfter`: turning it off mid-gap keeps this snap's time).
 */
function rerunGap(g: GameState, cfg: ResolvedConfig, you: YourClock, hurryAfter: boolean | undefined): GameState {
  const p = g.gap!;
  const out = betweenSnaps({ ...g, series: p.series, clock: p.clock, drives: p.drives, over: p.over, hurry: p.hurry }, cfg, p.managed, you);
  return hurryAfter === undefined ? out : { ...out, hurry: hurryAfter };
}

/** A per-play seed from the game's: same game, same plays. */
export const playSeed = (g: Pick<GameState, 'seed' | 'series'>): number => (Math.imul(g.seed ^ 0x9e3779b9, 31) + Math.imul(g.series.plays + 1, 2654435761)) >>> 0;

export interface NextPlay {
  offense: Team;
  setup: PlaySetup;
  config: ResolvedConfig;
  /** With franchise lineups: who plays each spot (`o0`, `d3`…). Empty in quick play. */
  onField: Record<string, LineupPlayer>;
  /** The defense's call, and the layers after its layer (you as the passer, then `extra`): what the play log keeps. */
  call?: DefenseCall;
  layers?: DeepPartial<LayeredConfig>[];
  /** The AI offense ran a program from its staff's book (`AiCaller`): the play log keeps it so the snap replays. */
  program?: { entry: BookEntry; layerSeed: number };
}

/** What the AI's staff (`AiCaller`) put on this snap: its offense's program layer, its defense's call. Absent: the engine's callers. */
export interface AiSnap {
  offense?: AiPlay;
  defense?: DefenseCall;
}

/** Franchise lineups for team 0 and team 1, or null for quick play (every player neutral, as before). */
export type Lineups = readonly [TeamLineup, TeamLineup] | null;

/**
 * The next snap: its setup, and its config with the defense's call (and, on your snaps, you as the passer). On their
 * snaps `yourCall` is your defensive call (none = the AI coordinator calls it, as on a simmed drive). `extra`: layers
 * the caller adds last; the game screen passes its difficulty layer here (src/game/difficulty.ts), and nothing else
 * does, so simmed drives and AI-vs-AI games never carry one.
 */
export function nextPlay(g: GameState, base: GameConfig, yourCall: DefenseCall | null = null, lineups: Lineups = null, extra: readonly DeepPartial<LayeredConfig>[] = [], watch = false, ai: AiSnap = {}): NextPlay {
  const seed = playSeed(g);
  // A try is marked as one (the engine's `tryMark`: only with `next.du.ai` on), with its option's points.
  const setup = { ...playSetupOf(g.series, seed), ...(g.try?.option && !g.try.option.kick ? tryMark(base, g.series.drive.yardsToGoal, g.try.option.points) : {}) };
  const offense = g.series.drive.offense;
  const call = offense === 1 && yourCall ? yourCall : (ai.defense ?? callDefense(setup, base, seed));
  // Watching (AI v AI on the game screen): your side is the AI's too, so no player control of the QB or carrier.
  const after = [...(offense === 0 && !watch ? [YOU_PLAY] : []), ...extra];
  // A staff's program goes under the defense's call, as in a league game (match.ts) and its replay.
  const prog = ai.offense?.layer ? [ai.offense.layer] : [];
  const config = resolveConfig(base, ...prog, defenseLayer(call), ...after);
  // The log keeps the layers that change something (Pro's empty difficulty layer doesn't).
  const kept = after.filter((l) => Object.keys(l).length > 0);
  const program = ai.offense?.entry && ai.offense.layerSeed !== undefined ? { program: { entry: ai.offense.entry, layerSeed: ai.offense.layerSeed } } : {};
  if (!lineups) return { offense, setup, config, onField: {}, call, layers: kept, ...program };
  // Each side sends the personnel package the situation calls for (goal line, short yardage, nickel …).
  const pkg = config.formation.defensePackageId;
  const def = lineups[offense === 0 ? 1 : 0], kick = kickUnitsOn(config);
  const p = withPersonnel(config, setup, kick ? lineups[offense] : lineupFor(lineups[offense], 'offense', setup, pkg), kick ? def : lineupFor(def, 'defense', setup, pkg));
  return { offense, setup: p.setup, config, onField: p.onField, call, layers: kept, ...program };
}

/** The AI's call when it has the ball. */
export const theirCall = (g: GameState, base: GameConfig): string => callOffense(playSetupOf(g.series, playSeed(g)), base, playSeed(g) ^ 0x5bd1e995);

/** The AI's play: its staff's (`AiCaller`), else the engine caller's (`theirCall`). */
export const aiPlayOf = (g: GameState, base: GameConfig, ai: AiCaller | null): AiPlay => (ai ? ai.play(g, base) : { playId: theirCall(g, base) });

/** Each team's caller, by team (0: yours, 1: theirs): a staff's `AiCaller`, or null for the engine's callers (or you). */
export type AiCallers = readonly [AiCaller | null, AiCaller | null];

/**
 * What the staffs put on a snap: the offense's staff its play (`play`), the defense's staff its defense, read against
 * the offense as it lines up (the staff play's layer, else `offenseLayer`: your design's). A team with no caller (the
 * engine's callers, or you calling it yourself) puts nothing on it. Watching and Sim drive give your side your staff.
 */
export function aiSnapOf(g: GameState, base: GameConfig, callers: AiCallers, play: AiPlay | null, offenseLayer: DeepPartial<LayeredConfig> = {}): AiSnap {
  const off = g.series.drive.offense, offCaller = callers[off], defCaller = callers[otherTeam(off)];
  const staffPlay = offCaller && play ? play : null;
  return {
    ...(staffPlay ? { offense: staffPlay } : {}),
    ...(defCaller ? { defense: defCaller.defense(g, base, staffPlay?.layer ?? offenseLayer) } : {}),
  };
}

/** A kick taken on the screen: the game after it, its words, and what the screen draws it from. */
export interface KickTaken {
  game: GameState;
  record: PlayRecord;
  call: Exclude<FourthDownCall, 'go'> | 'extraPoint';
  kick: KickResult;
  /** The kick's own seed, and the game as it was kicked from. */
  seed: number;
  from: SeriesState;
  /** A punt struck by hand: where it came down. */
  struck?: StruckPunt;
}

/**
 * The AI's kick on fourth down, when its staff calls one (`AiCaller.fourth`): a punt, or a field goal (and the kickoff
 * after a good one), run by the engine's special teams with its kicker and punter, the clock as a league game runs it.
 * Null: it goes for it (a snap like any other), or it isn't fourth down (nor `early`), or there's no staff. `layers`: as `kickDown`.
 */
export function aiKick(g: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, ai: Pick<AiCaller, 'fourth' | 'early'> | null, lineups: Lineups = null, log?: LiveLog, layers: readonly DeepPartial<LayeredConfig>[] = []): KickTaken | null {
  const cfg = resolveConfig(base, ...layers);
  if (!ai || g.over || g.try) return null;
  const call = g.series.drive.down >= cfg.sport.series.downsPerSeries ? ai.fourth(g, cfg) : ai.early?.(g, cfg) ? 'fieldGoal' : 'go';
  return call === 'go' ? null : kickDown(g, base, flow, call, lineups, log, layers);
}

/**
 * Kick it now, on any down: a punt or a field goal by the team with the ball (an AI staff's call, or yours).
 * `layers`: what it is kicked under on top of the game's rules (your press, `next.ki`), kept with its row in the log.
 */
export function kickDown(g: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, call: Exclude<FourthDownCall, 'go'>, lineups: Lineups = null, log?: LiveLog, layers: readonly DeepPartial<LayeredConfig>[] = []): KickTaken {
  const cfg = resolveConfig(base, ...layers);
  const offense = g.series.drive.offense, s = playSeed(g), seed = Math.imul(s, 17) >>> 0;
  const men = lineups ? kickersOf(lineups[offense]) : { kicker: {}, punter: {} };
  const punted = call === 'punt' ? punt(g.series, cfg, seed, men.punter) : null;
  const k = punted ?? fieldGoal(g.series, cfg, seed, men.kicker);
  const who = lineups ? (call === 'punt' ? (lineups[offense].slots.P[0] ?? lineups[offense].slots.K[0]) : lineups[offense].slots.K[0]) : undefined;
  log?.kick(g, call, seed, who, k, layers);
  let series = k.series;
  let clock = g.clock ? afterPlay(g.series, series, g.clock, clockEventOfKick(k.kick, cfg), cfg) : g.clock;
  if (call === 'fieldGoal' && k.kick.good && !(clock && clock.phase === 'final')) {
    const ko = kickoff(series, cfg, Math.imul(s, 31) >>> 0);
    log?.kick({ ...g, series }, 'kickoff', Math.imul(s, 31) >>> 0, undefined, ko, layers);
    clock = clock ? afterPlay(series, ko.series, clock, clockEventOfKick(ko.kick, cfg), cfg) : clock;
    series = ko.series;
  }
  const yds = Math.round(k.kick.distanceYds);
  const words = k.kick.blocked ? { headline: call === 'punt' ? 'Punt blocked' : 'Field goal blocked', detail: '' }
    : call === 'punt' ? { headline: 'Punt', detail: `${yds} yards${k.kick.touchback ? ', touchback' : k.kick.returnTd ? ', returned for a touchdown' : k.kick.returnYds ? `, returned ${Math.round(k.kick.returnYds)}` : ''}` }
    : { headline: k.kick.good ? 'Field goal good' : 'Field goal no good', detail: `${yds} yards` };
  const record: PlayRecord = { offense, playId: call, outcome: 'continue', yards: 0, ...words };
  const g2: GameState = { ...g, log: [...g.log, record], box: tallyKick(g.box, who?.id, k.kick), ...(clock ? { clock, clockNote: null } : {}) };
  return { game: possession(g2, offense, series, flow, cfg), record, call, kick: k.kick, seed, from: g.series, ...(punted?.struck ? { struck: punted.struck } : {}) };
}

/**
 * The extra point, once it's the try picked (`TryChoice.kick`): the scorer's kicker kicks it as a league game does
 * (`extraPoint`, the play log's `extraPoint` row), untimed, then the kickoff stands. Null: no kick is waiting.
 * `layers`: as `kickDown`.
 */
export function kickTry(g: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, lineups: Lineups = null, log?: LiveLog, layers: readonly DeepPartial<LayeredConfig>[] = []): KickTaken | null {
  const t = g.try;
  if (!t?.option?.kick) return null;
  const cfg = resolveConfig(base, ...layers), seed = Math.imul(playSeed(g), 19) >>> 0;
  const men = lineups ? kickersOf(lineups[t.team]) : { kicker: {}, punter: {} };
  const k = extraPoint(t.after, cfg, seed, men.kicker);
  const who = lineups ? lineups[t.team].slots.K[0] : undefined;
  log?.kick({ ...g, series: t.after }, 'extraPoint', seed, who, k, layers);
  const record: PlayRecord = { offense: t.team, playId: 'extraPoint', outcome: 'continue', yards: 0, headline: k.kick.blocked ? 'Extra point blocked' : k.kick.good ? 'Extra point good' : 'Extra point no good', detail: '' };
  const clock = g.clock ? afterPlay(t.after, k.series, g.clock, { playSeconds: 0, stop: 'untimed' }, cfg) : g.clock;
  return { game: possession({ ...g, try: null, log: [...g.log, record], box: tallyKick(g.box, who?.id, k.kick), ...(clock ? { clock } : {}) }, t.team, k.series, flow, cfg), record, call: 'extraPoint', kick: k.kick, seed, from: t.after };
}

/** Who to name in a play's words: the players on the field (franchise rosters; empty in quick play) and the defender you play. */
export interface PlayNames {
  onField?: Readonly<Record<string, Pick<LineupPlayer, 'firstName' | 'lastName' | 'jersey'>>>;
  /** The spot you played on defense: your tackle, sack or pick is credited to you. */
  you?: string | null;
  /** The yards to go at the snap, so a gain that came up short never rounds up to them ("Gain of 10" on 1st & 10, now 2nd & inches). */
  toGo?: number;
}

/** A gain in whole yards as it is told: to the nearest, but short of the yards to go as the screen told them when he was stopped short. */
export function gainShown(yards: number, outcome: SeriesOutcome, toGo?: number): number {
  const y = Math.round(yards);
  const short = (outcome === 'continue' || outcome === 'turnoverOnDowns') && toGo !== undefined && yards > 0 && yards < toGo;
  return short ? Math.min(y, Math.max(0, Math.round(toGo) - 1)) : y;
}

const GAVE_IT_UP: readonly SeriesOutcome[] = ['interception', 'fumbleLost', 'turnoverOnDowns', 'safety'];

/** How a result reads to you (its banner's color): a ball given up is bad for the offense however far it went. */
export function resultTone(r: Pick<PlayRecord, 'offense' | 'outcome' | 'yards'> & Partial<Pick<PlayRecord, 'playId'>>): 'good' | 'bad' | 'plain' {
  // A yard given up on purpose is nobody's stop.
  if (r.playId === 'kneel' && r.outcome === 'continue') return 'plain';
  const gaveUp = GAVE_IT_UP.includes(r.outcome), moved = r.outcome === 'touchdown' || r.outcome === 'firstDown';
  if (r.offense === 0) return gaveUp || (!moved && r.yards < 0) ? 'bad' : moved || r.yards >= 4 ? 'good' : 'plain';
  return gaveUp || (!moved && r.yards <= 0) ? 'good' : moved ? 'bad' : 'plain';
}

/**
 * A play in words: the headline the screen shows and a line of detail. Runs read as runs and passes as passes. With
 * `names`, the detail credits the players (the ball carrier or receiver, the tackler, the pass rusher, the defender who
 * picked it off); without, it stays generic (the game log, quick play). An empty detail means nothing more to say.
 */
export function describePlay(result: PlayResult, outcome: SeriesOutcome, yards: number, names: PlayNames = {}): { headline: string; detail: string } {
  const y = gainShown(yards, outcome, names.toGo);
  const gain = y > 0 ? `Gain of ${y}` : y < 0 ? `Loss of ${-y}` : 'No gain';
  const name = (id: string | null): string | null => {
    const p = id ? names.onField?.[id] : undefined;
    return p ? shortName(p) : null;
  };
  const yours = (id: string | null): boolean => !!names.you && id === names.you;
  // The kneel and the spike (docs/decisions/kneel_and_spike.md) say what they are; on the last down the ball going over is the news.
  if (outcome === 'continue' && result.reason === 'kneel') return { headline: 'Takes a knee', detail: gain };
  if (outcome === 'continue' && result.reason === 'spike') return { headline: 'Spiked it', detail: 'The clock stops' };
  const run = result.kind === 'run';
  // The weather's part, only when the engine counted that it decided the play (src/game/next/wx_weather.ts): first in the detail.
  const sky = weatherBlurb(result.weather), skyFirst = (rest: string): string => [sky, rest].filter(Boolean).join(' · ');
  // The ball carrier at the whistle (a run's back or QB, a catch's receiver). On a fumble the winner is the defender.
  const carrier = name(result.kind === 'fumbleLost' ? result.targetId : (result.winnerId ?? result.targetId));
  const tackler = name(result.tacklerId);
  if (result.outcome === 'sack' && outcome !== 'safety') {
    const by = yours(result.tacklerId) ? 'your sack' : tackler;
    return { headline: outcome === 'turnoverOnDowns' ? 'Turnover on downs' : 'Sacked', detail: by ? `${gain} · ${by}` : gain };
  }
  // What the play was and who made it: "Run by #22 J. Doe", "Caught by #84 R. Wexler" (quick play: "Run", "Complete").
  const play = result.reason === 'lateralDropped' ? 'Lateral dropped' : run ? (carrier ? `Run by ${carrier}` : 'Run') : carrier ? `Caught by ${carrier}` : 'Complete';
  const tackle = yours(result.tacklerId) ? ' · your tackle' : tackler ? `, tackled by ${tackler}` : '';
  switch (outcome) {
    case 'touchdown': {
      const what = `${y}-yard ${run ? 'run' : 'pass'}`;
      return { headline: 'Touchdown!', detail: carrier ? `${what} ${run ? 'by' : 'to'} ${carrier}` : what };
    }
    case 'interception': {
      const by = name(result.winnerId);
      return { headline: 'Intercepted', detail: yours(result.winnerId) ? 'You picked it off!' : by ? `Picked off by ${by}` : '' };
    }
    case 'fumbleLost':
      return { headline: 'Fumble lost', detail: skyFirst(yours(result.tacklerId) ? 'You forced it!' : tackler ? `Stripped by ${tackler}` : '') };
    case 'safety':
      return { headline: 'Safety', detail: 'Two points the other way' };
    case 'turnoverOnDowns':
      if (result.outcome === 'incomplete') return { headline: 'Turnover on downs', detail: ['Incomplete', sky].filter(Boolean).join(' · ') };
      return { headline: 'Turnover on downs', detail: carrier ? `${gain} · ${play}` : gain };
    case 'firstDown':
      return { headline: 'First down', detail: carrier ? `${gain} · ${play}` : gain };
    case 'continue': {
      if (result.outcome === 'incomplete') {
        const target = name(result.targetId);
        if (result.reason === 'throwaway') return { headline: 'Thrown away', detail: '' };
        if (result.reason === 'pocketExpired') return { headline: 'Held it too long', detail: '' };
        return { headline: 'Incomplete', detail: skyFirst(result.kind === 'tipped' ? 'Broken up' : target ? `Intended for ${target}` : '') };
      }
      return { headline: gain, detail: `${play}${tackle}` };
    }
  }
}

/** What happened on the field, for the box score: every event of the play (all its steps) and who played each spot. */
export interface PlayTape { events: readonly SimEvent[]; onField: Readonly<Record<string, LineupPlayer>> }

/** Move the game on after a finished play: chains, score, possessions, the end (and the box score, given a tape). */
export function finishPlay(g: GameState, play: PlayState, playId: string, cfg: ResolvedConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, tape?: PlayTape): { game: GameState; record: PlayRecord } {
  const offense = g.series.drive.offense;
  const result = play.result;
  if (!result) throw new Error('finishPlay needs a finished play');
  // The snap of an XFL try: points if it ends in the end zone, then the kickoff as the touchdown left it.
  if (g.try?.option) {
    // House rules rule on the try's snap as on any other (its own spot, the play's full events).
    const t = g.try, r = applyTwoPoint(t.after, play, cfg, t.option!.points, { drive: g.series.drive, ...(tape?.events ? { events: tape.events } : {}) }), pts = r.kick.points;
    const record: PlayRecord = { offense, playId, outcome: 'continue', yards: 0, headline: pts ? `Try good · +${pts}` : 'Try no good', detail: `${t.option!.points}-point try from the ${t.option!.yardsToGoal}` };
    // A try is untimed (`clockEventOfKick`); its possession was counted on the touchdown's snap.
    const clock = g.clock ? afterPlay(t.after, r.series, g.clock, { playSeconds: 0, stop: 'untimed' }, cfg) : g.clock;
    return { game: possession({ ...g, try: null, log: [...g.log, record], box: tryBox(g.box, play, tape, houseRuling(r.kick, cfg)), ...(clock ? { clock } : {}) }, t.team, r.series, flow, cfg), record };
  }
  const series = applyPlay(g.series, play, cfg, tape?.events);
  const last = series.last ?? { outcome: 'continue' as const, yards: 0 };
  const words = describePlay(result, last.outcome, last.yards, { toGo: g.series.drive.distance });
  const record: PlayRecord = { offense, playId, outcome: last.outcome, yards: last.yards, ...words };
  // The box keeps each player's longest run and catch (`withLongs`), so careers can tell a career long.
  const tallied = tape && Object.keys(tape.onField).length ? withLongs(g.box, tallyPlay(g.box, play, tape.events, tape.onField, last.outcome, last.yards, houseRuling(series.last, cfg))) : g.box;
  const clock = g.clock ? afterPlay(g.series, series, g.clock, clockEventOfPlay(g.series, series, play, cfg), cfg) : g.clock;
  const g2: GameState = { ...g, log: [...g.log, record], box: tallied, ...(clock ? { clock, clockNote: null } : {}) };
  // A touchdown is followed by a try (XFL, or the standard one in a league game); the possession changes once it's run.
  const tries = cfg.specialTeams.tries.mode === 'xfl' ? tryOptions(cfg).length > 0 : !!g.kickTries;
  if (last.outcome === 'touchdown' && tries) return { game: { ...g2, series, try: { team: offense, after: series, option: null } }, record };
  // You knelt to run the clock: it runs until your next snap, unless you press a timeout or the hurry-up.
  const knelt = result.reason === 'kneel' && offense === 0 && series.drive.offense === 0;
  return { game: possession(knelt && g2.hurry ? { ...g2, hurry: false } : g2, offense, series, flow, cfg, knelt ? { timeout: false, slow: true } : {}), record };
}

/** A try's snap counts in the box score like any other (no yards: it isn't a drive's play). */
const tryBox = (b: GameBox, play: PlayState, tape?: PlayTape, ruling: HouseRuling | null = null): GameBox => (tape && Object.keys(tape.onField).length ? tallyPlay(b, play, tape.events, tape.onField, 'continue', 0, ruling) : b);

/**
 * The game after a play by `offense` left `series`: possessions counted, and the end when a side is out of drives or
 * snaps. A clocked game ends only at the clock's final whistle, and runs the time to the next snap (`betweenSnaps`).
 */
export function possession(g: GameState, offense: Team, series: SeriesState, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, cfg: ResolvedConfig, you: YourClock = {}): GameState {
  const changed = series.drive.offense !== offense;
  const next = series.drive.offense;
  const drives: [number, number] = [...g.drives];
  if (g.clock) {
    if (changed) drives[next] += 1;
    return betweenSnaps({ ...g, series, drives, over: g.clock.phase === 'final' }, cfg, undefined, you);
  }
  let over = false;
  if (changed) {
    const limit = next === 1 && flow.theirDrives !== undefined ? flow.theirDrives : flow.drivesPerTeam;
    if (drives[next] >= limit) over = true;
    else drives[next] += 1;
  } else if (offense === 0 && flow.snapLimit !== undefined && series.drive.plays >= flow.snapLimit) over = true;
  return { ...g, series, drives, over };
}

/** Kicks on a simmed drive for a team with no staff (Next gameplay's Kicking): who calls fourth down, and what they are kicked under. Absent: it always goes for it. */
export interface SimKicks extends Pick<AiCaller, 'fourth'> { layers: readonly DeepPartial<LayeredConfig>[] }

/**
 * Run one of the AI's plays headless (Skip): call, snap, step to the whistle. `yours`: your staff, which calls your
 * defense on Sim drive (none: the engine's caller, as before). `layers`: what the snap is played under on top of the
 * game's rules, as a snap the screen plays gets them (run realism, Next gameplay, the weather), kept with its row in
 * the log so it replays (none: the plain game, as a shared level plays it).
 */
export function simTheirPlay(g0: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, lineups: Lineups = null, log?: LiveLog, ai: AiCaller | null = null, yours: AiCaller | null = null, kicks: SimKicks | null = null, layers: readonly DeepPartial<LayeredConfig>[] = []): { game: GameState; record: PlayRecord } {
  const g = aiTry(g0, base, ai);
  const pat = kickTry(g, base, flow, lineups, log);
  if (pat) return pat;
  const kicked = aiKick(g, base, flow, ai ?? kicks, lineups, log, kicks?.layers);
  if (kicked) return kicked;
  const play = aiPlayOf(g, base, ai);
  const n = nextPlay(g, base, null, lineups, layers, false, aiSnapOf(g, base, [yours, ai], play));
  const playId = play.playId;
  // inputsAt sees the state after each step: it collects that step's events for the box score (the last step's are on r.state).
  const events: SimEvent[] = [];
  const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  const tape = { events: [...events, ...r.state.events], onField: n.onField }, done = finishPlay(g, r.state, playId, n.config, flow, tape);
  log?.snap(g, n, playId, r.state, tape.events, done.game, g.try ? 'twoPoint' : 'scrimmage');
  return done;
}

/** Sim the rest of the AI's possession (Skip): until you have the ball back or the game ends. `yours`: your staff, on defense. `layers`: as `simTheirPlay`. */
export function simTheirDrive(g: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit' | 'maxPlaysPerDrive'>, lineups: Lineups = null, log?: LiveLog, ai: AiCaller | null = null, yours: AiCaller | null = null, kicks: SimKicks | null = null, layers: readonly DeepPartial<LayeredConfig>[] = []): { game: GameState; records: PlayRecord[] } {
  let game = g;
  const records: PlayRecord[] = [];
  for (let i = 0; i < flow.maxPlaysPerDrive && !game.over && (game.try ? game.try.team === 1 : game.series.drive.offense === 1); i++) {
    const r = simTheirPlay(game, base, flow, lineups, log, ai, yours, kicks, layers);
    game = r.game;
    records.push(r.record);
  }
  return { game, records };
}
