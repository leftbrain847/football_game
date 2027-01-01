/**
 * The offseason of a league that runs itself, in order:
 * 1. Every player ages a year (develop.ts).
 * 2. Retirements: age past his decline, slipping below starter level, or nobody signed him for a while.
 * 3. The draft: a scouting class (src/franchise/scouting `generateClass`: hidden truth, public signal) joins the league
 *    as free agents, and the AI teams draft it worst record first with the draft engine's boards
 *    (src/franchise/draft), then cut down to the limits.
 * 4. Free agency: teams below the active limit sign by need, then the best available; any team upgrades a starter
 *    when a free agent clearly beats its worst at the position; practice squads fill with the best young ones left.
 * 5. AI trades: a team short at a position offers a surplus player to a team that has the position to spare and
 *    needs what it offers; both sides must accept by the trade model (src/franchise/trade `evaluateTrade`).
 * 6. Depth charts are rebuilt.
 * Pure and seeded: every draw comes from `deriveSeed(seed, label, year, ...)`.
 */
import { DEFAULT_FRANCHISE_CONFIG, type FranchiseConfig } from '../franchise/config';
import { DEFAULT_DRAFT_CONFIG, bodyKey, draftOf, finishDraft, roundOf, simRest, startDraft, withHeightPrefs, withPosPrefs, withRatingPrefs, withSchemes, withUsagePoints, type DraftConfig, type DraftPick, type DraftState } from '../franchise/draft';
import { autoDepthChart, pickJersey } from '../franchise/generate';
import { dropPins, pinTable } from '../franchise/pins';
import { DEFAULT_GEN } from '../franchise/genconfig';
import { ageOf, careerAges, overall } from '../franchise/player';
import { POSITIONS, type Position } from '../franchise/positions';
import { DEFAULT_FREAK_CLASS_CONFIG, maybeOutlier, type FreakClassConfig } from '../franchise/outliers';
import { DEFAULT_SCOUTING_CONFIG, generateClass, generateSchools, measurablesOf } from '../franchise/scouting';
import type { Prospect, School } from '../franchise/scouting/types';
import { deriveSeed, playerIdOf } from '../franchise/seeds';
import { DEFAULT_FIT_MODEL, DEFAULT_TRADE_CONFIG, DEFAULT_TRADE_MODELS, evaluateTrade, executeTrade, hashUnit, playerAsset, tradeContext, type TradeModels, type TradeSides } from '../franchise/trade';
import type { Contract, FranchiseState, Player, PlayerId, TeamId } from '../franchise/types';
import { seeded } from '../teams';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import { withCalledSchemes, type CalledScheme } from './called_scheme';
import { developPlayer } from './develop';
import type { Lesson } from './mind/mentor';
import { forgetReshaped, rememberArrivals, reshapedLimits } from './sandbox/memory';
import { reshapeProspect, shapeBodyLimits, trimShape } from './sandbox/players';
import type { Measurables } from '../franchise/scouting/types';
import type { SandboxSettings } from './sandbox';
import { mayStaff, type Hand } from './decide/hand';
import { cutIdeas, trimBy } from './decide/roster';
import type { SummerAsk, SummerMove } from './decide/types';

const sandboxOf = (state: FranchiseState): SandboxSettings => (state.extra?.sandbox as SandboxSettings | undefined) ?? {};
import { careerOf, withCareer } from '../franchise/career/record';
import { capHit, capSpace, cutSavings, marketOf, marketValue, minimumContract, minSalary, veteranContract, type ContractConfig, type WorthFn } from '../franchise/contracts';
import type { SummerCalls } from './cap';
import { askedPrice, type StayRules } from './mind/stay';
import { vowsOf, type WordTerms } from './mind/word';

/** Everyone on a roster. */
export function rosteredIds(state: FranchiseState): Set<PlayerId> {
  const out = new Set<PlayerId>();
  for (const r of Object.values(state.rosters)) for (const id of [...r.active, ...r.practice, ...r.reserve]) out.add(id);
  return out;
}

/** Free agents: in the league, on no roster. */
export const freeAgents = (state: FranchiseState): PlayerId[] => { const on = rosteredIds(state); return Object.keys(state.players).filter((id) => !on.has(id)).sort(); };

/** 1. Everyone one year on (the clock already shows the new season's year). `lessons`: who was taught, and by how much (mind/mentor.ts). */
export function developAll(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, lessons?: ReadonlyMap<PlayerId, Lesson>): FranchiseState {
  const players: FranchiseState['players'] = {}, year = state.clock.year;
  // The sandbox's player shapes (src/league/sandbox) widen what a body or a rating may grow to.
  const shape = sandboxOf(state).players, ratingMax = sandboxOf(state).ratingMax, ratingMin = sandboxOf(state).ratingMin;
  const lim = shape ? shapeBodyLimits(shape) : null;
  const f = lim ? { ...fcfg, weightLb: { min: Math.min(fcfg.weightLb.min, lim.weightLb[0]), max: Math.max(fcfg.weightLb.max, lim.weightLb[1]) } } : fcfg;
  const top = ratingMax ?? DEFAULT_GEN.ratingCap, floor = ratingMin ?? 0;
  // A man in a shape keeps its room to grow even after the league's shapes changed: only a draft class or the reshape box changes him.
  const own = reshapedLimits(state);
  for (const [id, p] of Object.entries(state.players)) {
    const o = own(id), g = o ? { ...f, weightLb: { min: Math.min(f.weightLb.min, o.weightLb[0]), max: Math.max(f.weightLb.max, o.weightLb[1]) } } : f;
    players[id] = developPlayer(p, year, state.seed, cfg.aging, g, o ? Math.max(top, o.ratingMax) : top, o ? Math.min(floor, o.ratingMin) : floor, lessons?.get(id)?.share ?? 0);
  }
  return { ...state, players };
}

