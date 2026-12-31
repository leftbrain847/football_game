/**
 * The person signs a free agent or cuts a man himself, under the rules every team in the league plays by (pure):
 * the market's price and length of deal (`freeAgency`'s own: he signs only if it fits the cap, or for the minimum where
 * the team is short at his position), the roster limit and position minimums, and what a cut leaves on the cap
 * (`settle`). `checkMove` makes the move on a copy, so a screen shows what will happen and then keeps that same state.
 *
 * The season a move counts in is the one being played, or the next once the season is over: a cut then can't be charged
 * to a year that is finished.
 */
import { DEFAULT_FRANCHISE_CONFIG, type RosterConfig } from '../franchise/config';
import { addMoments, letGoIn } from '../franchise/career/record';
import { apyOf, capHit, capSpace, contractYears, cutSavings, deadIfCut, DEFAULT_CONTRACT_CONFIG, lastYearOf, marketOf, marketValue, minimumContract, minSalary, teamIds, veteranContract, type ContractConfig, type Market, type WorthFn } from '../franchise/contracts';
import { draftOf, isDraftDone } from '../franchise/draft';
import { pinsOf } from '../franchise/pins';
import { overall } from '../franchise/player';
import type { Position } from '../franchise/positions';
import { assignPlayer, releasePlayer, whereIs } from '../franchise/roster';
import { fillHoles, lineupAfter, scrubChart, teamImpact, type SpotChange, type TradeImpact } from '../franchise/trade';
import type { Contract, FranchiseState, PlayerId, TeamId } from '../franchise/types';
import { settle } from './cap';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import { contracted, leagueOf, withLeague, worldOf } from './saved';
import { dealsSettled } from './myseason/summer';
import { answersOf, askedPrice, stayBookOf } from './mind/stay';
import { asSettled, vowsOf, wordRules, wordTerms, type WordConfig, type WordTerms } from './mind/word';
import { freeAgents } from './offseason';
import { checkpointIn } from './store/rewind';
import { emptyLedger, withMoves } from './transactions';
import { usageModelOf } from './world';

export type RosterMove =
  /** Sign a free agent. `cut`: who goes to make room. `start`: he starts at his best spot (absent: when he is better there). */
  | { kind: 'sign'; player: PlayerId; cut?: PlayerId; start?: boolean }
  | { kind: 'cut'; player: PlayerId };

/** Why a move can't be made. */
export type MoveNo =
  | 'draft'       // the draft isn't done: the class isn't free agents yet, and the deals before it are settled
  | 'seasonOver'  // free agents sign after the draft
  | 'notFree' | 'notYours'
  | 'left'        // he chose to leave this team this summer
  | 'letGo'       // his staff wanted him this summer and the person let him go
  | 'youCut'      // the person cut him since the last summer: he won't be signed back round his say, or to a cheaper deal
  | 'broke'       // the person broke a promise to him, and he remembers (mind/word.ts)
  | 'rosterFull' | 'noRoom'
  | 'needHim'     // the team would be under the roster minimum at `at`
  | 'dealUp'      // his deal ends with the season: nothing to cut
  | 'costsRoom';  // cutting him would put the team over the cap, or further over

export interface MoveDeal { contract: Contract; /** Against this season's cap. */ hit: number; apy: number; years: number; through: number; /** Below the market, over the cap: the team is short at his position. */ minimum: boolean }
export interface CutCost { player: PlayerId; /** His cap hit this season, what stays on the cap, and the difference. */ hit: number; dead: number; saves: number }

export interface MoveCheck {
  ok: boolean;
  why: MoveNo | null;
  /** The position a team would be short at (`needHim`), and the fewest it can have. */
  at?: { position: Position; min: number };
  /** The season the cap numbers are for. */
  year: number;
  /** Cap room before and after (thousands; below 0: over). */
  room: { before: number; after: number };
  deal: MoveDeal | null;
  cut: CutCost | null;
  /** Who takes over where, and the unit ratings. */
  impact: TradeImpact | null;
  /** A signing's best spot, and whether he starts there. */
  spot: (SpotChange & { gain: number }) | null;
  starts: boolean;
  /** The franchise after it (null when it can't be made). */
  next: FranchiseState | null;
}

/** The season is over and its summer hasn't run. */
const over = (state: FranchiseState): boolean => { const cp = checkpointIn(state); return !!cp && cp.year === state.clock.year && cp.season.champion !== null; };

