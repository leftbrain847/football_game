/**
 * Before his deal ends: what each man of a team whose deal is up after this season is weighing, while there is still
 * time to act (start him, win, trade him). Everything is as it stands today, read from the true facts and from what
 * you know of who he is (`known`), never his true scores: a range where you don't know him. The staff's side comes from
 * the re-signing itself (`expireContracts`), run on the league as it stands at market prices. Pure; nothing is played.
 */
import { DEFAULT_CONTRACT_CONFIG, lastYearOf, marketOf, marketValue, minSalary, percentileOf } from '../../franchise/contracts';
import { ageOf, overall } from '../../franchise/player';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { expireContracts } from '../cap';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import type { LeagueSeason } from '../season';
import { worldOf } from '../saved';
import { usageConfigOf, usageModelOf } from '../world';
import { asSettled, wordReader, wordRules } from './word';
import { withCharts } from '../usage/inseason';
import { DEFAULT_USAGE_CONFIG } from '../usage/config';
import { learnUsage } from '../usage/learn';
import { useKeyOf } from '../usage/record';
import type { Position } from '../../franchise/positions';
import { playSummers, type Summers, type ToCome } from './summers';
import { DEFAULT_STAY_CONFIG, askedPrice, stayFacts, stayRange, type KnownMind, type Range, type StayFacts, type StayRange } from './stay';

/** What your staff would do with him today: want him and have the room, want him and not, or let him go (and why). */
export type StaffView = 'wants' | 'noRoom' | 'tooOld' | 'notGoodEnough' | 'practice';

export interface StayPreview {
  player: PlayerId;
  facts: StayFacts;
  range: StayRange;
  /** His price a season on the open market today, and what he would ask to stay (thousands). */
  market: number;
  asked: Range;
  staff: StaffView;
  /** Regular-season games his team still has (the ones his record counts), and whether the season is still on. */
  gamesLeft: number;
  open: boolean;
  /** How the coming summer goes for him, played out many times over. */
  summers: Summers;
}

/** The men of `team` whose deals end after this season, the staff's best first. `season`: the season so far. */
export function stayPreview(...args: Parameters<typeof previewing>): StayPreview[] {
  const run = previewing(...args);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

/** The same a step at a time, yielding the share done, for a screen that stays alive while it runs. */
export function* previewing(state: FranchiseState, team: TeamId, season: Pick<LeagueSeason, 'year' | 'records' | 'charts' | 'schedule' | 'week' | 'champion' | 'tape' | 'word'>, known: (id: PlayerId) => KnownMind, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): Generator<number, StayPreview[], void> {
  const w = worldOf(state), f = withCharts(w.franchise, season.charts), year = season.year + 1, C = cfg.contracts ?? DEFAULT_CONTRACT_CONFIG, S = cfg.stay ?? DEFAULT_STAY_CONFIG;
  const r = f.rosters[team];
  if (!r) return [];
  // The same worth the summer reads, from the film there is so far.
  // The film the summer will read: this season's too, as far as it goes.
  const usage = w.adapt && DEFAULT_USAGE_CONFIG.enabled ? learnUsage(w.usage, season.tape.usage, w.franchise, w.franchise) : undefined;
  const model = usage ? usageModelOf({ ...w, usage }, usageConfigOf(cfg)) : null, film = !!model && model.seasons > 0, one = film && model.cfg.oneWorth.enabled;
  const worth = film ? model.worth : undefined, worthTo = one ? (t: TeamId, p: Player): number => model.worthTo(t, p) : undefined;
  const market = marketOf(f, worth), mine = worthTo ? Object.assign({ ...market }, { worth: (p: Parameters<NonNullable<typeof worth>>[0]) => worthTo(team, p as Player) }) : market;
  const W = wordRules(cfg), read = W ? wordReader({ franchise: asSettled(f, season, W), ledger: w.ledger, season: season.year }, W) : null;
  const facts = stayFacts({ franchise: f, ...(read ? { word: (id: PlayerId, t: TeamId) => read(id, t).stay } : {}), careers: w.careers, ledger: w.ledger, season: season.year, records: season.records, starters: cfg.trades.starters }, year);
  const kept = new Set(expireContracts(f, year, C, worth, worthTo).moves.filter((m) => m.kind === 'resign' && m.team === team).map((m) => m.player));
  const practice = new Set(r.practice), value = (p: Player): number => (worthTo ? worthTo(team, p) : worth ? worth(p) : overall(p));
  const gamesLeft = season.schedule.games.filter((g) => g.week > season.week && (g.home === team || g.away === team)).length;
  const ending = [...r.active, ...r.practice, ...r.reserve].map((id) => f.players[id]!).filter((p) => !p.contract || lastYearOf(p.contract) < year);
  // While there are games left: what they might still do to records and film, going by the season so far.
  let toCome: ToCome | undefined;
  if (gamesLeft > 0) {
    const was = w.adapt && w.usage ? usageModelOf(w, usageConfigOf(cfg)) : null, before = was && was.seasons > 0 ? was.worth : overall, playing = new Set(Object.keys(season.tape.usage?.p ?? {}).map((k) => useKeyOf(k).id)), moved: Partial<Record<Position, number[]>> = {};
    if (worth) for (const id of playing) { const p = f.players[id]; if (p) (moved[p.position] ??= []).push(worth(p) - before(p)); }
    const rec = season.records[team] ?? { w: 0, l: 0, t: 0 };
    toCome = { won: rec.w, lost: rec.l, tied: rec.t, games: gamesLeft, moved, playing };
  }
  const summers = yield* playSummers({ toCome, priced: season.week > 0, franchise: f, team, year, known, unsigned: w.unsigned, worth, worthTo, rules: { cfg: S, facts }, contracts: C, cfg }, ending.map((p) => p.id));
  return ending
    .sort((a, b) => value(b) - value(a) || (a.id < b.id ? -1 : 1))
    .map((p) => {
      const fact = facts(p, team, market), range = stayRange(fact, known(p.id), S), open = marketValue(p, year, market, C), min = minSalary(p, C);
      const staff: StaffView = practice.has(p.id) ? 'practice' : ageOf(p, year) > C.resignMaxAge ? 'tooOld' : percentileOf(mine, p) < C.resignPct ? 'notGoodEnough' : kept.has(p.id) ? 'wants' : 'noRoom';
      return { player: p.id, facts: fact, range, market: open, asked: { lo: askedPrice(open, range.total.lo, min), hi: askedPrice(open, range.total.hi, min) }, staff, gamesLeft, open: season.champion === null, summers: summers.get(p.id)! };
    });
}
