/**
 * Contracts and the salary cap (pure). A contract is the salaries of its seasons from `startYear`, a signing bonus
 * prorated evenly over them, and a guarantee (money paid however it ends: the bonus first, then the earliest salaries).
 * A season's cap hit is its salary plus the bonus's share; a team's payroll is its players' hits plus its dead money.
 * Releasing a player moves what's still owed of his guarantee and his unpaid bonus into dead money that season.
 * Contracts come from value at signing (`marketValue`: his percentile at his position, shaded for age) or the rookie
 * scale (`rookieContract`, by overall pick). Every number is in `ContractConfig`; every draw is seeded.
 */
import { exp, pow } from '../../../engine/src/math/det';
import { hashUnit } from '../trade/noise';
import { ageOf, overall } from '../player';
import { POSITIONS, type Position } from '../positions';
import type { Contract, FranchiseState, Player, PlayerId, TeamId } from '../types';
import { DEFAULT_CONTRACT_CONFIG, type ContractConfig } from './config';

/** The cap book kept in the save (`extra.cap`): dead money by team and season. */
export interface CapBook {
  dead: Record<TeamId, Record<string, number>>;
}

const ROUND = 5;
const money = (x: number): number => Math.round(x / ROUND) * ROUND;

export const contractYears = (c: Contract): number => c.salaries.length;
export const lastYearOf = (c: Contract): number => c.startYear + c.salaries.length - 1;
/** Index of `year` in the deal, or -1 outside it. */
export const yearIndex = (c: Contract, year: number): number => { const i = year - c.startYear; return i >= 0 && i < c.salaries.length ? i : -1; };
const proration = (c: Contract): number => c.signingBonus / Math.max(1, c.salaries.length);

/** His cap hit in `year`: that season's salary plus the bonus's share (0 outside the deal). */
export function capHit(c: Contract | null, year: number): number {
  if (!c) return 0;
  const i = yearIndex(c, year);
  return i < 0 ? 0 : Math.round(c.salaries[i]! + proration(c));
}

/** Money paid over the deal (salaries plus bonus). */
export const totalValue = (c: Contract): number => c.salaries.reduce((a, b) => a + b, 0) + c.signingBonus;
/** Average a season. */
export const apyOf = (c: Contract): number => Math.round(totalValue(c) / Math.max(1, c.salaries.length));
/** Money still to be paid from `year` on (salaries; the bonus was paid at signing). */
export const moneyLeft = (c: Contract, year: number): number => c.salaries.reduce((a, s, i) => a + (c.startYear + i >= year ? s : 0), 0);

/** Dead money if he's released before `year` is played: the bonus not yet counted, plus guaranteed salary not yet paid. */
export function deadIfCut(c: Contract | null, year: number): number {
  if (!c) return 0;
  const n = c.salaries.length, i = Math.max(0, Math.min(n, year - c.startYear));
  if (i >= n) return 0;
  const bonusLeft = proration(c) * (n - i);
  const salaryGuarantee = Math.max(0, c.guaranteed - c.signingBonus);
  const paid = c.salaries.slice(0, i).reduce((a, b) => a + b, 0);
  return Math.round(bonusLeft + Math.max(0, salaryGuarantee - paid));
}

/** What releasing him before `year` saves on this season's cap (negative: it costs room). */
export const cutSavings = (c: Contract | null, year: number): number => capHit(c, year) - deadIfCut(c, year);

export const minSalary = (p: Pick<Player, 'experience'>, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): number =>
  cfg.minSalary[Math.min(cfg.minSalary.length - 1, Math.max(0, p.experience))]!;

/** What a player is worth on the market's yardstick: his overall, or (an adaptive league) his overall plus his production. */
export type WorthFn = (p: Pick<Player, 'position' | 'ratings'> & { id?: string }) => number;

/** The league's overalls by position (rostered players, at the position they're listed at), sorted: the market's yardstick (and the worth it was measured by). */
export type Market = Record<Position, number[]> & { worth?: WorthFn };

