/**
 * The AI's staff on the game screen (J, 2026-12-06: "the game screen should use the same adaptive staff brains as the
 * simmed league"). In a franchise game against a team of an adaptive league, the AI opponent calls its plays, its
 * defenses, its fourth downs and its tries through its own staff (src/league/adapt: `callProgram`, `callCounter`,
 * `callFourth`, `callTry`, the one chooser over its film), exactly as it does in a simmed league game (match.ts).
 * Quick play, the tutorial, the Daily Drive and a standard league have no staff here, and the engine's callers decide
 * as before. No difficulty layer is built here: only screen.ts builds one. Pure and seeded by the snap.
 */
import { isNormal, ratesOf, type AdaptRates } from '../league/adapt/speed';
import { adaptInUse, learningNow, withLearning } from '../league/learning/state';
import { callContext, type CallContext, type DeepPartial, type DefenseCall, type FourthDownCall, type GameConfig, type LayeredConfig, type ResolvedConfig } from '../../engine/src';
import { callFourth, callTry } from '../league/adapt/decisions';
import { callCounter, callProgram, counterMemo, DEFAULT_CALLER_CONFIG, TRY_SITUATION, type BookEntry, type CounterMemo, type Situation, type TeamStaff } from '../league/adapt/staff';
import type { FranchiseState, TeamId } from '../franchise/types';
import { leagueOf, worldOf } from '../league/saved';
import { liveFilmsOf, untaped, withLiveFilm } from '../league/livefilm';
import type { EpModel } from '../league/adapt/epa';
import type { WpModel } from '../league/adapt/wp';
import { playSeed, type AiCaller, type GameState } from './session';

/** A staff as a live game needs it: who it is, the mix it has seen its opponent call, and its film read (cached per game). */
export interface LiveStaff {
  staff: TeamStaff;
  /** The other team's play mix as this staff knows it (the league's `mix` for that team). */
  opponentMix: Readonly<Record<string, number>>;
  /** Film read once a game (it doesn't change during it): `callCounter`'s memo. */
  memo?: CounterMemo;
  /** The league's win-probability and expected-points models (src/league/adapt/wp.ts): fourth down by ΔWP once ready, as in its simmed games. */
  wp?: { model: WpModel; ep: EpModel };
  /** How fast the league's two sides learn (src/league/adapt/speed.ts), when not Normal. */
  rates?: AdaptRates;
}

/** The AI offense's call: the book entry, the engine play id, and the layer that runs it (as a league game compiles it). */
export interface StaffPlay {
  entry: BookEntry;
  playId: string;
  layer: DeepPartial<LayeredConfig>;
  /** The seed the layer was compiled with (the play log's `layerSeed`, so the snap replays). */
  layerSeed: number;
}

/** Salts on the snap's seed, one per decision (as match.ts salts its snap seed). */
export const STAFF_SALT = { offense: 13, defense: 7, fourth: 1, try: 1 } as const;

/** The snap's situation as the staff reads it: a try is its own situation (scored in points), else the drive. */
export function situationOfGame(g: Pick<GameState, 'series' | 'try'>): { sit: Situation; sk?: string } {
  const d = g.series.drive;
  if (g.try?.option) return { sit: { down: 1, distance: d.yardsToGoal, yardsToGoal: d.yardsToGoal }, sk: TRY_SITUATION };
  return { sit: { down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal } };
}

const seedOf = (g: GameState, salt: number): number => Math.imul(playSeed(g), salt) >>> 0;

/** The game's clock as the staff's fourth-down and try calls read it (no clock: the score alone). */
export const contextOf = (g: GameState, cfg: ResolvedConfig): CallContext => (g.clock ? callContext(g.clock, cfg) : { secondsLeft: null });

/** The staff's play for this snap, from its book. */
export function staffPlay(s: LiveStaff, g: GameState, base: GameConfig): StaffPlay {
  const { sit, sk } = situationOfGame(g);
  const seed = seedOf(g, STAFF_SALT.offense);
  const call = callProgram(s.staff, sit, base, seed, DEFAULT_CALLER_CONFIG, sk);
  return { entry: call.entry, playId: call.entry.program.id, layer: call.layer, layerSeed: (seed ^ 0x2545f491) >>> 0 };
}

