/**
 * Before his deal ends: what each man of a team whose deal is up after this season is weighing, while there is still
 * time to act (start him, win, trade him). His reasons are as they stand today, from the true facts and from what you know
 * of who he is (`known`), never his true scores. What he will ask and whether he stays comes from running the summer
 * itself many times under other dice (`summers`), so its ranges are as wide as a summer is. Pure; no game is played.
 */
import { DEFAULT_CONTRACT_CONFIG, lastYearOf, marketOf, minSalary, percentileOf, type WorthFn } from '../../franchise/contracts';
import { ageOf, overall } from '../../franchise/player';
import { deriveSeed } from '../../franchise/seeds';
import { hashNormal, hashUnit } from '../../franchise/trade/noise';
import type { Position } from '../../franchise/positions';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { expireContracts } from '../cap';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { developAll, retireChance, retirements } from '../offseason';
import type { LeagueSeason } from '../season';
import { worldOf } from '../saved';
import { asSettled, wordReader, wordRules } from './word';
import { DEFAULT_USAGE_CONFIG } from '../usage/config';
import { withCharts } from '../usage/inseason';
import { learnUsage } from '../usage/learn';
import type { UsageModel } from '../usage/model';
import { usageConfigOf, usageModelOf, type LeagueWorld } from '../world';
import { answerFor, DEFAULT_STAY_CONFIG, stayFacts, stayRange, type KnownMind, type Range, type StayAnswer, type StayFacts, type StayRange, type StayRules, type StaySource } from './stay';

/** What your staff's rule says of him as he stands today: it wants him, or lets him go (and why). */
export type StaffView = 'wants' | 'tooOld' | 'notGoodEnough' | 'practice';

export interface StayPreview {
  player: PlayerId;
  facts: StayFacts;
  range: StayRange;
  /** What the summers run ahead came to. */
  odds: StayOdds;
  staff: StaffView;
  /** Regular-season games his team still has (the ones his record counts), and whether the season is still on. */
  gamesLeft: number;
  open: boolean;
  /** Staffs learn from film and have none yet: their eye may still move his price more than the range shows. */
  blind: boolean;
}

/** How the look ahead is worked out. */
export const LOOK_AHEAD = {
  /** Leagues aged a year under other dice, and summers of your own team run in each: `leagues` x `summers` in all. */
  leagues: 12, summers: 4,
  /** A range runs from this share of them to its mirror: four in five land inside. */
  tail: 0.1,
  /** The rest of the season's wins: his team's record so far, plus this many games won and lost at even odds. */
  evenGames: 4,
};

/** What the summers came to for one man. Shares are 0 to 1. */
export interface StayOdds {
  /** Of all: he retires; your staff doesn't want him back. */
  retires: number;
  letGo: number;
  /** Of those it wants him in: he leaves; there is no room for what he asks. */
  leaves: number;
  noRoom: number;
  /** What he asks when he would stay (thousands a season), and its share over the market (percent). Null: too few to say. */
  asked: Range | null;
  share: Range | null;
  /** Asked back by the person, whatever his staff thinks: how often he would leave all the same, and what he'd ask when not (null: too few to say). */
  would?: { leaves: number; asked: Range | null };
}

/** The next one after `n` falls under the k-th smallest k times in n + 1, so that k is the one to show for a tail. */
const middle = (xs: number[], tail: number): Range | null => {
  const k = Math.floor(tail * (xs.length + 1));
  if (k < 1) return null;
  const v = [...xs].sort((a, b) => a - b);
  return { lo: v[k - 1]!, hi: v[v.length - k]! };
};

/**
 * The summer to come, run many times under dice that are not the game's own: everyone ages (`developAll`), some retire,
 * the rest of the season is won and lost, and the staff and the man settle it (`expireContracts`). His hidden scores are
 * drawn from what you know of him, never read. What it leaves out: depth chart changes, promises the season hasn't settled yet (the page says so), and in a league's very first weeks, film nobody has seen the like of.
 */
