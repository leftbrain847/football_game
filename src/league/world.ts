/**
 * A league that runs itself: a franchise (every team AI-run), its history and the careers of the players in it.
 * `simYear` plays a season (every snap by the engine), writes it into the history, then runs the offseason
 * (offseason.ts). Pure and seeded: the same world simmed the same number of years is the same, bit for bit.
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_FRANCHISE_CONFIG, type FranchiseConfig } from '../franchise/config';
import { ageOf, fullName, overall } from '../franchise/player';
import type { Contract, FranchiseState, Player, PlayerId } from '../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig, type LeagueSimConfig } from './config';
import { calledSchemes } from './called_scheme';
import { physicsKey, standardPhysics } from './physics_change';
import { practiceChosen, practiceConfig } from './sandbox/practice';
import { isAsk, practicingTraits, traitKey, type Dealt, type Practiced } from './trait_practice';
import type { TraitState } from './usage/traits';
import type { EpModel } from './adapt/epa';
import { newLearning } from './learning/config';
import { adaptInUse, classicTape, idleStudy, learningNow, withExtras, type LearningNow, type LearningState } from './learning/state';
import { changeDue, changeOn, changing, labStands } from './learning/change';
import { matrixAhead, matrixBench, matrixSummer, type TrySnap } from './learning/matrix';
import { metBy, staleAt, teamTape } from './learning/film';
import type { Tape } from './match';
import { bootDue, seasonBooting, seasonEp, type EpLearning, type SeasonBoot } from './ep_bootstrap';
import { DEFAULT_ONE_EP, epRulesKey } from './adapt/ep_table';
import { addCareers, isNotable, packKicks, retiredEntry, summarize, type CareerTotals, type HallEntry, type SeasonSummary } from './history';
import { aiTrades, developAll, freeAgency, freeAgents, rebuildDepthCharts, retirements, runDraft, tradeModelsOf } from './offseason';
import { addRecords, learnedAt, playSeason, rankTeams, type Coaching, type LeagueSeason, type WeekStep } from './season';
import { inSeasonDepth, withCharts } from './usage/inseason';
import { depthMoments, depthMoves } from './usage/notes';
import type { Tendencies } from '../../engine/src';
import { leaguePrefs, withFieldPrefs } from './adapt/prefs';
import { addMoments, careerFollowSet, letGoIn } from '../franchise/career/record';
import { whereIs } from '../franchise/roster';
import { trimFilm } from './film';
import { learnMoved } from './moved_snaps';
import { healOffseason, healedMoments, injuryMoments, withInjuries } from './injury';
import { evolveSchemes, schemeCounts, type SchemeMove } from './adapt/scheme';
import { capHit, capSpace, DEFAULT_CONTRACT_CONFIG, lastYearOf, marketOf, minSalary, percentileOf, veteranContract, withContracts, type WorthFn } from '../franchise/contracts';
import { capCuts, expireContracts, settle, tradeFits, type DealCall, type Step, type SummerCalls } from './cap';
import { answerFor, DEFAULT_STAY_CONFIG, stayFacts, withStayBook, type StayAnswer, type StayRules } from './mind/stay';
import { taughtGain } from './develop';
import { DEFAULT_MENTOR_CONFIG, earnedLabel, lessonsOf, withCoaches, withLessons, type Coaches, type Taught } from './mind/mentor';
import { countWeek, countsWeeks, heldMen, holdSpots, settleVows, vowsAfterSigning, wordReader, wordRules, wordTerms } from './mind/word';
import { coachesArrive, coachingYear, DEFAULT_COACHING_CONFIG, emptyCoaching, jobNow, type CoachingLife } from './mind/coaching';
import { addToLedger, emptyLedger, injuryMoves, openingCharts, withMoves, type Ledger, type Transaction } from './transactions';
import { DEFAULT_DEFENSE_EVO } from './adapt/defense_evo_config';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, newAdaptState, type AdaptConfig, type AdaptOffseasonOptions, type AdaptState, type PracticeMemo } from './adapt/learn';
import { isNormal, rateAt, ratesOf, type AdaptRates } from './adapt/speed';
import type { TeamId } from '../franchise/types';
import { POSITIONS, type Position } from '../franchise/positions';
import type { DraftPick } from '../franchise/draft';
import { DEFAULT_TRADE_CONFIG, DEFAULT_TRADE_MODELS, type TradeModels } from '../franchise/trade';
import type { DealsAt, HeightPrefs, SummerFeed, UsageAdvice } from './offseason';
import { DEFAULT_USAGE_CONFIG, physicsPractice, type UsageConfig } from './usage/config';
import { heightKeyAt, learnUsage, pruneUsage, withUsageLog, type UsageMove, type UsageState } from './usage/learn';
import { usageLine, usageModel, type UsageModel } from './usage/model';
import { usageDepthCharts } from './usage/depth';
import { agedLiveFilm, liveFilmsOf, staffsWithLiveFilm } from './livefilm';
import { DEFAULT_ADJUSTED_CONFIG, type AdjustedConfig } from './adjusted/config';
import { measureRun, rulesKey } from './adjusted/measure';
import { seasonOfSums, withSeason, type AdjustedState } from './adjusted/model';
import { deskWeek, deskYear, lostYear, orWithout } from './writer/desk';
import { WRITER_PARTS } from './writer/parts';
import { bookOf, writerOn } from './writer/store';
import { summerStep } from './decide/steps';
import { hisChart, keepChart } from './decide/chart';
import type { SummerAsk } from './decide/types';

/** How varied the books are: distinct plays in use, the mean book, and how alike two books are on average (0–1). */
export function bookStats(a: AdaptState): { distinct: number; meanBook: number; overlap: number; invented: number; base: number } {
  const books = Object.values(a.staffs).map((s) => new Set(s.book.map((e) => e.program.id)));
  const all = new Set(books.flatMap((b) => [...b]));
  let pairs = 0, sum = 0;
  for (let i = 0; i < books.length; i++) for (let j = i + 1; j < books.length; j++) {
    const A = books[i]!, B = books[j]!, inter = [...A].filter((x) => B.has(x)).length;
    sum += inter / (A.size + B.size - inter || 1); pairs++;
  }
  const inUse = [...all];
  return { distinct: all.size, meanBook: books.reduce((x, b) => x + b.size, 0) / Math.max(1, books.length), overlap: pairs ? sum / pairs : 1, invented: inUse.filter((id) => !id.startsWith('base.')).length, base: inUse.filter((id) => id.startsWith('base.')).length };
}