/** His chance of retiring before `year`'s season. */
export function retireChance(p: Player, year: number, unsignedFor: number, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): number {
  const R = cfg.retirement, age = ageOf(p, year);
  if (age >= fcfg.ages.max || unsignedFor >= R.unsignedSeasons) return 1;
  if (age < R.minAge) return 0;
  const past = age - careerAges(p).declineAge;
  if (past < 0) return 0;
  const below = Math.max(0, R.starterOverall - overall(p));
  return Math.min(1, R.base + R.perYearPastDecline * past + R.perPointBelow * below);
}

/**
 * 2. Who retires: removed from rosters, depth charts and the league. Returns them (the history keeps the notable).
 * `remembered`: retirees whose career moments (and follow) stay in the save (the hall of fame's).
 */
export function retirements(state: FranchiseState, unsigned: Readonly<Record<PlayerId, number>>, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, remembered: (p: Player) => boolean = () => false): { state: FranchiseState; retired: Player[] } {
  const year = state.clock.year, retired: Player[] = [];
  for (const id of Object.keys(state.players).sort()) {
    const p = state.players[id]!;
    if (hashUnit(state.seed, 'retire', year, id) < retireChance(p, year, unsigned[id] ?? 0, cfg, fcfg)) retired.push(p);
  }
  return { state: removePlayers(state, new Set(retired.map((p) => p.id)), new Set(retired.filter(remembered).map((p) => p.id))), retired };
}

/** Take players out of the league entirely. `remember`: of them, those whose career moments and follow stay. */
export function removePlayers(state: FranchiseState, gone: ReadonlySet<PlayerId>, remember: ReadonlySet<PlayerId> = new Set()): FranchiseState {
  if (!gone.size) return state;
  const players = { ...state.players }, rosters: FranchiseState['rosters'] = {}, depthCharts: FranchiseState['depthCharts'] = {};
  for (const id of gone) delete players[id];
  const keep = (ids: PlayerId[]): PlayerId[] => ids.filter((id) => !gone.has(id));
  for (const [t, r] of Object.entries(state.rosters)) rosters[t] = { ...r, active: keep(r.active), practice: keep(r.practice), reserve: keep(r.reserve) };
  for (const [t, d] of Object.entries(state.depthCharts)) {
    const slots = { ...d.slots };
    for (const k of Object.keys(slots) as (keyof typeof slots)[]) slots[k] = keep(slots[k]);
    depthCharts[t] = { ...d, slots };
  }
  // Their career moments go with them, so a long league's save stays small; the hall of fame's stay (his legacy page
  // tells them, and a follow on him stays too).
  let out: FranchiseState = forgetReshaped(dropPins({ ...state, players, rosters, depthCharts }, gone));
  if (state.extra?.['career']) {
    const c = careerOf(state), cp = { ...c.players }, lost = (id: PlayerId): boolean => gone.has(id) && !remember.has(id);
    for (const id of gone) if (lost(id)) delete cp[id];
    out = withCareer(out, { ...c, players: cp, follow: c.follow.filter((id) => !lost(id)) });
  }
  return out;
}

/** A scouted prospect as a league player: his hidden truth becomes his ratings; his school is his origin. */
export function playerFromProspect(p: Prospect, id: PlayerId, schoolName: string): Player {
  const t = p.truth;
  return {
    id, firstName: p.firstName, lastName: p.lastName, position: p.position,
    jersey: pickJersey(seeded(deriveSeed(p.year, 'jersey', p.id)), p.position, new Set()),
    birthYear: p.birthYear, experience: 0, heightIn: t.measurables.heightIn, weightLb: t.measurables.weightLb,
    handedness: t.handedness, origin: schoolName, ratings: { ...t.ratings }, potential: t.potential, devCurve: t.devCurve,
    personality: { ...t.personality }, traits: [...t.traits], draft: null, injury: null, contract: null,
  };
}

/** The prospects a league's own draft of `draftYear` brings (none who stayed in school), and the schools they come from: the same every time it is asked. */
export function classOf(state: Pick<FranchiseState, 'seed' | 'league'>, draftYear: number, dcfg: DraftConfig = DEFAULT_DRAFT_CONFIG): { prospects: Prospect[]; schools: School[] } {
  const schools = generateSchools(state.seed);
  // A class sized to the league: as many prospects per pick as the draft config's rookie classes (a 32-team league gets about the scouting default).
  const size = Math.round(dcfg.rookieRounds * state.league.teams.length * dcfg.draftClass.perPick);
  const scfg = { ...DEFAULT_SCOUTING_CONFIG, class: { ...DEFAULT_SCOUTING_CONFIG.class, size } };
  return { schools, prospects: generateClass(deriveSeed(state.seed, 'league-class'), draftYear, schools, scfg).filter((p) => !p.withdrawn) };
}