function* summers(w: LeagueWorld, f: FranchiseState, team: TeamId, season: PreviewSeason, known: (id: PlayerId) => KnownMind, gamesLeft: number, eye: ReturnType<typeof worthIn>, cfg: LeagueSimConfig, how: typeof LOOK_AHEAD): Generator<void, { runs: SummerRun[] }, void> {
  const year = season.year + 1, C = cfg.contracts ?? DEFAULT_CONTRACT_CONFIG, S = cfg.stay ?? DEFAULT_STAY_CONFIG, r = f.rosters[team]!, ids = [...r.active, ...r.practice, ...r.reserve];
  const facts = stayFacts({ franchise: f, ...wordOf(w, f, season, cfg), careers: w.careers, ledger: w.ledger, season: season.year, records: season.records, starters: cfg.trades.starters }, year);
  const { worth, worthTo, drift } = eye, minds = new Map(ids.map((id) => [id, known(id)]));
  const at: FranchiseState = { ...f, clock: { year, phase: 'offseason', week: 0 } }, now = season.records[team] ?? { w: 0, l: 0, t: 0 }, n = now.w + now.l + now.t;
  const p = (now.w + now.t / 2 + how.evenGames) / (n + 2 * how.evenGames), runs: SummerRun[] = [];
  for (let i = 0; i < how.leagues; i++) {
    const league = deriveSeed(f.seed, 'stay-ahead', year, season.week, i), aged = retirements(developAll({ ...at, seed: league }, cfg), w.unsigned, cfg).state;
    for (let j = 0; j < how.summers; j++) {
      const seed = deriveSeed(league, 'summer', j), gone = new Set<PlayerId>(), drawn: Record<PlayerId, Player> = {};
      for (const id of ids) {
        const him = f.players[id]!, m = minds.get(id)!, personality = { ...him.personality };
        for (const k of ['workEthic', 'loyalty', 'ambition'] as const) { const e = m[k] ?? { lo: 0, hi: 100 }; personality[k] = Math.min(100, Math.max(0, (e.lo + e.hi) / 2 + ((e.hi - e.lo) / 2) * hashNormal(seed, 'mind', id, k))); }
        drawn[id] = { ...him, personality };
      }
      const older = developAll({ ...at, seed, players: drawn }, cfg).players, players = { ...aged.players, ...older };
      for (const id of ids) if (hashUnit(seed, 'retire', year, id) < retireChance(older[id]!, year, 0, cfg)) { gone.add(id); delete players[id]; }
      let won = 0;
      for (let g = 0; g < gamesLeft; g++) if (hashUnit(seed, 'game', g) < p) won++;
      const stay: StayRules = { cfg: S, facts: (q, t, market) => ({ ...facts(q, t, market), won: now.w + won, lost: now.l + gamesLeft - won }) };
      // His film still to come: on your own men only, one draw each; the market is the whole league's and hardly moves.
      const shift = new Map(ids.map((id) => [id, drift(f.players[id]!.position) * hashNormal(seed, 'film', id)])), off = (q: { id?: string }): number => (q.id && shift.get(q.id)) || 0;
      const here = (x: PlayerId[]): PlayerId[] => x.filter((id) => !gone.has(id));
      const state: FranchiseState = { ...aged, players, rosters: { ...aged.rosters, [team]: { ...r, active: here(r.active), practice: here(r.practice), reserve: here(r.reserve) } } };
      const settled = expireContracts(state, year, C, worth && ((q) => worth(q) + off(q)), worthTo && ((t, q) => worthTo(t, q) + off(q)), stay, team), { market } = settled;
      const would = new Map(ids.filter((id) => !gone.has(id) && ends(f.players[id]!, year)).map((id) => { const p = players[id]!, a = answerFor(p, team, year, market, stay, C, minSalary(p, C)); return [id, a.ask.leaves ? null : a.asked]; }));
      runs.push({ gone, would, answers: settled.answers ?? [] });
    }
    yield;
  }
  return { runs };
}

/** One summer run ahead: who retired, what the men his staff wanted said, and what every man whose deal ends would ask if wanted (null: he leaves). */
interface SummerRun { gone: Set<PlayerId>; answers: StayAnswer[]; would: Map<PlayerId, number | null> }

/** His deal is over by `year`. */
const ends = (p: Player, year: number): boolean => !p.contract || lastYearOf(p.contract) < year;

/** What the season so far must say. */
type PreviewSeason = Pick<LeagueSeason, 'year' | 'records' | 'charts' | 'schedule' | 'week' | 'champion' | 'tape' | 'word'>;

/** What a team's word is worth to a man (./word.ts), with that switch on: promises he hasn't signed on yet included. */
function wordOf(w: LeagueWorld, f: FranchiseState, season: PreviewSeason, cfg: LeagueSimConfig): Pick<StaySource, 'word'> {
  const W = wordRules(cfg), read = W ? wordReader({ franchise: asSettled(f, season, W), ledger: w.ledger, season: season.year }, W) : null;
  return read ? { word: (id, t) => read(id, t).stay } : {};
}

/**
 * The worth the summer reads: what staffs make of their film once this season's, as far as it has gone, is added to it.
 * `drift`: how far the rest of the season's film may still move a man at a position (one sd): as far as the games so far
 * have moved the men there, by the square root of the games. Before a game is played, as far as film moves the men there
 * in all: a season's worth of it is still to come. `blind`: staffs learn from film and there is none at all yet, so
 * how far it will move him can't be said.
 */