export interface LeagueWorld {
  kind: 'league-world';
  version: number;
  franchise: FranchiseState;
  history: SeasonSummary[];
  /** Careers of players still in the league. */
  careers: Record<PlayerId, CareerTotals>;
  /** Notable players who retired. */
  hall: HallEntry[];
  /** Men you followed who retired short of the hall: their entry, so their story can still be read. Absent until there is one. */
  kept?: HallEntry[];
  /** Passing it down (mind/mentor.ts), written only with the switch on: who each teacher in the league, coaching, or remembered (`hall`, `kept`) has taught, and each team's coaches who used to play for it. */
  taught?: Taught;
  coaches?: Coaches;
  /** Former players who coach, and what they did in it (mind/coaching.ts), written only with its switch on. */
  coaching?: CoachingLife;
  /** Free agents: seasons in a row nobody signed them. */
  unsigned: Record<PlayerId, number>;
  /** The commissioner's rulebook: overrides on the engine's game (rules, physics, bodies), from the next game played on. */
  rules: DeepPartial<GameConfig>;
  /** The adaptive league (staffs that learn, invent and copy), or null: every team plays the engine's standard book. */
  adapt: AdaptState | null;
  /**
   * The new system's own memory (./learning/state.ts, docs/decisions/new_learning.md), once the league has had a summer on
   * it. `adapt` stays classic's, whichever makes the calls (`adaptInUse`). Absent: the league has never learned by it.
   */
  adaptNew?: LearningState;
  /**
   * One expected-points source (./ep_bootstrap.ts): the coming season's start (the game it is about, the bootstrap's
   * samples by situation: about 100 pairs of numbers), kept so nothing works it out twice. Absent: off, or not worked out yet.
   */
  ep?: SeasonBoot & { year: number };
  /** What this season's practice says the league's house rules pay for (./trait_practice.ts), worked out and kept like `ep`; absent with no house rules. */
  traits?: TraitState;
  /** The same for the physics the league changed (./physics_change.ts, docs/decisions/physics_practice.md); absent with the standard ones. */
  physicsTraits?: TraitState;
  /** The newest seasons' transactions and weekly depth charts (transactions.ts); absent in a world from before them. */
  ledger?: Ledger;
  /**
   * Each player's own record of his AI decisions over his career (engine `Tendencies`: per decision and option, tries
   * and summed EPA in hundredths; config/learning.ts), players still in the league only. His next games read it, so
   * what has worked for him leans what he picks. Absent in a world from before it: everyone starts from the model.
   */
  tendencies?: Record<PlayerId, Tendencies>;
  /**
   * An adaptive league's film of who played where (src/league/usage): each player's evidence by slot, bodies, each
   * position's worth, rotation lines, the men each position used, and the newest seasons' moves and learned numbers.
   * Absent (a new league, or one from before it): depth charts, rotation and value are today's rules.
   */
  usage?: UsageState;
  /**
   * Adjusted overall (src/league/adjusted, docs/decisions/adjusted_overall.md): what each attribute was measured to be
   * worth at each position, season by season. The commissioner's view only: no staff reads it. Absent until the league
   * is first measured (`measured`); from then on every offseason measures the league again (`afterSeason`).
   */
  adjusted?: AdjustedState;
}

export const LEAGUE_WORLD_VERSION = 1;

export function newWorld(franchise: FranchiseState, o: { adaptive?: boolean } = {}, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): LeagueWorld {
  // Every rostered player has a deal (a franchise from before contracts gets them here).
  const f = rebuildDepthCharts(withContracts({ ...franchise, userTeamId: null }));
  return { kind: 'league-world', version: LEAGUE_WORLD_VERSION, franchise: f, history: [], careers: {}, hall: [], unsigned: {}, rules: {}, adapt: o.adaptive ? newAdaptState(f, acfg) : null };
}

/** Turn the adaptive league on (every staff starts from the standard book) or off. */
export const setAdaptive = (w: LeagueWorld, on: boolean, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): LeagueWorld =>
  ({ ...w, adapt: on ? (w.adapt ?? newAdaptState(w.franchise, acfg)) : null });

/** An adaptive league's coaching for a season; each staff with its team's live film (src/league/livefilm.ts: the snaps you played). */
/**
 * `game`: the season's game config with the league's rules merged in (`ruled.game`). With one expected-points source on
 * in it (`oneEp`, ./adapt/ep_table.ts), the season's model is `seasonEp`: the league's film of this game plus the
 * season's kept start (`start`: the season's own, else the world's, `epStartOf`). This only reads: the bootstrap sim is
 * run by `withEpStart`, once. Without `game`, or off: `adapt.ep` as ever.
 */
export const epStartOf = (w: LeagueWorld, game: GameSimConfig): SeasonBoot | undefined => {
  const e = w.ep;
  return e && e.year === w.franchise.clock.year && e.key === epRulesKey(game.engine) ? e : undefined;
};

/**
 * The practice games the league already played under these rules, in an earlier season: what they showed is about the
 * rules, so while the league's own film is still thin (a small or short league can stay under `bootstrap.untilSnaps`
 * for years) they go on to the coming season and are not played again. Undefined: none under these rules, or the
 * film is enough without them.
 */
const epCarried = (w: LeagueWorld, game: GameSimConfig): LeagueWorld['ep'] | undefined => {
  const e = w.ep;
  return e && e.key === epRulesKey(game.engine) && Object.keys(e.boot).length > 0 && bootDue(adaptInUse(w), game) ? { ...e, year: w.franchise.clock.year } : undefined;
};

/**
 * The world with its coming season's expected-points start worked out and kept (`LeagueWorld.ep`), when one
 * expected-points source is on and the league is adaptive; the world itself otherwise, or when it already holds this
 * year's for these rules. Every host calls it before the season's first game (`simYear`, the runner's `startYear`, the
 * long run, `measuring`) and `afterSeason` calls it for the year to come, so a saved world carries it.
 */