/**
 * 3a. This year's scouting class, added as free agents (withdrawn prospects stay in school). With the sandbox's player
 * shapes, each prospect is moved into them first (`reshapeProspect`: body, ratings and testing numbers) and remembered as he
 * was (`memory.ts`). `testing` has each new player's testing numbers. `freaks`: now and then a man's own seed makes him a rare
 * body (outliers.ts), at the chance a new league's players have; his testing is measured again. A position the commissioner has
 * shaped keeps his shape.
 */
export function addScoutingClass(state: FranchiseState, draftYear: number, dcfg: DraftConfig = DEFAULT_DRAFT_CONFIG, freaks: FreakClassConfig = DEFAULT_FREAK_CLASS_CONFIG): { state: FranchiseState; ids: PlayerId[]; testing: Record<PlayerId, Measurables> } {
  const cls = classOf(state, draftYear, dcfg), school = new Map(cls.schools.map((s) => [s.id, s.name] as const));
  // The sandbox's player shapes: the new class moved into the league's distributions.
  const shape = trimShape(sandboxOf(state).players ?? {});
  const shaped = Object.keys(shape).length > 0;
  const players = { ...state.players }, ids: PlayerId[] = [], testing: Record<PlayerId, Measurables> = {}, own: Record<PlayerId, Player> = {};
  let next = state.nextPlayerNo;
  for (const made of cls.prospects) {
    const id = playerIdOf(next++), p = shaped ? reshapeProspect(made, shape) : made;
    if (p !== made) own[id] = playerFromProspect(made, id, school.get(made.schoolId) ?? '');
    const plain = playerFromProspect(p, id, school.get(p.schoolId) ?? '');
    const man = freaks.enabled && !shape[p.position] ? maybeOutlier(state.seed, plain, freaks.outliers) : plain;
    players[id] = man;
    testing[id] = man === plain ? p.truth.measurables : measurablesOf(seeded(deriveSeed(p.year, 'freak-testing', p.id)), man.ratings, man.heightIn, man.weightLb);
    ids.push(id);
  }
  const added = { ...state, players, nextPlayerNo: next };
  return { state: shaped ? rememberArrivals(added, own, shape) : added, ids, testing };
}

/** Teams' body preferences (adaptive staffs): value multiplier on top of 1 per `<position>:<weight bin>`. */
export type Prefs = Record<TeamId, Record<string, number>>;

/**
 * 3. The rookie draft, `order` = each round's teams (worst record first); `prefs` tilt the boards toward bodies a staff
 * likes; `posPrefs` toward positions its film says are worth more (src/league/usage: learned / prior − 1 per position);
 * `heights` toward the heights its film says win at a position (`UsageModel.heightPrefs`, by `binIn` inches).
 * `points`: each team's film points per man, added to his overall (`DraftState.usagePoints`; `UsageConfig.oneWorth`),
 * and the most they move a price on a board (`max`).
 * `hand`: the person's word on his own team's cuts once the class has joined (./decide).
 */
export interface HeightPrefs { prefs: Prefs; binIn: number }
export function runDraft(state: FranchiseState, order: readonly TeamId[], prefs?: Prefs, prefBinLb = 10, posPrefs?: Record<TeamId, Partial<Record<string, number>>>, feed: DraftFeed = {}, ratingPrefs?: DraftState['ratingPrefs'], heights?: HeightPrefs, points?: { of: (withClass: FranchiseState, pool: readonly PlayerId[]) => DraftState['usagePoints']; max?: number }, freaks: FreakClassConfig = DEFAULT_FREAK_CLASS_CONFIG, called?: Readonly<Record<TeamId, CalledScheme>>, hand?: Hand): FranchiseState {
  const draftYear = state.clock.year - 1;
  const cls = addScoutingClass(state, draftYear, DEFAULT_DRAFT_CONFIG, freaks);
  let s = startDraft(cls.state, 'rookie', undefined, undefined, undefined, { pool: cls.ids, teamOrder: order, ...(prefs ? { prefs, prefBinLb } : {}) });
  if (posPrefs && Object.values(posPrefs).some((p) => Object.keys(p).length)) s = withPosPrefs(s, posPrefs);
  if (ratingPrefs) s = withRatingPrefs(s, ratingPrefs);
  if (heights) s = withHeightPrefs(s, heights.prefs, heights.binIn);
  if (points) s = withUsagePoints(s, points.of(cls.state, cls.ids), points.max);
  if (called) s = withSchemes(s, Object.fromEntries(Object.entries(called).map(([t, c]) => [t, c.scheme])));
  // Before the draft room opens on it: who would go there is who goes here.
  const d = feed.hold?.length ? draftOf(s) : null;
  if (d) s = { ...s, extra: { ...s.extra, draft: { ...d, hold: [...feed.hold!] } } };
  feed.open?.(s);
  if (feed.picks?.length) s = withFedPicks(s, feed.picks);
  s = simRest(s);
  return finishDraft(s, undefined, undefined, undefined, hand && ((x, t, r, pts) => {
    if (t !== hand.team) return;
    hand.uncut?.({ ...x, rosters: { ...x.rosters, [t]: { ...r, active: [...r.active], practice: [...r.practice] } } });
    if (hand.said) trimBy(x, r, hand.said);
    else for (const m of cutIdeas(x, r, pts)) mayStaff(hand, m, 'cut');
  }));
}

