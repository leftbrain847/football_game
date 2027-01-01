/**
 * A league game, every snap real: the engine's clock, play clock, timeouts, fourth-down calls, kicks, conversions and
 * overtime (as engine/tune's `simMatch`), with each team's franchise players on the field (`withPersonnel`) and their
 * kicker and punter on special teams. The box score comes from the engine's own events (`tallyPlay`). Nothing is
 * estimated. Pure and seeded: same franchise, same teams, same seed = the same game.
 */
import {
  landingOf,
  DEFAULT_GAME_CONFIG,
  afterPlay,
  aiSnapSeconds,
  aoBook,
  aiWantsTimeout,
  applyPlay,
  applyTwoPoint,
  beforeSnap,
  callContext,
  secondsLeftInGame,
  noTimeToKick,
  callDefense,
  callOffense,
  callTimeout,
  clockEventOfKick,
  clockEventOfPlay,
  conversionCall,
  tryOptions,
  xflTryCall,
  deepMerge,
  defenseLayer,
  techniquesOf,
  extraPoint,
  fieldGoal,
  fieldGoalDistance,
  fourthDownCall,
  kickChance,
  kickoff,
  playSetupOf,
  punt,
  resolveConfig,
  resolver,
  linedUp,
  runPlay,
  startClock,
  startSeries,
  twoPointSetup,
  type DeepPartial,
  COVERAGE_TYPES,
  type DefenseCall,
  type FourthDownCall,
  type PlayerInput,
  type GameClock,
  type GameConfig,
  type LayeredConfig,
  createPlay,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
  type KickResult,
  type SeriesState,
  type SimEvent,
  type Team,
  type Tendencies,
  addTendency,
  houseRuling,
  ruledEvents,
  creditOf,
  applyReturn,
  drawer,
  fieldPunt,
  kickoffRunBack,
  returnKick,
  returnSetup,
  clockPlaySnap,
  CLOCK_PLAYS,
  type ClockPlayKind,
  type ReturnSpec,
  kickUnitsOn,
} from '../../engine/src';
import { NO_TRACK, Tracker, endOf, trackCols } from './nfldata/tracking';
import { CHART_SLOTS, emptyBox, kickersOf, lineupFor, matchLineups, tallyKick, tallyPlay, withoutPlayers, withPersonnel, withSubstitutes, withTendencies, type ChartSlot, type GameBox, type LineupPlayer, type TeamLineup } from '../franchise';
import { ageOf } from '../franchise/player';
import { deriveSeed } from '../franchise/seeds';
import type { FranchiseState, PlayerId, TeamId } from '../franchise/types';
import { DEFAULT_CONDITIONS_CONFIG, DEFAULT_KICK_STATS, DEFAULT_KICKING_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig, type RotationConfig } from './config';
import { CLEAR_SKY, skyFor, skyLayers, type GameSky } from '../game/next/wx_weather';
import { addWork, settle as settleStamina, staminaPool, tiredLayer, type StaminaGame, type WorkTally } from '../game/next/wx_stamina';
import { contactsOf, injuryChance, injurySeverity, type Contact, type GameInjury } from './injury';
import { callFlip, callFlipPrior, DEFAULT_FLIP_CONFIG, drawnStrength, flipKey, flipSituation, sideLeanLayer } from './adapt/flip';
import { NORMAL_RATES, type AdaptRates } from './adapt/speed';
import { addSide, DEFAULT_SIDE_CONFIG, type SideFilm } from './adapt/side';
import { callCounter, callOptions, callProgram, counterMemo, DEFAULT_CALLER_CONFIG, DEFAULT_FAMILIARITY, DEFAULT_WATCHED, familiarity, familiarityLayer, callKey, offenseView, PACKAGE_DECISION, playWeights, TRY_SITUATION, unit as saltedUnit, type BookEntry, type FamiliarityConfig, type TeamStaff } from './adapt/staff';
import { decisionKey, pickIndex } from './adapt/choose';
import { PACKAGE_MEN_DECISION } from './learning/personnel';
import { mergeOwn, ownCamera, ownFilmOn, type OwnKind, type OwnTape } from './learning/film';
import { DEFAULT_INGAME_CONFIG, type InGameConfig, SEEN_CALL, emptyFilm, emptyReads, filmMemo, mixNow, playEdges, playWeightsNow, tendencyNow, type FilmMemo, type InGameFilm, type ReadCounts } from './adapt/ingame';
import { CHECK_DECISION, DEFAULT_LINE_CHECK_CONFIG, callsBehind, checkTo, lookValues, shownLook } from './adapt/line';
import { clockForces, clockShape, DEFAULT_LATE_CONFIG, lateFactors, lateHurries, lateKick, kneelsToEnd, lateKneel, lateMode, lateNoPunt, latePlaysFirst, lateSetUpKick, lateSnapSeconds, lateView, lateWeights, type LateMode } from './adapt/late';
import { callFourth, callLateral, callTry, fourthAllowed, tryOptionsOf, DEFAULT_DECISIONS_CONFIG, FOURTH_DECISION, FOURTH_WP_DECISION, kickEpa, LATERAL_DECISION, TRY_DECISION } from './adapt/decisions';
import { addWpSample, mergeWpSamples, wpKey, wpOf, type WpBin, type WpModel, type WpSpot } from './adapt/wp';
import { familyOf } from './adapt/family';
import { DEFAULT_LANDING_CONFIG, landKey } from './adapt/landing';
import { DEFAULT_DEFENSE_IDEAS, placedLayer } from './adapt/defense_ideas';
import { evoIn } from './learning/defenses';
import { OWN, callOf, evoCell, evoKey, evoMemo, facedKey, pickDefense, runShareOf, startingShare } from './adapt/defense_evo';
import { playKindOf } from './adapt/play_kinds';
import { DESIGN_DECISION, OWN_CALL, packageSeats, pickDesign } from './adapt/defense_learn';
import { defenseDesignFor, setDesignFor, type DefenseBookEntry } from './adapt/defense_book';
import { defenseDesignLayer, defenseProgramOf, isDefenseLegal, type DefenseDesign } from './adapt/defense_design';
import { baseBook, callInputs, carrierIdOf, compileProgram, motionsOf, withCarrier, type PlayProgram } from './adapt/program';
import { applyLineChange, lineChangeViolations, presnapView, refuseLineChanges, type RefusedChange } from './adapt/legality/line_change';
import { audiblesOf, DEFAULT_AUDIBLE_CONFIG, type Audible } from './adapt/audible';
import { viewOfProgram } from './adapt/legality/view';
import { callKeyOf, inventorOf, kickCheck, kickFlags, LogWriter, stateCheck, outcomeCode, PLAY_KINDS, PLAY_LOG, PROGRAM_ORIGINS, RETURN_IDS, RETURN_KIND, SLOTS, type PlayColumn, type PlayKind, type Warehouse } from './playlog';
import { DEFAULT_EPA_CONFIG, epAt, epKey, rulePoints, situationOf, snapEpa, type EpModel } from './adapt/epa';
import { DEFAULT_ONE_EP, epRulesKey, epTable, leagueEpaConfig, tableLayer, tableReader } from './adapt/ep_table';
import { emptyUsage, mergeUsage, recordSnap, type SideUse, type UsageTape } from './usage/record';

/** What a league game leaves behind: the score (home, away), the box, and a few counts for the history. */
export interface GameResult {
  home: TeamId;
  away: TeamId;
  score: [number, number];
  /** `home`, `away` or null (a tie stands). */
  winner: TeamId | null;
  overtime: boolean;
  plays: number;
  box: GameBox;
  /** Per team (home, away): snaps called as runs and as passes. */
  calls: [{ run: number; pass: number }, { run: number; pass: number }];
  /** What worked: every snap by offensive play, by defensive call, and by who carried it (position and weight). */
  tape: Tape;
  /** Who got hurt, in order (each left the game on that play). */
  injuries: GameInjury[];
  /** Snaps each player was on the field for (scrimmage plays and two-point tries). */
  snaps: Record<PlayerId, number>;
  /** The play log (./playlog.ts), with `PlayGameOptions.log` only: every scrimmage snap, two-point try and kick. */
  log?: Warehouse;
  /**
   * What each player's AI decisions earned this game (engine `Tendencies`: per decision and option, tries and the
   * summed EPA of the scrimmage snaps he made them on, hundredths). Added to his record (`LeagueWorld.tendencies`).
   */
  learned?: Record<PlayerId, Tendencies>;
  /**
   * With the league's Kicking on (`GameSimConfig.kicking`), by team (home, away): the kicks it ran back as snaps
   * (`[returns, yards, touchdowns, fumbles lost]`, kickoffs and punts apart) and its onside kicks (`[tried, recovered]`).
   */
  kicking?: [KickingLine, KickingLine];
  /** The game's sky (the league's Conditions on, `GameSimConfig.conditions`): one all game, from its seed. Absent: no weather was played. */
  sky?: GameSky;
}

export interface KickingLine { kickoff: [number, number, number, number]; punt: [number, number, number, number]; onside: [number, number] }
/** A return's play id in the log, by kind of kick: the ids the game screen's own returns go by (src/game/next/ki_return_game.ts `RETURN_PLAY_ID`). */
export const LEAGUE_RETURN_ID = RETURN_IDS;
/** Keeps the returned-or-not draw apart from the kickoff's own (as the game screen's `kickoffToReturn`). */
const RETURN_DRAW_SALT = 0x5a17;

/** Snaps, yards, successes, touchdowns, turnovers, EPA (summed, in hundredths of a point). */
export type TapeLine = [number, number, number, number, number, number];
export interface Tape {
  /** By offensive play id. */
  plays: Record<string, TapeLine>;
  /** By defensive call: `<coverage>+<blitzers>`. */
  defense: Record<string, TapeLine>;
  /** By the first ball carrier: `<position>:<weight bin>` (bin = weight rounded down to `weightBinLb`). */
  carriers: Record<string, TapeLine>;
  /** By offense team, then play: who runs what. */
  teams: Record<TeamId, Record<string, TapeLine>>;
  /** By defensive call against each play: `<call>|<play>`. */
  matchups: Record<string, TapeLine>;
  /** By play in a situation (`situationOf`: early or late downs × distance band): `<play>@<situation>`. */
  sits: Record<string, TapeLine>;
  /** By defensive call in a situation: `<call>@<situation>`. */
  defSits: Record<string, TapeLine>;
  /** Next-score samples by EP situation (`epKey`): `[snaps, points]`, what the league fits expected points on. */
  ep: EpModel;
  /** With the league's Conditions on: every snap by the sky it was played under and what was called, `<sky>|run` or `<sky>|pass`. Kept for every season (`slimFilm`); nothing reads it yet but reports. */
  skies?: Record<string, TapeLine>;
  /**
   * The same samples by the game they are about (`epRulesKey`, ./adapt/ep_table.ts), written only with one
   * expected-points source on: a season whose rules changed part-way keeps each part's film apart. The history drops it.
   */
  epBy?: Record<string, EpModel>;
  /**
   * Ball-carrier moves aimed at a tackler (engine `move` events with a man to beat): `[attempts, wins]` by
   * `<move>|<carrier position>:<weight bin>|<tackler position>`. Absent on tapes from before the AI chooser.
   */
  moves?: Record<string, MoveLine>;
  /**
   * Adaptive staffs' situational decisions (`adapt/decisions.ts`, `adapt/choose.ts`): `<decision>@<situation>|<option>`
   * (`decisionKey`) — fourth down and the package by the EPA of what came of them, the try by its points. Only games
   * with staffs write it (absent otherwise).
   */
  decisions?: Record<string, TapeLine>;
  /**
   * Who played where (src/league/usage/record.ts): each man's snaps and EPA by depth chart slot, each side's, and each
   * rotating slot's with its starter on and resting. Adaptive leagues' games only (`PlayGameOptions.usage`).
   */
  usage?: UsageTape;
  /**
   * Win-probability samples (./adapt/wp.ts): every scrimmage snap's bin (`wpKey`: the side with the ball's margin,
   * time left, expected points) and whether that side won. Games with staffs only (absent otherwise); the history drops it.
   */
  wp?: Record<string, WpBin>;
  /**
   * Which side each offense ran its calls to (./adapt/side.ts, docs/decisions/side_tendency.md): by offense team, tape
   * lines by `<situation>|<keep|flip>` (the flip decision's situation; `flip` = the call ran as its mirror). The play's
   * own lines (`plays`, `teams`, ...) count a call and its mirror as one play; this is the side, apart. Games with
   * staffs only (absent otherwise); the slim history drops it.
   */
  sides?: Record<TeamId, SideFilm>;
  /**
   * Which defense designs were played (./adapt/defense_book.ts): by the defending team, tape lines by design id (`def.<n>`),
   * one per snap it defended with a design's layer. A design is "on film" once its snaps reach the copy rule's proof. Games
   * where no staff played a design leave it absent; the slim history drops it (staffs read it once, after the season).
   */
  defDesigns?: Record<TeamId, Record<string, TapeLine>>;
  /**
   * Where the throws each defense faced came down (./adapt/landing.ts): by the defending team, tape lines by spot on the
   * field (`landKey`). Only with `GameSimConfig.landing` on (absent otherwise); the slim history drops it.
   */
  landings?: Record<TeamId, Record<string, TapeLine>>;
  /**
   * What each defense faced (./adapt/defense_evo.ts): by the defending team, tape lines by situation and kind of play
   * (`facedKey`). Only with `GameSimConfig.defenseEvo` on (absent otherwise); the slim history drops it.
   */
  faced?: Record<TeamId, Record<string, TapeLine>>;
  /**
   * Games a person played (./myseason/played.ts): snaps of each play by the team that ran it, then by the defense that
   * faced it. Simmed games leave it absent, so a league nobody plays in is what it was; the slim history drops it.
   */
  live?: Record<TeamId, Record<TeamId, Record<string, number>>>;
  /** Each team's own film (./learning/film.ts), by the football played: only games of a league on the new system leave it; the history drops it. */
  own?: OwnTape;
}

/** Attempts and wins (a move that beat its man). */
export type MoveLine = [number, number];

/** A tape's move key, and back. */
export const moveKey = (move: string, carrier: string, weightBin: number, tackler: string): string => `${move}|${carrier}:${weightBin}|${tackler}`;
export function moveKeyOf(k: string): { move: string; carrier: string; weightBin: number; tackler: string } {
  const [move = '', c = '', tackler = ''] = k.split('|');
  const [carrier = '', bin = '0'] = c.split(':');
  return { move, carrier, weightBin: Number(bin), tackler };
}

const TAPE_LINES = ['plays', 'defense', 'carriers', 'matchups', 'sits', 'defSits'] as const;
export const emptyTape = (): Tape => ({ plays: {}, defense: {}, carriers: {}, teams: {}, matchups: {}, sits: {}, defSits: {}, ep: {} });

export function addTapeLine(into: Record<string, TapeLine>, key: string, l: Readonly<TapeLine>): void {
  const c = into[key];
  into[key] = c ? (c.map((x, i) => x + (l[i] ?? 0)) as TapeLine) : [...l];
}

/** A snap's EPA as stored on tape (hundredths, so sums stay exact). */
export const tapeEpa = (epa: number): number => Math.round(epa * 100) || 0; // never -0: a save (JSON) would read it back as 0
/** EPA per snap from a tape line. */
export const epaPerSnap = (l: Readonly<TapeLine> | undefined): number => (l && l[0] ? (l[5] ?? 0) / 100 / l[0] : 0);

/** A snap's carrier moves on the tape (`Tape.moves`): every move aimed at a man, by the two men's positions and the carrier's weight. */
export function tapeMoves(tape: Tape, events: readonly SimEvent[], onField: Readonly<Record<string, LineupPlayer>>, weightBinLb: number): void {
  for (const e of events) {
    if (e.type !== 'move' || !e.defenderId) continue;
    const c = onField[e.carrierId], t = onField[e.defenderId];
    if (!c || !t) continue;
    const k = moveKey(e.move, c.position, c.body ? Math.floor(c.body.weightLb / weightBinLb) * weightBinLb : 0, t.position);
    const m = (tape.moves ??= {}), o = m[k] ?? [0, 0];
    m[k] = [o[0] + 1, o[1] + (e.outcome === 'beat' ? 1 : 0)];
  }
}

type TeamLines = Record<TeamId, Record<string, TapeLine>>;
/** Two tapes' lines by team, added up. */
function mergeTeams(a: TeamLines = {}, b: TeamLines = {}): TeamLines {
  const out: TeamLines = { ...a };
  for (const [t, lines] of Object.entries(b)) {
    const into = { ...(out[t] ?? {}) };
    for (const [key, l] of Object.entries(lines)) addTapeLine(into, key, l);
    out[t] = into;
  }
  return out;
}