export function withEpStart(w: LeagueWorld, game: GameSimConfig): LeagueWorld {
  const run = epStarting(w, game);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

/** Would `withEpStart` have to run the bootstrap sim for this world's coming season? Cheap: reads only. */
export const epStartDue = (w: LeagueWorld, game: GameSimConfig): boolean =>
  !!w.adapt && (game.oneEp ?? DEFAULT_ONE_EP).enabled && !epStartOf(w, game) && !epCarried(w, game) && bootDue(adaptInUse(w), game);

/**
 * `withEpStart` a step at a time: each `next()` plays one bootstrap game and yields how far the sim is (none when no
 * sim is needed); the return value is `withEpStart`'s world. For a screen that stays alive while it runs. `played`:
 * the sim's result when the caller ran its games itself (`seasonBooting`).
 */
export function* epStarting(w: LeagueWorld, game: GameSimConfig, played?: EpModel): Generator<EpLearning, LeagueWorld, void> {
  if (!w.adapt || !(game.oneEp ?? DEFAULT_ONE_EP).enabled || epStartOf(w, game)) return w;
  const carried = epCarried(w, game);
  if (carried) return { ...w, ep: carried };
  const b = yield* seasonBooting(w.franchise, adaptInUse(w), game, undefined, played);
  return { ...w, ep: { key: b.key, boot: b.boot, year: w.franchise.clock.year } };
}

/** The practice that is about the rules now in force, whichever season it was for. */
export const traitsOf = (w: Pick<LeagueWorld, 'traits' | 'rules'>): TraitState | undefined => (w.traits && w.traits.key === traitKey(w.rules) ? w.traits : undefined);
/** The same for the physics in force. */
export const physicsTraitsOf = (w: Pick<LeagueWorld, 'physicsTraits' | 'rules'>): TraitState | undefined => (w.physicsTraits && w.physicsTraits.key === physicsKey(w.rules) ? w.physicsTraits : undefined);

/** What the world's staffs have to practice before its coming season, in the order they do: every season a change stands, what it rewards moves as the staffs learn to play for it. */
function toPractice(w: LeagueWorld, cfg: Pick<LeagueSimConfig, 'traits'>): Practiced[] {
  if (!w.adapt || !DEFAULT_USAGE_CONFIG.enabled || !(cfg.traits?.enabled ?? DEFAULT_USAGE_CONFIG.traits.enabled)) return [];
  const year = w.franchise.clock.year;
  return [...(traitKey(w.rules) !== null && traitsOf(w)?.year !== year ? ['rules' as const] : []), ...(physicsKey(w.rules) !== null && physicsTraitsOf(w)?.year !== year ? ['physics' as const] : [])];
}

/** Would `practicing` have to run for this world's coming season? Cheap: reads only. */
export const practiceDue = (w: LeagueWorld, cfg: Pick<LeagueSimConfig, 'traits'> = DEFAULT_LEAGUE_SIM_CONFIG): boolean =>
  toPractice(w, cfg).length > 0 || (!!w.adapt && ((l) => !!l?.change.enabled && changeDue(w, l))(newLearning(w.franchise)));
/** What they practice first: what a page says before the first step. */
export const firstPractice = (w: LeagueWorld, cfg: Pick<LeagueSimConfig, 'traits'> = DEFAULT_LEAGUE_SIM_CONFIG): Practiced | 'trial' => toPractice(w, cfg)[0] ?? 'trial';

/** The most snaps of practice without a word to the page running it. */
const PRACTICE_QUIET = 10;

/** The world with its teams' practice under the house rules, then under the physics it changed, kept (`LeagueWorld.traits`, `physicsTraits`): a step at a time, as `epStarting`. */
export function practicing(w: LeagueWorld, cfg?: LeagueSimConfig): Generator<EpLearning, LeagueWorld, void>;
/** `dealt`: the practice's games are asked for in place of being played here (`practicingTraits`): for a host with workers. */
export function practicing(w: LeagueWorld, cfg: LeagueSimConfig, dealt: boolean): Dealt<EpLearning, LeagueWorld>;
export function* practicing(w: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, dealt = false): Dealt<EpLearning, LeagueWorld> {
  for (const what of toPractice(w, cfg)) w = yield* practicingOne(w, cfg, what, dealt);
  const learning = w.adapt ? newLearning(w.franchise) : undefined;
  return learning?.change.enabled && changeDue(w, learning) ? yield* changing(w, learning, cfg, ruledOf(w, cfg), coachingOf(w, ruledOf(w, cfg).game), dealt) : w;
}

function* practicingOne(w: LeagueWorld, cfg: LeagueSimConfig, what: Practiced, dealt: boolean): Dealt<EpLearning, LeagueWorld> {
  const physics = what === 'physics', settings = physics ? physicsPractice(cfg.traits) : { ...practiceConfig(practiceChosen(w.franchise), DEFAULT_USAGE_CONFIG.traits), ...cfg.traits }, ruled = ruledOf(w, cfg), run = practicingTraits({ franchise: w.franchise, ruled, rules: w.rules, ...(physics ? { plain: ruledOf({ rules: standardPhysics(w.rules) }, cfg).game.engine } : {}), coaching: coachingOf(w, ruled.game), tendencies: w.tendencies, before: physics ? physicsTraitsOf(w) : traitsOf(w) }, w.franchise.clock.year, settings, what, dealt);
  let told = 0, quiet = 0;
  let r = run.next();
  for (;; r = run.next()) {
    while (!r.done && isAsk(r.value)) r = run.next(yield r.value);
    if (r.done) return r.value ? { ...w, [physics ? 'physicsTraits' : 'traits']: traitsAt(r.value, physics ? w.physicsTraits : w.traits, ratesOf(w.franchise)) } : w;
    const pct = Math.floor((r.value as number) * 100);
    // Told when the share moves, and every few snaps when it does not (a rule that seldom pays practices past its
    // share): a page that runs this stays alive, and its Stop works.
    if (pct > told || ++quiet >= PRACTICE_QUIET) { told = pct; quiet = 0; yield { done: pct, games: 100, traits: what }; }
  }
}

/**
 * What a season's practice changes in what each position is wanted for, at its side's speed (./adapt/speed.ts): a side
 * that learns slowly moves part of the way from what it wanted (`before`: the last practice, under these rules or the
 * ones before them; none, nothing), one that doesn't learn stays there. The sums the next practice adds to stay whole.
 * At Normal or faster: `found` itself.
 */
export function traitsAt(found: TraitState, before: TraitState | undefined, rates: AdaptRates): TraitState {
  if (rates.offense >= 1 && rates.defense >= 1) return found;
  const whole: TraitState['whole'] = {}, by: TraitState['by'] = {}, mix = (r: number, a = 0, b = 0): number => (r >= 1 ? b : a + r * (b - a));
  for (const pos of POSITIONS) {
    const r = rateAt(rates, pos), w = mix(r, before?.whole[pos], found.whole[pos]);
    if (w) whole[pos] = w;
    const old = before?.by[pos], now = found.by[pos], out: NonNullable<TraitState['by'][Position]> = {};
    for (const k of new Set([...Object.keys(old ?? {}), ...Object.keys(now ?? {})] as (keyof typeof out)[])) {
      const a = old?.[k], b = now?.[k], v = mix(r, a?.w, b?.w);
      if (v) out[k] = { w: v, mean: (r > 0 ? b ?? a : a ?? b)!.mean };
    }
    if (Object.keys(out).length) by[pos] = out;
  }
  return { ...found, whole, by };
}

/** Everything a season's first game needs worked out and kept: its expected-points start, then the teams' practice. Every host's one call. */
export function withSeasonStart(w0: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): LeagueWorld {
  const run = practicing(withEpStart(w0, ruledOf(w0, cfg).game), cfg);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

export function coachingOf(w: LeagueWorld, game?: GameSimConfig, start?: SeasonBoot): Coaching | undefined {
  const a = adaptInUse(w), learning = learningNow(w, a, game?.engine);
  return a ? { staffs: staffsWithLiveFilm(a.staffs, liveFilmsOf(w.franchise), w.franchise.clock.year), mix: a.mix, ep: game && (game.oneEp ?? DEFAULT_ONE_EP).enabled ? seasonEp(a, start ?? epStartOf(w, game), epRulesKey(game.engine)) : a.ep, ...(a.wp ? { wp: a.wp } : {}), ...(DEFAULT_USAGE_CONFIG.enabled ? { usage: true } : {}), ...(w.usage && Object.keys(w.usage.rot).length ? { rot: w.usage.rot } : {}), ...(isNormal(ratesOf(w.franchise)) ? {} : { rates: ratesOf(w.franchise) }), ...(learning ? { learning } : {}) } : undefined;
}

/**
 * The usage settings a league config plays under: the defaults, with the config's own one worth where it states it
 * (`LeagueSimConfig.oneWorth`: a season made again from its snapshot). Nothing stated: `base` itself.
 */
export const usageConfigOf = (cfg: Pick<LeagueSimConfig, 'oneWorth'>, base: UsageConfig = DEFAULT_USAGE_CONFIG): UsageConfig => (cfg.oneWorth ? { ...base, oneWorth: { ...cfg.oneWorth } } : base);

/** The staffs' model of the usage film (each team's trust from its staff; the rules lab's record as a new league's prior). */
export const usageModelOf = (w: LeagueWorld, ucfg: UsageConfig = DEFAULT_USAGE_CONFIG): UsageModel =>
  usageModel(w.usage, { ...(w.adapt ? { trust: Object.fromEntries(Object.entries(adaptInUse(w)!.staffs).map(([t, s]) => [t, s.style.trust])) } : {}), ...(traitsOf(w) ? { traits: traitsOf(w) } : {}), ...(physicsTraitsOf(w) ? { physicsTraits: physicsTraitsOf(w) } : {}), ...(labStands(w) ? { franchise: w.franchise } : {}) }, ucfg);

/**
 * What runs after each regular-season week (`playSeason`'s and the runner's step): an adaptive league's staffs change
 * their depth charts from the film (src/league/usage/inseason.ts), none for a standard league or with usage off; and
 * the writer who covers the person's team writes his week up (./writer/desk.ts), with his switch on.
 */
export function weekStep(w: LeagueWorld, cfg: Pick<LeagueSimConfig, 'inSeason' | 'oneWorth' | 'writer' | 'stay' | 'word'> = DEFAULT_LEAGUE_SIM_CONFIG, base0: UsageConfig = DEFAULT_USAGE_CONFIG): WeekStep | undefined {
  const staffs = depthStep(w, cfg, base0);
  // A promised man's week is counted on the week's own charts, so before the staffs change them for the next (mind/word.ts).
  const charts: WeekStep | undefined = wordRules(cfg) && countsWeeks(w.franchise) ? (s, before) => { const n = countWeek(w.franchise, s); return staffs ? staffs(n, before) : n; } : staffs;
  // The writer's week goes last: he reads the charts the staffs have just changed, and nothing reads him.
  // No book, no writer: a league nobody's team is covered in has no step of his.
  return writerOn(cfg) && bookOf(w.franchise) ? (s, before) => { const played = charts ? charts(s, before) : s; return orWithout(played, () => deskWeek(w, before, played, WRITER_PARTS)); } : charts;
}

function depthStep(w: LeagueWorld, cfg: Pick<LeagueSimConfig, 'inSeason' | 'oneWorth'>, base0: UsageConfig): WeekStep | undefined {
  const base = usageConfigOf(cfg, base0);
  const ucfg: UsageConfig = cfg.inSeason ? { ...base, inSeason: { ...base.inSeason, ...cfg.inSeason } } : base;
  if (!w.adapt || !ucfg.enabled || !ucfg.inSeason.enabled) return undefined;
  const input = { franchise: w.franchise, usage: w.usage, traits: traitsOf(w), physicsTraits: physicsTraitsOf(w), trust: Object.fromEntries(Object.entries(adaptInUse(w)!.staffs).map(([t, st]) => [t, st.style.trust])) };
  return (s) => inSeasonDepth({ ...input, his: hisChart(w.franchise) }, s, ucfg);
}

/**
 * The trade model the league's staffs weigh a trade by, for anything outside the offseason that weighs one against
 * them (the trade sheet): with one worth on and film to read, the trade model's fit plus each team's film points for
 * the man (`tradeModelsOf`), the model the staffs' own offseason trades use; otherwise the trade model as it is.
 */
export function leagueTradeModels(w: LeagueWorld, ucfg: UsageConfig = DEFAULT_USAGE_CONFIG): TradeModels {
  if (!w.adapt || !w.usage || !ucfg.enabled || !ucfg.oneWorth.enabled) return DEFAULT_TRADE_MODELS;
  const model = usageModelOf(w, ucfg);
  if (model.seasons <= 0) return DEFAULT_TRADE_MODELS;
  return tradeModelsOf({ worth: model.worth, points: (t, p, pos) => model.attrPoints(t, pos, p) });
}

/**
 * Each team's film points for every prospect in `pool` and for its own men (active, practice squad and reserve), as the draft
 * carries them (`DraftState.usagePoints`, `UsageConfig.oneWorth`): `attrPoints` at the man's own position, the number
 * re-signing, free agency and trades read too; zeros left out. A board prices a prospect by them (held to
 * `oneWorth.maxDraftPoints`) and reads his role by them; the cut after the draft keeps by them.
 */
export function draftPoints(model: UsageModel, s: FranchiseState, pool: readonly PlayerId[]): Record<TeamId, Record<PlayerId, number>> {
  return Object.fromEntries(s.league.teams.map((t) => {
    const out: Record<PlayerId, number> = {};
    for (const id of [...pool, ...(s.rosters[t.id]?.active ?? []), ...(s.rosters[t.id]?.practice ?? []), ...(s.rosters[t.id]?.reserve ?? [])]) {
      const p = s.players[id];
      if (!p) continue;
      const v = model.attrPoints(t.id, p.position, p);
      if (v) out[id] = v;
    }
    return [t.id, out];
  }));
}

/** The offseason after `season`, from the season's final state to the next season's opening day. */
export function offseason(w: LeagueWorld, season: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, model?: UsageModel, draft: SummerFeed = {}): { world: LeagueWorld; moves: SeasonSummary['moves']; usageMoves?: UsageMove[] } {
  // An adaptive league's staffs value the bodies their film says win (this season's film included).
  // With the usage film (src/league/usage), every position's bodies too, not only the carriers'.
  const learned = learningNow(w, adaptInUse(w), ruledOf(w, cfg).game.engine);
  const carried = w.adapt ? leaguePrefs(adaptInUse(w)!.staffs, learned?.config.film.enabled ? (t) => teamTape(season.tape, t, learned, staleAt(acfg.keepOnRuleChange, ratesOf(w.franchise))) : season.tape, acfg.prefs, ratesOf(w.franchise).offense) : undefined;
  // One worth (`UsageConfig.oneWorth`): the film's points for a man go into his overall in the draft and free agency,
  // so the same film's value multipliers (bodies, heights, ratings) are not also handed to them. Classic still hands them
  // the ball carriers' own, so a carrier's weight counts twice; the new system doesn't.
  const one = !!model && model.seasons > 0 && model.cfg.oneWorth.enabled;
  const prefs = carried && model && model.seasons > 0 && !one ? withFieldPrefs(carried, Object.fromEntries(w.franchise.league.teams.map((t) => [t.id, model.bodyPrefs(t.id, cfg.game.weightBinLb)])), acfg.prefs) : one && changeOn(w) ? undefined : carried;
  const year = season.year + 1;
  let f: FranchiseState = { ...w.franchise, clock: { year, phase: 'offseason', week: 0 } };
  // The offseason heals: most injuries are gone by camp; the longest carry into the new season.
  const hurt = f;
  f = healOffseason(f, cfg.game.injury);
  f = addMoments(f, healedMoments(hurt, f, cfg.game.injury));
  // With `cfg.mentor` on, older men teach the young ones at their position (mind/mentor.ts), by the rosters the season ended with.
  const M = cfg.mentor ?? DEFAULT_MENTOR_CONFIG, lessons = M.enabled ? lessonsOf(f, year, w.coaches, M) : undefined;
  const raw = f.players;
  f = developAll(f, cfg, fcfg, lessons);
  let taught: Taught = w.taught ?? {};
  if (lessons) {
    taught = withLessons(taught, raw, lessons, new Map([...lessons].map(([id, l]) => [id, taughtGain(raw[id]!, year, f.seed, l.share, cfg.aging)])), year);
    const earned = earnedLabel(taught, f.players, M);
    if (earned.length) f = { ...f, players: { ...f.players, ...Object.fromEntries(earned.map((id) => [id, { ...f.players[id]!, traits: [...f.players[id]!.traits, 'mentor' as const] }])) } };
  }
  // The hall of fame's retirees and the men you followed keep their career moments and the follow; everyone else's go.
  const inHall = (p: Player): boolean => { const c = w.careers[p.id]; return !!c && isNotable(c, cfg); };
  const followed = careerFollowSet(f);
  // Each step's roster moves are settled against the cap and logged (cap.ts); without contracts, just logged.
  const C = cfg.contracts, moves: Transaction[] = [];
  // What was promised for the season is settled by it before anyone retires or moves (`cfg.word`, mind/word.ts).
  const W = C ? wordRules(cfg) : null;
  if (W) f = settleVows(f, season, W);
  // What teams are known for is read here too: a man traded away who retires this summer takes his record with him.
  const wordSrc = { franchise: f, ledger: w.ledger, season: season.year };
  const step = (before: FranchiseState, after: FranchiseState, kind: Step): FranchiseState => {
    const x = settle(before, after, year, kind, C ?? DEFAULT_CONTRACT_CONFIG);
    moves.push(...x.moves);
    return C ? x.state : after;
  };
  const r = retirements(f, w.unsigned, cfg, fcfg, (p) => inHall(p) || followed.has(p.id));
  f = step(f, r.state, 'other');
  let coaches: Coaches = w.coaches ?? {};
  if (lessons) {
    const from = new Map(Object.values(w.franchise.rosters).flatMap((x) => [...x.active, ...x.reserve].map((id) => [id, x.teamId] as const)));
    coaches = withCoaches(coaches, r.retired.map((p) => ({ player: p, team: from.get(p.id) ?? null })), taught, year, M);
  }
  const careers = { ...w.careers }, hall = [...w.hall], kept = [...(w.kept ?? [])];
  /** A man without a league game to his name: he left from wherever he was. */
  const noCareer = (p: Player): CareerTotals => { const last = whereIs(w.franchise, p.id)?.teamId; return { gp: 0, seasons: 0, first: season.year, last: season.year, line: {}, teams: last ? [last] : [] }; };
  // With `cfg.coaching` on, the best of them go on to run a side or a team (mind/coaching.ts).
  const K = cfg.coaching ?? DEFAULT_COACHING_CONFIG;
  let coaching: CoachingLife | undefined;
  if (lessons && K.enabled) {
    const coached = new Set(Object.values(coaches).flat().map((c) => c.id));
    const y = coachingYear(w.coaching ?? emptyCoaching(), {
      season: season.year, year, before: w.franchise, records: season.records, taughtBefore: w.taught ?? {}, taught, coaches,
      retired: new Map([...hall, ...kept].filter((e) => coached.has(e.id)).map((e) => [e.id, e] as const).concat(r.retired.map((p) => [p.id, retiredEntry(p, careers[p.id] ?? noCareer(p))] as const))),
      ...(w.adapt ? { styles: Object.fromEntries(Object.entries(adaptInUse(w)!.staffs).map(([t, s]) => [t, s.style])) } : {}),
      starters: cfg.trades.starters, held: draft.team ?? null,
    }, K, acfg.caller);
    coaching = y.life; coaches = y.coaches;
  }
  const job = new Map(Object.entries(coaches).flatMap(([t, cs]) => cs.map((c) => [c.id, t] as const)));
  for (const m of Object.values(coaching?.men ?? {})) { const j = jobNow(m); if (j) job.set(m.id, j.team); }
  /** The team that kept him as a coach, on his entry. */
  const leaves = (p: Player): Pick<HallEntry, 'coach'> => (job.has(p.id) ? { coach: job.get(p.id)! } : {});
  for (const p of r.retired) {
    const c = careers[p.id];
    delete careers[p.id];
    if (c && isNotable(c, cfg)) hall.push({ ...retiredEntry(p, c), ...leaves(p) });
    else if (followed.has(p.id)) {
      kept.push({ ...retiredEntry(p, c ?? noCareer(p)), ...leaves(p) });
    }
  }
  // Who taught whom is kept for men in the league, coaches (they go on adding to it) and the retired the league remembers.
  const told = new Set([...hall, ...kept].map((e) => e.id));
  if (lessons) taught = Object.fromEntries(Object.entries(taught).filter(([id]) => f.players[id] || job.has(id) || told.has(id)));
  // Deals that ended: re-signed if he's valued and fits, else he walks into free agency.
  // An adaptive league's staffs value players by production as well as ratings, positions by what the film says
  // they swing, and size their rosters by it (src/league/usage); with no film these are today's numbers.
  const prior = DEFAULT_TRADE_CONFIG.player.positionWeight;
  // Which heights the film says win at each position, past ratings and weight (`UsageConfig.heights`): none without height film.
  const heights: HeightPrefs | undefined = model && model.seasons > 0 && model.heightFilm && !one ? { prefs: Object.fromEntries(w.franchise.league.teams.map((t) => [t.id, model.heightPrefs(t.id)])), binIn: model.cfg.heights.binIn } : undefined;
  const advice: UsageAdvice | undefined = model && model.seasons > 0 ? {
    worth: model.worth,
    posPoints: (t, pos) => model.cfg.value.faPoints * (model.weights(t)[pos] / prior[pos] - 1),
    targets: model.targets(),
    positionWeight: model.leagueWeights(),
    ...(one ? { worthTo: (t: TeamId, p: Player) => model.worthTo(t, p), points: (t: TeamId, p: Player, pos: Position) => model.attrPoints(t, pos, p) } : {}),
    ...(heights ? { heightPref: (t, p) => heights.prefs[t]?.[heightKeyAt(p.position, p.heightIn, heights.binIn)] ?? 0 } : {}),
  } : undefined;
  // With `cfg.stay` on, each man they want has a say: what he asks, or that he leaves (mind/stay.ts).
  // With `cfg.word` on too, what was promised for the season is settled already, and what a team's word is worth is part of what he weighs.
  const S = cfg.stay ?? DEFAULT_STAY_CONFIG;
  const read = W ? wordReader(wordSrc, W) : null, terms = W ? wordTerms(wordSrc, W) : undefined;
  const stay: StayRules | undefined = S.enabled ? { cfg: S, facts: stayFacts({ franchise: withCharts(w.franchise, season.charts), careers: w.careers, ledger: w.ledger, season: season.year, records: season.records, starters: cfg.trades.starters, ...(read ? { word: (id: PlayerId, t: TeamId) => read(id, t).stay } : {}) }, year) } : undefined;
  let leftTeam: ReadonlyMap<PlayerId, TeamId> | undefined;
  if (C) {
    draft.deals?.({ state: f, year, contracts: C, ...(advice ? { worth: advice.worth } : {}), ...(advice?.worthTo ? { worthTo: advice.worthTo } : {}), ...(stay ? { stay } : {}), retired: r.retired });
    const e = expireContracts(f, year, C, advice?.worth, advice?.worthTo, stay, undefined, draft.summer);
    f = e.state; moves.push(...e.moves);
    if (e.answers) { f = withStayBook(f, year, e.answers); leftTeam = new Map(e.answers.filter((a) => a.outcome === 'left' || a.outcome === 'letGo').map((a) => [a.player, a.team])); }
  }
  // Nor does a man the person cut this past season come back to that team by his staff's hand (my_moves.ts `youCut`).
  const cutByHim = [...letGoIn(f, season.year)].flatMap(([id, teams]) => [...teams].map((t) => [id, t] as const));
  if (cutByHim.length) leftTeam = new Map([...cutByHim, ...(leftTeam ?? [])]);
  if (W) f = vowsAfterSigning(f);
  const vowed = W ? heldMen(f) : undefined;
  // What each team's style is, as it called this season (off: the trade model's own seeded one).
  const called = cfg.trades.calledSchemes ? calledSchemes(season.records, w.history.at(-1) ?? null) : undefined;
  // Worst record first (ties by the season's tiebreakers, reversed); the champion picks last.
  const ranked = rankTeams(f, season, f.league.teams.map((t) => t.id));
  const order = [...ranked].reverse();
  if (season.champion) { order.splice(order.indexOf(season.champion), 1); order.push(season.champion); }
  const posPrefs = advice && model ? Object.fromEntries(f.league.teams.map((t) => [t.id, model.posPrefs(t.id)])) : undefined;
  // Which ratings the film says produce at each position, past overall (src/league/usage, `ratings`): none when off.
  const ratingPrefs = advice && model && model.seasons > 0 && model.cfg.ratings.enabled && !one ? Object.fromEntries(f.league.teams.map((t) => [t.id, model.ratingPrefs(t.id)])) : undefined;
  const points = one && model ? { of: (s: FranchiseState, pool: readonly PlayerId[]) => draftPoints(model, s, pool), max: model.cfg.oneWorth.maxDraftPoints } : undefined;
  // The person's team, when he decides for it (./decide): each step is asked about, or made with what he said.
  const his = summerStep({ calls: draft.summer, open: draft.ask }, year, C ?? DEFAULT_CONTRACT_CONFIG);
  f = step(f, his('roster', f, (h, s) => runDraft(s, order, prefs, cfg.game.weightBinLb, posPrefs, vowed?.size ? { ...draft, hold: [...vowed] } : draft, ratingPrefs, heights, points, cfg.freaks, called, h)), 'draft');
  // Everyone else aged a year already: a player with no experience drafted this year is a rookie from this class.
  const drafted = Object.values(f.players).filter((p) => p.experience === 0 && p.draft?.year === season.year).length;
  f = step(f, his('sign', f, (h, s) => freeAgency(s, order, cfg, fcfg, prefs, acfg.prefs.faPoints, advice, leftTeam, h, terms, vowed)), 'freeAgency');
  let trades = 0;
  f = step(f, his('trade', f, (h, s) => { const t = aiTrades(s, order, cfg, fcfg, C ? (x, sides) => tradeFits(x, sides, year, C) : undefined, advice, called, h, vowed); trades = t.trades.length; return t.state; }), 'trade');
  // Still over the cap: cut down to it.
  if (C) f = step(f, his('cap', f, (h, s) => capCuts(s, year, cfg.trades.starters, C, fcfg.roster, advice?.worthTo, h, vowed)), 'cuts');
  let usageMoves: UsageMove[] | undefined;
  const charts = (): void => { if (model) { const d = usageDepthCharts(f, model, year); f = d.state; usageMoves = d.moves; } else f = rebuildDepthCharts(f); };
  charts();
  // The person's chart, when he sets it himself: as it stood, with the men who left out and the new ones behind.
  const own = hisChart(w.franchise);
  // A man promised a job has it when camp opens: the staff doesn't break the team's word for it. A chart he sets himself is his to keep it with.
  if (W && !own) { const h = holdSpots(f); if (h !== f) { f = h; charts(); } }
  if (own) f = keepChart(withCharts(w.franchise, season.charts), f, own.team);
  const unsigned: Record<PlayerId, number> = {};
  for (const id of freeAgents(f)) unsigned[id] = (w.unsigned[id] ?? 0) + 1;
  const ledger = withMoves(w.ledger ?? emptyLedger(), year, moves, cfg.history.ledgerSeasons ?? 3);
  return { world: { ...w, franchise: { ...f, clock: { year, phase: 'preseason', week: 0 } }, careers, hall, ...(kept.length ? { kept } : {}), unsigned, ledger, ...(lessons ? { taught, coaches } : {}), ...(coaching ? { coaching } : {}) }, moves: { retired: r.retired.length, drafted, trades }, ...(usageMoves ? { usageMoves } : {}) };
}

/** One year: the season, then the offseason. `onWeek` sees each week as it's played (the broadcast). */
export function simYear(w0: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, onWeek?: (s: LeagueSeason) => void, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): LeagueWorld {
  const w = withSeasonStart(w0, cfg);
  const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } };
  const season = playSeason(w.franchise, ruled, onWeek, coachingOf(w, ruled.game), w.tendencies ?? {}, weekStep(w, cfg));
  return afterSeason(w, season, ruled, cfg, fcfg);
}