export function marketOf(state: FranchiseState, worth?: WorthFn): Market {
  const m = Object.fromEntries(POSITIONS.map((p) => [p, [] as number[]])) as unknown as Market;
  for (const r of Object.values(state.rosters)) for (const id of [...r.active, ...r.reserve]) {
    const p = state.players[id];
    if (p) m[p.position].push(worth ? worth(p) : overall(p));
  }
  for (const p of POSITIONS) m[p].sort((a, b) => a - b);
  if (worth) Object.defineProperty(m, 'worth', { value: worth, enumerable: false });
  return m;
}

/**
 * The positions he's priced at: his listed one and, if he was relisted, where he learned the game. Every price takes the
 * higher (relisting a QB as a kicker before he re-signs doesn't make him cheap).
 */
const pricedAt = (p: Pick<Player, 'position' | 'trainedAt'>): Position[] => (p.trainedAt && p.trainedAt !== p.position ? [p.position, p.trainedAt] : [p.position]);

function percentileAt(market: Market, p: Pick<Player, 'position' | 'ratings'> & { id?: string }, pos: Position): number {
  const q = { ...p, position: pos }, xs = market[pos], o = market.worth ? market.worth(q) : overall(q);
  if (!xs.length) return 0.5;
  let below = 0, same = 0;
  for (const x of xs) { if (x < o) below++; else if (x === o) same++; }
  return Math.min(1, Math.max(0, (below + same / 2) / xs.length));
}

/** His percentile (0–1) at his position: the share of the league's players there below him, ties counted half (the higher of `pricedAt`). */
export function percentileOf(market: Market, p: Pick<Player, 'position' | 'trainedAt' | 'ratings'> & { id?: string }): number {
  return Math.max(...pricedAt(p).map((pos) => percentileAt(market, p, pos)));
}

/** What he's worth a season on the open market in `year` (thousands): the higher of `pricedAt`. */
export function marketValue(p: Player, year: number, market: Market, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): number {
  const min = minSalary(p, cfg);
  const age = Math.max(cfg.ageFloor, 1 - cfg.agePerYear * Math.max(0, ageOf(p, year) - cfg.ageFrom));
  return Math.max(...pricedAt(p).map((pos) => {
    const top = cfg.topShare[pos] * cfg.cap;
    return money(Math.max(min, min + (top - min) * pow(percentileAt(market, p, pos), cfg.curve) * age));
  }));
}

/** Seasons of a new deal for him in `year` (by age; seeded). */
export function yearsFor(p: Player, year: number, seed: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): number {
  const age = ageOf(p, year), b = cfg.years.find((x) => age <= x.upTo) ?? cfg.years[cfg.years.length - 1]!;
  return b.base + Math.floor(hashUnit(seed, 'contract-years', p.id, year) * (b.extra + 1));
}

/** A deal worth `apy` a season for `years` from `startYear`: rising salaries, a prorated bonus, a guarantee. */
export function makeContract(apy: number, years: number, startYear: number, o: { min: number; bonusShare: number; guaranteed: number }, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): Contract {
  const n = Math.max(1, years), total = apy * n;
  const bonus = apy >= cfg.bonusFrom * o.min ? money(total * o.bonusShare) : 0;
  const weights = Array.from({ length: n }, (_, i) => pow(1 + cfg.raise, i)), w = weights.reduce((a, b) => a + b, 0);
  const salaries = weights.map((x) => Math.max(o.min, money(((total - bonus) * x) / w)));
  const guaranteed = Math.min(total, Math.max(bonus, money(o.guaranteed)));
  return { startYear, salaries, guaranteed, signingBonus: bonus };
}

/** A veteran deal at his market value from `year`. */
export function veteranContract(p: Player, year: number, market: Market, seed: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG, apy = marketValue(p, year, market, cfg)): Contract {
  const n = yearsFor(p, year, seed, cfg), pct = percentileOf(market, p), min = minSalary(p, cfg);
  return makeContract(apy, n, year, { min, bonusShare: cfg.bonusShare, guaranteed: apy * n * (cfg.guaranteeBase + cfg.guaranteeTop * pct) }, cfg);
}