/** The season a move made now counts in. */
export const moveYear = (state: FranchiseState): number => state.clock.year + (over(state) ? 1 : 0);

const markets = new WeakMap<FranchiseState, Market>();
/** The market the league's own free agency reads: with film to read, its worth of a man; else his overall. */
function leagueMarket(state: FranchiseState): Market {
  let m = markets.get(state);
  if (!m) {
    const l = leagueOf(state), model = l?.adapt && l.usage ? usageModelOf(worldOf(state)) : null;
    const worth: WorthFn | undefined = model && model.seasons > 0 ? model.worth : undefined;
    m = marketOf(state, worth);
    markets.set(state, m);
  }
  return m;
}

const countAt = (state: FranchiseState, team: TeamId, pos: Position): number => (state.rosters[team]?.active ?? []).filter((id) => state.players[id]?.position === pos).length;

const cutCost = (state: FranchiseState, id: PlayerId, year: number): CutCost => { const c = state.players[id]?.contract ?? null; return { player: id, hit: capHit(c, year), dead: deadIfCut(c, year), saves: cutSavings(c, year) }; };

/** A man who chose to leave this team this summer doesn't sign back with it (the league's own rule, mind/stay.ts). */
function saidNo(state: FranchiseState, team: TeamId): Map<PlayerId, 'left' | 'letGo'> {
  const out = new Map<PlayerId, 'left' | 'letGo'>();
  if (stayBookOf(state)?.year === state.clock.year) for (const a of answersOf(state, team)) if (a.outcome === 'left' || a.outcome === 'letGo') out.set(a.player, a.outcome);
  return out;
}

/** A man the person cut himself (or let go to make a trade fit) this league year. Signed straight back he would skip his say when his deal ends, or swap a dear deal for the market's. */
const youCut = (state: FranchiseState, team: TeamId, id: PlayerId): boolean => letGoIn(state, state.clock.year).get(id)?.has(team) ?? false;

/** A draft is on: the first one, or the yearly draft room with a pick made. */
const drafting = (state: FranchiseState): boolean => { const d = draftOf(state); return (!!d && !isDraftDone(d)) || dealsSettled(state); };

/** What the team's word does to a free agent's price, and who won't sign with it: the summer's own free agency reads the same (mind/word.ts). */
const terms = new WeakMap<FranchiseState, { W: WordConfig; t: WordTerms }>();
function termsOf(state: FranchiseState, cfg: LeagueSimConfig): WordTerms | null {
  const W = wordRules(cfg);
  if (!W) return null;
  const had = terms.get(state);
  if (had?.W === W) return had.t;
  const t = wordTerms({ franchise: state, ledger: leagueOf(state)?.ledger, season: state.clock.year }, W);
  terms.set(state, { W, t });
  return t;
}

/** The franchise with its promises as the season has decided them: once the champion is crowned a man can go, and the word given him was kept. */
export function wordStands(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): FranchiseState {
  const W = wordRules(cfg), cp = checkpointIn(state);
  return W && cp && cp.year === state.clock.year && vowsOf(state).length ? asSettled(state, cp.season, W) : state;
}

/** His deal with this team: the market's price, moved by what the team is known for. */
function marketDeal(state: FranchiseState, team: TeamId, id: PlayerId, year: number, C: ContractConfig, cfg: LeagueSimConfig): Contract {
  const p = state.players[id]!, m = leagueMarket(state), pts = termsOf(state, cfg)?.points(team, id) ?? 0;
  return pts ? veteranContract(p, year, m, state.seed, C, askedPrice(marketValue(p, year, m, C), pts, minSalary(p, C))) : veteranContract(p, year, m, state.seed, C);
}

export const MY_MOVES = {
  /** Over the cap, a team short at a position signs a man for the minimum only if the market has him at no more than this many times it. */
  aboutMinimum: 1.25,
};

/**
 * What a free agent signs for now with `room` under the cap: the market's deal. A team under the roster minimum at his
 * position may go over the cap for a man worth about the minimum anyway. A staff may take anyone there for it, but a
 * staff never makes itself short; a person can (a trade, Move to…, cuts), and would have a star for nothing. Room for a
 * better man is made as ever, by letting others go.
 */