/** Everything after the last game: the history, careers, the offseason, and (adaptive) the staffs' offseason. */
export function afterSeason(w: LeagueWorld, season: LeagueSeason, ruled: LeagueSimConfig, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, x: AfterSeasonOptions = {}): LeagueWorld {
  const { summary, usage, model, o } = x.before ?? beforeStaffs(w, season, ruled, cfg, fcfg, acfg, { ...(x.draft ? { picks: x.draft } : {}), ...(x.summer ? { summer: x.summer } : {}), ...(x.team ? { team: x.team } : {}) });
  let world = o.world, adapt: SeasonSummary['adapt'];
  if (usage && model) world = { ...world, usage: withUsageLog(pruneUsage(usage, world.franchise.players), usageLine(model, season.year + 1, o.usageMoves ?? [], ruled.game.rotation, world.franchise.league.teams.map((t) => t.id))) };
  if (w.adapt) {
    const config = newLearning(w.franchise), year = season.year + 1;
    // Defensive schemes grow from the offenses each staff faced and the league's best defenses (scheme.ts).
    const allowed = Object.fromEntries(Object.entries(season.records).map(([t, r]) => [t, r.pa / Math.max(1, r.w + r.l + r.t)]));
    const summer = (was: AdaptState, tape: Tape, by: AdaptConfig, game: GameSimConfig, o: AdaptOffseasonOptions) => {
      const a = adaptOffseason(world.franchise, was, tape, year, w.rules, game, by, o), moves: SchemeMove[] = [], own = o.learning?.config.film.enabled ? o.learning : undefined;
      return { ...a, moves, staffs: evolveSchemes(a.adapt.staffs, { games: season.games, allowed, mix: a.adapt.mix, ...(own ? { met: (t: TeamId) => metBy(tape, t, own.config.coaches) } : {}) }, world.franchise.seed, year, acfg.scheme, acfg.caller, moves, ratesOf(w.franchise).defense) };
    };
    const memo: { practice?: PracticeMemo } = x.practice ? { practice: new Map(x.practice) } : {}, idle = idleStudy(acfg, ruled.game), evolves = (ruled.game.defenseEvo ?? DEFAULT_DEFENSE_EVO).enabled;
    // Two memories, one making the calls (./learning/state.ts): the other studies the same season and draws up nothing.
    const kept: LearningState | undefined = config ? w.adaptNew ?? w.adapt : w.adaptNew;
    const old = config ? summer(w.adapt, classicTape(season.tape, evolves), idle.acfg, idle.game, {}) : summer(w.adapt, classicTape(season.tape, evolves), acfg, ruled.game, memo);
    const readied = kept && config?.matrix.enabled ? matrixSummer(kept, { world, tape: season.tape, year, game: ruled.game, config, ...(memo.practice ? { ahead: memo.practice } : {}) }) : kept, learning = learningNow(w, readied, ruled.game.engine);
    const fresh = readied && (learning ? summer(readied, season.tape, acfg, ruled.game, { ...memo, learning }) : summer(readied, season.tape, idle.acfg, idle.game, {}));
    const { staffs, moves, ...a } = learning && fresh ? fresh : old;
    world = { ...world, adapt: { ...old.adapt, staffs: old.staffs }, ...(fresh && readied ? { adaptNew: withExtras({ ...fresh.adapt, staffs: fresh.staffs }, readied) } : {}) };
    // The summer's new coaches bring their football (mind/coaching.ts), after the old staff has studied its season.
    const K = cfg.coaching ?? DEFAULT_COACHING_CONFIG;
    if (K.enabled) world = coachesArrive(world, year, !!(learning && fresh), K, acfg.caller);
    adapt = { ...a.report, books: bookStats(a.adapt), schemes: schemeCounts(K.enabled ? adaptInUse(world)!.staffs : staffs, acfg.caller), ...(acfg.scheme.keepMoves && moves.length ? { schemeMoves: moves } : {}) };
  }
  // Your own snaps' film, a year older (./livefilm.ts): only a league off Normal keeps count.
  if (w.adapt) world = { ...world, franchise: agedLiveFilm(world.franchise) };
  // Each player's decision record takes the season's games; players who left the league leave it.
  const tendencies = recordsAfter(w.tendencies ?? {}, learnedAt(season.learned, w.franchise.players, w.adapt ? ratesOf(w.franchise) : undefined), world.franchise.players);
  // Only the newest seasons keep their full film (film.ts): a long league's save stays small.
  const next: LeagueWorld = { ...world, tendencies, history: trimFilm([...w.history, { ...packKicks(summary), moves: o.moves, ...(adapt ? { adapt } : {}) }], cfg.history.tapeSeasons) };
  // A league that has been measured is measured again every offseason, as it now stands (rosters, staffs, rules).
  const mcfg = cfg.adjusted ?? (w.adjusted ? DEFAULT_ADJUSTED_CONFIG : undefined);
  // One expected-points source: the coming season's start is worked out now and kept, so the saved world carries it.
  const booted = withEpStart(next, ruled.game), done = mcfg ? measured(booted, cfg, mcfg) : booted;
  return writerOn(cfg) ? orWithout(lostYear(done), () => deskYear(w, season, done, WRITER_PARTS)) : done;
}