/**
 * What the person brings to the offseason's draft (src/league/myseason: the draft room every year). `picks`: the
 * picks made so far in the draft room (his and the AI's, in order); the rest are the AI's as ever, so no picks is the
 * league's own draft. `open`: sees the draft as it opens (the draft room is built from it; it may throw to stop there).
 */
export interface DraftFeed {
  picks?: readonly DraftPick[];
  open?: (started: FranchiseState) => void;
  /** Men their team gave its word to (mind/word.ts): not cut when the draft's class pushes a roster over the limit. */
  hold?: readonly PlayerId[];
}

/** What the person brings to a whole offseason: his draft, his word on the rest (`SummerCalls`), and a look at its deals before they are settled (`deals` may throw to stop there). */
export interface SummerFeed extends DraftFeed {
  /** The person's team (`AfterSeasonOptions.team`). */
  team?: TeamId;
  summer?: SummerCalls;
  deals?: (at: DealsAt) => void;
  /** Sees the first step after the draft that waits for his word (./decide/steps.ts; may throw to stop there). */
  ask?: (ask: SummerAsk) => void;
}

/** The offseason as its deals are settled: everyone aged, the retired gone, and what `expireContracts` is given. */
export interface DealsAt { state: FranchiseState; year: number; contracts: ContractConfig; worth?: WorthFn; worthTo?: (t: TeamId, p: Player) => number; stay?: StayRules; retired: readonly Player[] }

/**
 * The draft with fed picks made, in order, as long as each still fits it (the same pick number, team on the clock,
 * a player still in the pool and not taken); from the first that doesn't, the AI picks the rest.
 */
export function withFedPicks(state: FranchiseState, picks: readonly DraftPick[]): FranchiseState {
  const d = draftOf(state);
  if (!d) return state;
  const pool = new Set(d.pool), taken = new Set(d.picks.map((p) => p.playerId)), out = [...d.picks];
  for (const p of picks) {
    const no = out.length + 1;
    if (p.no !== no || d.order[no - 1] !== p.teamId || !pool.has(p.playerId) || taken.has(p.playerId)) break;
    out.push({ no, round: roundOf(d, no), teamId: p.teamId, playerId: p.playerId, by: p.by });
    taken.add(p.playerId);
  }
  return { ...state, extra: { ...state.extra, draft: { ...d, picks: out } } };
}

const countAt = (state: FranchiseState, ids: readonly PlayerId[], pos: Position): number => ids.filter((id) => state.players[id]!.position === pos).length;

/**
 * What an adaptive league's staffs bring to free agency and trades from their film (src/league/usage): a player's worth
 * (overall plus production), each team's learned value per position (overall points on top of worth), the roster
 * targets by position, and the league's position weights for the trade model. Absent: ratings and fixed numbers.
 */
export interface UsageAdvice {
  worth: WorthFn;
  /** Overall points a team adds to a player at a position for what its film says the position is worth. */
  posPoints?: (t: TeamId, pos: Position) => number;
  targets?: Record<Position, number>;
  positionWeight?: Record<Position, number>;
  /** A team's value preference for a man's height at his position (a multiplier on top of 1, as `Prefs`; free agency). */
  heightPref?: (t: TeamId, p: Pick<Player, 'position' | 'heightIn'>) => number;
  /**
   * One worth (`UsageConfig.oneWorth`): a team's own worth for a man (`UsageModel.worthTo`: his overall, its film's
   * points for him, his production). With it free agency and the trade search read it in place of `worth`.
   */
  worthTo?: (t: TeamId, p: Player) => number;
  /** One worth: a team's film points for a man at a position (`UsageModel.attrPoints`); the trade model adds them to its read of him. */
  points?: (t: TeamId, p: Player, pos: Position) => number;
}

type SignMove = Extract<SummerMove, { kind: 'sign' }>;
/** A signing a turn of free agency makes: who, who is cut for him, and whether it is for the minimum over the cap. */
interface Signing { id: PlayerId; cut?: PlayerId; minimum?: boolean }