function dealFor(state: FranchiseState, team: TeamId, id: PlayerId, year: number, room: number, C: ContractConfig, R: RosterConfig, cfg: LeagueSimConfig): MoveDeal {
  const p = state.players[id]!, full = marketDeal(state, team, id, year, C, cfg), hit = capHit(full, year);
  const minimum = C.minimumOverCap && hit > room && countAt(state, team, p.position) < (R.positionMins[p.position] ?? 0) && hit <= MY_MOVES.aboutMinimum * minSalary(p, C);
  const contract = minimum ? minimumContract(p, year, C) : full;
  return { contract, hit: capHit(contract, year), apy: apyOf(contract), years: contractYears(contract), through: lastYearOf(contract), minimum };
}

export function checkMove(state0: FranchiseState, team: TeamId, move: RosterMove, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, R: RosterConfig = DEFAULT_FRANCHISE_CONFIG.roster): MoveCheck {
  const state = wordStands(contracted(state0), cfg), C = cfg.contracts ?? DEFAULT_CONTRACT_CONFIG, year = moveYear(state), before = capSpace(state, team, year, C);
  const cutId = move.kind === 'cut' ? move.player : move.cut, cut = cutId !== undefined ? cutCost(state, cutId, year) : null;
  const base: MoveCheck = { ok: false, why: null, year, room: { before, after: before }, deal: null, cut, impact: null, spot: null, starts: false, next: null };
  const no = (why: MoveNo, x: Partial<MoveCheck> = {}): MoveCheck => ({ ...base, ...x, why });
  if (drafting(state)) return no('draft');
  const mine = new Set(teamIds(state, team));
  if (cutId !== undefined && !mine.has(cutId)) return no('notYours');
  const signing = move.kind === 'sign' ? state.players[move.player] : undefined;
  if (move.kind === 'sign' && (!signing || whereIs(state, move.player))) return no('notFree');
  if (signing && over(state)) return no('seasonOver');
  let freed = 0;
  if (cut) {
    const c = state.players[cut.player]!.contract;
    if (!c || lastYearOf(c) < year) return no('dealUp');
    freed = cut.saves;
  }
  if (cut && state.rosters[team]!.active.includes(cut.player)) {
    const pos = state.players[cut.player]!.position;
    // Under the minimum there without him, and no signing to take his place.
    if (countAt(state, team, pos) - 1 < (R.positionMins[pos] ?? 0) && signing?.position !== pos) return no('needHim', { at: { position: pos, min: R.positionMins[pos] ?? 0 }, room: { before, after: before + freed } });
  }
  if (move.kind === 'cut') {
    const after = before + freed;
    if (freed < 0 && after < 0) return no('costsRoom', { room: { before, after } });
    return made(state, team, move, { ...base, room: { before, after } }, cfg);
  }
  if (!signing) return no('notFree');
  const deal = dealFor(state, team, move.player, year, before + freed, C, R, cfg), room = { before, after: before + freed - deal.hit };
  const said = saidNo(state, team).get(move.player);
  if (said) return no(said, { deal, room });
  if (youCut(state, team, move.player)) return no('youCut', { deal, room });
  if (termsOf(state, cfg)?.refuses(team, move.player)) return no('broke', { deal, room });
  const active = state.rosters[team]!.active;
  if (active.length - (cut && active.includes(cut.player) ? 1 : 0) >= R.activeMax) return no('rosterFull', { deal, room });
  if (room.after < 0 && !deal.minimum) return no('noRoom', { deal, room });
  // Over the cap, making room is no way to a cut that couldn't be made alone.
  if (room.after < 0 && freed < 0) return no('costsRoom', { deal, room });
  return made(state, team, move, { ...base, deal, room }, cfg);
}