function worthIn(w: LeagueWorld, f: FranchiseState, season: PreviewSeason, gamesLeft: number, cfg: LeagueSimConfig): { worth?: WorthFn; worthTo?: (t: TeamId, p: Player) => number; drift: (pos: Position) => number; blind: boolean } {
  const model = (x: LeagueWorld): UsageModel | null => { const m = x.adapt && x.usage ? usageModelOf(x, usageConfigOf(cfg)) : null; return m && m.seasons > 0 ? m : null; };
  const film = !!w.adapt && DEFAULT_USAGE_CONFIG.enabled && season.week > 0, m = model(film ? { ...w, usage: learnUsage(w.usage, season.tape.usage, f, f) } : w);
  if (!m) return { drift: () => 0, blind: !!w.adapt && DEFAULT_USAGE_CONFIG.enabled };
  const played = film && Object.values(season.records).some((x) => x.w + x.l + x.t > 0), before = (played ? model(w)?.worth : undefined) ?? overall, moved = new Map<Position, number[]>(), sd = new Map<Position, number>(), games = Object.values(season.records).reduce((a, x) => a + x.w + x.l + x.t, 0) / Math.max(1, Object.keys(season.records).length);
  for (const r of Object.values(f.rosters)) for (const id of r.active) { const p = f.players[id]!; moved.set(p.position, [...(moved.get(p.position) ?? []), m.worth(p) - before(p)]); }
  for (const [pos, xs] of moved) { const mean = xs.reduce((a, b) => a + b, 0) / xs.length; sd.set(pos, Math.sqrt((xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length) * (played ? gamesLeft / games : 1))); }
  return { worth: m.worth, ...(m.cfg.oneWorth.enabled ? { worthTo: (t: TeamId, p: Player): number => m.worthTo(t, p) } : {}), drift: (pos) => sd.get(pos) ?? 0, blind: false };
}

/** The men of `team` whose deals end after this season, the staff's best first. `season`: the season so far. */
export function stayPreview(...a: Parameters<typeof previewing>): StayPreview[] {
  const run = previewing(...a);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

/** `stayPreview` a step at a time (each `next` ages one league), for a screen that stays alive while it works. */
export function* previewing(state: FranchiseState, team: TeamId, season: PreviewSeason, known: (id: PlayerId) => KnownMind, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, how: typeof LOOK_AHEAD = LOOK_AHEAD): Generator<void, StayPreview[], void> {
  const w = worldOf(state), f = withCharts(w.franchise, season.charts), year = season.year + 1, C = cfg.contracts ?? DEFAULT_CONTRACT_CONFIG, S = cfg.stay ?? DEFAULT_STAY_CONFIG;
  const r = f.rosters[team];
  if (!r) return [];
  const gamesLeft = season.schedule.games.filter((g) => g.week > season.week && (g.home === team || g.away === team)).length;
  const eye = worthIn(w, f, season, gamesLeft, cfg), { worth, worthTo } = eye;
  yield;
  const market = marketOf(f, worth), mine = worthTo ? Object.assign({ ...market }, { worth: (p: Parameters<WorthFn>[0]) => worthTo(team, p as Player) }) : market;
  const facts = stayFacts({ franchise: f, ...wordOf(w, f, season, cfg), careers: w.careers, ledger: w.ledger, season: season.year, records: season.records, starters: cfg.trades.starters }, year);
  const { runs } = yield* summers(w, f, team, season, known, gamesLeft, eye, cfg, how);
  const practice = new Set(r.practice), value = (p: Player): number => (worthTo ? worthTo(team, p) : worth ? worth(p) : overall(p));
  return [...r.active, ...r.practice, ...r.reserve].map((id) => f.players[id]!).filter((p) => ends(p, year))
    .sort((a, b) => value(b) - value(a) || (a.id < b.id ? -1 : 1))
    .map((p) => {
      const fact = facts(p, team, market), staff: StaffView = practice.has(p.id) ? 'practice' : ageOf(p, year) > C.resignMaxAge ? 'tooOld' : percentileOf(mine, p) < C.resignPct ? 'notGoodEnough' : 'wants';
      const said = runs.flatMap((x) => x.answers.filter((a) => a.player === p.id)), stays = said.filter((a) => a.outcome !== 'left'), retires = runs.filter((x) => x.gone.has(p.id)).length;
      const of = (outcome: StayAnswer['outcome']): number => (said.length ? said.filter((a) => a.outcome === outcome).length / said.length : 0);
      const would = runs.flatMap((x) => (x.would.has(p.id) ? [x.would.get(p.id)!] : [])), paid = would.filter((a): a is number => a !== null);
      const odds: StayOdds = {
        retires: retires / runs.length, letGo: (runs.length - retires - said.length) / runs.length, leaves: of('left'), noRoom: of('noRoom'),
        asked: middle(stays.map((a) => a.asked), how.tail), share: middle(stays.map((a) => (100 * a.asked) / a.market - 100), how.tail),
        would: { leaves: would.length ? 1 - paid.length / would.length : 0, asked: middle(paid, how.tail) },
      };
      return { player: p.id, facts: fact, range: stayRange(fact, known(p.id), S), odds, staff, gamesLeft, open: season.champion === null, blind: eye.blind };
    });
}