/** The league's sim settings with its rulebook merged in: what its next games are played with. */
export const ruledOf = (w: Pick<LeagueWorld, 'rules'>, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): LeagueSimConfig =>
  ({ ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } });

/**
 * Measuring the league as it stands for its coming season (src/league/adjusted/measure.ts), a step at a time: each
 * `next()` runs one snap's replays and yields the share done; the return value is the world with the season's weights
 * kept (`LeagueWorld.adjusted`). A season measured again under the same rules is measured on other games and added to
 * what is there. For a screen that stays alive while it runs; `measured` runs it straight through.
 */
export function* measuring(w: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, mcfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): Generator<number, LeagueWorld, void> {
  const ruled = ruledOf(w, cfg), year = w.franchise.clock.year, key = rulesKey(ruled.game, mcfg);
  // Measured already this season under these rules: other games and seeds, added to what is there (a smaller error).
  const had = w.adjusted?.seasons.find((s) => s.year === year && s.key === key);
  const sums = yield* measureRun({ franchise: w.franchise, ruled, coaching: coachingOf(withEpStart(w, ruled.game), ruled.game), tendencies: w.tendencies }, year, mcfg, undefined, had ? had.rounds ?? 1 : 0);
  return { ...w, adjusted: withSeason(w.adjusted, seasonOfSums(sums, year, key), mcfg.keepSeasons) };
}