/** The staff's defensive call against the offense lined up as `offense` (its layer: the play's formation is what the package reads). */
export function staffDefense(s: LiveStaff, g: GameState, base: GameConfig, offense: DeepPartial<LayeredConfig> = {}): DefenseCall {
  const { sit, sk } = situationOfGame(g);
  return callCounter(s.staff, sit, base, offense, s.opponentMix, seedOf(g, STAFF_SALT.defense), DEFAULT_CALLER_CONFIG, (s.memo ??= counterMemo()), sk);
}

/** The staff's fourth-down call: go, punt or field goal (the engine's chart with its risk is the prior). */
export function staffFourth(s: LiveStaff, g: GameState, cfg: ResolvedConfig): FourthDownCall {
  const off = g.series.drive.offense, t = g.clock?.timeouts;
  const w = s.wp ? { model: s.wp.model, ep: s.wp.ep, ...(t ? { timeouts: [t[off], t[off === 0 ? 1 : 0]] as const } : {}) } : undefined;
  return callFourth(s.staff, g.series, cfg, contextOf(g, cfg), seedOf(g, STAFF_SALT.fourth), undefined, undefined, w).call;
}

/** The staff's XFL try: an index into `tryOptions` (the engine's pick is the prior). */
export function staffTry(s: LiveStaff, g: GameState, cfg: ResolvedConfig): number {
  const series = g.try ? g.try.after : g.series;
  return Math.max(0, callTry(s.staff, series, cfg, contextOf(g, cfg), seedOf(g, STAFF_SALT.try)).index);
}

/** The staff as the game screen's AI brain (`AiCaller` in session.ts): plays, defenses, fourth downs and tries. */
export function staffCaller(s: LiveStaff): AiCaller {
  return {
    play: (g, base) => staffPlay(s, g, base),
    defense: (g, base, offense) => staffDefense(s, g, base, offense),
    fourth: (g, cfg) => staffFourth(s, g, cfg),
    tryPick: (g, cfg) => staffTry(s, g, cfg),
  };
}

/**
 * The staff of team `them` for a franchise game against `you`: its staff from the league world (the saved league's,
 * else a new adaptive league's: the standard book, no film yet) and your team's play mix as its film knows it.
 * Null in a standard league (no staffs): the engine's callers decide, as in its simmed games.
 */
export function liveStaffOf(state: FranchiseState, you: TeamId, them: TeamId): LiveStaff | null {
  const saved = leagueOf(state);
  const world = { ...(saved ?? worldOf(state)), franchise: state }, adapt = adaptInUse(world), learning = learningNow(world);
  const own = adapt?.staffs[them], staff = own && withLearning(own, learning);
  return adapt && staff ? { staff, opponentMix: adapt.mix[you] ?? {}, ...(adapt.wp ? { wp: { model: adapt.wp, ep: adapt.ep } } : {}), ...(isNormal(ratesOf(state)) ? {} : { rates: ratesOf(state) }) } : null;
}

/** Your team's staff with your own snaps' film (src/league/livefilm.ts): what calls your plays in sims, and the Coach's suggestion. */
export function yourCoachOf(state: FranchiseState, you: TeamId, them: TeamId): TeamStaff | null {
  const s = liveStaffOf(state, them, you);
  if (!s) return null;
  // His staff has studied the years behind it, your season games with them; this year's tape isn't in it yet.
  const films = liveFilmsOf(state)?.[you], now = String(state.clock.year);
  return withLiveFilm(s.staff, films && { ...untaped(films), ...(films[now] ? { [now]: films[now] } : {}) }, state.clock.year);
}

/** The league's expected-points model (its film), what a live game's snaps are measured with; none before a league has one. */
export function epOf(state: FranchiseState): EpModel | null {
  const saved = leagueOf(state), ep = saved && adaptInUse({ ...saved, franchise: state })?.ep;
  return ep && Object.keys(ep).length ? ep : null;
}