/**
 * 4. Free agency (teams in `order`, worst first, take turns). With contracts (`cfg.contracts`), a team signs a player
 * only if his market value fits its cap space (a team below a position's roster minimum may sign there at the minimum
 * over the cap, `minimumOverCap`), and every signing gets his deal; a swap's release frees what the cut saves.
 * `leftTeam`: men who chose to leave a team this summer (mind/stay.ts), who won't sign with it again now. A team gets
 * one more turn for each of them, to fill the place he left and nothing else: `rounds` turns are what a summer without
 * them takes, and a place left open is still open the year after.
 * `hand`: the person's word on his own team's turns (./decide): his staff's ideas he said yes to are made at the turns
 * they had them (no other team signs those men first), and his own signings one a turn, the rest after the last round.
 * `word`: what a man asks of a team for what it is known for, and who won't sign with it (mind/word.ts); `vowed`: men
 * their team gave its word to, never the one let go to make room.
 */
export function freeAgency(state: FranchiseState, order: readonly TeamId[], cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, prefs?: Prefs, prefPoints = 30, usage?: UsageAdvice, leftTeam?: ReadonlyMap<PlayerId, TeamId>, hand?: Hand, word?: WordTerms, vowed: ReadonlySet<PlayerId> = new Set()): FranchiseState {
  const F = cfg.freeAgency, R = fcfg.roster, C = cfg.contracts;
  const target = (p: Position): number => usage?.targets?.[p] ?? DEFAULT_GEN.plan[p].count;
  const rosters: FranchiseState['rosters'] = {};
  for (const [t, r] of Object.entries(state.rosters)) rosters[t] = { ...r, active: [...r.active], practice: [...r.practice], reserve: [...r.reserve] };
  const players = { ...state.players };
  const s = { ...state, rosters, players };
  const year = state.clock.year, market = C ? marketOf(state, usage?.worth) : null;
  const space: Record<TeamId, number> = {};
  if (C) for (const t of Object.keys(rosters)) space[t] = capSpace(state, t, year, C);
  const pool = new Set(freeAgents(state));
  const asking = new Map<PlayerId, number>();
  const ask = (id: PlayerId): number => { let v = asking.get(id); if (v === undefined) { v = C && market ? capHit(veteranContract(players[id]!, year, market, state.seed, C), year) : 0; asking.set(id, v); } return v; };
  // A team's name moves his price with that team alone.
  const over = (t: TeamId, id: PlayerId): number => word?.points(t, id) ?? 0;
  const deal = (t: TeamId, id: PlayerId): Contract => {
    const p = players[id]!, pts = over(t, id);
    return pts ? veteranContract(p, year, market!, state.seed, C!, askedPrice(marketValue(p, year, market!, C!), pts, minSalary(p, C!))) : veteranContract(p, year, market!, state.seed, C!);
  };
  const named = new Map<string, number>();
  const askOf = (t: TeamId, id: PlayerId): number => {
    if (!C || !market || !over(t, id)) return ask(id);
    const k = `${t}|${id}`;
    let v = named.get(k);
    if (v === undefined) named.set(k, (v = capHit(deal(t, id), year)));
    return v;
  };
  // A man promised and cut this summer all the same is free, and won't be signed back by the team that promised him, its staff included.
  const cutAnyway = new Set(word ? vowsOf(state).filter((v) => v.state === 'open').map((v) => `${v.team}|${v.player}`) : []);
  const wont = (t: TeamId, id: PlayerId): boolean => leftTeam?.get(id) === t || (word?.refuses(t, id) ?? false) || cutAnyway.has(`${t}|${id}`);
  const fits = (t: TeamId, id: PlayerId): boolean => !C || askOf(t, id) <= space[t]!;
  // A player's worth to a team: his overall (plus his production), plus what its staff thinks of his body and position.
  const worth = (t: TeamId, id: PlayerId): number => { const p = s.players[id]!; return (usage ? (usage.worthTo ? usage.worthTo(t, p) : usage.worth(p)) + (usage.posPoints?.(t, p.position) ?? 0) : overall(p)) + prefPoints * ((prefs?.[t]?.[bodyKey(p, cfg.game.weightBinLb)] ?? 0) + (usage?.heightPref?.(t, p) ?? 0)); };
  const yes = (hand?.said ?? []).filter((m): m is SignMove => m.kind === 'sign'), held = new Set(yes.filter((m) => m.turn !== undefined).map((m) => m.player));
  const best = (t: TeamId, pos?: Position, any = false): PlayerId | null => {
    let top: PlayerId | null = null, v = -Infinity;
    for (const id of pool) { const p = s.players[id]!; if (pos && p.position !== pos) continue; if (wont(t, id) || (held.size && t !== hand!.team && held.has(id))) continue; if (!any && !fits(t, id)) continue; const o = worth(t, id); if (o > v || (o === v && top !== null && id < top)) { v = o; top = id; } }
    return top;
  };
  const sign = (t: TeamId, id: PlayerId, list: 'active' | 'practice', minimum = false): void => {
    pool.delete(id); rosters[t]![list].push(id);
    if (!C || !market) return;
    const p = players[id]!;
    const c = list === 'practice' ? minimumContract(p, year, C, true) : minimum ? minimumContract(p, year, C) : deal(t, id);
    players[id] = { ...p, contract: c };
    space[t] = space[t]! - capHit(c, year);
  };
  hand?.market?.({ deal: (id, minimum) => (C && market && players[id] ? (minimum ? minimumContract(players[id]!, year, C) : deal(hand.team, id)) : null), left: new Set([...(leftTeam ?? [])].flatMap(([id, t]) => (t === hand.team ? [id] : []))), refuses: new Set([...pool].filter((id) => leftTeam?.get(id) !== hand.team && wont(hand.team, id))) });
  /** What a team's staff does with its turn (null: nothing). Changes nothing. */
  const plan = (t: TeamId): Signing | null => {
    const r = rosters[t]!;
    // Needs: positions under the roster minimum, then under the plan's target.
    const short = POSITIONS.find((p) => countAt(s, r.active, p) < (R.positionMins[p] ?? 0));
    const need = short ?? POSITIONS.find((p) => countAt(s, r.active, p) < target(p));
    if (r.active.length < R.activeMax) {
      const id = need ? best(t, need) : null;
      // Short at a position and nobody there fits: the best there signs for the minimum (before anyone elsewhere:
      // a team that spent its rounds on other positions stayed short).
      if (!id && short && C?.minimumOverCap) { const m = best(t, short, true); if (m) return { id: m, minimum: true }; }
      const any = id ?? best(t);
      return any ? { id: any } : null;
    }
    // Full but short at a position (the draft can fill a roster past a retired punter): the weakest man at a position
    // above its minimum makes room for the best free agent there (within the cap with what the cut saves, else the
    // minimum). A pinned player is never the one cut.
    if (short) {
      const pinned = new Set(Object.values(pinTable(state)).flat().map((p) => p.id));
      const spare = r.active.filter((id) => { const pos = s.players[id]!.position; return !pinned.has(id) && !vowed.has(id) && countAt(s, r.active, pos) > (R.positionMins[pos] ?? 0); });
      if (spare.length) {
        const cut = spare.reduce((a, b) => (worth(t, b) < worth(t, a) || (worth(t, b) === worth(t, a) && b < a) ? b : a));
        const freed = C ? cutSavings(players[cut]!.contract, year) : 0;
        if (C) space[t] = space[t]! + freed;
        const fa = best(t, short) ?? (C?.minimumOverCap ? best(t, short, true) : null), minimum = fa !== null && !fits(t, fa);
        if (C) space[t] = space[t]! - freed;
        if (fa) return { id: fa, cut, minimum };
      }
    }
    // Full: upgrade the weakest spot where a free agent clearly beats the worst player there.
    let swap: [PlayerId, PlayerId, number] | null = null;
    for (const pos of POSITIONS) {
      const mine = r.active.filter((id) => s.players[id]!.position === pos && !vowed.has(id));
      if (!mine.length) continue;
      const worst = mine.reduce((a, b) => (worth(t, a) <= worth(t, b) ? a : b));
      // Cutting him frees what the cut saves.
      const freed = C ? cutSavings(players[worst]!.contract, year) : 0;
      if (C) space[t] = space[t]! + freed;
      const fa = best(t, pos);
      if (C) space[t] = space[t]! - freed;
      if (!fa) continue;
      const gain = worth(t, fa) - worth(t, worst);
      if (gain >= F.upgradeBy && (!swap || gain > swap[2])) swap = [fa, worst, gain];
    }
    return swap ? { id: swap[0], cut: swap[1] } : null;
  };
  const make = (t: TeamId, x: Signing): void => {
    if (x.cut !== undefined) {
      if (C) space[t] = space[t]! + cutSavings(players[x.cut]!.contract, year);
      const r = rosters[t]!;
      r.active = r.active.filter((id) => id !== x.cut); pool.add(x.cut);
    }
    sign(t, x.id, 'active', x.minimum);
  };
  /** The person's own signing, if it can still be made: the rules every team signs by (room, the cap, the minimum over it only where he is short). */
  const makeHis = (t: TeamId, m: SignMove): void => {
    const r = rosters[t]!, p = players[m.player], cut = m.cut !== undefined && r.active.includes(m.cut) ? m.cut : undefined;
    if (!p || !pool.has(m.player) || wont(t, m.player) || (m.cut !== undefined && cut === undefined)) return;
    if (m.list === 'practice') { if (r.practice.length < R.practiceMax && (!C || space[t]! >= C.practiceSalary)) sign(t, m.player, 'practice'); return; }
    if (r.active.length - (cut === undefined ? 0 : 1) >= R.activeMax) return;
    const fit = !C || askOf(t, m.player) <= space[t]! + (cut === undefined ? 0 : cutSavings(players[cut]!.contract, year));
    const left = cut === undefined ? r.active : r.active.filter((id) => id !== cut);
    if (!fit && !(C?.minimumOverCap && countAt(s, left, p.position) < (R.positionMins[p.position] ?? 0))) return;
    make(t, { id: m.player, ...(cut === undefined ? {} : { cut }), minimum: !fit });
  };
  const wishes = yes.filter((m) => m.turn === undefined && m.list === 'active');
  const lost: Record<TeamId, number> = {};
  for (const t of leftTeam?.values() ?? []) lost[t] = (lost[t] ?? 0) + 1;
  for (let round = 0; round < F.rounds + Math.max(0, ...Object.values(lost)); round++) for (const t of order) {
    if (round >= F.rounds && (round - F.rounds >= (lost[t] ?? 0) || rosters[t]!.active.length >= R.activeMax)) continue;
    if (t === hand?.team) {
      const agreed = yes.find((m) => m.turn === round && m.list === 'active');
      if (agreed) { makeHis(t, agreed); continue; }
      const x = plan(t);
      if (x && mayStaff(hand, { kind: 'sign', player: x.id, list: 'active', ...(x.cut === undefined ? {} : { cut: x.cut }), turn: round, ...(x.minimum ? { minimum: true as const } : {}) }, ...(x.cut === undefined ? ['sign' as const] : ['sign' as const, 'cut' as const]))) make(t, x);
      else if (wishes.length) makeHis(t, wishes.shift()!);
      continue;
    }
    const x = plan(t);
    if (x) make(t, x);
  }
  if (hand) for (const m of wishes) makeHis(hand.team, m);
  // Practice squads: the best young (by room to grow) left.
  // One worth: his overall is the team's own worth for him.
  const room = (t: TeamId, id: PlayerId): number => { const p = s.players[id]!; return p.potential + (usage?.worthTo ? usage.worthTo(t, p) : overall(p)); };
  for (const t of order) {
    const r = rosters[t]!, want = Math.min(F.practiceFill, R.practiceMax);
    if (t === hand?.team && hand.said && hand.who.sign !== 'staff') { for (const m of yes) if (m.list === 'practice') makeHis(t, m); continue; }
    if (t === hand?.team && hand.who.sign === 'me') continue;
    while (r.practice.length < want && (!C || space[t]! >= C.practiceSalary)) {
      const id = [...pool].filter((x) => s.players[x]!.experience <= 2 && !wont(t, x) && !(held.size && t !== hand!.team && held.has(x))).sort((a, b) => room(t, b) - room(t, a) || (a < b ? -1 : 1))[0];
      if (!id) break;
      if (t === hand?.team) mayStaff(hand, { kind: 'sign', player: id, list: 'practice', turn: F.rounds }, 'sign');
      sign(t, id, 'practice');
    }
  }
  return s;
}