/**
 * His overall pick. The draft records the overall number; a generated league's veterans carry the pick within the
 * round, which is told apart because an overall pick in round r is past (r − 1) × teams.
 */
export const overallPick = (d: NonNullable<Player['draft']>, teams: number): number => (d.pick <= (d.round - 1) * teams ? (d.round - 1) * teams + d.pick : d.pick);

/** The rookie scale: a deal by overall pick (undrafted: the minimum, nothing guaranteed). */
export function rookieContract(p: Player, startYear: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG, teams = 32): Contract {
  const min = minSalary({ experience: 0 }, cfg), n = cfg.rookieYears;
  if (!p.draft) return makeContract(min, n, startYear, { min, bonusShare: 0, guaranteed: 0 }, cfg);
  // His pick as it would be in a league of `rookieScaleTeams` (the same pick in a 32-team league).
  const no = 1 + ((overallPick(p.draft, teams) - 1) * cfg.rookieScaleTeams) / teams;
  const apy = money(min + (cfg.rookieTop * cfg.cap - min) * exp(-(no - 1) / cfg.rookieDecay));
  const full = no <= cfg.rookieFullyGuaranteedPicks;
  const c = makeContract(apy, n, startYear, { min, bonusShare: cfg.rookieBonusShare, guaranteed: 0 }, { ...cfg, bonusFrom: 0 });
  return full ? { ...c, guaranteed: totalValue(c) } : c;
}

/** A one-season deal at the minimum (or the practice squad's pay). */
export const minimumContract = (p: Player, year: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG, practice = false): Contract =>
  ({ startYear: year, salaries: [practice ? cfg.practiceSalary : minSalary(p, cfg)], guaranteed: 0, signingBonus: 0 });

// ---- the cap book ----

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function capBookOf(state: FranchiseState): CapBook {
  const c = state.extra?.['cap'];
  return isObj(c) && isObj(c['dead']) ? (c as unknown as CapBook) : { dead: {} };
}

export const withCapBook = (state: FranchiseState, book: CapBook): FranchiseState => ({ ...state, extra: { ...state.extra, cap: book } });

export const deadMoney = (state: FranchiseState, team: TeamId, year: number): number => capBookOf(state).dead[team]?.[String(year)] ?? 0;

/** Every player on a team's rosters (active, practice, reserve). */
export const teamIds = (state: FranchiseState, team: TeamId): PlayerId[] => { const r = state.rosters[team]; return r ? [...r.active, ...r.practice, ...r.reserve] : []; };

/** A team's payroll in `year`: every rostered player's cap hit plus its dead money. */
export function payroll(state: FranchiseState, team: TeamId, year: number): number {
  let sum = deadMoney(state, team, year);
  for (const id of teamIds(state, team)) sum += capHit(state.players[id]?.contract ?? null, year);
  return sum;
}

export const capSpace = (state: FranchiseState, team: TeamId, year: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): number => cfg.cap - payroll(state, team, year);

/** Add dead money to a team's `year` (old seasons past `deadKeep` are dropped). */
export function addDead(book: CapBook, team: TeamId, year: number, amount: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): CapBook {
  if (amount <= 0) return book;
  const mine: Record<string, number> = {};
  for (const [y, v] of Object.entries(book.dead[team] ?? {})) if (Number(y) >= year - cfg.deadKeep) mine[y] = v;
  mine[String(year)] = (mine[String(year)] ?? 0) + amount;
  return { dead: { ...book.dead, [team]: mine } };
}

// ---- giving contracts ----

/** Which team's roster each player is on. */
export function teamOfAll(state: FranchiseState): Map<PlayerId, TeamId> {
  const m = new Map<PlayerId, TeamId>();
  for (const [t, r] of Object.entries(state.rosters)) for (const id of [...r.active, ...r.practice, ...r.reserve]) m.set(id, t);
  return m;
}

/**
 * Every rostered player (of `only`, if given) without a deal covering `year` gets one: a rookie (no experience, drafted) the scale, a
 * practice squad player the practice pay, everyone else his market value. `midDeal` (a new league) starts veterans
 * and rookies part of the way through their deals, seeded, so contracts don't all expire together.
 */