/** The world with its coming season measured (`measuring`, run to the end). Overseer only: nothing a staff reads changes. */
export function measured(w: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, mcfg: AdjustedConfig = DEFAULT_ADJUSTED_CONFIG): LeagueWorld {
  const run = measuring(w, cfg, mcfg);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

export interface AfterSeasonOptions {
  /**
   * Practice scores worked out ahead for this offseason (`practiceAhead`, as entries of a `PracticeMemo`): the staffs
   * look them up instead of practicing again. The world comes out the same with or without them.
   */
  practice?: readonly (readonly [string, number])[];
  /** What comes before the staffs' own work, when a thread has it worked out already from these same arguments (`summerBench`). */
  before?: ReturnType<typeof beforeStaffs>;
  /** The draft room's picks (src/league/myseason): made as the person made them, the AI the rest. None: the AI's draft. */
  draft?: readonly DraftPick[];
  /** The person's word on the summer (src/league/myseason/summer.ts). None: his staff decides. */
  summer?: SummerCalls;
  /** The person's team: its staff is his, so the coaches' rise leaves it alone (./mind/coaching.ts). None: every team is the league's. */
  team?: TeamId;
}

/** The offseason up to the staffs' own (the history, careers, the ledger, usage, the franchise's offseason). */
function beforeStaffs(w: LeagueWorld, season: LeagueSeason, ruled: LeagueSimConfig, cfg: LeagueSimConfig, fcfg: FranchiseConfig, acfg: AdaptConfig, draft: SummerFeed = {}) {
  const summary = summarize(w.franchise, season, ruled, w.rules);
  // Who is still hurt goes onto the players (the save keeps it); the season's injuries go into their careers.
  // So do the in-season depth chart changes (promoted, benched, moved: src/league/usage/inseason.ts).
  // And the men you moved have learned their new position by the snaps they played there in simmed games.
  const learned = learnMoved(w.franchise, season, cfg.movedSnaps);
  const franchise = addMoments(withInjuries(learned.state, season.injuries), [...learned.moments, ...injuryMoments(season.injuries, season.year, cfg.game.injury), ...depthMoments(season.depth, season.year)]);
  // The season's weekly depth charts (the opening chart, the staffs' changes, who was out) and its moves go into the ledger.
  const keep = cfg.history.ledgerSeasons ?? 3, out = season.out ?? [], changes = season.depth ?? [];
  const depthSeason = { year: season.year, charts: openingCharts(w.franchise), out, ...(changes.length ? { changes: changes.map((c) => ({ week: c.week, team: c.team, lists: c.lists })) } : {}) };
  const moves = [...injuryMoves(season.injuries, season.year, out), ...depthMoves(changes, season.year)].sort((a, b) => a.week - b.week);
  const ledger = withMoves(addToLedger(w.ledger ?? emptyLedger(), null, depthSeason, keep), season.year, moves, keep);
  // An adaptive league's staffs study who played where (src/league/usage) before the offseason's moves.
  const usage = w.adapt && DEFAULT_USAGE_CONFIG.enabled ? learnUsage(w.usage, season.tape.usage, w.franchise, w.franchise) : undefined;
  const withCareers: LeagueWorld = { ...w, franchise, careers: addCareers(w.careers, season), ledger, ...(usage ? { usage } : {}) };
  const model = usage ? usageModelOf(withCareers, usageConfigOf(cfg)) : undefined;
  const o = offseason(withCareers, season, cfg, fcfg, acfg, model, draft);
  return { summary, usage, model, o };
}

/**
 * Practice scores for some staffs' offseason, worked out ahead (a host splits the teams among its threads, then hands
 * every thread's entries to `afterSeason`). The same arguments as `afterSeason`, plus the teams to work through.
 * Each thread works its teams as if no other team had named a new play this offseason; where that guess is off (a name
 * taken, so the next idea differs), `afterSeason` misses the entry and practices that idea itself: the same world.
 */
export function practiceAhead(w: LeagueWorld, season: LeagueSeason, ruledCfg: LeagueSimConfig, teams: readonly TeamId[], cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, draft?: readonly DraftPick[], summer?: SummerCalls): [string, number][] {
  if (!w.adapt || !teams.length) return [];
  const { o } = beforeStaffs(w, season, ruledCfg, cfg, fcfg, acfg, { ...(draft ? { picks: draft } : {}), ...(summer ? { summer } : {}) });
  const memo: PracticeMemo = new Map();
  const learning = learningNow(w, adaptInUse(w), ruledCfg.game.engine);
  if (learning?.config.matrix.enabled) for (const [k, v] of matrixAhead(adaptInUse(w)!, { world: o.world, tape: season.tape, year: season.year + 1, game: ruledCfg.game, config: learning.config }, teams)) memo.set(k, v);
  adaptOffseason(o.world.franchise, adaptInUse(w)!, season.tape, season.year + 1, w.rules, ruledCfg.game, acfg, { practice: memo, teams, ...(learning ? { learning } : {}) });
  return [...memo];
}

/** A piece of a summer's work for one thread: a share of the matrix's first look, the snaps it needs next, some of those played, or some staffs' new ideas. */
export type SummerTask = { look: readonly [k: number, of: number] } | { next: readonly (readonly [string, number])[] } | { tries: readonly TrySnap[] } | { teams: readonly TeamId[] };
/** What it came to: entries for `AfterSeasonOptions.practice`, and for `next` the snaps to play (none: the matrix has all it needs). */
export interface SummerPiece { entries: [string, number][]; wanted?: TrySnap[] }

/**
 * A summer laid out once for a thread that works on many pieces of it (../client/league/pool.ts): what comes before the
 * staffs' own work is done the first time it is asked for, and used again by every piece and by the last step (`end`, the
 * same world as `afterSeason`, given every piece's entries). The world comes out the same however the pieces are shared.
 */
export function summerBench(w: LeagueWorld, season: LeagueSeason, ruled: LeagueSimConfig, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, x: Pick<AfterSeasonOptions, 'draft' | 'summer' | 'team'> = {}, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): { does(task: SummerTask): SummerPiece; end(practice: AfterSeasonOptions['practice']): LeagueWorld } {
  const fcfg = DEFAULT_FRANCHISE_CONFIG, known = new Map<string, number>();
  let laid: ReturnType<typeof beforeStaffs> | null = null, tries: ReturnType<typeof matrixBench> | null = null;
  const before = (): ReturnType<typeof beforeStaffs> => (laid ??= beforeStaffs(w, season, ruled, cfg, fcfg, acfg, { ...(x.draft ? { picks: x.draft } : {}), ...(x.summer ? { summer: x.summer } : {}), ...(x.team ? { team: x.team } : {}) }));
  const learning = w.adapt ? learningNow(w, adaptInUse(w), ruled.game.engine) : undefined;
  const matrix = (): ReturnType<typeof matrixBench> | null => (learning?.config.matrix.enabled ? (tries ??= matrixBench(adaptInUse(w)!, { world: before().o.world, tape: season.tape, year: season.year + 1, game: ruled.game, config: learning.config })) : null);
  return {
    does(task) {
      if ('teams' in task) {
        if (!w.adapt || !task.teams.length) return { entries: [] };
        const memo: PracticeMemo = new Map();
        adaptOffseason(before().o.world.franchise, adaptInUse(w)!, season.tape, season.year + 1, w.rules, ruled.game, acfg, { practice: memo, teams: task.teams, ...(learning ? { learning } : {}) });
        return { entries: [...memo] };
      }
      const m = matrix();
      if (!m) return { entries: [] };
      if ('look' in task) return { entries: m.play(m.look().filter((_, i) => i % task.look[1] === task.look[0])) };
      if ('tries' in task) return { entries: m.play(task.tries) };
      for (const [k, v] of task.next) known.set(k, v);
      return { entries: [], wanted: m.next(known) };
    },
    end: (practice) => afterSeason(w, season, ruled, cfg, fcfg, acfg, { ...x, before: before(), ...(practice ? { practice } : {}) }),
  };
}

/** Thrown to stop the offseason where its draft opens (`draftOpening`). */
class DraftOpened { constructor(readonly state: FranchiseState) {} }

/**
 * The offseason's draft as it opens after `season` (the same arguments as `afterSeason`): the franchise then (aged,
 * retirements and expired deals done, the rookie class in the pool, the draft in `extra.draft`, the AI boards' order),
 * with no pick made. What the draft room shows; `afterSeason(..., { draft: picks })` then plays the rest.
 */
export function draftOpening(w: LeagueWorld, season: LeagueSeason, ruled: LeagueSimConfig, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, summer?: SummerCalls): FranchiseState {
  try {
    beforeStaffs(w, season, ruled, cfg, fcfg, acfg, { ...(summer ? { summer } : {}), open: (s) => { throw new DraftOpened(s); } });
  } catch (e) {
    if (e instanceof DraftOpened) return e.state;
    throw e;
  }
  throw new Error('the offseason had no draft');
}

/** Thrown to stop the offseason where a step waits for the person (`summerAsk`). */
class SummerAsked { constructor(readonly ask: SummerAsk) {} }

/**
 * The first step after the draft that waits for the person's word (the same arguments as `afterSeason`; `draft`: the
 * draft room's picks), with what his staff would do and the league as it stands then; null: nothing left to ask.
 */
export function summerAsk(w: LeagueWorld, season: LeagueSeason, ruled: LeagueSimConfig, summer: SummerCalls, draft?: readonly DraftPick[], cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): SummerAsk | null {
  try {
    beforeStaffs(w, season, ruled, cfg, fcfg, acfg, { ...(draft ? { picks: draft } : {}), summer, ask: (x) => { throw new SummerAsked(x); } });
  } catch (e) {
    if (e instanceof SummerAsked) return e.ask;
    throw e;
  }
  return null;
}

/** A man of the person's whose deal ends, once the season is over: what he answers, and what becomes of it as things stand. */
export interface DealsRow {
  player: PlayerId;
  /** What his staff would do with him, and why not. */
  staff: 'wants' | 'tooOld' | 'notGoodEnough';
  /** What he says: the price he asks (a season, thousands), or that he leaves. Its `outcome` is as if there were room. */
  answer: StayAnswer | null;
  /** The deal on the table (null: he leaves whatever is offered), and what it costs next season. */
  contract: Contract | null;
  hit: number;
  /** The person's own word (null: his staff's), and how it ends with every word as it stands. */
  call: DealCall | null;
  ends: 'signed' | 'left' | 'noRoom' | 'letGo';
}

export interface DealsRoom {
  /** The season the new deals start. */
  year: number;
  rows: DealsRow[];
  /** Men of his who retired this summer. */
  retired: string[];
  /** Next season's room, in thousands: with none of these men signed, and with everyone signed who ends up so. `kept`: what every team must leave free here (its draft class, free agents). */
  room: { before: number; after: number; kept: number };
}

/** Thrown to stop the offseason where its deals are settled (`dealsOpening`). */
class DealsOpened { constructor(readonly at: DealsAt) {} }

/**
 * The men of `team` whose deals end, as the offseason after `season` finds them (the same arguments as `afterSeason`):
 * everyone a year older, the retired gone, the market as it will be. Worked out once (the slow part); the function it
 * gives back says how it all ends under any word of the person's.
 */
export function dealsOpening(w: LeagueWorld, season: LeagueSeason, ruled: LeagueSimConfig, cfg: LeagueSimConfig, team: TeamId, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): (summer: Pick<SummerCalls, 'deals' | 'rest'>) => DealsRoom {
  let at: DealsAt | null = null;
  try {
    beforeStaffs(w, season, ruled, cfg, fcfg, acfg, { deals: (x) => { throw new DealsOpened(x); } });
  } catch (e) {
    if (!(e instanceof DealsOpened)) throw e;
    at = e.at;
  }
  if (!at) throw new Error('the offseason settled no deals');
  const { state, year, contracts: C, worth, worthTo, stay, retired } = at, r = state.rosters[team]!, mine = new Set([...w.franchise.rosters[team]!.active, ...w.franchise.rosters[team]!.practice, ...w.franchise.rosters[team]!.reserve]);
  const market = marketOf(state, worth), eye = worthTo ? Object.assign({ ...market }, { worth: (p: Parameters<WorthFn>[0]) => worthTo(team, p as Player) }) : market, value = (p: Player): number => (worthTo ? worthTo(team, p) : worth ? worth(p) : overall(p));
  const ending = [...r.active, ...r.reserve].filter((id) => { const c = state.players[id]!.contract; return !c || lastYearOf(c) < year; });
  return (summer) => {
    // The step itself, as it will run: who ends up signed, and at what.
    const done = expireContracts(state, year, C, worth, worthTo, stay, team, { ...summer, team }), after = done.state, still = new Set([...after.rosters[team]!.active, ...after.rosters[team]!.reserve]);
    const rows = ending.map((id): DealsRow => {
      const p = state.players[id]!, say = stay ? answerFor(p, team, year, market, stay, C, minSalary(p, C)) : null;
      const staff = ageOf(p, year) > C.resignMaxAge ? 'tooOld' : percentileOf(eye, p) < C.resignPct ? 'notGoodEnough' : 'wants';
      const contract = say?.ask.leaves ? null : say ? veteranContract(p, year, market, state.seed, C, say.asked) : veteranContract(p, year, market, state.seed, C);
      const call = summer.deals[id] ?? null, told = call ?? summer.rest ?? null, wanted = told ? told === 'keep' : staff === 'wants';
      const answer: StayAnswer | null = say && { player: id, team, outcome: say.ask.leaves ? 'left' : 'signed', market: say.market, asked: say.asked, years: say.years, points: say.ask.points };
      return { player: id, staff, answer, contract, hit: capHit(contract, year), call, ends: still.has(id) ? 'signed' : !wanted ? 'letGo' : contract ? 'noRoom' : 'left' };
    }).sort((a, b) => value(state.players[b.player]!) - value(state.players[a.player]!) || (a.player < b.player ? -1 : 1));
    const over = capSpace(after, team, year, C), signed = rows.reduce((a, x) => a + (x.ends === 'signed' ? x.hit : 0), 0);
    return { year, rows, retired: retired.filter((p) => mine.has(p.id)).map((p) => fullName(p)), room: { before: over + signed, after: over, kept: Math.round(C.cap * C.resignRoom) } };
  };
}

/** Decision records after a season: the season's games added, players no longer in the franchise dropped. */
export function recordsAfter(base: Readonly<Record<PlayerId, Tendencies>>, learned: Readonly<Record<PlayerId, Tendencies>> | undefined, players: Readonly<Record<PlayerId, unknown>>): Record<PlayerId, Tendencies> {
  const all = addRecords(base, learned), out: Record<PlayerId, Tendencies> = {};
  for (const id of Object.keys(all).sort()) if (players[id]) out[id] = all[id]!;
  return out;
}

export function simYears(w: LeagueWorld, n: number, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, onYear?: (w: LeagueWorld) => void): LeagueWorld {
  let x = w;
  for (let i = 0; i < n; i++) { x = simYear(x, cfg); onYear?.(x); }
  return x;
}

/** Change the rulebook from the next game on (merged over the current rules). */
export const setRules = (w: LeagueWorld, rules: DeepPartial<GameConfig>): LeagueWorld => ({ ...w, rules: deepMerge(w.rules as GameConfig, rules) as DeepPartial<GameConfig> });