/**
 * The trade model an adaptive league's staffs value by. One worth (`UsageAdvice.points`): a team reads a man at his fit
 * at a position plus its film's points for him there, so a trade is weighed on the number its depth chart, draft
 * board and free agency read. Without it: the trade model as it is.
 */
export function tradeModelsOf(usage?: UsageAdvice): TradeModels {
  const points = usage?.points;
  if (!points) return DEFAULT_TRADE_MODELS;
  return { ...DEFAULT_TRADE_MODELS, fit: { ...DEFAULT_FIT_MODEL, fitAt: (st, team, p, pos, c, learned) => DEFAULT_FIT_MODEL.fitAt(st, team, p, pos, c, learned) + points(team, p, pos) } };
}

/**
 * 5. AI trades: each team looks at its weakest starting spot (its best player there against the league's best-per-team
 * median), finds a team whose backup there beats its starter, and offers its own backup at the spot that team is
 * weakest. Neither side gives a man from a position it would leave under its roster minimum. Both sides must accept
 * by the trade model (`evaluateTrade`). `called`: each team's style as it called the season (`AiTradeConfig.calledSchemes`).
 * `hand`: the person's word on trades his own team is in, whoever thought of them (./decide).
 */
export function aiTrades(state: FranchiseState, order: readonly TeamId[], cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, fits?: (s: FranchiseState, sides: TradeSides) => boolean, usage?: UsageAdvice, called?: Readonly<Record<TeamId, CalledScheme>>, hand?: Hand, vowed: ReadonlySet<PlayerId> = new Set()): { state: FranchiseState; trades: TradeSides[] } {
  let s = state;
  const done: TradeSides[] = [], year = state.clock.year, starters = cfg.trades.starters;
  // Worth: overall, or (an adaptive league) overall plus production. Gaps are weighed by what each position is worth.
  // One worth: each team's own (`worthTo`), a team's read of its own men and of the man it is after.
  const value = (t: TeamId, id: PlayerId): number => (usage ? (usage.worthTo ? usage.worthTo(t, s.players[id]!) : usage.worth(s.players[id]!)) : overall(s.players[id]!));
  const models = called ? withCalledSchemes(tradeModelsOf(usage), called) : tradeModelsOf(usage);
  const tcfg = usage?.positionWeight ? { ...DEFAULT_TRADE_CONFIG, player: { ...DEFAULT_TRADE_CONFIG.player, positionWeight: usage.positionWeight } } : DEFAULT_TRADE_CONFIG;
  const weightOf = (p: Position): number => (usage?.positionWeight ? usage.positionWeight[p] / DEFAULT_TRADE_CONFIG.player.positionWeight[p] : 1);
  const at = (t: TeamId, p: Position): PlayerId[] => s.rosters[t]!.active.filter((id) => s.players[id]!.position === p).sort((a, b) => value(t, b) - value(t, a) || (a < b ? -1 : 1));
  const starterOvr = (t: TeamId, p: Position): number => { const ids = at(t, p).slice(0, starters[p]); return ids.length ? ids.reduce((x, id) => x + value(t, id), 0) / ids.length : 0; };
  const gapOf = (t: TeamId): [Position, number][] => {
    const out: [Position, number][] = [];
    for (const p of POSITIONS) {
      const all = order.map((o) => starterOvr(o, p)).sort((x, y) => x - y), median = all[Math.floor(all.length / 2)]!;
      out.push([p, (starterOvr(t, p) - median) * weightOf(p)]);
    }
    return out.sort((x, y) => x[1] - y[1]);
  };
  // Pinned players (the user's, franchise/pins.ts) are never in an AI trade: the AI isn't moving a man the user pinned.
  const traded = new Set<PlayerId>([...Object.values(pinTable(state)).flat().map((p) => p.id), ...vowed]);
  const agreed = new Map((hand?.said ?? []).flatMap((m) => (m.kind === 'trade' && m.turn !== undefined ? [[m.turn, m.sides] as const] : [])));
  const menOf = (x: TradeSides): PlayerId[] => [...x.gives, ...x.gets].flatMap((a) => (a.kind === 'player' ? [a.playerId] : []));
  // Men in a trade he said yes to aren't traded away by anyone before its turn.
  const promised = new Set([...agreed.values()].flatMap(menOf));
  const ours = (x: TradeSides): boolean => x.gives.every((a) => a.kind !== 'player' || s.rosters[x.teamId]!.active.includes(a.playerId)) && x.gets.every((a) => a.kind !== 'player' || s.rosters[x.otherTeamId]!.active.includes(a.playerId));
  for (let n = 0; n < cfg.trades.attemptsPerTeam; n++) for (const t of order) {
    const said = agreed.get(`${n}:${t}`);
    if (said) {
      // The other team still has to want it, and it has to fit the cap, as when his staff brought it.
      const them = said.teamId === hand!.team ? { teamId: said.otherTeamId, otherTeamId: said.teamId, gives: said.gets, gets: said.gives } : said;
      menOf(said).forEach((id) => promised.delete(id));
      if (!ours(said) || !evaluateTrade(tradeContext(s, tcfg, models), them, fcfg.roster).accept || (fits && !fits(s, said))) continue;
      s = executeTrade(s, said, tcfg, {}, fcfg.roster);
      for (const id of menOf(said)) traded.add(id);
      done.push(said);
      continue;
    }
    if (t === hand?.team && (hand.said ? hand.who.trade !== 'staff' : hand.who.trade === 'me')) continue;
    const [need, gap] = gapOf(t)[0]!;
    if (gap >= 0) continue;
    const worst = at(t, need).slice(0, starters[need]).pop();
    const bar = worst ? value(t, worst) : 0;
    // Partners: a backup at the spot who'd start here, from a team that stays at its roster minimum there without him.
    const spare = (o: TeamId, p: Position): boolean => at(o, p).length > (fcfg.roster.positionMins[p] ?? 0);
    const partners = order.filter((o) => o !== t && spare(o, need) && at(o, need).slice(starters[need]).some((id) => value(t, id) > bar && !traded.has(id)));
    if (!partners.length) continue;
    const other = partners[Math.floor(hashUnit(state.seed, 'trade-partner', year, n, t) * partners.length)]!;
    const get = at(other, need).slice(starters[need]).find((id) => value(t, id) > bar && !traded.has(id))!;
    const theirNeed = gapOf(other).map(([p]) => p).filter((p) => p !== need);
    let give: PlayerId | undefined;
    for (const p of theirNeed) { if (!spare(t, p)) continue; give = at(t, p).slice(starters[p]).find((id) => !traded.has(id)); if (give) break; }
    if (!give) continue;
    const sides: TradeSides = { teamId: t, otherTeamId: other, gives: [playerAsset(give)], gets: [playerAsset(get)] };
    const ctx = tradeContext(s, tcfg, models);
    const mine = evaluateTrade(ctx, sides, fcfg.roster);
    const theirs = evaluateTrade(ctx, { teamId: other, otherTeamId: t, gives: sides.gets, gets: sides.gives }, fcfg.roster);
    if (!mine.accept || !theirs.accept) continue;
    if (fits && !fits(s, sides)) continue;
    if (promised.size && menOf(sides).some((id) => promised.has(id))) continue;
    if (hand && (t === hand.team || other === hand.team) && !mayStaff(hand, { kind: 'trade', sides, turn: `${n}:${t}` }, 'trade')) continue;
    s = executeTrade(s, sides, tcfg, {}, fcfg.roster);
    traded.add(give); traded.add(get);
    done.push(sides);
  }
  return { state: s, trades: done };
}

/** 6. Every team's depth chart from its roster. */
export function rebuildDepthCharts(state: FranchiseState): FranchiseState {
  const depthCharts = { ...state.depthCharts };
  for (const t of state.league.teams) depthCharts[t.id] = autoDepthChart(state, t.id);
  const extra = state.extra?.['depth'] ? { ...state.extra, depth: { ...(state.extra['depth'] as object), teams: {} } } : state.extra;
  return { ...state, depthCharts, ...(extra ? { extra } : {}) };
}