export function mergeTape(a: Tape, b: Tape): Tape {
  const out: Tape = { ...emptyTape(), plays: { ...a.plays }, defense: { ...a.defense }, carriers: { ...a.carriers }, teams: { ...a.teams }, matchups: { ...a.matchups }, sits: { ...a.sits }, defSits: { ...a.defSits }, ep: { ...a.ep } };
  for (const k of TAPE_LINES) for (const [key, l] of Object.entries(b[k] ?? {})) addTapeLine(out[k], key, l);
  for (const [key, v] of Object.entries(b.ep ?? {})) { const o = out.ep[key] ?? [0, 0]; out.ep[key] = [o[0] + v[0], o[1] + v[1]]; }
  if (a.epBy || b.epBy) {
    const by: Record<string, EpModel> = {};
    for (const t of [a, b]) for (const [rk, m] of Object.entries(t.epBy ?? {})) { const to = (by[rk] ??= {}); for (const [key, v] of Object.entries(m)) { const o = to[key] ?? [0, 0]; to[key] = [o[0] + v[0], o[1] + v[1]]; } }
    out.epBy = by;
  }
  if (a.decisions || b.decisions) {
    const d: Record<string, TapeLine> = { ...(a.decisions ?? {}) };
    for (const [key, l] of Object.entries(b.decisions ?? {})) addTapeLine(d, key, l);
    out.decisions = d;
  }
  if (a.moves || b.moves) {
    const m: Record<string, MoveLine> = { ...(a.moves ?? {}) };
    for (const [key, v] of Object.entries(b.moves ?? {})) { const o = m[key] ?? [0, 0]; m[key] = [o[0] + v[0], o[1] + v[1]]; }
    out.moves = m;
  }
  if (a.wp || b.wp) out.wp = mergeWpSamples(a.wp, b.wp);
  if (a.skies || b.skies) {
    const sk: Record<string, TapeLine> = { ...(a.skies ?? {}) };
    for (const [key, l] of Object.entries(b.skies ?? {})) addTapeLine(sk, key, l);
    out.skies = sk;
  }
  if (a.sides || b.sides) out.sides = mergeTeams(a.sides, b.sides);
  if (a.defDesigns || b.defDesigns) out.defDesigns = mergeTeams(a.defDesigns, b.defDesigns);
  if (a.landings || b.landings) out.landings = mergeTeams(a.landings, b.landings);
  if (a.faced || b.faced) out.faced = mergeTeams(a.faced, b.faced);
  if (a.live || b.live) {
    const live: NonNullable<Tape['live']> = {};
    for (const t of [a, b]) for (const [off, by] of Object.entries(t.live ?? {})) for (const [def, plays] of Object.entries(by)) {
      const to = ((live[off] ??= {})[def] ??= {});
      for (const [pid, n] of Object.entries(plays)) to[pid] = (to[pid] ?? 0) + n;
    }
    out.live = live;
  }
  if (a.own || b.own) out.own = mergeOwn(a.own, b.own);
  const u = mergeUsage(a.usage, b.usage);
  if (u) out.usage = u;
  for (const [t, lines] of Object.entries(b.teams ?? {})) {
    const into = { ...(out.teams[t] ?? {}) };
    for (const [key, l] of Object.entries(lines)) addTapeLine(into, key, l);
    out.teams[t] = into;
  }
  return out;
}

/** A successful snap: enough of the distance for its down (the share in `success`), or a score. */
export function succeeded(down: number, distance: number, yards: number, outcome: string, success: readonly number[]): boolean {
  if (outcome === 'touchdown' || outcome === 'firstDown') return true;
  return yards >= distance * (success[Math.min(down, success.length) - 1] ?? 1);
}

/** A per-snap seed from the game's: the n-th snap of the same game is always the same draw. */
const snapSeed = (seed: number, n: number): number => (Math.imul(seed ^ 0x9e3779b9, 7919) + Math.imul(n, 2654435761)) >>> 0;

/** A unit draw from a seed and labels. */
const unit = (seed: number, ...labels: (string | number)[]): number => deriveSeed(seed, ...labels) / 4294967296;

/**
 * Run one snap headless and collect every step's events for the box score, and its contacts (injury.ts). `inputs`: a
 * live snap's, in full; absent, the sim's (its call at tick 0, the snap at tick 1).
 */
function snap(config: ResolvedConfig, setup: PlaySetup, playId: string, tracker?: Tracker, inputs?: readonly TimedInput[] | null, carrierId?: string, motions?: Motions, work?: WorkTally | null): { state: PlayState; events: SimEvent[]; contacts: Contact[] } {
  const events: SimEvent[] = [], contacts: Contact[] = [];
  let prev: PlayState | null = null;
  // `work`: each man's work this snap (stamina, src/game/next/wx_stamina.ts), measured tick by tick as the game screen measures it.
  const look = (s: PlayState): void => { if (prev && s.events.length) contacts.push(...contactsOf(prev, s.events)); if (work && prev) addWork(work, prev, s, config); prev = s; tracker?.see(s); };
  const r = runPlay({ config, setup, inputs: inputs ? [...inputs] : simInputs(playId, carrierId, motions), inputsAt: (s) => { events.push(...s.events); look(s); return []; }, log: false });
  look(r.state);
  return { state: r.state, events: [...events, ...r.state.events], contacts };
}

/**
 * Rotation for one snap: each rotating slot's starter sits with chance `1 − share`, for a backup of the slot's
 * position who starts nowhere else and isn't already coming in for someone (from the slot's list, else the
 * roster). Starter id → his sub. Seeded by the snap and the player, so a snap always rotates the same way.
 */
export function restingOf(l: TeamLineup, rotation: RotationConfig, seed: number): Map<PlayerId, LineupPlayer> {
  // Every slot's first man (the same for a lineup all game: worked out once per lineup), and the subs taken this snap.
  const starting = startersOf(l), subbed = new Set<PlayerId>();
  const used = (id: PlayerId): boolean => starting.has(id) || subbed.has(id);
  const out = new Map<PlayerId, LineupPlayer>();
  for (const [slot, share] of Object.entries(rotation) as [ChartSlot, number][]) {
    const list = l.slots[slot] ?? [], first = list[0], pos = CHART_SLOTS[slot].position;
    if (!first || out.has(first.id) || unit(seed, 'rest', first.id) < share) continue;
    const ok = (p: LineupPlayer): boolean => p.position === pos && !used(p.id);
    const sub = list.slice(1).find(ok) ?? l.pool.find(ok);
    if (sub) { out.set(first.id, sub); subbed.add(sub.id); }
  }
  return out;
}

/** The ids at the head of a lineup's slots (lineups are never changed: a new one comes in when someone is hurt). */
const starterSets = new WeakMap<TeamLineup, ReadonlySet<PlayerId>>();
function startersOf(l: TeamLineup): ReadonlySet<PlayerId> {
  let s = starterSets.get(l);
  if (!s) {
    const ids = new Set<PlayerId>();
    for (const list of Object.values(l.slots)) if (list[0]) ids.add(list[0].id);
    starterSets.set(l, (s = ids));
  }
  return s;
}

export interface PlayGameOptions {
  /** Extra engine overrides on top of the league's (a playoff game's overtime, a commissioner's rules). */
  engine?: DeepPartial<GameConfig>;
  config?: GameSimConfig;
  /** Lineups to use instead of the franchise's (tests; a rules lab). */
  lineups?: readonly [TeamLineup, TeamLineup];
  /**
   * The two staffs (home, away) of an adaptive league: each calls from its own book and counters the other's mix.
   * Without them the engine's own callers call every snap (the standard league).
   */
  staffs?: readonly [GameStaff, GameStaff];
  /** The league's expected-points model (last season's film), what each snap's EPA is measured with. */
  ep?: EpModel;
  /**
   * The league's win-probability model (./adapt/wp.ts, refit each offseason): once ready, staffs value fourth down by
   * ΔWP and its film records the ΔWP that came of each call. Absent or not ready: EPA, as before.
   */
  wp?: WpModel;
  /**
   * A person is playing it (the game screen's run): on the snaps he plays, a defense knows a play better each time this
   * game shows it (`WatchedConfig.faced`), at the rate defenses learn. Absent: a simmed game, as ever.
   */
  live?: boolean;
  /** How film familiarity speeds a defense's reads (adaptive leagues). */
  familiarity?: FamiliarityConfig;
  /** Keep a play log of the game (`GameResult.log`); season and week label its game row. Off: the result is as before. */
  log?: boolean | { season?: number; week?: number };
  /**
   * Each player's own record of his AI decisions (engine `Tendencies`, by player id): it goes onto his snaps' setup
   * (`PlaySetup.tendencies`), so what has worked for him leans what he picks. Absent: the engine's model alone.
   */
  tendencies?: Readonly<Record<PlayerId, Tendencies>>;
  /** Film who played where (`Tape.usage`): an adaptive league's staffs learn usage from it. Off: the result is as before. */
  usage?: boolean;
  /** Each team's rotation shares (home, away), learned by its staff (src/league/usage); absent: `config.rotation`. */
  rotation?: readonly [RotationConfig, RotationConfig];
}

/** A staff as a game needs it: who it is, and the mix of plays it has seen the other team call. */
export interface GameStaff {
  staff: TeamStaff; opponentMix: Readonly<Record<string, number>>;
  /** How fast each side of the league learns (./adapt/speed.ts): what it makes of this game while it is played. Absent: as ever. */
  rates?: AdaptRates;
  /** The opponent's side record this season (`Tape.sides`): the defense leans on it (./adapt/flip.ts `sideLeanLayer`). */
  opponentSides?: Readonly<SideFilm>;
  /**
   * The defense design this team plays on defense (./adapt/defense_design.ts), when it has one: its spots and jobs go on
   * every snap it defends as a logged layer, after the call's own layers. None (the default): no layer, nothing changes.
   * A design the league's rules make illegal is not used (as a staff never calls an illegal play).
   */
  defenseDesign?: DefenseDesign;
}

/** One input of a live snap, at its engine tick (`runPlay`'s inputs; the play log's `fact_input` rows). */
export interface TimedInput { tick: number; input: PlayerInput }

/**
 * One team's own calls for the next step (`GameRun.step`/`live`), in place of its staff's (or the engine's caller):
 * how the game screen puts the player's own choices into the one game loop. Only what is given changes; everything
 * else about the snap (seeds, salts, familiarity, laterals, rotation, injuries, kicks, the film) is what the sim does,
 * and the AI's own calls are still worked out first (pure: they change nothing), so the seed counter never moves.
 */
export interface SnapOverride {
  /** The team (0 home, 1 away) whose calls these are. Offense fields apply when it has the ball, defense ones when it doesn't. */
  team: Team;
  /** On offense: the play. A standard league: an engine play id; an adaptive league: a program id from the staff's book. */
  play?: string;
  /** On defense: the call. Played as called: no design of its staff's goes on it, only `design`. */
  defense?: DefenseCall;
  /** On defense, with `defense`: the design you picked to go on it (./adapt/defense_book.ts). One the league's rules don't allow is left off. */
  design?: Pick<DefenseBookEntry, 'design' | 'turns'>;
  /**
   * On offense: the call the other team makes against you, in place of its staff's (the game screen's Next gameplay
   * defense, which has read your calls this game: src/game/next/ad_plan.ts). It is the snap's call like any other: run,
   * logged and filmed as the one played.
   */
  against?: DefenseCall;
  /**
   * On defense: the other team's play, picked by a smarter caller than its staff's (next gameplay's Smarter offense,
   * src/game/next/ao_calls.ts), named as `play` is from that team's book. The rest of its call (how well it runs it, the
   * side) stays its staff's. Only the game screen sets it; absent: its own caller, as in every sim.
   */
  theirPlay?: string;
  /**
   * On defense: the other team kicks a field goal now (`true`), on any down, the half running out, where its own call is a
   * snap. Set by the game screen as `theirPlay` is. Not its staff's decision, so none of its fourth-down film.
   */
  theirKick?: true;
  /** On offense: this snap is a kneel or a spike (docs/decisions/kneel_and_spike.md), on any down, in place of a play or a kick. */
  clockPlay?: ClockPlayKind;
  /** On offense, on the last down: go, punt or kick. Ignored on any other down. */
  fourth?: FourthDownCall;
  /** After its touchdown: `kick` or `two`; with XFL tries (`specialTeams.tries.mode`) the option's index in `tryOptions`. */
  try?: 'kick' | 'two' | number;
  /** The try snap's play (scoring team) and call (the other team), as `play` and `defense`. */
  tryPlay?: string;
  tryDefense?: DefenseCall;
  /**
   * The scrimmage snap's inputs by tick, in full (a simmed snap's are its call at tick 0 and the snap at tick 1;
   * `PreparedSnap.inputs`). Logged as `fact_input` rows, so the row replays with them (`replayPlay`). Absent, empty or
   * just the sim's own: the snap is simmed (and logged as one).
   */
  inputs?: readonly TimedInput[];
  /** The try snap's inputs, as `inputs`. */
  tryInputs?: readonly TimedInput[];
  /**
   * Extra engine layers on this step's scrimmage snap, after the sim's own (a live snap's: the player as the passer and
   * carrier, his difficulty): the snap runs, is previewed (`GameRun.peek`) and is logged with them (`dim_layer`, after
   * the lateral layer), so its row replays. Not on the try's snap.
   */
  layers?: readonly DeepPartial<LayeredConfig>[];
  /**
   * On offense: what its kick in this step (on fourth down, or the extra point after its touchdown) is kicked under on
   * top of the game's rules (your press on the game screen, `next.ki`). Logged on the kick's row, so `recomputeKick` gives
   * it back. Ignored when the step has no such kick.
   */
  kick?: readonly DeepPartial<LayeredConfig>[];
  /**
   * Before this snap: call one of its timeouts (`true`: if it has one left), or not (`false`), in place of the clock rule.
   * Reported applied only when it decides something (a timeout called, or one the rule would call kept).
   */
  timeout?: boolean;
  /** On its ball, before this snap: the hurry-up (`hurrySnapSeconds`) in place of the tempo rule. `false` (the rule) and the defense's are ignored. */
  hurry?: boolean;
  /** On its ball, before this snap: the slow snap (`slowSnapSeconds`), as after a person's kneel. A `hurry` wins over it. */
  slow?: true;
  /**
   * The team's staff runs this step, not a person (a drive watched or simmed from its seat on the game screen): its
   * offense gets what every AI offense gets (the end of a half, ./adapt/late.ts, and the check at the line,
   * ./adapt/line.ts). Whatever else is given still wins (a timeout or hurry-up the person pressed). With nothing else
   * given the step is the sim's own, bit for bit. Absent: a team an override speaks for decides for itself.
   */
  staff?: true;
  /**
   * A person plays this step's snap: his inputs come at the end, so a peek before them is told here, and lines up the
   * very snap the step runs (what this game taught the defense, no audible, no check at the line). Not reported in
   * `StepResult.override`; a step given only this and its team is a person's snap with the sim's calls.
   */
  person?: true;
}

/** The slow snap's play clock: the AI tempo's slow end (`clock.ai.milkSeconds`), never more than is on the play clock. */
export const slowSnapSeconds = (clock: GameClock, cfg: ResolvedConfig): number => Math.max(0, Math.min(cfg.clock.ai.milkSeconds, clock.playClock - 1));

/** The hurry-up's play clock: the AI tempo's fast end (`clock.ai.hurrySeconds`), never more than is on the play clock. */
export const hurrySnapSeconds = (clock: GameClock, cfg: ResolvedConfig): number => Math.max(0, Math.min(cfg.clock.ai.hurrySeconds, clock.playClock - 1));

/**
 * The next step as it would go (`GameRun.peek`), the run unchanged: the gap before it (the timeouts called, in order,
 * and the series and clock after the runoff), then its scrimmage snap as `live` would yield it, a fourth-down kick, or
 * the end of the game.
 */
export type PeekedStep = { n: number; series: Readonly<SeriesState>; clock: Readonly<GameClock>; timeouts: readonly Team[] } & (
  | { kind: 'snap'; snap: PreparedSnap }
  | { kind: 'kick'; team: Team; call: 'punt' | 'fieldGoal' }
  | { kind: 'over' }
);

/** Fourth down as a staff sees it (`GameRun.fourthDown`). */
export interface FourthAdvice {
  /** The step it is about (`GameView.n` plus one). */
  n: number;
  /** The team with the ball. */
  team: Team;
  /** What its staff would call with the ball and clock as they stand after the gap, the end of a half included: what it does when you watch. */
  call: FourthDownCall;
  /** It would go by taking a knee (`LateConfig.clockPlays`): the game or the half is over with it. */
  kneel?: true;
  /** The calls on the staff's menu: a punt needs room, a field goal a chance. */
  allowed: readonly FourthDownCall[];
  /** The field goal: how far, and its chance with this kicker under this sky. */
  kick: { yards: number; chance: number };
  /**
   * The league's own win odds after each call (0–1), and whether the best two are a toss-up. Null before the league has
   * enough film to know (`wpReady`), without staffs, and in overtime, whose ending the odds know nothing of.
   */
  odds: { wp: Readonly<Record<FourthDownCall, number>>; tossUp: boolean } | null;
}