export function fillContracts(state: FranchiseState, year: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG, o: { midDeal?: boolean; only?: ReadonlySet<PlayerId> } = {}): FranchiseState {
  const market = marketOf(state), players = { ...state.players };
  let changed = false;
  for (const [t, r] of Object.entries(state.rosters)) {
    const practice = new Set(r.practice);
    for (const id of [...r.active, ...r.practice, ...r.reserve]) {
      const p = players[id];
      if (!p || (o.only && !o.only.has(id)) || (p.contract && yearIndex(p.contract, year) >= 0)) continue;
      let c: Contract;
      if (practice.has(id)) c = minimumContract(p, year, cfg, true);
      else if (p.draft && p.experience < cfg.rookieYears && (o.midDeal || p.experience === 0)) c = rookieContract(p, year - p.experience, cfg, state.league.teams.length);
      else {
        c = veteranContract(p, year, market, state.seed, cfg);
        if (o.midDeal) { const back = Math.floor(hashUnit(state.seed, 'contract-elapsed', id, t) * c.salaries.length); c = { ...c, startYear: year - back }; }
      }
      players[id] = { ...p, contract: c }; changed = true;
    }
  }
  return changed ? { ...state, players } : state;
}

const scaled = (c: Contract, k: number): Contract => ({ ...c, salaries: c.salaries.map((x) => money(x * k)), signingBonus: money(c.signingBonus * k), guaranteed: money(c.guaranteed * k) });

/**
 * Contracts for a franchise that has none (a new league, or a save from before contracts). A team that would start
 * over the cap had its veterans sign for less: their deals are scaled so it starts `startRoom` under.
 */
export function withContracts(state: FranchiseState, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): FranchiseState {
  const year = state.clock.year, s = fillContracts(state, year, cfg, { midDeal: true }), players = { ...s.players };
  for (const t of Object.keys(s.rosters)) {
    // Only a team that just got deals is fitted under the cap: deals already signed stand (an old save, a league).
    if (!teamIds(s, t).some((id) => !state.players[id]?.contract)) continue;
    const over = payroll(s, t, year) - cfg.cap * (1 - cfg.startRoom);
    if (over <= 0) continue;
    const vets = teamIds(s, t).filter((id) => { const p = s.players[id]!; return p.contract && !(p.draft && p.experience < cfg.rookieYears) && capHit(p.contract, year) > minSalary(p, cfg); });
    const vetHits = vets.reduce((a, id) => a + capHit(s.players[id]!.contract, year), 0);
    if (vetHits <= 0) continue;
    const k = Math.max(0, (vetHits - over) / vetHits);
    for (const id of vets) players[id] = { ...players[id]!, contract: scaled(players[id]!.contract!, k) };
  }
  return { ...s, players };
}

// ---- what a deal does to a player's trade value ----

const markets = new WeakMap<FranchiseState, Market>();
const marketCached = (state: FranchiseState): Market => { let m = markets.get(state); if (!m) { m = marketOf(state); markets.set(state, m); } return m; };

/**
 * The trade model's contract factor: a player paid under his market value is worth more in a trade, one paid over it
 * less (`tradeSurplus`); no deal, no effect.
 */
export function contractFactor(state: FranchiseState, p: Player, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): { factor: number; reason?: string } {
  const year = state.clock.year, hit = capHit(p.contract, year);
  if (!p.contract || hit <= 0) return { factor: 1 };
  const value = marketValue(p, year, marketCached(state), cfg);
  const k = Math.min(cfg.tradeMax, Math.max(cfg.tradeMin, 1 + (cfg.tradeSurplus * (value - hit)) / Math.max(value, hit)));
  if (Math.abs(k - 1) < 0.02) return { factor: 1 };
  const m = (x: number): string => `$${(x / 1000).toFixed(1)}M`;
  return { factor: k, reason: k > 1 ? `A bargain: ${m(hit)} this season for ${m(value)} of value.` : `Paid ${m(hit)} this season for ${m(value)} of value.` };
}