/** The move made: rosters, the depth chart, the deal, what a cut leaves on the cap, and the league's record of it. */
function made(state: FranchiseState, team: TeamId, move: RosterMove, x: MoveCheck, cfg: LeagueSimConfig): MoveCheck {
  let s = state, spot: MoveCheck['spot'] = null, starts = false;
  if (x.cut) s = releasePlayer(s, x.cut.player);
  if (move.kind === 'sign' && x.deal) {
    s = { ...s, players: { ...s.players, [move.player]: { ...s.players[move.player]!, contract: x.deal.contract } } };
    s = assignPlayer(s, move.player, team);
  }
  s = scrubChart(s, team);
  if (move.kind === 'sign') { const l = lineupAfter(state, s, team, move.player, move.start ?? null); s = l.next; spot = l.spot; starts = l.start; }
  else s = fillHoles(s, team, state);
  const settled = settle(state, s, x.year, move.kind === 'sign' ? 'freeAgency' : 'cuts', cfg.contracts ?? DEFAULT_CONTRACT_CONFIG);
  s = settled.state;
  const l = leagueOf(s), cp = checkpointIn(s), week = cp && cp.year === x.year ? cp.week + 1 : 0;
  if (l) s = withLeague(s, { ...l, ledger: withMoves(l.ledger ?? emptyLedger(), x.year, settled.moves.map((m) => ({ ...m, week })), cfg.history.ledgerSeasons ?? 3) });
  if (x.cut) s = addMoments(s, [[x.cut.player, { k: 'released', y: state.clock.year, from: team }]]);
  return { ...x, ok: true, impact: teamImpact(state, s, team, cfg.contracts ?? DEFAULT_CONTRACT_CONFIG), spot, starts, next: s };
}

/**
 * Who the person could cut to sign `player`, so that the signing goes through: the weakest first, pinned men and those he gave his word to last. Empty: nobody's
 * leaving makes it work (or nobody has to go: `checkMove` without a `cut` says).
 */
export function cutsThatFit(state0: FranchiseState, team: TeamId, player: PlayerId, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): PlayerId[] {
  const state = contracted(state0);
  const pinned = new Set([...pinsOf(state, team).map((p) => p.id), ...(wordRules(cfg) ? vowsOf(state).filter((v) => v.team === team && v.state === 'open').map((v) => v.player) : [])]);
  return [...(state.rosters[team]?.active ?? [])].filter((cut) => fits(state, team, player, cut, cfg))
    .sort((a, b) => Number(pinned.has(a)) - Number(pinned.has(b)) || overall(state.players[a]!) - overall(state.players[b]!) || (a < b ? -1 : 1));
}

/** Would the signing go through with this man cut? Only the rules, without making the move. */
function fits(state: FranchiseState, team: TeamId, player: PlayerId, cut: PlayerId, cfg: LeagueSimConfig, R: RosterConfig = DEFAULT_FRANCHISE_CONFIG.roster): boolean {
  const C = cfg.contracts ?? DEFAULT_CONTRACT_CONFIG, year = moveYear(state), p = state.players[player], m = state.players[cut];
  if (!p || !m?.contract || lastYearOf(m.contract) < year) return false;
  const n = countAt(state, team, m.position) - 1, min = R.positionMins[m.position] ?? 0, same = m.position === p.position;
  if (n < min && !same) return false;
  const saves = cutSavings(m.contract, year), room = capSpace(state, team, year, C) + saves, deal = dealFor(state, team, player, year, room, C, R, cfg);
  return deal.hit <= room || (deal.minimum && saves >= 0);
}

/** What a free agent would sign for with a team now. */
export interface Asking { apy: number; years: number; hit: number; /** Within the team's cap room as it is. */ fits: boolean; /** Why he won’t sign with this team now, whatever it pays. */ refuses: 'left' | 'letGo' | 'youCut' | 'broke' | null }

/** Everyone the team could try to sign, and his price. */
export function askingOf(state0: FranchiseState, team: TeamId, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): Map<PlayerId, Asking> {
  const state = contracted(state0);
  if (drafting(state)) return new Map();
  const C = cfg.contracts ?? DEFAULT_CONTRACT_CONFIG, year = moveYear(state), room = capSpace(state, team, year, C);
  const gone = saidNo(state, team), word = termsOf(state, cfg);
  return new Map(freeAgents(state).map((id) => { const c = marketDeal(state, team, id, year, C, cfg), hit = capHit(c, year); return [id, { apy: apyOf(c), years: contractYears(c), hit, fits: hit <= room, refuses: gone.get(id) ?? (youCut(state, team, id) ? 'youCut' : word?.refuses(team, id) ? 'broke' : null) }]; }));
}

/** The team without a man, whose deal just ran out: who takes over his spots, and the unit ratings. */
export function ifHeGoes(state: FranchiseState, team: TeamId, id: PlayerId): TradeImpact {
  return teamImpact(state, fillHoles(scrubChart(releasePlayer(state, id), team), team, state), team);
}