/** True when two JSON-like values are the same all the way down (keys, numbers by `Object.is`). */
function sameJson(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return Object.is(a, b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** A deep copy, frozen all the way down. */
function frozenCopy<T>(v: T): T {
  const freeze = (x: unknown): void => { if (x && typeof x === 'object') { Object.freeze(x); for (const k of Object.keys(x)) freeze((x as Record<string, unknown>)[k]); } };
  const c = structuredClone(v);
  freeze(c);
  return c;
}

/** A snap about to run (`GameRun.live` yields it): what the engine takes, before it runs. Read only. */
export interface PreparedSnap {
  kind: 'scrimmage' | 'twoPoint';
  /** The step (the seed counter's n). */
  n: number;
  offense: Team;
  config: ResolvedConfig;
  setup: PlaySetup;
  playId: string;
  defense: DefenseCall;
  /** Engine slot → the man in it, rotation and injuries applied. */
  onField: Readonly<Record<string, LineupPlayer>>;
  /** The inputs the sim would run it with (its call at tick 0, the snap at tick 1). */
  inputs: readonly TimedInput[];
}

/** What one step did. */
export interface StepResult {
  /** The game is over: `finish` gives the result. */
  done: boolean;
  /** The step's n (the seed counter): 0 when the game was already over. */
  n: number;
  /** The play log rows this step wrote (indexes into `GameView.log.plays`), in order; none without `PlayGameOptions.log`. */
  rows: readonly number[];
  /**
   * With an override: the fields it gave that this step used, and those it ignored (a play on a kick, a try with no
   * touchdown, a defense call while the team had the ball…). `refused` (present only when something was): the line
   * changes in the snap's (or the try's) inputs the league's rules or the engine forbade (`lineChangeViolations`): a
   * setRoute, setMotion or carrier, each with the reason in plain words. They were dropped before the engine and the
   * log, so the row holds, and replays, the rest. Also present, with empty `applied`/`ignored`, when the step had no override.
   */
  override?: { applied: OverrideField[]; ignored: OverrideField[]; refused?: RefusedChange[] };
}

/**
 * A game between steps, for a screen to draw: a frozen snapshot of the step's state (series, clock, box and the
 * lineups are the game's own objects, never changed in place by later steps, only replaced). `log` is the live play
 * log: later steps append to it. Read only: never change anything it hands out.
 */
export interface GameView {
  home: TeamId;
  away: TeamId;
  /** Steps taken (the seed counter's n of the last one). */
  n: number;
  done: boolean;
  /** The series before the next snap (score, possession, down, distance, spot) and the clock. */
  series: Readonly<SeriesState>;
  clock: Readonly<GameClock>;
  score: readonly [number, number];
  /** Scrimmage snaps played so far, and the box so far. */
  plays: number;
  box: Readonly<GameBox>;
  injuries: readonly GameInjury[];
  /** Each team's lineup now (the hurt taken out). */
  lineups: readonly [TeamLineup, TeamLineup];
  /** The last snap's rotation (home, away): starter id → who came in for him. */
  resting: readonly [ReadonlyMap<PlayerId, LineupPlayer>, ReadonlyMap<PlayerId, LineupPlayer>];
  /** The play log so far (`PlayGameOptions.log`), or null. */
  log: Readonly<Warehouse> | null;
  /** The game's engine config (base and resolved) and the staffs (adaptive leagues). */
  base: GameConfig;
  config: ResolvedConfig;
  staffs: readonly [GameStaff, GameStaff] | null;
  /**
   * What reading the game did so far (./adapt/ingame.ts), by team (home, away): calls made with film of this game to
   * read, and those the read changed. Null when nothing reads: the league's switch off, both sides' off, or no staffs.
   */
  reads: readonly [ReadCounts, ReadCounts] | null;
  /** The game's own film so far, by the team with the ball (./adapt/ingame.ts): a frozen copy, as of this view. */
  film: Readonly<InGameFilm>;
  /**
   * The game's sky when the run itself plays the conditions (`GameSimConfig.conditions`: the weather's layer and the tired
   * men are on every snap already, so a screen must not add its own). Wind is in the home team's frame. Null: the run adds none.
   */
  sky: Readonly<GameSky> | null;
  /** With the run's own stamina: each man's energy as of the last whistle (1 fresh; a man not here is fresh). Null: no stamina kept. */
  energy: ReadonlyMap<string, number> | null;
  /**
   * The checks at the line so far (./adapt/line.ts), by team (home, away): its snaps on which its staff read the look
   * the defense showed, and those it checked out of its call on. Null with the league's switch off, or no staffs.
   */
  checks: readonly [LineCounts, LineCounts] | null;
  /** Snaps whose play the clock forced (a last play, a lead's clock-burning run; not a drill's) (./adapt/late.ts), by team (home, away): they are not on the play film. Null with the end of a half off. */
  clockPicks: readonly [number, number] | null;
  /** The last scrimmage snap played (null before the first): what was called and what came of it. Read only; the game never reads it. */
  snap: Readonly<SnapNote> | null;
}

/** A scrimmage snap as a screen or a tryout counts it (`GameView.snap`): the calls, its worth, and any house rule's ruling. */
export interface SnapNote {
  /** The step it was played on. */
  n: number;
  offense: Team;
  playId: string;
  /** The staff's program (an adaptive league), or null: the engine's own play `playId`. */
  program: PlayProgram | null;
  coverage: string;
  blitzers: number;
  outcome: string;
  yards: number;
  /** Expected points added, house-rule points included (as the tape has it, unrounded). */
  epa: number;
  /** A kneel or a spike: nobody's play, so on no staff's film. Absent on every other snap. */
  clockPlay?: ClockPlayKind;
  /** The house rule that ruled on it (its index in `customRules.list`), or -1. */
  houseRule: number;
  /** What the house rules put on the scoreboard for it (`rulePoints`; 0 where the game doesn't count them). */
  rulePoints: number;
}

/** A team's looks at the line in a game: `[snaps its staff read the look on, snaps it checked on]`. */
export type LineCounts = [looked: number, checked: number];

/**
 * A league game in progress, one step at a time: `playGame` is `startGame`, `step` until done, `finish`. A step is the
 * seed counter's one turn: a scrimmage snap with its try and kickoff, or a fourth-down kick (and the kickoff after a
 * field goal), as the loop always took them.
 */
export interface GameRun {
  view(): GameView;
  /** Play the next step; `override` replaces one team's calls (and inputs) for it. */
  step(override?: SnapOverride): StepResult;
  /**
   * The next step, pausing before each engine snap (`PreparedSnap`): resume it with that snap's inputs (`next(inputs)`;
   * undefined or empty: the override's `inputs`/`tryInputs`, else the sim's). For a screen that plays the snap live,
   * then hands back what was pressed. One step at a time: while it is open, `step` and `live` throw. Left open (never
   * resumed to the end, or ended with `return`), the run is broken: start the game again.
   */
  live(override?: SnapOverride): Generator<PreparedSnap, StepResult, readonly TimedInput[] | undefined>;
  /**
   * The next step with `override` as it would go, without taking it: the same gap, calls, personnel and rotation the
   * step will have (they are pure), so a screen can line a snap up, change its mind (another play, a timeout) and only
   * then take the step. Checks the override as `step` does. Null once the game is over.
   */
  peek(override?: SnapOverride): PeekedStep | null;
  /**
   * Fourth down as the staff of the team with the ball sees it, before the next step taken with `override` (its gap, so a
   * timeout pressed counts): the call it would make and what it weighed. For a screen that asks a person (his answer is
   * `SnapOverride.fourth`); no step reads it. Null on any other down, once the game is over or when it ends in the gap.
   */
  fourthDown(override?: SnapOverride): FourthAdvice | null;
  /** The result, once `done` (the same object on every call). */
  finish(): GameResult;
  /** How well the defense facing `offense` knows a program (0 to 1, `familiarity`): what its reactions on a snap of it are scaled by. Null where nothing scales them. */
  knows(offense: Team, programId: string): number | null;
  /**
   * From the next step on, `team` lines up with `lineup` in place of the game's own (a depth chart changed for this
   * game only, J 2026-12-12): the men hurt in the game stay out, and kicks keep the game's opening kicker and punter.
   * Taken at a step boundary only (throws while a live step is open), so every row before it stays as it was and every
   * row after it logs the men who played (`dim_unit`): each replays bit for bit. Peeks after it see the new lineup.
   */
  relineup(team: Team, lineup: TeamLineup): void;
}

/** Play `home` against `away` (home is the engine's team 0). */
export function playGame(state: FranchiseState, home: TeamId, away: TeamId, seed: number, o: PlayGameOptions = {}): GameResult {
  const run = startGame(state, home, away, seed, o);
  while (!run.step().done);
  return run.finish();
}

/** Play the next step of `run` (see `GameRun.step`). */
export const stepSnap = (run: GameRun, override?: SnapOverride): StepResult => run.step(override);
/** The finished game's result (see `GameRun.finish`). */
export const finishGame = (run: GameRun): GameResult => run.finish();

/** A standard league's engine play as a program (the base book's), for reading its formation; none for an id the book lacks. */
const baseMemo = new Map<string, PlayProgram | undefined>();
export function baseProgram(playId: string): PlayProgram | undefined {
  if (!baseMemo.size) for (const p of baseBook()) baseMemo.set(p.id.replace(/^base\./, ''), p);
  return baseMemo.get(playId);
}

/** The sim's own inputs for a snap: the call at tick 0, the snap at tick 1. */
const simInputs = (playId: string, carrierId?: string, motions?: Motions): TimedInput[] => callInputs(playId, carrierId, motions);
/** The sim's inputs with a staff's audibles: the extras go in before the snap (the carrier is already on the call). */
const audibledInputs = (sim: readonly TimedInput[], a: Audible): TimedInput[] => {
  const at = sim.findIndex((x) => x.input.type === 'snap');
  return [...sim.slice(0, at), ...a.inputs.map((input) => ({ tick: 0, input })), ...sim.slice(at)];
};
/** A live driver's inputs (or none) with the staff's audibles in: none given, the sim's own with them; else added after the call, unless the same change is already there. */
function withAudible(given: readonly TimedInput[] | undefined, sim: readonly TimedInput[], a: Audible): readonly TimedInput[] {
  if (!given?.length) return sim;
  const has = (i: PlayerInput): boolean => given.some((x) => x.input.type === i.type && 'diskId' in x.input && 'diskId' in i && x.input.diskId === i.diskId);
  const extras = a.inputs.filter((i) => !has(i)).map((input) => ({ tick: 0, input }));
  const named = a.carrierId === undefined ? given : given.map((x) => (x.input.type === 'callPlay' && x.input.carrierId === undefined ? { ...x, input: { ...x.input, carrierId: a.carrierId! } } : x));
  let at = named.findIndex((x) => x.input.type === 'snap' || x.tick > 0);
  if (at < 0) at = named.length;
  return [...named.slice(0, at), ...extras, ...named.slice(at)];
}
/** A design's pre-snap motions as `setMotion` inputs (`motionsOf`). */
type Motions = ReturnType<typeof motionsOf>;

/** A live snap's inputs, or null when there are none or they are just the sim's own (the snap is then logged as simmed). */
function liveInputs(given: readonly TimedInput[] | undefined, playId: string, carrierId?: string, lineCheck?: (g: readonly TimedInput[]) => readonly TimedInput[], motions: Motions = []): readonly TimedInput[] | null {
  if (!given || !given.length) return null;
  checkInputs(given, playId, 'inputs');
  // An illegal setRoute/setMotion/carrier is dropped here, before the engine and the log (`refuseLineChanges`).
  const named = withCarrier(lineCheck ? lineCheck(given) : given, carrierId);
  return isSimInputs(named, playId, carrierId, motions) ? null : named;
}

/** Exactly the sim's own inputs: the call at tick 0, the snap at tick 1, nothing else. */
function isSimInputs(all: readonly TimedInput[], playId: string, carrierId?: string, motions: Motions = []): boolean {
  // The design's own motions (setMotion at tick 0, as `callInputs` puts them) are the sim's too; any other setMotion makes it a live snap.
  const mine = new Set(motions.map((m) => `${m.diskId}|${m.motionId}`));
  const g = all.filter((x) => !(x.tick === 0 && x.input.type === 'setMotion' && mine.delete(`${x.input.diskId}|${x.input.motionId}`)));
  if (mine.size) return false;
  const [a, b] = g;
  return g.length === 2 && !!a && !!b && a.tick === 0 && a.input.type === 'callPlay' && a.input.playId === playId && a.input.carrierId === carrierId && Object.keys(a.input).length === (carrierId === undefined ? 2 : 3)
    && b.tick === 1 && b.input.type === 'snap' && Object.keys(b.input).length === 1;
}

/** A live snap's inputs must call the play at tick 0 (only that play, if it is known) and snap the ball. Empty: none given. */
function checkInputs(g: readonly TimedInput[] | undefined, playId: string | undefined, what: string): void {
  if (!g || !g.length) return;
  if (g.some((x) => !Number.isInteger(x.tick) || x.tick < 0)) throw new Error(`${what}: a tick that is not a whole number from 0`);
  if (!g.some((x) => x.tick === 0 && x.input.type === 'callPlay')) throw new Error(`${what}: no call at tick 0`);
  if (!g.some((x) => x.input.type === 'snap')) throw new Error(`${what}: no snap`);
  if (playId !== undefined) for (const x of g) if (x.input.type === 'callPlay' && x.input.playId !== playId) throw new Error(`${what}: calls ${x.input.playId}, the snap's play is ${playId}`);
}

/** Does a person play this snap (his call, his inputs or the screen's layers on it), or is it the sim's own? */
const personOn = (ov: SnapOverride | undefined): boolean => !!ov && (ov.person === true || ov.play !== undefined || ov.theirPlay !== undefined || ov.defense !== undefined || ov.against !== undefined || !!ov.inputs?.length || !!ov.layers?.length);

/** The fields of an override besides its team, whose step it is and that a person plays it (`StepResult.override`). */
export type OverrideField = Exclude<keyof SnapOverride, 'team' | 'staff' | 'person'>;

/** A staff's book entry by program id, called as `callProgram` would have called it with this seed. */
function programCall(staff: TeamStaff, id: string, seed: number): { entry: BookEntry; layer: DeepPartial<LayeredConfig> } {
  const entry = staff.book.find((e) => e.program.id === id);
  if (!entry) throw new Error(`no play ${id} in the book`);
  return { entry, layer: compileProgram(entry.program, entry.mastery, (seed ^ 0x2545f491) >>> 0, DEFAULT_CALLER_CONFIG.mastery) };
}

/** Start a game (see `GameRun`): nothing is played until the first step. */
export function startGame(state: FranchiseState, home: TeamId, away: TeamId, seed: number, o: PlayGameOptions = {}): GameRun {
  const cfgSim = o.config ?? DEFAULT_LEAGUE_SIM_CONFIG.game;
  const ruled = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, cfgSim.engine), o.engine ?? {});
  // One expected-points source (./adapt/ep_table.ts, on by default): the league's fitted model, read under this game's
  // rules, is the engine's table for every snap of the game (one more engine override, logged with the others so a row
  // replays from the log alone) and what every league-side reader below reads (`ecfg`). Off: `base` is `ruled` itself.
  const one = cfgSim.oneEp ?? DEFAULT_ONE_EP, oneEp = one.enabled, ruledCfg = oneEp ? resolveConfig(ruled) : null;
  const table = ruledCfg ? epTable(o.ep ?? {}, ruledCfg, leagueEpaConfig(ruledCfg), one) : null;
  const ecfg = ruledCfg && table ? tableReader(leagueEpaConfig(ruledCfg), table) : DEFAULT_EPA_CONFIG;
  // The passer's cut-offs go with the table (they are points on the engine table's scale): same layer, same log entry.
  // No film under standard scoring: the table is the engine's own, so there is nothing to hand over or log.
  const epLayer: DeepPartial<GameConfig> | null = table && ruledCfg ? tableLayer(table, ruledCfg, one) : null;
  const base = epLayer ? deepMerge(ruled, epLayer) : ruled;
  // The game's own config, laid once; every snap adds its layers to it (`resolver`: the same as `resolveConfig(base, ...layers)`).
  const resolved = resolver(base), cfg = resolved();
  const given = o.lineups ?? matchLineups(state, home, away);
  if (!given) throw new Error(`no rosters for ${home} or ${away}`);
  const full: [TeamLineup, TeamLineup] = o.tendencies ? [withTendencies(given[0], o.tendencies), withTendencies(given[1], o.tendencies)] : [given[0], given[1]];
  // What each player's decisions earned this game (scrimmage snaps' EPA, hundredths).
  let learned: Record<PlayerId, Tendencies> | null = null;
  // Hurt in this game: out of the lineup for every later snap.
  const hurt = [new Set<PlayerId>(), new Set<PlayerId>()] as const;
  const lineups: [TeamLineup, TeamLineup] = [full[0], full[1]];
  const injuries: GameInjury[] = [], snaps: Record<PlayerId, number> = {}, I = cfgSim.injury;
  const teamIds = [home, away] as const;
  // Game plans (the gauntlet's season stages): a team's run chance shifted, its go chart scaled; none: the base.
  const plans = [cfgSim.plans?.[home], cfgSim.plans?.[away]] as const;
  const callBase = plans.map((pl) => (pl && pl.runShift ? { ...base, offenseCaller: { ...base.offenseCaller, runChance: Object.fromEntries(Object.entries(base.offenseCaller.runChance).map(([k, v]) => [k, Math.min(0.95, Math.max(0.05, v + pl.runShift))])) as typeof base.offenseCaller.runChance } } : base));
  /** Roll every contact of a snap; the hurt leave the game. */
  const contactRolls = (contacts: readonly Contact[], onField: Record<string, LineupPlayer>, offense: Team, n: number, sub: string): void => {
    contacts.forEach((c, i) => {
      const me = onField[c.self];
      if (!me) return;
      const team: Team = c.self.startsWith('o') ? offense : offense === 0 ? 1 : 0;
      if (hurt[team].has(me.id)) return;
      const p = state.players[me.id], opp = c.opp ? onField[c.opp] : undefined;
      const body = { weightLb: me.body?.weightLb ?? p?.weightLb ?? 0, age: p ? ageOf(p, state.clock.year) : 0, traits: p?.traits ?? [] };
      if (!body.weightLb) return;
      if (unit(seed, 'injury', n, sub, i, me.id) >= injuryChance(I, c, body, opp?.body?.weightLb ?? null)) return;
      const sev = injurySeverity(I, [unit(seed, 'injury-tier', n, me.id), unit(seed, 'injury-kind', n, me.id), unit(seed, 'injury-weeks', n, me.id)]);
      hurt[team].add(me.id);
      lineups[team] = withoutPlayers(full[team], hurt[team]);
      if (me.id === kickMen[team]!.kicker?.id || me.id === kickMen[team]!.punter?.id) kickersAgain(team);
      injuries.push({ id: me.id, team: teamIds[team], vs: teamIds[team === 0 ? 1 : 0], ...sev, play: n });
    });
  };
  const countSnaps = (onField: Record<string, LineupPlayer>): void => { for (const p of Object.values(onField)) snaps[p.id] = (snaps[p.id] ?? 0) + 1; };
  const kick: [ReturnType<typeof kickersOf>, ReturnType<typeof kickersOf>] = [kickersOf(lineups[0]), kickersOf(lineups[1])];
  // Who those kickers are (the log's kicker column): the same K and P slots `kickersOf` read.
  const kickMen = lineups.map((l) => ({ kicker: l.slots.K[0], punter: l.slots.P[0] ?? l.slots.K[0] }));
  /** The kicker or punter was hurt (covering a kick): the one still standing does both. */
  const kickersAgain = (team: Team): void => {
    const { K, P } = lineups[team].slots, kicker = K[0] ?? P[0], punter = P[0] ?? K[0];
    kickMen[team] = { kicker, punter } as (typeof kickMen)[number];
    kick[team] = { kicker: kicker ? { ratings: kicker.ratings } : {}, punter: punter ? { ratings: punter.ratings } : {} };
  };
  const calls: GameResult['calls'] = [{ run: 0, pass: 0 }, { run: 0, pass: 0 }];
  // With one source on, every reader below reads the game's table (`ecfg`), so the model they are handed is empty.
  const tape = emptyTape(), ep: EpModel = oneEp ? {} : o.ep ?? {}, teams = state.league.teams.length, fam = o.familiarity ?? DEFAULT_FAMILIARITY;
  // Each team's own film (./learning/film.ts), in a league on the new system: every line below goes on it as well, by who had the ball.
  const camera = o.staffs?.some((x) => ownFilmOn(x.staff)) ? ownCamera(home, away, cfgSim.engine) : null;
  if (camera) tape.own = camera.tape;
  const filmed = (ball: Team, kind: OwnKind, key: string, line: TapeLine): TapeLine => { camera?.snap(ball === 0 ? home : away, kind, key, line); return line; };
  // Every caller picks the side of its call (./adapt/flip.ts): a staff from its film, the engine's caller by the prior.
  const flipCfg = DEFAULT_FLIP_CONFIG, sideCfg = DEFAULT_SIDE_CONFIG;
  // Each defensive staff's film and its opponent's mix, worked out once for the game (they don't change in it).
  const counters = [counterMemo(), counterMemo()] as const;
  // Reading the game in front of you (./adapt/ingame.ts, docs/decisions/in_game_reads.md): each offense's snaps so far in
  // this game (the play it ran, the call it met), counted into each staff's estimate of what the other will do now; the
  // staff's own film says what beats it. The league's own switch (`InGameConfig.enabled`), then one a side (`next.ad`:
  // the defense reads; `next.ao`: the offense reads). It is a staff's film that values a read, so a league with no
  // staffs reads nothing. Off: never written, never read.
  const IG = cfgSim.ingame ?? DEFAULT_INGAME_CONFIG;
  // Where throws come down goes on film (./adapt/landing.ts); it changes no snap.
  const DI = cfgSim.defenseIdeas ?? DEFAULT_DEFENSE_IDEAS, land = cfgSim.landing ?? DEFAULT_LANDING_CONFIG, evoSets = [0, 1].map((k) => evoIn(cfgSim, o.staffs?.[k as Team].staff.learning)), evoBy = evoSets.map((e) => e.enabled && !!o.staffs), EVO = { ...(evoBy[1] && !evoBy[0] ? evoSets[1]! : evoSets[0]!), enabled: evoBy[0]! || evoBy[1]! }, LAND = { ...land, enabled: land.enabled || DI.enabled || EVO.enabled };
  // Where defenses don't adapt (./adapt/speed.ts), a staff that never had such a book isn't given one: it calls as it did.
  const evos = [home, away].map((t, k) => evoMemo(!evoBy[k] ? undefined : o.staffs?.[k as Team].rates?.defense === 0 ? [] : startingShare(state.seed, t, base, 0, EVO)));
  // How fast each side of the league learns (./adapt/speed.ts): a side that doesn't reads nothing of the game either, a
  // slower one needs more snaps of it to be moved as far, a faster one fewer.
  const RT = o.staffs?.[0].rates ?? NORMAL_RATES;
  const adOn = IG.enabled && !!o.staffs && cfg.next.ad.enabled && RT.defense > 0, aoOn = IG.enabled && !!o.staffs && cfg.next.ao.enabled && RT.offense > 0;
  const readAt = (rate: number): InGameConfig => (rate === 1 || rate <= 0 ? IG : { ...IG, seasonSnaps: IG.seasonSnaps / rate, sitSnaps: IG.sitSnaps / rate });
  const IGO = readAt(RT.offense), IGD = readAt(RT.defense);
  const film = emptyFilm(), reads = adOn || aoOn ? emptyReads() : null;
  // The last scrimmage snap, for `GameView.snap` (written, never read here).
  let snapNote: SnapNote | null = null;
  // What each staff's own film says, in the form the read uses (it does not change during a game): worked out when first read.
  const filmMemos: [FilmMemo | null, FilmMemo | null] = [null, null];
  const filmOf = (team: Team): FilmMemo => (filmMemos[team] ??= filmMemo(o.staffs![team].staff));
  // The same for its offense: its own copy of that film, when the league's two sides learn at different speeds.
  const offViews = o.staffs?.map((x) => offenseView(x.staff)), offMemos: [FilmMemo | null, FilmMemo | null] = [null, null];
  const offFilm = (team: Team): FilmMemo => (offViews![team] === o.staffs![team].staff ? filmOf(team) : (offMemos[team] ??= filmMemo(offViews![team]!)));
  // Conditions (`next.wx`, docs/decisions/next_gameplay.md): with the league's switch on the run itself plays them, in
  // every game: one sky from the game's seed (the one the game screen draws for this game) as a layer on every snap, and
  // each man's energy kept from whistle to whistle, his tiredness a layer on the next snap he is in. Off: none of it.
  const wxOn = (cfgSim.conditions ?? DEFAULT_CONDITIONS_CONFIG).enabled && cfg.next.wx.enabled;
  const sky: GameSky | null = wxOn ? skyFor(true, seed, base) : null;
  const staminaOn = wxOn && cfg.next.wx.stamina.on;
  const pool = staminaPool();
  // Whistles so far (the pool's own count of snaps) and drives begun, by team (a drive's first snap has `drive.plays` 0).
  let whistles = 0, driveCount: [number, number] = [0, 0];
  // The team whose drive a kick run back has begun already: its first snap does not begin it (and rest everyone) again.
  let begunBy: Team | null = null;
  const staminaGame = (ck: GameClock, drives: [number, number], hurried: boolean): StaminaGame => ({ seed, series: { plays: whistles }, drives, clock: ck, hurried, anyHurry: true });
  const skyOn = (offense: Team): DeepPartial<LayeredConfig>[] => (sky ? skyLayers(sky, offense, base) : []);
  // The game as a kick sees it with each team kicking: under the sky (`qb.wind`, `qb.flight`: the engine's kicks and its
  // kick-or-go chart read them), so a coach knows the wind in his face. No sky, or a clear one: the game itself.
  const kickCfg: readonly [ResolvedConfig, ResolvedConfig] = sky && sky.sky !== 'clear' ? [resolved(...skyOn(0)), resolved(...skyOn(1))] : [cfg, cfg];
  // Returns and the onside kick (`next.ki`): the league's switch over the feature's.
  const kiOn = (cfgSim.kicking ?? DEFAULT_KICKING_CONFIG).enabled && cfg.next.ki.enabled;
  const kicking: [KickingLine, KickingLine] | null = kiOn ? [{ kickoff: [0, 0, 0, 0], punt: [0, 0, 0, 0], onside: [0, 0] }, { kickoff: [0, 0, 0, 0], punt: [0, 0, 0, 0], onside: [0, 0] }] : null;
  // The check at the line (./adapt/line.ts) and the end of a half (./adapt/late.ts), docs/decisions/league_checks.md:
  // each the league's own switch (on as shipped since 2026-12-27), then the engine's (`next.ao.enabled`: Smarter offense, as the in-game
  // read's offense side). A check is valued by a staff's film, so a league with no staffs has none; the clock is the
  // engine's own rules (`next.ao`), so every league plays it. Both read the game's film or clock
  // and write nothing a peek could not: a peek, a live step and a straight step agree.
  const LC = cfgSim.lineCheck ?? DEFAULT_LINE_CHECK_CONFIG, LATE = cfgSim.late ?? DEFAULT_LATE_CONFIG;
  const AO = cfg.next.ao, checksOn = LC.enabled && !!o.staffs && AO.enabled && RT.offense > 0, lateOn = LATE.enabled && AO.enabled;
  const lineCounts: [LineCounts, LineCounts] | null = checksOn ? [[0, 0], [0, 0]] : null;
  // Snaps whose play the clock picked (the end of a half), by team: kept off the play film (below).
  const clockPicks: [number, number] | null = lateOn ? [0, 0] : null;
  const inSecondHalf = (c: GameClock): boolean => c.quarter > Math.ceil(cfg.clock.quarters / 2);
  // An honest alignment: how a call lines up when it is what it shows (the staff's knowledge of each call's look).
  const HONEST: DeepPartial<LayeredConfig> = { defense: { disguise: { rate: 0 } } };
  // The play log: written only when asked (it adds nothing to the game itself).
  const logW = o.log ? new LogWriter() : null;
  const tag = typeof o.log === 'object' ? o.log : {};
  if (logW) logW.game({ seed, home, away, ...(tag.season !== undefined ? { season: tag.season } : {}), ...(tag.week !== undefined ? { week: tag.week } : {}), engine: [cfgSim.engine, o.engine ?? {}, ...(epLayer ? [epLayer] : [])], ...(o.staffs ? { familiarity: fam } : {}), ...(adOn || aoOn ? { ingame: { ...IG } } : {}), ...(sky ? { sky } : {}), ...(checksOn ? { lineCheck: { ...LC, from: [...LC.from], to: [...LC.to] } } : {}), ...(lateOn ? { late: { ...LATE, playFirst: { ...LATE.playFirst } } } : {}), schema: PLAY_LOG.schema, engineVersion: PLAY_LOG.engineVersion });
  /** One row of the log: the snap's inputs as built here (live ones as input rows), and what came of it. */
  const logRow = (r: { n: number; kind: number; offense: Team; raw: PlaySetup; layerSeed: number; playId: string; entry: BookEntry | null; dcall: DefenseCall; famV: number; extra?: string | null; onField: Record<string, LineupPlayer>; outcome: number; yards: number; epa: number; play: PlayState; events: readonly SimEvent[]; counted?: readonly SimEvent[]; tracker?: Tracker; inputs?: readonly TimedInput[] | null }): void => {
    if (!logW) return;
    const prog = r.entry ? logW.program({ kind: 'program', program: r.entry.program, inventor: inventorOf(r.entry.program) }) : logW.program({ kind: 'engine', id: r.playId });
    const key = (slot: string): number => { const p = r.onField[slot]; return p ? logW.player({ id: p.id, ratings: p.ratings, ...(p.body ? { body: p.body } : {}), ...(p.tendencies ? { tendencies: p.tendencies } : {}) }, p) : -1; };
    const first = (r.counted ?? r.events).find((e) => e.type === 'handoff' || e.type === 'directSnap' || e.type === 'scramble' || e.type === 'catch');
    const spot = !first ? null : first.type === 'scramble' ? first.qbId : first.type === 'catch' ? first.receiverId : first.toId;
    const thrown = r.events.find((e) => e.type === 'throw');
    const row = {
      game: 0, n: r.n, kind: r.kind, quarter: clock.quarter, clock: Math.round(clock.secondsLeft * 10), offense: r.offense,
      scoreOff: series.score[r.offense], scoreDef: series.score[r.offense === 0 ? 1 : 0],
      down: r.raw.down, distance: r.raw.distance, yardsToGoal: r.raw.yardsToGoal, spotX: r.raw.spotX ?? -1, seed: r.raw.seed, layerSeed: r.layerSeed,
      program: prog, origin: PROGRAM_ORIGINS.indexOf(r.entry ? r.entry.origin : 'engine'), family: logW.family(r.entry ? familyOf(r.entry.program) : `engine:${r.playId}`),
      ctx: logW.context([r.entry ? r.entry.mastery : -1, r.famV]), call: logW.call(callKeyOf(r.dcall)), layer: r.extra ? logW.layer(r.extra) : -1,
      unitO: logW.unit(SLOTS.slice(0, 11).map(key)), unitD: logW.unit(SLOTS.slice(11).map(key)),
      outcome: r.outcome, yards: Math.round(r.yards * 100), epa: r.epa, carrier: spot ? SLOTS.indexOf(spot as (typeof SLOTS)[number]) : -1, ticks: r.play.tick, inputs: r.inputs ? r.inputs.length : 0, check: stateCheck(r.play),
      target: thrown?.type === 'throw' ? SLOTS.indexOf(thrown.receiverId as (typeof SLOTS)[number]) : -1,
      ...trackCols(r.tracker ? r.tracker.row(endOf(r.events)) : NO_TRACK),
    } as Record<PlayColumn, number>;
    const at = logW.play(row);
    if (r.inputs) for (const x of r.inputs) logW.input(at, x.tick, x.input);
    logW.carrierMoves(at, r.counted ?? r.events, (id) => SLOTS.indexOf(id as (typeof SLOTS)[number]), r.tracker?.moveAfter());
  };
  /** A kick's row: the series as the kick found it, its seed and kicker, and what it did (./replay.ts `recomputeKick`). */
  const logKick = (n: number, kind: PlayKind, before: SeriesState, kickSeed: number, who: LineupPlayer | undefined, k: { series: SeriesState; kick: KickResult }, layers: readonly DeepPartial<LayeredConfig>[] = []): void => {
    if (!logW) return;
    const d = before.drive, off = d.offense;
    logW.play({
      game: 0, n, kind: PLAY_KINDS.indexOf(kind), quarter: clock.quarter, clock: Math.round(clock.secondsLeft * 10), offense: off,
      scoreOff: before.score[off], scoreDef: before.score[off === 0 ? 1 : 0], down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal, spotX: d.spotX, seed: kickSeed,
      program: -1, family: -1, ctx: -1, call: -1, layer: layers.length ? logW.layer(JSON.stringify(layers)) : -1, unitO: -1, unitD: -1, outcome: kickFlags(k.kick), carrier: -1, check: kickCheck(k.kick, k.series),
      kicker: who && kind !== 'kickoff' ? logW.player({ id: who.id, ratings: who.ratings, ...(who.body ? { body: who.body } : {}) }, who) : -1,
      kickYds: Math.round(k.kick.distanceYds * 100), returnYds: Math.round(k.kick.returnYds * 100),
    });
  };
  /** The defense's familiarity as the log stores it: -1 no layer, -2 an empty one, else the 0–1 value. */
  const famOf = (def: TeamStaff | undefined, pid: string, more = 0): number => (!def ? -1 : fam.enabled ? familiarity(def, pid, teams, fam, more) : -2);
  /** What this game itself has taught the defense facing `offense` about a play, on a snap a person plays (`PlayGameOptions.live`). */
  const shownNow: [Record<string, number>, Record<string, number>] = [{}, {}];
  const taught = (offense: Team, pid: string, person: boolean): number => (o.live && person ? (shownNow[offense][pid] ?? 0) * DEFAULT_WATCHED.faced * RT.defense : 0);
  // Snaps waiting for the next score (their EP samples): situation key and the offense.
  let pending: [string, Team][] = [], half = 1;
  // With one source on, an adaptive league's samples are also kept under the key of the game they are about (the league's
  // engine overrides): its offseason reads them by key. A game with no staffs has no offseason that would.
  const epTo: EpModel[] = oneEp && o.staffs ? [tape.ep, (tape.epBy = { [epRulesKey(cfgSim.engine)]: {} })[epRulesKey(cfgSim.engine)]!] : [tape.ep];
  const settle = (scorer: Team | null, pts: number): void => {
    for (const [k, off] of pending) for (const to of epTo) { const v = to[k] ?? [0, 0]; to[k] = [v[0] + 1, v[1] + (scorer === null ? 0 : off === scorer ? pts : -pts)]; }
    pending = [];
  };
  // Points since the last look (a touchdown and its try count together): the next score for every snap waiting on one.
  let seen: [number, number] = [0, 0];
  const scored = (): void => {
    const got = [series.score[0] - seen[0], series.score[1] - seen[1]] as const;
    if (got[0] > 0 || got[1] > 0) settle(got[0] >= got[1] ? 0 : 1, Math.max(got[0], got[1]));
    seen = [series.score[0], series.score[1]];
  };
  let series: SeriesState = startSeries(cfg);
  let clock: GameClock = startClock(series, cfg);
  let box = emptyBox(), plays = 0;
  /** A kick goes on its kicker's line (`GameSimConfig.kickStats`). */
  const kickStats = (cfgSim.kickStats ?? DEFAULT_KICK_STATS).enabled;
  const boxKick = (who: LineupPlayer | undefined, k: KickResult): void => { if (kickStats) box = tallyKick(box, who?.id, k); };
  const over = (): boolean => clock.phase === 'final';
  // Win probability (staffs only): each scrimmage snap's sample waits for the result; fourth-down calls are filmed in ΔWP.
  const gameSeconds = cfg.clock.quarters * cfg.clock.quarterSeconds;
  const wpSpot = (): { team: Team; spot: WpSpot } => {
    const d = series.drive, b = d.offense, ob: Team = b === 0 ? 1 : 0;
    return { team: b, spot: { margin: series.score[b] - series.score[ob], leftShare: secondsLeftInGame(clock, cfg) / gameSeconds, ep: epAt(ep, d, ecfg), timeouts: [clock.timeouts[b], clock.timeouts[ob]] } };
  };
  const wpPending: [string, Team][] = [];
  /** `team`'s win probability as the game stands (final: won 1, tied 0.5, lost 0). */
  const wpFor = (model: WpModel, team: Team): number => {
    const ot: Team = team === 0 ? 1 : 0;
    if (over()) return series.score[team] > series.score[ot] ? 1 : series.score[team] === series.score[ot] ? 0.5 : 0;
    const w = wpSpot(), p = wpOf(model, w.spot);
    return w.team === team ? p : 1 - p;
  };
  /** A fourth-down call's ΔWP film line, once what came of it has played out. */
  let wpFourth: { key: string; team: Team; before: number; model: WpModel } | null = null;
  const filmWp = (): void => {
    if (!wpFourth) return;
    const dwp = wpFor(wpFourth.model, wpFourth.team) - wpFourth.before;
    addTapeLine((tape.decisions ??= {}), wpFourth.key, filmed(wpFourth.team, 'decisions', wpFourth.key, [1, 0, dwp > 0 ? 1 : 0, 0, 0, tapeEpa(dwp * DEFAULT_DECISIONS_CONFIG.wp.pointsPerWp)]));
    wpFourth = null;
  };
  const step = (after: SeriesState, ev: ReturnType<typeof clockEventOfKick>): void => { clock = afterPlay(series, after, clock, ev, cfg); series = after; };
  // Who played where (adaptive leagues): the snap's two sides as the rotation left them.
  const uses: SideUse[] = [];
  if (o.usage) tape.usage = emptyUsage();
  // The last snap's rotation per team (the view's `resting`).
  const resting: [ReadonlyMap<PlayerId, LineupPlayer>, ReadonlyMap<PlayerId, LineupPlayer>] = [new Map(), new Map()];
  /** Who is on the field for a snap (rotation and injuries applied): pure, so a peek works it out as the step will. */
  const personnelOf = (pc: ResolvedConfig, setup: PlaySetup, offense: Team, s: number) => {
    const pkg = pc.formation.defensePackageId, defense: Team = offense === 0 ? 1 : 0;
    const rest: [ReadonlyMap<PlayerId, LineupPlayer>, ReadonlyMap<PlayerId, LineupPlayer>] = [resting[0], resting[1]];
    const used: SideUse[] = [];
    const side = (t: Team, as: 'offense' | 'defense'): TeamLineup => {
      const rotation = o.rotation?.[t] ?? cfgSim.rotation;
      const kick = kickUnitsOn(pc), pre = kick ? lineups[t] : lineupFor(lineups[t], as, setup, pkg);
      // A kick unit is second-string men already: nobody is rested from it.
      const subs = restingOf(pre, kick ? {} : rotation, deriveSeed(s, t));
      rest[t] = subs;
      const l = subs.size ? withSubstitutes(pre, subs) : pre;
      if (o.usage) used.push({ team: teamIds[t], side: as, pre, lineup: l, subs, rotation });
      return l;
    };
    return { ...withPersonnel(pc, setup, side(offense, 'offense'), side(defense, 'defense')), rest, used };
  };
  /** The snap's personnel, kept: the view's rotation and the usage film read it. */
  const personnel = (pc: ResolvedConfig, setup: PlaySetup, offense: Team, s: number) => keep(personnelOf(pc, setup, offense, s));
  const keep = (p: ReturnType<typeof personnelOf>) => {
    resting[0] = p.rest[0];
    resting[1] = p.rest[1];
    uses.length = 0;
    uses.push(...p.used);
    return p;
  };
  /**
   * An override, checked whole before the step changes anything: the team, plays the game can run (an engine play;
   * with staffs, the team's book), calls the engine knows, a fourth-down choice, a try legal under the league's try
   * rules, and inputs with a call at tick 0 and a snap. Only whether the inputs' call names the snap's play (when the
   * override doesn't name it) waits for the snap.
   */
  const checkOverride = (ov: SnapOverride | undefined): void => {
    if (!ov) return;
    if (ov.team !== 0 && ov.team !== 1) throw new Error(`override team ${String(ov.team)}`);
    const play = (id: string | undefined, what: string, team: Team = ov.team): void => {
      if (id === undefined) return;
      const ok = o.staffs ? o.staffs[team].staff.book.some((e) => e.program.id === id) : base.plays.entries.some((p) => p.id === id);
      if (!ok) throw new Error(`${what}: no play ${id} ${o.staffs ? "in the team's book" : 'in the engine'}`);
    };
    play(ov.play, 'play');
    play(ov.tryPlay, 'tryPlay');
    play(ov.theirPlay, 'theirPlay', ov.team === 0 ? 1 : 0);
    const call = (d: DefenseCall | undefined, what: string): void => {
      if (d === undefined) return;
      if (!base.formation.defensePackages.some((p) => p.id === d.packageId)) throw new Error(`${what}: no defense package ${d.packageId}`);
      if (!(COVERAGE_TYPES as readonly string[]).includes(d.coverage)) throw new Error(`${what}: no coverage ${d.coverage}`);
      if (!Number.isInteger(d.blitzers) || d.blitzers < 0 || d.blitzers > 11) throw new Error(`${what}: ${d.blitzers} blitzers`);
    };
    call(ov.defense, 'defense');
    call(ov.against, 'against');
    call(ov.tryDefense, 'tryDefense');
    if (ov.fourth !== undefined && !['go', 'punt', 'fieldGoal'].includes(ov.fourth)) throw new Error(`fourth: ${String(ov.fourth)}`);
    if (ov.clockPlay !== undefined && !(CLOCK_PLAYS as readonly string[]).includes(ov.clockPlay)) throw new Error(`clockPlay: ${String(ov.clockPlay)}`);
    if (ov.try !== undefined) {
      const xfl = cfg.specialTeams.tries.mode === 'xfl';
      const ok = xfl ? typeof ov.try === 'number' && Number.isInteger(ov.try) && ov.try >= 0 && ov.try < tryOptions(cfg).length : ov.try === 'kick' || ov.try === 'two';
      if (!ok) throw new Error(`try ${String(ov.try)} under ${xfl ? 'XFL' : 'kick'} tries`);
    }
    if (ov.layers !== undefined && (!Array.isArray(ov.layers) || ov.layers.some((l) => !l || typeof l !== 'object' || Array.isArray(l)))) throw new Error('layers: not a list of engine layers');
    if (ov.kick !== undefined && (!Array.isArray(ov.kick) || ov.kick.some((l) => !l || typeof l !== 'object' || Array.isArray(l) || !sameJson(l, JSON.parse(JSON.stringify(l)) as unknown)))) throw new Error('kick: not a list of plain engine layers');
    // The row stores layers as JSON: a layer JSON can't carry exactly (NaN, Infinity, undefined, functions) would not replay.
    if (ov.layers?.some((l) => !sameJson(l, JSON.parse(JSON.stringify(l)) as unknown))) throw new Error('layers: not plain JSON (a value the play log could not replay)');
    if (ov.timeout !== undefined && typeof ov.timeout !== 'boolean') throw new Error(`timeout: ${String(ov.timeout)}`);
    if (ov.hurry !== undefined && typeof ov.hurry !== 'boolean') throw new Error(`hurry: ${String(ov.hurry)}`);
    if (ov.slow !== undefined && ov.slow !== true) throw new Error(`slow: ${String(ov.slow)}`);
    if (ov.staff !== undefined && ov.staff !== true) throw new Error(`staff: ${String(ov.staff)}`);
    checkInputs(ov.inputs, ov.play, 'inputs');
    checkInputs(ov.tryInputs, ov.tryPlay, 'tryInputs');
  };
  // The seed counter (the loop's n) and whether the game is over; a live step open, and why the run broke (if it did).
  let n = 0, done = false, open = false, broken: Error | null = null;
  const stepped = (rows0: number): StepResult => ({ done, n, rows: logW ? Array.from({ length: logW.wh.plays.length - rows0 }, (_, i) => rows0 + i) : [] });

  /**
   * One step, guarded: a bad override throws before anything changes (the run goes on); an error once the step has
   * begun, or a step left open (`live` abandoned, or ended with `return`/`throw` before it finished) breaks the run:
   * every later call throws, and the game is started again with `startGame`. (Rolling a half-played step back would
   * mean copying the whole game state each step; the sim never needs it.)
   */
  // The illegal line changes dropped from this step's inputs (`StepResult.override.refused`).
  let refusedNow: RefusedChange[] = [];
  /** The check a snap's inputs go through: the league's rules on the offense's formation, and the engine's limits. */
  const lineCheck = (prog: PlayProgram | undefined, playId: string, pc: ResolvedConfig, setup: PlaySetup, carrierId: string | undefined) => (g: readonly TimedInput[]): readonly TimedInput[] => {
    const p = prog ?? baseProgram(playId);
    const r = refuseLineChanges(g, p ? viewOfProgram(p, base) : null, base.formationRules, carrierId, () => presnapView(pc, createPlay(pc, setup), g));
    refusedNow.push(...r.refused);
    return r.kept;
  };
  function* live(ov?: SnapOverride): Generator<PreparedSnap, StepResult, readonly TimedInput[] | undefined> {
    if (broken) throw new Error(`this game run is broken (${broken.message}): start it again with startGame`);
    if (open) throw new Error('a live step is still open: finish it, or start the game again with startGame');
    checkOverride(ov);
    open = true;
    const used = new Set<OverrideField>();
    let finished = false;
    try {
      refusedNow = [];
      const r = yield* body(ov, used);
      finished = true;
      const refused = refusedNow.length ? { refused: refusedNow } : {};
      if (!ov) return refusedNow.length ? { ...r, override: { applied: [], ignored: [], ...refused } } : r;
      const given = (Object.keys(ov) as (keyof SnapOverride)[]).filter((k): k is OverrideField => k !== 'team' && k !== 'staff' && k !== 'person' && ov[k] !== undefined);
      return { ...r, override: { applied: given.filter((k) => used.has(k)), ignored: given.filter((k) => !used.has(k)), ...refused } };
    } catch (e) {
      broken ??= e instanceof Error ? e : new Error(String(e));
      throw e;
    } finally {
      open = false;
      if (!finished) broken ??= new Error('a live step was left before it finished');
    }
  }

  /**
   * The next step up to its engine snap, worked out without changing anything (all of it is pure): the gap before it
   * (each team's timeout, defense first, then the offense's play clock and `beforeSnap`), then a fourth-down kick, or
   * the scrimmage snap's calls and personnel. The step commits it; a peek only reads it, so they always agree.
   */
  // A defense design is checked against the league's rules once per run (only teams that have one pay for it).
  const designChecked = new WeakMap<DefenseDesign, boolean>();
  const designAllowed = (d: DefenseDesign): boolean => { let ok = designChecked.get(d); if (ok === undefined) designChecked.set(d, ok = isDefenseLegal(d, base)); return ok; };
  /** A design the staff drew up, turned to the side this offense is strong on as it lines up. */
  const turnedLayer = (d: DefenseDesign, call: DefenseCall, callL: DeepPartial<LayeredConfig>, playL: DeepPartial<LayeredConfig>, flipL: DeepPartial<LayeredConfig> | null, at: PlaySetup): DeepPartial<LayeredConfig> | null =>
    placedLayer(d, packageSeats(base, call.packageId), createPlay(resolved(playL, callL, ...(flipL ? [flipL] : [])), at)) as DeepPartial<LayeredConfig> | null;
  /** The team's own fourth-down call as the game stands (its staff's chooser, else the engine's chart): pure. */
  const ownFourth = (sr: SeriesState, ck: GameClock, offense: Team, s: number): { call: FourthDownCall; staff: ReturnType<typeof callFourth> | null } => {
    const ctx = callContext(ck, cfg);
    // Under the sky (`kickCfg`): the field goal's chance is the one the kick itself will have.
    if (!o.staffs) return { call: fourthDownCall(sr, kickCfg[offense], ctx, {}, plans[offense]?.risk ?? 1), staff: null };
    const t = ck.timeouts, wctx = o.wp ? { model: o.wp, ep, timeouts: [t[offense], t[offense === 0 ? 1 : 0]] as const } : undefined;
    const f = callFourth(o.staffs[offense].staff, sr, kickCfg[offense], ctx, s, DEFAULT_CALLER_CONFIG, DEFAULT_DECISIONS_CONFIG, wctx, oneEp ? { ep, ecfg } : undefined);
    return { call: f.call, staff: f };
  };
  /**
   * Whether a kneel or a spike here only uses a down, under the league's house rules (a rule may pay for a run, or turn a
   * ball on the ground over): the snap played on the engine and ruled on, for a kneel on each down it will take (`times`),
   * since a rule can name the down. With no house rules it always does.
   */
  const clockPlaySafe = (kind: ClockPlayKind, sr: SeriesState, s: number, times = 1): boolean => {
    if (!cfg.customRules.list.length) return true;
    const kc = resolved(clockPlaySnap(kind, cfg).layer), back = cfg.clockPlays.depthYds, d = sr.drive;
    for (let i = 0; i < times; i++) {
      const at: SeriesState = { ...sr, drive: { ...d, down: d.down + i, distance: d.distance + i * back, yardsToGoal: d.yardsToGoal + i * back } };
      const t = snap(kc, playSetupOf(at, s), kind);
      if (applyPlay(at, t.state, kc, t.events).last?.houseRule !== undefined) return false;
    }
    return true;
  };
  const plan = (ov: SnapOverride | undefined) => {
    const used: OverrideField[] = [];
    const n1 = n + 1, s = snapSeed(seed, n1);
    let c = clock;
    const timeouts: Team[] = [];
    const off0 = series.drive.offense;
    // A person speaks for the override's team (`staff`: its staff runs this step, so it is an AI team like any other).
    const person = ov && !ov.staff ? ov.team : null;
    // The end of a half (./adapt/late.ts): an AI offense's clock mode before the gap (a team a person speaks for
    // keeps its own clock: the override's timeout and hurry, else the clock rule).
    const lateGap = lateOn && person !== off0;
    // On its last down, about to punt (its own call as the game stands, unless the clock forbids the punt): it is not
    // driving, so no drill's hurry-up or timeouts for it; only the clock rule's (behind, or level).
    const punting = lateGap && series.drive.down >= cfg.sport.series.downsPerSeries && ownFourth(series, c, off0, s).call === 'punt' && !lateNoPunt(lateView(series, c, cfg), AO);
    const mode0: LateMode | null = lateGap && !punting ? lateMode(lateView(series, c, cfg), AO) : null;
    for (const team of [off0 === 0 ? 1 : 0, off0] as Team[]) {
      const own = ov && ov.team === team && ov.timeout !== undefined;
      // In a drill the offense stops a running clock while it has a timeout, ahead or not (the clock rule: only behind, or level).
      // Before halftime and not in one (backed up), it lets the clock go: it is not hurrying either (`lateSnapSeconds`).
      const drill = team === off0 && lateHurries(mode0) && c.phase !== 'final' && c.running && c.timeouts[team] > 0;
      const rule = team === off0 && lateGap && !punting && !inSecondHalf(c) ? drill : aiWantsTimeout(series, c, team, cfg) || drill;
      // Applied when it decides something: a timeout called (one was left), or one the clock rule would have called kept.
      if (own && (ov.timeout! ? c.timeouts[team] > 0 : rule)) used.push('timeout');
      if (own ? ov.timeout! && c.timeouts[team] > 0 : rule) {
        c = callTimeout(c, team, cfg);
        timeouts.push(team);
      }
    }
    // The hurry-up is the offense's, and only `true` changes anything (`false` is the tempo rule).
    const hurry = !!ov && ov.team === off0 && ov.hurry === true;
    if (hurry) used.push('hurry');
    const slow = !!ov && ov.team === off0 && ov.slow === true && !hurry;
    if (slow) used.push('slow');
    const gap = beforeSnap(series, c, hurry ? hurrySnapSeconds(c, cfg) : slow ? slowSnapSeconds(c, cfg) : lateGap && !punting ? lateSnapSeconds(series, c, mode0, inSecondHalf(c), cfg) : aiSnapSeconds(series, c, cfg), cfg);
    const head = { n: n1, s, gap, timeouts, used };
    if (gap.clock.phase === 'final') return { ...head, kind: 'over' as const };
    const sr = gap.series, ck = gap.clock;
    const offense = sr.drive.offense, ctx = callContext(ck, cfg);
    // The override's side of this snap: its offense calls when it has the ball, its defense calls when it doesn't.
    const mine = ov && ov.team === offense ? ov : null, theirs = ov && ov.team !== offense ? ov : null;
    // An adaptive staff's go, punt or field goal goes through its chooser (the engine's chart is the prior); its film
    // line waits for what came of it.
    let fourthKey: string | null = null, wpf: typeof wpFourth = null, call: FourthDownCall = 'go';
    if (sr.drive.down >= cfg.sport.series.downsPerSeries) {
      const f = ownFourth(sr, ck, offense, s);
      call = mine?.fourth ?? f.call;
      if (f.staff) {
        fourthKey = decisionKey(FOURTH_DECISION, f.staff.sit, call);
        if (f.staff.view && o.wp) wpf = { key: decisionKey(FOURTH_WP_DECISION, f.staff.sit, call), team: offense, before: f.staff.view.before, model: o.wp };
      }
      if (mine?.fourth !== undefined) used.push('fourth');
    }
    if (theirs?.theirKick && call === 'go') { call = 'fieldGoal'; fourthKey = null; wpf = null; used.push('theirKick'); }
    // The end of a half, for an AI offense (a team a person speaks for decides for itself): the field goal with
    // seconds left, on any down, and no punt when behind with the game about to end. The clock's rule, not its staff's
    // decision, so none of its fourth-down film.
    const lateO = lateOn && person !== offense;
    const lv = lateO ? lateView(sr, ck, cfg) : null;
    let mode: LateMode | null = lv ? lateMode(lv, AO) : null;
    // With a timeout and the seconds for one more play and then the kick (`LateConfig.playFirst`), it plays first: the
    // drill's timeout stops the clock after it, and the kick comes then. The engine's rule alone kicks at once.
    const playFirst = !!lv && latePlaysFirst(lv, sr.drive.down >= cfg.sport.series.downsPerSeries, LATE, AO);
    if (lv && call === 'go' && lateKick(lv, kickCfg[offense], kick[offense].kicker, AO)) {
      if (!playFirst) { call = 'fieldGoal'; fourthKey = null; wpf = null; }
      // A play to get closer, not the half's last: the drill's play, not the last play's deep shot.
      else if (mode === 'lastPlay') mode = 'twoMinute';
    }
    else if (lv && call === 'punt' && lateNoPunt(lv, AO)) { call = 'go'; fourthKey = null; wpf = null; }
    // The kneel and the spike: a person's own, or an AI offense's by the clock (`LateConfig.clockPlays`). Neither is its staff's
    // decision, so none of its fourth-down film.
    let clockPlay: ClockPlayKind | null = null;
    if (mine?.clockPlay !== undefined) { clockPlay = mine.clockPlay; used.push('clockPlay'); }
    else if (lv && LATE.clockPlays?.enabled) {
      if (lateKneel(sr, ck, lv, mode, LATE, cfg) && clockPlaySafe('kneel', sr, s, kneelsToEnd(sr, ck, cfg) ?? 1)) clockPlay = 'kneel';
      else {
        const points = lateSetUpKick(lv, ck, sr.drive.down >= cfg.sport.series.downsPerSeries, LATE, kickCfg[offense], kick[offense].kicker);
        // A rule that would fire on the spike: the kick at once.
        if (points === 'spike' && clockPlaySafe('spike', sr, s)) clockPlay = 'spike';
        else if (points && call !== 'fieldGoal') { call = 'fieldGoal'; fourthKey = null; wpf = null; }
      }
    }
    if (clockPlay) { call = 'go'; fourthKey = null; wpf = null; }
    const fourth = { fourthKey, wpf };
    if (call !== 'go') return { ...head, kind: 'kick' as const, offense, call, fourth };
    const raw = playSetupOf(sr, s), sit = sr.drive;
    let dcall: DefenseCall, pc: ResolvedConfig, playId: string, entry: BookEntry | null = null;
    // The staff's play as it lines up (what a look is read against).
    let playLayer: DeepPartial<LayeredConfig> = {};
    const pkgNote: { packageSituation?: string; packageMen?: string; own?: Pick<DefenseCall, 'coverage' | 'blitzers'>; values?: Map<string, number> } = {};
    let latKey: string | null = null, latLayer: DeepPartial<LayeredConfig> | null = null;
    let flipK: string | null = null, flipLayer: DeepPartial<LayeredConfig> | null = null;
    // The side the call ran to, for the offense's side record (staffs only), and the defense's lean on it.
    let side: { sit: string } | null = null, leanLayer: DeepPartial<LayeredConfig> | null = null;
    // The defense's own design (spots and jobs), when its team has one and the league's rules allow it.
    let designLayer: DeepPartial<LayeredConfig> | null = null, designId: string | null = null, designO: string | null = null, evoFilm: { sit: string; packageId: string; option: string } | null = null;
    // The override's own layers (a live snap's), after everything the sim puts on it.
    const own = ov?.layers?.length ? ov.layers : [];
    if (own.length) used.push('layers');
    // The sky over this snap (the wind turns round with the ball), after the calls' own layers and before an override.
    const wxL = skyOn(offense);
    let lined: DeepPartial<LayeredConfig>[] = [];
    // Each unit reads what the other has called in this game (./adapt/ingame.ts), unless its call is not its own: an
    // offense whose play a person picked, or the screen picked for it (`theirPlay`: the screen's own Smarter offense),
    // and a defense whose call a person made, or that faces a person's snap (his play, his inputs or layers, or
    // `against`: there the screen's own Smarter defense reads him, src/game/next/ad_plan.ts, and one read is enough).
    const readO = aoOn && mine?.play === undefined && theirs?.theirPlay === undefined;
    const readD = adOn && !theirs?.defense && !(mine && (mine.play !== undefined || mine.against !== undefined || !!mine.inputs?.length || !!mine.layers?.length));
    const defTeam: Team = offense === 0 ? 1 : 0;
    // What the reads did on this snap (the step counts it; a peek only looks). Null: no read (off, or no film yet).
    const read: { play: boolean | null; call: boolean | null } = { play: null, call: null };
    // The look the offense's staff read at the line and what it did about it (null: it read none).
    let line: { look: string; from: string; to: string | null } | null = null;
    let personnelNow: ReturnType<typeof personnelOf> | null = null;
    // The calls an adaptive offense thinks could be behind a look, by how often its film has them (the check at the line and the audibles).
    const behind = (look: string, offenseLayer: DeepPartial<LayeredConfig>, setupNow: PlaySetup): Record<string, number> | null => {
      const memo = offFilm(offense), sk = situationOf(sit, base);
      // How each call on its film lines up against this formation, from here (the engine's own alignment, no disguise;
      // the package is the men on the field, which it can count).
      const against = resolver(base, offenseLayer);
      const lookOf = (key: string): string | null => {
        const plus = key.lastIndexOf('+'), coverage = key.slice(0, plus) as DefenseCall['coverage'], blitzers = Number(key.slice(plus + 1));
        if (plus < 0 || !(COVERAGE_TYPES as readonly string[]).includes(coverage) || !Number.isInteger(blitzers)) return null;
        return shownLook(linedUp(against(defenseLayer({ packageId: dcall.packageId, coverage, blitzers }), ...(flipLayer ? [flipLayer] : []), HONEST), setupNow), AO.check);
      };
      // The calls it expects: its season film, with this game's calls counted in when its offense reads the game (the in-game read's own switch).
      return callsBehind(look, (aoOn ? tendencyNow(memo.calls, film[offense], SEEN_CALL, sk, IGO) : null) ?? memo.calls, lookOf);
    };
    // The clock forced the play (a last play's deep shot, a run to burn the clock): not the caller's own choice. A
    // two-minute drill's play is still its own (the clock leans on the mix; it does not pick the play).
    let clockPicked = false;
    if (o.staffs) {
      const offS = o.staffs[offense], def = o.staffs[offense === 0 ? 1 : 0];
      let pcall = callProgram(offS.staff, sit, base, s * 13);
      // The offense's weights with this game read (worked out once, when it reads).
      let wNow: number[] | null = null;
      if (mine?.play !== undefined) { pcall = programCall(offS.staff, mine.play, s * 13); used.push('play'); }
      else if (theirs?.theirPlay !== undefined) { pcall = programCall(offS.staff, theirs.theirPlay, s * 13); used.push('theirPlay'); }
      else if (readO) {
        // Its chooser's weights with each play valued against the calls this defense is making today (its own film says
        // what each play makes against each call); the draw is the one its own call used.
        const w = wNow = playWeightsNow(offViews![offense]!, sit, situationOf(sit, base), base, film[offense], offFilm(offense), IGO);
        const e = w ? offS.staff.book[pickIndex(w, saltedUnit(s * 13, 2))] : undefined;
        if (e) { read.play = e.program.id !== pcall.entry.program.id; if (read.play) pcall = programCall(offS.staff, e.program.id, s * 13); }
      }
      // The weights its call was drawn from, and the draw, when the clock or the line may yet move it (its own call only).
      const ownCall = mine?.play === undefined && theirs?.theirPlay === undefined;
      const sk = situationOf(sit, base), u13 = saltedUnit(s * 13, 2);
      const factors = ownCall && lv && mode ? lateFactors(offS.staff.book.map((e) => clockShape(e.program)), lv, mode, AO) : null;
      const drawnFrom = (): readonly number[] => wNow ?? playWeights(offS.staff, sit, base, DEFAULT_CALLER_CONFIG, sk);
      let w0: readonly number[] | null = null;
      if (factors) {
        // The end of a half: its own weights × what the clock makes of each play, the same draw.
        w0 = lateWeights(drawnFrom(), factors);
        const e = offS.staff.book[pickIndex(w0, u13)];
        if (e && e.program.id !== pcall.entry.program.id) pcall = programCall(offS.staff, e.program.id, s * 13);
        clockPicked = clockForces(mode);
      }
      playId = pcall.entry.program.id;
      entry = pcall.entry;
      // The side of the call: a play the player picked keeps his side (his Flip is in his layers).
      let strong: 1 | -1;
      if (mine?.play === undefined) {
        const f = callFlip(offS.staff, pcall.entry.program.kind, base, pcall.layer, sr.drive.spotX, sr.drive.yardsToGoal, s, DEFAULT_CALLER_CONFIG, flipCfg);
        flipK = flipKey(f.sit, f.option);
        flipLayer = f.layer;
        side = { sit: f.sit };
        strong = f.strong;
      } else {
        const d = drawnStrength(base, pcall.layer, sr.drive.spotX, sr.drive.yardsToGoal, flipCfg);
        side = { sit: flipSituation(pcall.entry.program.kind, d.side) };
        strong = d.strong;
      }
      // The defense's read: the opponent mix its chooser weighs is the season's blended with what this offense has
      // called today (the same film values it, the same draw picks).
      const mix = readD ? mixNow(def.opponentMix, film[offense], situationOf(sit, base), () => filmOf(defTeam), IGD) : null;
      if (evoBy[defTeam]) pkgNote.values = new Map();
      dcall = callCounter(def.staff, sit, base, pcall.layer, def.opponentMix, s * 7, DEFAULT_CALLER_CONFIG, counters[defTeam], undefined, pkgNote, mix);
      if (mix) read.call = !!pkgNote.own && (pkgNote.own.coverage !== dcall.coverage || pkgNote.own.blitzers !== dcall.blitzers);
      // Its own book of whole defenses (./adapt/defense_evo.ts): one of them in place of the coordinator's call, on the
      // package he sent. Where the user gave the team a design for this package, or set one for this down, that is played as ever and nothing is
      // weighed; a person's own call is his, and what goes on it is worked out below as it always was.
      let evo: DefenseBookEntry | null = null;
      if (evoBy[defTeam] && !(def.defenseDesign && designAllowed(def.defenseDesign)) && !mine?.against && !theirs?.defense && !setDesignFor(def.staff, dcall, sit, s, designAllowed)) {
        const gift = defenseDesignFor({ defenseBook: (def.staff.defenseBook ?? []).filter((e) => e.origin === 'user') }, dcall);
        if (!gift || !designAllowed(gift)) {
          evo = pickDefense(def.staff, dcall, sk, runShareOf(mix ?? def.opponentMix, offS.staff.book), new Map(callOptions(def.staff, sit, base).map((x) => [callKey(x), x.w])), pkgNote.values ?? new Map(), [...(sit.yardsToGoal <= EVO.call.goalLineYds ? ['goalLine'] : []), ...(lv && (mode === 'twoMinute' || mode === 'lastPlay') ? ['twoMinute'] : [])], saltedUnit(s, 11), designAllowed, EVO, DEFAULT_CALLER_CONFIG, evos[defTeam]!).entry;
          evoFilm = { sit: sk, packageId: dcall.packageId, option: evo?.design.id ?? OWN };
          if (evo?.design.call) dcall = callOf(evo.design);
        }
      }
      if (mine?.against) { dcall = mine.against; used.push('against'); }
      if (theirs?.defense) { dcall = theirs.defense; used.push('defense'); }
      // The defense's lean on the side this offense favours (its own call only; a player's call is played as he made it,
      // and `against` brings its own shade).
      else if (!mine?.against && def.opponentSides) {
        const r = resolved(defenseLayer(dcall));
        leanLayer = sideLeanLayer(r, techniquesOf(r, dcall.coverage).runBlitz, def.opponentSides, side.sit, strong, saltedUnit(s, sideCfg.salt), sideCfg);
      }
      // A person's call has the design he picked, or none. Else a design handed to the game wins; else one in the staff's
      // book that is set for this down, distance and package takes its share; else the book's own order (none: no layer).
      // With its own ideas on (./adapt/defense_learn.ts) the chooser weighs what the staff drew up against the call as it is.
      const called = theirs?.defense ? theirs.design ?? null : def.defenseDesign || evoFilm ? null : setDesignFor(def.staff, dcall, sit, s, designAllowed);
      const weighed = DI.enabled && !EVO.enabled && !theirs?.defense && !called && !def.defenseDesign ? pickDesign(def.staff, dcall, mix ?? def.opponentMix, saltedUnit(s, 11), designAllowed) : null;
      const dd = called ? called.design : theirs?.defense ? null : evoFilm ? evo?.design ?? null : def.defenseDesign ?? (weighed ? weighed.design : defenseDesignFor(def.staff, dcall));
      if (dd && designAllowed(dd)) { designLayer = (called ?? weighed?.entry ?? evo)?.turns ? turnedLayer(dd, dcall, defenseLayer(dcall), pcall.layer, flipLayer, raw) : defenseDesignLayer(defenseProgramOf(dd)); if (designLayer || evo) designId = dd.id; }
      if (theirs?.design && designId === theirs.design.design.id) used.push('design');
      // A whole defense (one with its own `call`) is what was played: the film, the log and the notes say so.
      if (designLayer && dd?.call && !evo) { leanLayer = null; dcall = { packageId: dd.packageId ?? dcall.packageId, ...dd.call }; }
      if (weighed?.chose) designO = designId ?? OWN_CALL;
      const famL = familiarityLayer(def.staff, playId, teams, base, fam, taught(offense, playId, personOn(ov)));
      // How often its carriers lateral: the staff's call too (the league's dial the prior), a layer on this snap only.
      const lat = callLateral(offS.staff, sr, cfg, ctx, s);
      if (lat) {
        latKey = decisionKey(LATERAL_DECISION, lat.sit, lat.option);
        if (lat.rate !== cfg.yac.lateral.aiChancePerTick) latLayer = { yac: { lateral: { aiChancePerTick: lat.rate } } };
      }
      // The sky goes on after the calls' own layers (`lined`: all of them but an override's, for the tired men's layer below).
      const layersOf = (call: typeof pcall, fam: DeepPartial<GameConfig>): ResolvedConfig => {
        playLayer = call.layer;
        lined = [call.layer, defenseLayer(dcall), fam, ...(latLayer ? [latLayer] : []), ...(flipLayer ? [flipLayer] : []), ...(leanLayer ? [leanLayer] : []), ...(designLayer ? [designLayer] : []), ...wxL];
        return resolved(...lined, ...own);
      };
      pc = layersOf(pcall, famL);
      // The check at the line (./adapt/line.ts): its own call (no person speaks for it), on a snap nobody plays, with the defense lined up. It
      // reads where the men stand (`shown`), never `dcall`. Not while it runs the clock out (as the engine's check).
      const personSnap = personOn(ov);
      if (checksOn && ownCall && person !== offense && !personSnap && mode !== 'milk' && saltedUnit(s, LC.salt) < LC.chance) {
        const memo = offFilm(offense), K = AO.check, reader = offViews![offense]!;
        personnelNow = personnelOf(pc, raw, offense, s);
        const setupNow = personnelNow.setup, look = shownLook(createPlay(pc, setupNow), K), called = pcall;
        const q = behind(look, called.layer, setupNow);
        if (q) {
          const edges = playEdges(reader, q, memo), book = offS.staff.book, i0 = book.indexOf(called.entry);
          // Film that says nothing of this look (a staff with none): nothing read, the call stands.
          const told = i0 >= 0 && edges.some((x) => x !== 0);
          let to: number | null = null;
          if (told) {
            const first = w0 ?? drawnFrom(), seen = playWeights(offS.staff, sit, base, DEFAULT_CALLER_CONFIG, sk, edges);
            const form = LC.sameFormation ? JSON.stringify(called.entry.program.formation) : null;
            to = checkTo(book, i0, first, factors ? lateWeights(seen, factors) : seen, u13, lookValues(reader, q, memo), (i) => form === null || JSON.stringify(book[i]!.program.formation) === form, LC);
            line = { look, from: called.entry.program.id, to: to === null ? null : book[to]!.program.id };
          }
          if (to !== null) {
            // The new play from where it stands: the side it lined up to stays (no flip decision of its own, so none
            // of that film), the defense's call, lean and design stay as made, and its men read the new play as they know it.
            pcall = programCall(offS.staff, book[to]!.program.id, s * 13);
            playId = pcall.entry.program.id;
            entry = pcall.entry;
            flipK = null;
            side = { sit: flipSituation(pcall.entry.program.kind, drawnStrength(base, pcall.layer, sr.drive.spotX, sr.drive.yardsToGoal, flipCfg).side) };
            pc = layersOf(pcall, familiarityLayer(def.staff, playId, teams, base, fam, taught(offense, playId, personOn(ov))));
            personnelNow = null;
          }
        }
      }
    } else {
      dcall = callDefense(raw, base, s * 7);
      if (mine?.against) { dcall = mine.against; used.push('against'); }
      if (theirs?.defense) { dcall = theirs.defense; used.push('defense'); }
      playId = callOffense(raw, callBase[offense]!, s * 13);
      if (lv && mode) {
        // The end of a half: the engine caller's own odds × what the clock makes of each play.
        const cb = callBase[offense]!, book = aoBook(cb.plays.entries, raw.distance, cb.offenseCaller, base.defenseCaller);
        const w = lateWeights(book.map((p) => p.prior), lateFactors(book, lv, mode, AO));
        if (w.some((x) => x > 0)) { playId = book[pickIndex(w, saltedUnit(s * 13, 2))]!.id; clockPicked = clockForces(mode); }
      }
      if (theirs?.theirPlay !== undefined) { playId = theirs.theirPlay; used.push('theirPlay'); }
      if (mine?.play !== undefined) { playId = mine.play; used.push('play'); }
      // No staff, no film: the engine's caller flips at the prior (a play the player picked keeps his side).
      else flipLayer = callFlipPrior(s, flipCfg);
      lined = [defenseLayer(dcall), ...(flipLayer ? [flipLayer] : []), ...wxL];
      pc = resolved(...lined, ...own);
    }
    // A kneel or a spike: the engine's own snap, whatever was called; nothing the calls decided is on it, and none of it is film.
    let clockL: DeepPartial<LayeredConfig> | null = null;
    if (clockPlay) {
      const cp = clockPlaySnap(clockPlay, cfg);
      playId = cp.playId; clockL = cp.layer; entry = null; clockPicked = false;
      latKey = null; latLayer = null; flipK = null; flipLayer = null; leanLayer = null; designLayer = null; side = null; designId = null; designO = null; evoFilm = null;
      line = null; read.play = null; read.call = null; personnelNow = null;
      lined = [defenseLayer(dcall), ...wxL, clockL];
      pc = resolved(...lined, ...own);
    }
    let p = personnelNow ?? personnelOf(pc, raw, offense, s);
    // Stamina: the men on this snap who are tired, as a layer after the sky and before an override's. Reading the pool
    // changes nothing (a peek sees what the step will); the snap's work comes off at its whistle (`body`).
    const drives: [number, number] = [driveCount[0], driveCount[1]];
    if (sr.drive.plays === 0 && begunBy !== offense) drives[offense]++;
    const sg = staminaGame(ck, drives, hurry);
    const tired = staminaOn ? tiredLayer(pool, { offense, config: pc, onField: p.onField }, sg) : null;
    if (tired) {
      pc = resolved(...lined, tired, ...own);
      p = personnelOf(pc, raw, offense, s);
    }
    // The row's extra layers as JSON text, taken now: a layer object changed while a live step waits can't change the row.
    const extra = latLayer || flipLayer || leanLayer || designLayer || wxL.length || clockL || tired || own.length ? JSON.stringify([...(latLayer ? [latLayer] : []), ...(flipLayer ? [flipLayer] : []), ...(leanLayer ? [leanLayer] : []), ...(designLayer ? [designLayer] : []), ...wxL, ...(clockL ? [clockL] : []), ...(tired ? [tired] : []), ...own]) : null;
    // The AI offense's audibles at the line (adaptive staffs only; a side the player calls never audibles): what it sees is where the defense's men stand, never its call.
    let audible: Audible | null = null;
    const acfg = cfgSim.audible ?? DEFAULT_AUDIBLE_CONFIG;
    // A snap a person plays (his play, defense, inputs or layers, on either side) has no audibles: the screen draws that snap itself, from his calls.
    const personPlays = !!ov && (ov.person === true || ov.play !== undefined || ov.theirPlay !== undefined || ov.defense !== undefined || !!ov.inputs?.length || !!ov.layers?.length);
    if (entry && acfg.enabled && !personPlays) {
      const prog = entry.program, sim = simInputs(playId, carrierIdOf(prog), motionsOf(prog));
      let eng: ReturnType<typeof presnapView> | undefined;
      const engine = () => (eng ??= presnapView(pc, createPlay(pc, p.setup), sim));
      let cur = viewOfProgram(prog, base);
      audible = audiblesOf(
        acfg,
        // A new play (`concept`) stands as designed: its carrier is the design's and nobody goes in motion off its mesh (a hot route still may).
        { kind: prog.kind, calls: () => (acfg.reads === 'call' ? { [callKey(dcall)]: 1 } : behind(shownLook(createPlay(pc, p.setup), AO.check), playLayer, p.setup)), hasMotion: motionsOf(prog).length > 0 || !!prog.concept, carrierNamed: carrierIdOf(prog) !== undefined || !!prog.concept, seed: s },
        () => ({ state: engine().state, config: engine().config, overall: (id) => p.onField[id]?.overall }),
        (c) => {
          if (lineChangeViolations(cur, c, base.formationRules, engine()).length) return false;
          cur = applyLineChange(cur, c, engine().config.motions.entries);
          return true;
        },
      );
    }
    const snapNow: PreparedSnap = { kind: 'scrimmage', n: n1, offense, config: pc, setup: p.setup, playId, defense: dcall, onField: p.onField, inputs: audible ? audibledInputs(simInputs(playId, audible.carrierId ?? carrierIdOf(entry?.program), motionsOf(entry?.program)), audible) : simInputs(playId, carrierIdOf(entry?.program), motionsOf(entry?.program)) };
    return { ...head, kind: 'snap' as const, offense, fourth, raw, dcall, pc, playId, entry, pkgNote, latKey, flipK, side, designId, designO, evoFilm, extra, personnel: p, snap: snapNow, audible, read, defTeam, line, clockPicked, clockPlay, drives, sg };
  };

  const peek = (ov?: SnapOverride): PeekedStep | null => {
    if (broken) throw new Error(`this game run is broken (${broken.message}): start it again with startGame`);
    if (open) throw new Error('a live step is still open: finish it, or start the game again with startGame');
    checkOverride(ov);
    if (done || n + 1 > cfgSim.maxPlays || over()) return null;
    // Copies, frozen: the step will make the gap's series and clock the game's own.
    const p = plan(ov), head = { n: p.n, series: frozenCopy(p.gap.series), clock: frozenCopy(p.gap.clock), timeouts: Object.freeze([...p.timeouts]) };
    if (p.kind === 'over') return Object.freeze({ ...head, kind: 'over' as const });
    if (p.kind === 'kick') return Object.freeze({ ...head, kind: 'kick' as const, team: p.offense, call: p.call as 'punt' | 'fieldGoal' });
    return Object.freeze({ ...head, kind: 'snap' as const, snap: p.snap });
  };

  const fourthDown = (ov?: SnapOverride): FourthAdvice | null => {
    if (broken) throw new Error(`this game run is broken (${broken.message}): start it again with startGame`);
    if (open) throw new Error('a live step is still open: finish it, or start the game again with startGame');
    checkOverride(ov);
    // A gap can take the ball away from a last down (a half's end), never bring one.
    if (done || n + 1 > cfgSim.maxPlays || over() || series.drive.down < cfg.sport.series.downsPerSeries) return null;
    const p = plan(ov), sr = p.gap.series, ck = p.gap.clock, team = sr.drive.offense;
    if (p.kind === 'over' || sr.drive.down < cfg.sport.series.downsPerSeries) return null;
    const f = ownFourth(sr, ck, team, p.s), view = ck.overtime ? undefined : f.staff?.view, yards = fieldGoalDistance(sr.drive.yardsToGoal, kickCfg[team]);
    // `plan` leaves the end of a half to a person; his staff would not (the same rules, on the same spot).
    const lv = lateOn ? lateView(sr, ck, cfg) : null, kicker = kick[team].kicker;
    let call = f.call;
    if (lv && call === 'go' && lateKick(lv, kickCfg[team], kicker, AO)) call = 'fieldGoal';
    else if (lv && call === 'punt' && lateNoPunt(lv, AO)) call = 'go';
    const kneel = !!lv && lateKneel(sr, ck, lv, lateMode(lv, AO), LATE, cfg) && clockPlaySafe('kneel', sr, p.s, kneelsToEnd(sr, ck, cfg) ?? 1);
    if (kneel) call = 'go';
    else if (lv && lateSetUpKick(lv, ck, true, LATE, kickCfg[team], kicker)) call = 'fieldGoal';
    const may = fourthAllowed(sr, kickCfg[team], callContext(ck, cfg));
    return {
      n: p.n, team, call, ...(kneel ? { kneel: true as const } : {}), allowed: may.includes(call) ? may : [...may, call], kick: { yards, chance: kickChance(yards, kickCfg[team], kicker) },
      odds: view ? { wp: Object.fromEntries(view.options.map((o) => [o.option, o.wp])) as Record<FourthDownCall, number>, tossUp: view.tossUp } : null,
    };
  };

  function* body(ov: SnapOverride | undefined, used: Set<OverrideField>): Generator<PreparedSnap, StepResult, readonly TimedInput[] | undefined> {
    const rows0 = logW ? logW.wh.plays.length : 0;
    if (done) return { done, n: 0, rows: [] };
    if (n + 1 > cfgSim.maxPlays || over()) { done = true; return { done, n: 0, rows: [] }; }
    const P = plan(ov);
    for (const f of P.used) used.add(f);
    n++;
    const s = P.s;
    scored();
    const h = clock.quarter <= cfg.clock.quarters / 2 ? 1 : clock.quarter <= cfg.clock.quarters ? 2 : 3;
    if (h !== half) { settle(null, 0); half = h; }
    ({ series, clock } = P.gap);
    if (P.kind === 'over') { done = true; return stepped(rows0); }
    const offense = P.offense;
    const fourthKey = P.fourth.fourthKey;
    if (P.fourth.wpf) wpFourth = P.fourth.wpf;
    if (P.kind === 'kick') {
      const call = P.call;
      {
        // The sky is over a kick too (`qb.wind`, `qb.flight`: the engine's kicks read them), then your press.
        const press = ov?.team === offense && ov.kick?.length ? ov.kick : [], own = [...skyOn(offense), ...press], kcfg = press.length ? resolved(...own) : kickCfg[offense];
        if (press.length) used.add('kick');
        let k: { series: SeriesState; kick: KickResult };
        // A punt that is run back (the engine's own punt, the same ones: `fieldPunt`) is two rows with the league's Kicking
        // on: the punt, stopped where it is fielded, then the return, played.
        const f = kiOn && call === 'punt' ? fieldPunt(series, kcfg, s * 17, kick[offense].punter) : null;
        if (f && f.outcome === 'return') {
          const fielded: DeepPartial<LayeredConfig>[] = [...own, { next: { ki: { returns: { fielded: true } } } }];
          logKick(n, 'punt', series, s * 17, kickMen[offense]!.punter, punt(series, resolved(...fielded), s * 17, kick[offense].punter), fielded);
          // The return's own seed is a whole number; a punt struck by hand comes down where it was aimed, seen from the other end.
          boxKick(kickMen[offense]!.punter, f.kick);
          const width = kcfg.sport.field.widthYds, struck = press.length ? punt(series, kcfg, s * 17, kick[offense].punter).struck : undefined;
          const spec: ReturnSpec = { ...f.spec, seed: (s * 17) >>> 0, ...(struck ? { catchX: width - Math.max(1, Math.min(width - 1, struck.landX)) } : {}) };
          k = playReturn(series, { ...f.kick, returnYds: 0, returnTd: false, points: 0, scoredBy: null }, spec, own);
        } else {
          k = call === 'punt' ? punt(series, kcfg, s * 17, kick[offense].punter) : fieldGoal(series, kcfg, s * 17, kick[offense].kicker);
          logKick(n, call, series, s * 17, call === 'punt' ? kickMen[offense]!.punter : kickMen[offense]!.kicker, k, own);
          boxKick(call === 'punt' ? kickMen[offense]!.punter : kickMen[offense]!.kicker, k.kick);
        }
        if (fourthKey) {
          const d = series.drive, e = kickEpa(ep, d, offense, k, ecfg);
          addTapeLine((tape.decisions ??= {}), fourthKey, filmed(offense, 'decisions', fourthKey, [1, 0, k.kick.good ? 1 : 0, 0, 0, tapeEpa(e)]));
        }
        step(k.series, clockEventOfKick(k.kick, cfg));
        if (k.kick.good && call === 'fieldGoal' && !over()) kickOff(s * 31);
        filmWp();
        done = over() || n >= cfgSim.maxPlays;
        return stepped(rows0);
      }
    }
    if (o.staffs && !P.clockPlay) { const w = wpSpot(); wpPending.push([wpKey(w.spot), w.team]); }
    const { raw, dcall, pc, playId, entry, pkgNote, latKey, flipK, side, designId, extra } = P;
    if (reads) {
      const ro = reads[offense].offense, rd = reads[P.defTeam].defense, r = P.read;
      if (r.play !== null) { ro[0]++; if (r.play) ro[1]++; }
      if (r.call !== null) { rd[0]++; if (r.call) rd[1]++; }
    }
    if (clockPicks && P.clockPicked) clockPicks[offense]++;
    if (lineCounts && P.line) { lineCounts[offense][0]++; if (P.line.to !== null) lineCounts[offense][1]++; }
    const team = offense === 0 ? home : away;
    const { setup, onField } = keep(P.personnel);
    const given = yield P.snap;
    if (!given?.length && ov?.inputs?.length) used.add('inputs');
    const carrierId = carrierIdOf(entry?.program);
    const inputs = liveInputs(P.audible ? withAudible(given?.length ? given : ov?.inputs, P.snap.inputs, P.audible) : given?.length ? given : ov?.inputs, playId, carrierId, lineCheck(entry?.program, playId, pc, setup, carrierId), motionsOf(entry?.program));
    const tracker = logW ? new Tracker() : undefined;
    const work: WorkTally | null = staminaOn ? {} : null;
    const { state: play, events, contacts } = snap(pc, setup, playId, tracker, inputs, carrierId, motionsOf(entry?.program), work);
    // The whistle: the gap before this snap is given back to everyone, then its work comes off the men who did it.
    if (work) { settleStamina(pool, work, { offense, config: pc, onField }, P.sg); whistles++; }
    driveCount = P.drives;
    begunBy = null;
    countSnaps(onField);
    contactRolls(contacts, onField, offense, n, 'play');
    plays++;
    calls[offense][play.call.type === 'run' ? 'run' : 'pass']++;
    const after = applyPlay(series, play, pc, events);
    const last = after.last ?? { outcome: 'continue' as const, yards: 0 };
    // A house rule that called the pass incomplete: the throw counts, nothing after it (box, tape's carrier, log).
    const counted = ruledEvents(events, houseRuling(after.last, pc));
    box = tallyPlay(box, play, counted, onField, last.outcome, last.yards);
    {
      const d = series.drive, ok = succeeded(d.down, d.distance, last.yards, last.outcome, cfgSim.success);
      const to = last.outcome === 'interception' || last.outcome === 'fumbleLost' ? 1 : 0;
      // What the snap was worth: field position, plus what a house rule put on the scoreboard for it (`rulePoints`:
      // the same snap applied without the house rules is the comparison; standard rules skip it).
      const plain = (cfgSim.rulePoints ?? DEFAULT_EPA_CONFIG.rulePoints) && pc.customRules.list.length ? applyPlay(series, play, { ...pc, customRules: { ...pc.customRules, list: [] } }, events) : null;
      const ruled = plain ? rulePoints(series.score, { score: after.score, outcome: last.outcome }, { score: plain.score, outcome: plain.last?.outcome ?? 'continue' }, offense, ecfg) : 0;
      const nd = after.drive, epa = snapEpa(ep, d, last.outcome, { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === offense }, ecfg) + ruled;
      const line: TapeLine = [1, Math.round(last.yards) || 0, ok ? 1 : 0, last.outcome === 'touchdown' ? 1 : 0, to, tapeEpa(epa)];
      const sk = situationOf(d, base), dk = `${dcall.coverage}+${dcall.blitzers}`;
      snapNote = { n, offense, playId, program: entry?.program ?? null, coverage: dcall.coverage, blitzers: dcall.blitzers, outcome: last.outcome, yards: last.yards, epa, houseRule: after.last?.houseRule ?? -1, rulePoints: ruled, ...(P.clockPlay ? { clockPlay: P.clockPlay } : {}) };
      // Nor a sample of what a spot is worth: he gave the snap away on purpose.
      if (!P.clockPlay) pending.push([epKey(d, DEFAULT_EPA_CONFIG), offense]);
      // A play the clock picked (a last-play shot, a run to burn the clock) says little about the play: it stays off the
      // film staffs learn plays from (the play, its situation, its matchup, the team's mix). The call it met is still filmed.
      // A kneel or a spike is nobody's play and met no defense: on no film at all.
      const real = !P.clockPlay, ownPick = real && !P.clockPicked;
      if (ownPick) addTapeLine(tape.plays, playId, filmed(offense, 'plays', playId, line));
      if (real) addTapeLine(tape.defense, dk, line);
      if (ownPick) addTapeLine(tape.matchups, `${dk}|${playId}`, filmed(offense, 'matchups', `${dk}|${playId}`, line));
      if (ownPick) addTapeLine(tape.sits, `${playId}@${sk}`, filmed(offense, 'sits', `${playId}@${sk}`, line));
      if (real) addTapeLine(tape.defSits, `${dk}@${sk}`, filmed(offense, 'defSits', `${dk}@${sk}`, line));
      if (ownPick) addTapeLine((tape.teams[team] ??= {}), playId, line);
      if (sky && real) addTapeLine((tape.skies ??= {}), `${sky.sky}|${play.call.type === 'run' ? 'run' : 'pass'}`, line);
      if (o.staffs && real) {
        const dec = (tape.decisions ??= {}), decided = (key: string): void => addTapeLine(dec, key, filmed(offense, 'decisions', key, line));
        if (fourthKey) decided(fourthKey);
        if (pkgNote.packageSituation !== undefined) decided(decisionKey(PACKAGE_DECISION, pkgNote.packageSituation, dcall.packageId));
        if (pkgNote.packageMen !== undefined) decided(decisionKey(PACKAGE_MEN_DECISION, pkgNote.packageMen, dcall.packageId));
        if (latKey) decided(latKey);
        if (flipK) decided(flipK);
        if (P.designO) decided(decisionKey(DESIGN_DECISION, playId, P.designO));
        // By the play that was really run: a check at the line can turn a run into a pass.
        if (P.evoFilm && ownPick && entry) decided(evoKey(evoCell(P.evoFilm.sit, entry.program.kind, P.evoFilm.packageId), P.evoFilm.option));
        // The side apart from the play (a call and its mirror are one play above): whichever way it actually ran.
        if (side) addSide(((tape.sides ??= {})[team] ??= {}), side.sit, pc.formation.mirror, line);
        // The defense design played on this snap, by the team that defended (on film once enough snaps are on it).
        if (designId) addTapeLine(((tape.defDesigns ??= {})[offense === 0 ? away : home] ??= {}), designId, line);
        // The look it read at the line and whether it checked: what came of it, by the look (so film can say if checking pays).
        if (P.line) decided(decisionKey(CHECK_DECISION, P.line.look, P.line.to === null ? 'stay' : 'check'));
      }
      const landing = LAND.enabled && ownPick ? landingOf(play, counted) : null;
      if (EVO.enabled && ownPick && entry) addTapeLine(((tape.faced ??= {})[offense === 0 ? away : home] ??= {}), facedKey(sk, playKindOf(entry.program)), line);
      if (landing) addTapeLine(((tape.landings ??= {})[offense === 0 ? away : home] ??= {}), landKey(landing, LAND), line);
      const first = counted.find((e) => e.type === 'handoff' || e.type === 'directSnap' || e.type === 'scramble' || e.type === 'catch');
      const spot = !first ? null : first.type === 'scramble' ? first.qbId : first.type === 'catch' ? first.receiverId : first.toId;
      const who = spot ? onField[spot] : undefined;
      const carrier = who?.body && `${who.position}:${Math.floor(who.body.weightLb / cfgSim.weightBinLb) * cfgSim.weightBinLb}`;
      if (carrier) addTapeLine(tape.carriers, carrier, filmed(offense, 'carriers', carrier, line));
      tapeMoves(tape, counted, onField, cfgSim.weightBinLb);
      if (tape.usage && real) { const thrown = counted.find((e) => e.type === 'throw'); recordSnap(tape.usage, uses, onField, tapeEpa(epa), spot ?? (thrown?.type === 'throw' ? thrown.receiverId : null)); }
      // Each AI decision made for a player this snap earns the snap's EPA in his record (a defender's, negated: `creditOf`).
      for (const [spot, decision, option, score] of play.decisions ?? []) {
        const who = onField[spot];
        if (who) (learned ??= {})[who.id] = addTendency(learned[who.id], decision, option, 1, score ?? tapeEpa(creditOf(decision, epa)));
      }
      // The game's own film (./adapt/ingame.ts): the situation, the play run and the call it met, whoever called them.
      const knewMore = taught(offense, playId, personOn(ov));
      if (o.live && !P.clockPlay) shownNow[offense][playId] = (shownNow[offense][playId] ?? 0) + 1;
      if (reads && real) film[offense].push([situationOf(d, base), playId, callKey(dcall)]);
      if (logW) {
        logRow({ n, kind: 0, offense, raw, layerSeed: entry ? ((s * 13) ^ 0x2545f491) >>> 0 : 0, playId, entry, dcall, famV: P.clockPlay ? -1 : famOf(o.staffs?.[offense === 0 ? 1 : 0].staff, playId, knewMore), extra, onField, outcome: outcomeCode(last.outcome), yards: last.yards, epa: tapeEpa(epa), play, events, counted, inputs, ...(tracker ? { tracker } : {}) });
        // A check goes on the game's row by the snap's n: the play called, the look shown (the row holds the play run).
        if (P.line && P.line.to !== null) (logW.wh.games[0]!.checks ??= []).push([n, P.line.from, P.line.look]);
      }
    }
    step(after, clockEventOfPlay(series, after, play, pc));
    const out = series.last?.outcome;
    if (out === 'touchdown' && !over()) {
      const scorer = offense;
      // The try's override: the scoring team's choice and play, the other team's call.
      const mineT = ov && ov.team === scorer ? ov : null, theirsT = ov && ov.team !== scorer ? ov : null;
      // XFL tries (`specialTeams.tries.mode`): no kick, the scorer runs one snap from its option's spot. An adaptive
      // staff decides through its chooser (the engine's call is the prior); its film is the points the try scored.
      const xfl = cfg.specialTeams.tries.mode === 'xfl';
      const forced = mineT?.try;
      if (forced !== undefined) used.add('try');
      const aiTry = o.staffs ? callTry(o.staffs[scorer].staff, series, cfg, callContext(clock, cfg), s) : null;
      const staffTry = aiTry && forced !== undefined ? { ...aiTry, ...forcedTry(cfg, forced) } : aiTry;
      const tryKey = staffTry ? decisionKey(TRY_DECISION, staffTry.sit, staffTry.option) : null;
      const opt = xfl ? tryOptions(cfg)[typeof forced === 'number' ? forced : staffTry ? staffTry.index : xflTryCall(series, cfg, callContext(clock, cfg))] : undefined;
      if (opt || (forced !== undefined ? forced === 'two' : staffTry ? staffTry.option === 'two' : conversionCall(series, cfg, callContext(clock, cfg)) === 'two')) {
        const raw2 = twoPointSetup(series, cfg, s * 19, opt?.yardsToGoal);
        // A try a person plays is met by what this game has taught them too.
        const taughtTry = (pid: string): number => taught(scorer, pid, mineT?.tryPlay !== undefined || theirsT?.tryDefense !== undefined);
        let cfg2: ResolvedConfig, id2: string, d2c: DefenseCall, e2: BookEntry | null = null, l2: DeepPartial<LayeredConfig>[];
        // The try is played under the same sky, by the men as tired as the touchdown left them.
        const wx2 = skyOn(scorer);
        if (o.staffs) {
          const sit2 = { down: 1, distance: raw2.yardsToGoal ?? 2, yardsToGoal: raw2.yardsToGoal ?? 2 };
          // The try's call has its own situation (scored in points, not by a down).
          let call = callProgram(o.staffs[scorer].staff, sit2, base, s * 29, DEFAULT_CALLER_CONFIG, TRY_SITUATION);
          if (mineT?.tryPlay !== undefined) { call = programCall(o.staffs[scorer].staff, mineT.tryPlay, s * 29); used.add('tryPlay'); }
          let d2 = callCounter(o.staffs[scorer === 0 ? 1 : 0].staff, sit2, base, call.layer, o.staffs[scorer === 0 ? 1 : 0].opponentMix, s * 23, DEFAULT_CALLER_CONFIG, counters[scorer === 0 ? 1 : 0], TRY_SITUATION);
          if (theirsT?.tryDefense) { d2 = theirsT.tryDefense; used.add('tryDefense'); }
          l2 = [call.layer, defenseLayer(d2), familiarityLayer(o.staffs[scorer === 0 ? 1 : 0].staff, call.entry.program.id, teams, base, fam, taughtTry(call.entry.program.id))];
          cfg2 = resolved(...l2, ...wx2);
          id2 = call.entry.program.id;
          d2c = d2;
          e2 = call.entry;
        } else {
          d2c = callDefense(raw2, base, s * 23);
          if (theirsT?.tryDefense) { d2c = theirsT.tryDefense; used.add('tryDefense'); }
          l2 = [defenseLayer(d2c)];
          cfg2 = resolved(...l2, ...wx2);
          id2 = callOffense(raw2, base, s * 29);
          if (mineT?.tryPlay !== undefined) { id2 = mineT.tryPlay; used.add('tryPlay'); }
        }
        let p2 = personnel(cfg2, raw2, scorer, s * 37);
        const sg2 = staminaGame(clock, driveCount, false);
        const tired2 = staminaOn ? tiredLayer(pool, { offense: scorer, config: cfg2, onField: p2.onField }, sg2) : null;
        if (tired2) { cfg2 = resolved(...l2, ...wx2, tired2); p2 = personnel(cfg2, raw2, scorer, s * 37); }
        const extra2 = wx2.length || tired2 ? JSON.stringify([...wx2, ...(tired2 ? [tired2] : [])]) : null;
        const work2: WorkTally | null = staminaOn ? {} : null;
        const given2 = yield { kind: 'twoPoint', n, offense: scorer, config: cfg2, setup: p2.setup, playId: id2, defense: d2c, onField: p2.onField, inputs: simInputs(id2, carrierIdOf(e2?.program), motionsOf(e2?.program)) };
        if (!given2?.length && ov?.tryInputs?.length) used.add('tryInputs');
        const carrier2 = carrierIdOf(e2?.program);
        const inputs2 = liveInputs(given2?.length ? given2 : ov?.tryInputs, id2, carrier2, lineCheck(e2?.program, id2, cfg2, p2.setup, carrier2), motionsOf(e2?.program));
        const t = snap(cfg2, p2.setup, id2, undefined, inputs2, carrier2, motionsOf(e2?.program), work2);
        if (work2) { settleStamina(pool, work2, { offense: scorer, config: cfg2, onField: p2.onField }, sg2); whistles++; }
        countSnaps(p2.onField);
        contactRolls(t.contacts, p2.onField, scorer, n, 'two');
        // House rules rule on the try's snap too, at its own spot.
        const r2 = applyTwoPoint(series, t.state, cfg2, opt?.points, { drive: { offense: scorer, down: raw2.down, distance: raw2.distance, yardsToGoal: raw2.yardsToGoal, spotX: raw2.spotX ?? series.drive.spotX, plays: 0 }, events: t.events });
        if (tryKey && e2) {
          const pts: TapeLine = [1, 0, r2.kick.good ? 1 : 0, r2.kick.good ? 1 : 0, 0, tapeEpa(r2.kick.points)];
          addTapeLine((tape.decisions ??= {}), tryKey, filmed(scorer, 'decisions', tryKey, pts));
          addTapeLine(tape.sits, `${id2}@${TRY_SITUATION}`, filmed(scorer, 'sits', `${id2}@${TRY_SITUATION}`, pts));
          addTapeLine(tape.defSits, `${callKey(d2c)}@${TRY_SITUATION}`, filmed(scorer, 'defSits', `${callKey(d2c)}@${TRY_SITUATION}`, pts));
        }
        if (logW) logRow({ n, kind: 1, offense: scorer, raw: raw2, layerSeed: e2 ? ((s * 29) ^ 0x2545f491) >>> 0 : 0, playId: id2, entry: e2, dcall: d2c, famV: famOf(o.staffs?.[scorer === 0 ? 1 : 0].staff, id2, taughtTry(id2)), extra: extra2, onField: p2.onField, outcome: r2.kick.good ? 2 : 0, yards: t.state.result?.yards ?? 0, epa: 0, play: t.state, events: t.events, inputs: inputs2 });
        step(r2.series, clockEventOfKick(r2.kick, cfg));
      } else {
        const press = mineT?.kick?.length ? mineT.kick : [], own = [...skyOn(scorer), ...press];
        if (press.length) used.add('kick');
        const x = extraPoint(series, press.length ? resolved(...own) : kickCfg[scorer], s * 19, kick[scorer].kicker);
        if (tryKey) addTapeLine((tape.decisions ??= {}), tryKey, filmed(scorer, 'decisions', tryKey, [1, 0, x.kick.good ? 1 : 0, 0, 0, tapeEpa(x.kick.points)]));
        logKick(n, 'extraPoint', series, s * 19, kickMen[scorer]!.kicker, x, own);
        boxKick(kickMen[scorer]!.kicker, x.kick);
        step(x.series, clockEventOfKick(x.kick, cfg));
      }
    }
    if ((out === 'touchdown' || out === 'safety') && !over()) kickOff(s * 31);
    filmWp();
    done = over() || n >= cfgSim.maxPlays;
    return stepped(rows0);
  }

  /**
   * A kick that is run back, played (`next.ki`, engine/src/sim/next/ki_return.ts): the return is its own snap, the
   * receiving team's returner and blockers against the kicking team's cover men, all the engine's AI. `before`: the
   * series the kick was made from; `kicked`: the kick so far (no return yet). The snap is logged as a row of its own (a
   * `return` row whose play id is `LEAGUE_RETURN_ID`), under the sky and the tired men like any other, so it
   * replays; its contacts roll for injuries. It is no scrimmage snap: not in the box, the tape, the calls or `snaps`.
   */
  const playReturn = (before: SeriesState, kicked: KickResult, spec: ReturnSpec, under: readonly DeepPartial<LayeredConfig>[] = []): { series: SeriesState; kick: KickResult } => {
    const receiver: Team = kicked.team === 0 ? 1 : 0, id = LEAGUE_RETURN_ID[spec.kind];
    const ucfg = under.length ? resolved(...under) : cfg;
    const r = returnSetup(spec, ucfg)!;
    // No line to gain on a return.
    const raw: PlaySetup = { ...r.setup, distance: spec.catchYardsToGoal };
    const dcall = callDefense(raw, base, spec.seed * 7);
    const ls: DeepPartial<LayeredConfig>[] = [...under, ...skyOn(receiver), r.layer];
    let pcR = resolved(defenseLayer(dcall), ...ls), pR = personnel(pcR, raw, receiver, spec.seed);
    // Fielding it begins the receivers' possession: a new drive for the pool's rest.
    const drives: [number, number] = [driveCount[0], driveCount[1]];
    drives[receiver]++;
    const sg = staminaGame(clock, drives, false);
    const tired = staminaOn ? tiredLayer(pool, { offense: receiver, config: pcR, onField: pR.onField }, sg) : null;
    if (tired) { ls.push(tired); pcR = resolved(defenseLayer(dcall), ...ls); pR = personnel(pcR, raw, receiver, spec.seed); }
    const work: WorkTally | null = staminaOn ? {} : null;
    const t = snap(pcR, pR.setup, id, undefined, null, undefined, undefined, work);
    if (work) { settleStamina(pool, work, { offense: receiver, config: pcR, onField: pR.onField }, sg); whistles++; }
    driveCount = drives;
    contactRolls(t.contacts, pR.onField, receiver, n, 'return');
    const out = applyReturn(before, t.state, kicked, ucfg);
    begunBy = out.series.drive.offense === receiver && out.kick.scoredBy === null ? receiver : null;
    const lost = t.state.result?.kind === 'fumbleLost', line = kicking![receiver][spec.kind];
    line[0]++; line[1] += Math.round(out.kick.returnYds); if (out.kick.returnTd) line[2]++; if (lost) line[3]++;
    if (logW) logRow({ n, kind: RETURN_KIND, offense: receiver, raw, layerSeed: 0, playId: id, entry: null, dcall, famV: -1, extra: JSON.stringify(ls), onField: pR.onField, outcome: outcomeCode(out.kick.returnTd ? 'touchdown' : lost ? 'fumbleLost' : out.kick.scoredBy === kicked.team ? 'safety' : 'continue'), yards: out.kick.returnYds, epa: 0, play: t.state, events: t.events });
    return out;
  };
  /**
   * The kickoff after a score. With the league's Kicking on: a team trailing late goes onside by the engine's rule
   * (`next.ki.onsideKick`), and `kickoffs.returnChance` of the rest are run back as a snap (none under a rule that makes every kickoff a touchback); the others, and every kickoff
   * with it off, are the engine's own (`kickoff`). Once the half or the game is out of time (`noTimeToKick`) nobody plays or scores on it.
   */
  const kickOff = (ks: number): void => {
    // With the half or the game out of time nothing is run back or recovered.
    const late = noTimeToKick(series, clock, cfg);
    const receiver = series.drive.offense, kicker: Team = receiver === 0 ? 1 : 0;
    if (kiOn && !late) {
      const O = cfg.next.ki.onsideKick, behind = series.score[receiver] - series.score[kicker];
      if (behind > 0 && behind <= O.aiTrailingBy && clock.quarter === cfg.clock.quarters && clock.secondsLeft <= O.aiSeconds) {
        const under: DeepPartial<LayeredConfig>[] = [{ next: { ki: { onside: true } } }];
        const ko = kickoff(series, resolved(...under), ks);
        kicking![kicker].onside[0]++;
        if (ko.kick.good) kicking![kicker].onside[1]++;
        logKick(n, 'kickoff', series, ks, undefined, ko, under);
        // No time comes off for it (as on the game screen).
        step(ko.series, { playSeconds: 0, stop: 'untimed' });
        return;
      }
      if (kickoffRunBack(cfg, drawer((ks ^ RETURN_DRAW_SALT) >>> 0)())) {
        const { spec, kick: kicked } = returnKick(series, cfg, ks >>> 0);
        const out = playReturn(series, kicked, spec);
        step(out.series, clockEventOfKick(out.kick, cfg));
        return;
      }
    }
    // A drawn return (`mode: 'return'`) means nothing either then, unless it scores: that one is a touchback instead.
    const drawn = kickoff(series, cfg, ks), under: DeepPartial<LayeredConfig>[] = late && drawn.kick.returnTd ? [{ specialTeams: { kickoff: { mode: 'touchback' } } }] : [];
    const ko = under.length ? kickoff(series, resolved(...under), ks) : drawn;
    logKick(n, 'kickoff', series, ks, undefined, ko, under);
    step(ko.series, clockEventOfKick(ko.kick, cfg));
  };

  let result: GameResult | null = null;
  const finish = (): GameResult => {
    if (result) return result;
    if (!done) throw new Error('the game is not over');
    filmWp();
    scored();
    if (o.staffs) {
      const into: Record<string, WpBin> = (tape.wp = {});
      for (const [k, t] of wpPending) addWpSample(into, k, series.score[t] > series.score[t === 0 ? 1 : 0] ? 1 : series.score[t] === series.score[t === 0 ? 1 : 0] ? 0.5 : 0);
    }
    settle(null, 0);
    const score: [number, number] = [series.score[0], series.score[1]];
    const winner = clock.winner === null ? null : clock.winner === 0 ? home : away;
    // The log keeps the final score with the game (a season read from the log alone has its results).
    if (logW) logW.wh.games[0]!.final = [score[0], score[1]];
    return (result = { home, away, score, winner, overtime: clock.overtime !== null, plays, box, calls, tape, injuries, snaps, ...(logW ? { log: logW.wh } : {}), ...(learned ? { learned } : {}), ...(kicking ? { kicking } : {}), ...(sky ? { sky } : {}) });
  };

  return {
    view: (): GameView => Object.freeze({
      home, away, n, done, series, clock, score: Object.freeze([series.score[0], series.score[1]] as const), plays, box, injuries: Object.freeze([...injuries]), lineups: Object.freeze([lineups[0], lineups[1]] as const),
      resting: Object.freeze([resting[0], resting[1]] as const), log: logW ? logW.wh : null, base, config: cfg, staffs: o.staffs ?? null,
      reads: reads ? frozenCopy(reads) : null, film: frozenCopy(film), checks: lineCounts ? frozenCopy(lineCounts) : null, clockPicks: clockPicks ? frozenCopy(clockPicks) : null, sky, energy: staminaOn ? new Map(pool.energy) : null, snap: snapNote,
    }),
    step: (ov?: SnapOverride): StepResult => {
      const g = live(ov);
      let r = g.next();
      while (!r.done) r = g.next(undefined);
      return r.value;
    },
    live,
    peek,
    fourthDown,
    finish,
    knows: (offense: Team, programId: string): number | null => { const f = famOf(o.staffs?.[offense === 0 ? 1 : 0].staff, programId, taught(offense, programId, true)); return f < 0 ? null : f; },
    relineup: (team: Team, lineup: TeamLineup): void => {
      if (broken) throw new Error(`this game run is broken (${broken.message}): start it again with startGame`);
      if (open) throw new Error('a live step is still open: finish it, or start the game again with startGame');
      if (team !== 0 && team !== 1) throw new Error(`relineup team ${String(team)}`);
      full[team] = o.tendencies ? withTendencies(lineup, o.tendencies) : lineup;
      lineups[team] = withoutPlayers(full[team], hurt[team]);
    },
  };
}

/** An overridden try as the staff's chooser would have answered it: the option and its index in `tryOptionsOf`. */
function forcedTry(cfg: ResolvedConfig, forced: 'kick' | 'two' | number): { option: string; index: number } {
  const opts = tryOptionsOf(cfg);
  const option = typeof forced === 'number' ? opts[forced] : forced;
  if (option === undefined) throw new Error(`no try option ${String(forced)}`);
  return { option, index: opts.indexOf(option) };
}
