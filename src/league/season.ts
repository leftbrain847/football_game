/**
 * A league season: the schedule (src/franchise/season), every game played by the engine (match.ts), standings,
 * playoffs and the season's stat lines. Pure and seeded. A week's games are independent of each other (rosters don't
 * change in season; who is hurt is fixed for the week), so a host may play them in parallel (`weekState` +
 * `gameSeed` + `playGame`) and hand the results to `applyWeek` in any order: the season comes out the same.
 * Injuries (injury.ts) are the season's ledger: a week heals everyone a week, and its games add the new ones.
 */
import type { StartWeeks } from './mind/word';
import { DEFAULT_SHARED_FILM, withLeagueFilm } from './shared_film';
import { addLines, KICK_KEYS, type StatKey, type StatLine } from '../franchise/career/stats';
import { generateSchedule, teamPlaces, weekGames, type Schedule, type ScheduledGame, type TeamPlace } from '../franchise/season';
import { deriveSeed } from '../franchise/seeds';
import { whereIs } from '../franchise/roster';
import type { FranchiseState, PlayerId, TeamId } from '../franchise/types';
import { DEFAULT_KICK_STATS, DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig, type LeagueSimConfig } from './config';
import { mergeTendencies, type DeepPartial, type GameConfig, type Tendencies } from '../../engine/src';
import { emptyTape, mergeTape, playGame, startGame, type GameResult, type GameRun, type GameStaff, type Tape } from './match';
import { DEFAULT_WATCHED, withWatched, type TeamStaff } from './adapt/staff';
import { DEFAULT_ADAPT_CONFIG, mixInSeason, withSeasonFilm } from './adapt/learn';
import { NORMAL_RATES, isNormal, rateAt, stampSpeed, type AdaptRates, type SpeedStamp } from './adapt/speed';
import { stampLearning, type LearningStamp } from './learning/stamp';
import { withLearning, type LearningNow } from './learning/state';
import { playersFilm } from './learning/players';
import type { EpModel } from './adapt/epa';
import type { SeasonBoot } from './ep_bootstrap';
import type { WpModel } from './adapt/wp';
import { carriedInjuries, fromGame, tickInjuries, withInjuries, type SeasonInjury } from './injury';
import { outOf } from './transactions';
import type { ChartSlot } from '../franchise/chart/config';
import type { RotationConfig } from './config';
import type { RotLine } from './usage/record';
import { learnedRotation } from './usage/model';
import { withCharts, type DepthChange } from './usage/inseason';
import type { DepthChart } from '../franchise/types';
import { deskGame } from './writer/desk';
import type { WriterDesk } from './writer/store';

/**
 * An adaptive league's staffs for a season: each team's staff, last season's play mixes, the league's expected-points
 * model; `usage` films who played where (src/league/usage), `rot` is each team's rotation film so far (its shares).
 */
export interface Coaching {
  staffs: Record<TeamId, TeamStaff>; mix: Record<TeamId, Record<string, number>>; ep: EpModel;
  /** The league's win-probability model (./adapt/wp.ts), once fitted. */
  wp?: WpModel;
  usage?: boolean;
  rot?: Record<TeamId, Partial<Record<ChartSlot, RotLine>>>;
  /** How fast each side learns (./adapt/speed.ts), when the league is set to anything but Normal. */
  rates?: AdaptRates;
  /** The new system (./learning/state.ts), when the league learns by it. Absent: classic. */
  learning?: LearningNow;
}

/**
 * The two staffs of one game (home, away), each preparing for the other's mix. `film` is the season's games so far: staffs
 * study it week by week, so what an opponent has shown in games (and only that) shapes how he's defended.
 */
export function staffsOf(c: Coaching | undefined, home: TeamId, away: TeamId, film: Tape = emptyTape()): readonly [GameStaff, GameStaff] | undefined {
  if (!c) return undefined;
  const r = c.rates ?? NORMAL_RATES, at = isNormal(r) ? {} : { rates: r };
  const one = (me: TeamId, them: TeamId): GameStaff => ({ staff: readyFor(withSeasonFilm(withLearning(c.staffs[me]!, c.learning), film, DEFAULT_ADAPT_CONFIG, r), film, them, r.defense), opponentMix: mixInSeason(c.mix[them], film, them, DEFAULT_ADAPT_CONFIG, r.defense, c.learning), ...sidesOf(film, them, r.defense), ...at });
  return [one(home, away), one(away, home)];
}

/** A staff before a game against `them`: what its defense faced in games a person played this season, and what `them` has shown in them (`WatchedConfig`), at the rate defenses learn. */
export function readyFor(staff: TeamStaff, film: Pick<Tape, 'live'>, them: TeamId, rate = 1): TeamStaff {
  if (!film.live || rate <= 0) return staff;
  let out = staff;
  for (const by of Object.values(film.live)) out = withWatched(out, by[staff.teamId], DEFAULT_WATCHED.faced * rate);
  for (const plays of Object.values(film.live[them] ?? {})) out = withWatched(out, plays, DEFAULT_WATCHED.scouted * rate);
  return out;
}

/** The opponent's side record this season (`Tape.sides`), for the defense's lean, counted at the rate defenses learn; nothing when it has none yet, or they don't. */
const sidesOf = (film: Tape, team: TeamId, rate: number): Pick<GameStaff, 'opponentSides'> => {
  const sd = film.sides?.[team];
  if (!sd || rate <= 0) return {};
  return { opponentSides: rate === 1 ? sd : Object.fromEntries(Object.entries(sd).map(([k, l]) => [k, l.map((v) => v * rate) as typeof l])) };
};

/**
 * One game to play, as plain data (a worker can be sent it): who, the seed, any extra engine overrides (a playoff
 * game's overtime), and the season's injuries as it kicks off (who is out is fixed for the game).
 */
export interface GameJob {
  home: TeamId; away: TeamId; seed: number; engine?: DeepPartial<GameConfig>; injuries: SeasonInjury[];
  /** The season (year) and week the game belongs to (a playoff game's week is 100 + its round): labels its play log. */
  season?: number; week?: number;
  /** Film of the playoff games a person played in earlier rounds: both staffs study it with the season's. Absent: none (playoff games the league sims leave no film). */
  shown?: Tape;
}

/**
 * What every game of a season shares: the franchise as the season began, the game settings, the staffs, and (an
 * adaptive league) the season's film so far, which staffs study week by week (`staffsOf`). It changes once a week.
 */
export interface GameContext {
  franchise: FranchiseState; game: GameSimConfig; coaching?: Coaching; film?: Tape;
  /** Keep each game's play log (`GameResult.log`, ./playlog.ts). Off unless a host asks. */
  log?: boolean;
  /** Each player's decision record as the season began (`LeagueWorld.tendencies`); `withFilm` adds the season's games. */
  learnBase?: Record<PlayerId, Tendencies>;
  /** Each player's decision record as the next games see it (career + this season so far): onto his snaps' setup. */
  tendencies?: Record<PlayerId, Tendencies>;
  /** A person is playing its game (`PlayGameOptions.live`). Absent: simmed. */
  live?: boolean;
  /**
   * The depth charts staffs changed in season (`LeagueSeason.charts`, src/league/usage/inseason.ts), put on the
   * franchise each game is played with. Kept apart from `franchise` so a week's change sends only these to workers.
   */
  charts?: Record<TeamId, DepthChart>;
}

/**
 * The context for a season's next games: the film is the season's so far (adaptive leagues only), and each player's
 * decision record is his career's plus this season's games so far (when the context carries a `learnBase`).
 */
export function withFilm(ctx: GameContext, s: LeagueSeason): GameContext {
  const c = ctx.coaching ? { ...ctx, film: s.tape, ...(s.charts ? { charts: s.charts } : {}) } : ctx;
  if (!ctx.learnBase) return c;
  const own = addRecords(ctx.learnBase, learnedAt(s.learned, ctx.franchise.players, ctx.coaching?.rates)), leagueFilm = ctx.game.sharedFilm ?? DEFAULT_SHARED_FILM, shared = ctx.coaching?.learning ? playersFilm(ctx.coaching.learning, leagueFilm) : leagueFilm;
  // Each rostered player's record starts from what the league's film says each choice earns at his position.
  return { ...c, tendencies: shared.enabled ? withLeagueFilm(own, rosteredPositions(ctx.franchise), { oddsTries: ctx.game.engine.moves?.ai?.ev?.record?.priorTries, ...shared }) : own };
}

/**
 * What players' decisions earned them this season as their side of the league takes it in (./adapt/speed.ts): each man's
 * record counted at his side's rate, by his position; a side that isn't learning adds nothing. Normal: `learned` itself.
 */
export function learnedAt(learned: Readonly<Record<PlayerId, Tendencies>> | undefined, players: Readonly<Record<PlayerId, { position: string }>>, rates: AdaptRates = NORMAL_RATES): Readonly<Record<PlayerId, Tendencies>> | undefined {
  if (!learned || isNormal(rates)) return learned;
  const out: Record<PlayerId, Tendencies> = {};
  for (const [id, t] of Object.entries(learned)) {
    const r = rateAt(rates, players[id]?.position);
    if (r === 1) out[id] = t;
    else if (r > 0) out[id] = Object.fromEntries(Object.entries(t).map(([d, row]) => [d, row.map((v) => Math.round(v * r) || 0)]));
  }
  return out;
}

/** Every rostered player's position, by id. */
function rosteredPositions(f: FranchiseState): Record<PlayerId, string> {
  const out: Record<PlayerId, string> = {};
  for (const r of Object.values(f.rosters)) for (const id of [...r.active, ...r.practice, ...r.reserve]) { const p = f.players[id]; if (p) out[id] = p.position; }
  return out;
}

/** Two sets of decision records added player by player (a new object; neither is changed). */
export function addRecords(a: Readonly<Record<PlayerId, Tendencies>>, b: Readonly<Record<PlayerId, Tendencies>> | undefined): Record<PlayerId, Tendencies> {
  if (!b) return { ...a };
  const out: Record<PlayerId, Tendencies> = { ...a };
  for (const [id, t] of Object.entries(b)) out[id] = mergeTendencies(out[id], t);
  return out;
}

/**
 * The franchise as a game reads it: players, rosters, depth charts, the stored charts (`extra.depth`) and how far the
 * league's shapes let ratings reach (`extra.sandbox`, read by `ratingMapOf`); careers, the explorer and the rest of
 * `extra` stay behind (smaller to send to a worker). Same games as the whole franchise.
 */
export function gameFranchise(state: FranchiseState): FranchiseState {
  const depth = state.extra?.['depth'], { ratingMax, ratingMin } = (state.extra?.['sandbox'] ?? {}) as { ratingMax?: number; ratingMin?: number };
  const reach = { ...(ratingMax === undefined ? {} : { ratingMax }), ...(ratingMin === undefined ? {} : { ratingMin }) };
  return { ...state, extra: { ...(depth === undefined ? {} : { depth }), ...(Object.keys(reach).length ? { sandbox: reach } : {}) } };
}

/** Play one job. The only way a league game is played, on the main thread or in a worker. */
export function playJob(ctx: GameContext, job: GameJob): GameResult {
  return playGame(...jobArgs(ctx, job));
}

/** One job as a game run, one step at a time (`startGame`): the same game `playJob` plays, for a screen to step through. */
export function startJob(ctx: GameContext, job: GameJob): GameRun {
  return startGame(...jobArgs(ctx, job));
}

/** What `playGame` (or `startGame`) takes for a job. */
function jobArgs(ctx: GameContext, job: GameJob): Parameters<typeof playGame> {
  const { home, away } = job;
  return [withInjuries(withCharts(ctx.franchise, ctx.charts), job.injuries), home, away, job.seed, { config: ctx.game, ...(job.engine ? { engine: job.engine } : {}), ...optStaffs(ctx.coaching, home, away, job.shown ? mergeTape(ctx.film ?? emptyTape(), job.shown) : ctx.film ?? emptyTape(), ctx.game.rotation), ...(ctx.log ? { log: { ...(job.season !== undefined ? { season: job.season } : {}), ...(job.week !== undefined ? { week: job.week } : {}) } } : {}), ...(ctx.tendencies ? { tendencies: ctx.tendencies } : {}), ...(ctx.live ? { live: true } : {}) }];
}

/** The jobs of a regular-season week. */
export const weekJobs = (state: FranchiseState, s: LeagueSeason): GameJob[] => nextWeekGames(s).map((g) => ({ home: g.home, away: g.away, seed: gameSeed(state, s.year, g.id), injuries: s.injuries, season: s.year, week: g.week }));

/** A played game, as the season keeps it. */
export interface GameLine { id: string; week: number; home: TeamId; away: TeamId; score: [number, number]; ot: boolean; plays: number }

export interface TeamRecord {
  w: number; l: number; t: number;
  pf: number; pa: number;
  /** Division and conference records (wins, losses, ties). */
  div: [number, number, number];
  conf: [number, number, number];
  /** Snaps called as runs and passes. */
  run: number; pass: number;
}

/** A player's season: games he had a line in, the team he played for, his totals. `kicked`: of those games, the ones he only kicked in (no snap, no other stat). */
export interface PlayerSeason { team: TeamId; gp: number; line: StatLine; kicked?: number }

export interface PlayoffGame { round: number; home: TeamId; away: TeamId; score: [number, number]; ot: boolean; winner: TeamId }

export interface LeagueSeason {
  year: number;
  schedule: Schedule;
  /** The last regular-season week played (0 before kickoff). */
  week: number;
  games: GameLine[];
  records: Record<TeamId, TeamRecord>;
  players: Record<PlayerId, PlayerSeason>;
  /** Seeds per conference (filled when the regular season ends), best first. */
  seeds: TeamId[][] | null;
  playoffs: PlayoffGame[];
  champion: TeamId | null;
  /** What worked in the regular season (match.ts `Tape`). */
  tape: Tape;
  /** Every injury this season (and those carried into it), oldest first: injury.ts. */
  injuries: SeasonInjury[];
  /** Playoff rounds this season will have (`playoffRounds`): a season-ending injury misses them too. */
  rounds: number;
  /** Who was out for each regular-season week's games (`out[w - 1]`, transactions.ts): the weekly depth charts. */
  out?: PlayerId[][];
  /** What each player's AI decisions earned in this season's games so far (`GameResult.learned`, summed). */
  learned?: Record<PlayerId, Tendencies>;
  /** Adaptive leagues: the depth charts staffs changed in season, by team (only teams that changed; src/league/usage/inseason.ts). */
  charts?: Record<TeamId, DepthChart>;
  /** Each in-season depth chart change, in order. */
  depth?: DepthChange[];
  /** What the person's staff would change on his chart this week, waiting for his yes (src/league/decide). No game reads it. */
  asked?: DepthChange[];
  /**
   * One expected-points source (./ep_bootstrap.ts): the season's start, worked out once before its first game and kept
   * here (so in its checkpoint). Every game of the season is played on the table it gives. Absent: the switch is off.
   */
  ep?: SeasonBoot;
  /** Every game of it counts kicks (`GameSimConfig.kickStats` from its first game on). Absent: none, or only the later ones. */
  kicks?: true;
  /** Weeks each man promised a job has started, of those he was healthy for (./mind/word.ts). Absent: nobody was promised one. */
  word?: StartWeeks;
  /** The speeds the league adapted at (./adapt/speed.ts), each from its week on. Absent: Normal throughout. */
  speeds?: SpeedStamp[];
  /** What the league learned by (./learning/stamp.ts), each from its week on. Absent: classic throughout. */
  learning?: LearningStamp[];
  /** The writer's year in progress (./writer/desk.ts), when one covers the person's team. No game reads it. */
  writer?: WriterDesk;
}

/** What a host runs after each finished regular-season week (world.ts `weekStep`: an adaptive league's in-season depth charts, the writer's week). `before`: the season as the week began. */
export type WeekStep = (s: LeagueSeason, before: LeagueSeason) => LeagueSeason;

const emptyRecord = (): TeamRecord => ({ w: 0, l: 0, t: 0, pf: 0, pa: 0, div: [0, 0, 0], conf: [0, 0, 0], run: 0, pass: 0 });

export function newSeason(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): LeagueSeason {
  const year = state.clock.year;
  const schedule = generateSchedule({ league: state.league, year, seed: deriveSeed(state.seed, 'schedule', year), config: cfg.schedule, calendar: cfg.calendar });
  const records: Record<TeamId, TeamRecord> = {};
  for (const t of state.league.teams) records[t.id] = emptyRecord();
  return stampLearning(stampSpeed<LeagueSeason>({ year, schedule, week: 0, games: [], records, players: {}, seeds: null, playoffs: [], champion: null, tape: emptyTape(), injuries: carriedInjuries(state), rounds: playoffRounds(state, cfg), ...((cfg.game.kickStats ?? DEFAULT_KICK_STATS).enabled ? { kicks: true as const } : {}) }, state), state);
}

/** The franchise as the next games see it: who is hurt right now. */
export const weekState = (state: FranchiseState, s: LeagueSeason): FranchiseState => withInjuries(state, s.injuries);

/** Playoff rounds (the conference brackets, then the final between conference champions). */
export function playoffRounds(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): number {
  const n = Math.min(cfg.playoffs.perConference, state.league.teams.length / Math.max(1, state.league.conferences.length));
  return Math.ceil(Math.log2(Math.max(1, n))) + (state.league.conferences.length > 1 ? 1 : 0);
}

/** The seed of one scheduled game: the same game, whoever plays it and in whatever order. */
export const gameSeed = (state: Pick<FranchiseState, 'seed'>, year: number, id: string): number => deriveSeed(state.seed, 'game', year, id);

export const regularSeasonOver = (s: LeagueSeason): boolean => s.week >= s.schedule.weeks;

/** The games of the next week to play (empty once the regular season is over). */
export const nextWeekGames = (s: LeagueSeason): ScheduledGame[] => (regularSeasonOver(s) ? [] : weekGames(s.schedule, s.week + 1));

const KICKS: ReadonlySet<string> = new Set<StatKey>(KICK_KEYS);
/** Add one game's box to the season's player lines (the team is where he is on the roster). A game played = a snap or a stat, a kick included. */
function addBox(state: FranchiseState, players: Record<PlayerId, PlayerSeason>, r: GameResult): void {
  const ids = [...new Set([...Object.keys(r.snaps ?? {}), ...Object.keys(r.box.lines)])].sort();
  for (const id of ids) {
    const cur = players[id] ?? { team: whereIs(state, id)?.teamId ?? r.home, gp: 0, line: {} }, line = r.box.lines[id];
    const onlyKicked = !!line && r.snaps?.[id] === undefined && Object.keys(line).every((k) => KICKS.has(k));
    players[id] = { ...cur, gp: cur.gp + 1, line: line ? addLines(cur.line, line) : cur.line, ...(onlyKicked ? { kicked: (cur.kicked ?? 0) + 1 } : {}) };
  }
}

function tally(rec: [number, number, number], mine: number, theirs: number): [number, number, number] {
  return mine > theirs ? [rec[0] + 1, rec[1], rec[2]] : mine < theirs ? [rec[0], rec[1] + 1, rec[2]] : [rec[0], rec[1], rec[2] + 1];
}

/** Fold a week's results into the season (results in any order; they're applied in schedule order). */
export function applyWeek(state: FranchiseState, s: LeagueSeason, results: readonly GameResult[]): LeagueSeason {
  const week = s.week + 1, scheduled = weekGames(s.schedule, week);
  const byKey = new Map(results.map((r) => [`${r.away}@${r.home}`, r] as const));
  const places = new Map(teamPlaces(state.league).map((p) => [p.id, p] as const));
  const records = { ...s.records }, players = { ...s.players }, games = [...s.games];
  let tape = s.tape, learned = s.learned;
  // The week goes by for the hurt (a game missed when his team played), then this week's games add theirs.
  let injuries = tickInjuries(s.injuries, new Set(scheduled.flatMap((g) => [g.home, g.away])), true);
  const left = s.schedule.weeks - week + s.rounds;
  for (const g of scheduled) {
    const r = byKey.get(`${g.away}@${g.home}`);
    if (!r) throw new Error(`week ${week}: no result for ${g.id}`);
    games.push({ id: g.id, week, home: g.home, away: g.away, score: r.score, ot: r.overtime, plays: r.plays });
    addBox(state, players, r);
    tape = mergeTape(tape, r.tape);
    if (r.learned) learned = addRecords(learned ?? {}, r.learned);
    injuries = [...injuries, ...fromGame(r.injuries, s.year, week, left)];
    const hp = places.get(g.home)!, ap = places.get(g.away)!;
    ([[g.home, 0, hp, ap], [g.away, 1, ap, hp]] as [TeamId, 0 | 1, TeamPlace, TeamPlace][]).forEach(([id, side, me, them]) => {
      const mine = r.score[side], theirs = r.score[1 - side]!, cur = records[id]!, wlt = tally([cur.w, cur.l, cur.t], mine, theirs);
      records[id] = {
        w: wlt[0], l: wlt[1], t: wlt[2], pf: cur.pf + mine, pa: cur.pa + theirs,
        div: me.division === them.division ? tally(cur.div, mine, theirs) : cur.div,
        conf: me.conference === them.conference ? tally(cur.conf, mine, theirs) : cur.conf,
        run: cur.run + r.calls[side].run, pass: cur.pass + r.calls[side].pass,
      };
    });
  }
  return { ...s, week, games, records, players, tape, injuries, out: [...(s.out ?? []), outOf(s.injuries)], ...(learned ? { learned } : {}) };
}

/** Play the next week of the regular season. */
export function playWeek(state: FranchiseState, s: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, coaching?: Coaching, learnBase?: Record<PlayerId, Tendencies>, step?: WeekStep): LeagueSeason {
  const ctx = withFilm({ franchise: state, game: cfg.game, ...(coaching ? { coaching } : {}), ...(learnBase ? { learnBase } : {}) }, s);
  const next = applyWeek(state, s, weekJobs(state, s).map((j) => playJob(ctx, j)));
  return step ? step(next, s) : next;
}

const pct = (r: TeamRecord): number => { const n = r.w + r.l + r.t; return n ? (r.w + r.t / 2) / n : 0; };
const pctOf = (x: [number, number, number]): number => { const n = x[0] + x[1] + x[2]; return n ? (x[0] + x[2] / 2) / n : 0; };

/**
 * Teams best first: win share, then division record, conference record, point difference, points scored, then a
 * seeded draw (fixed per season and team) so two identical records never fall back on list order.
 */
export function rankTeams(state: Pick<FranchiseState, 'seed'>, s: LeagueSeason, ids: readonly TeamId[]): TeamId[] {
  const coin = (id: TeamId): number => deriveSeed(state.seed, 'tiebreak', s.year, id);
  return [...ids].sort((a, b) => {
    const A = s.records[a]!, B = s.records[b]!;
    return pct(B) - pct(A) || pctOf(B.div) - pctOf(A.div) || pctOf(B.conf) - pctOf(A.conf) || (B.pf - B.pa) - (A.pf - A.pa) || B.pf - A.pf || coin(a) - coin(b);
  });
}

/** Playoff seeds per conference: division winners first (ranked), then the best of the rest. */
export function seedConferences(state: FranchiseState, s: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): TeamId[][] {
  return state.league.conferences.map((c) => {
    const winners = rankTeams(state, s, c.divisions.map((d) => rankTeams(state, s, d.teams)[0]!).filter(Boolean));
    const rest = rankTeams(state, s, c.divisions.flatMap((d) => d.teams).filter((id) => !winners.includes(id)));
    const n = Math.min(cfg.playoffs.perConference, winners.length + rest.length);
    return [...winners, ...rest].slice(0, n);
  });
}

/** Pairings for a round: the top `byes` sit; the rest play highest against lowest (an odd one out sits too). */
export function pairings(seeded: readonly TeamId[], byes: number): { games: [TeamId, TeamId][]; sit: TeamId[] } {
  const sit = seeded.slice(0, Math.min(byes, seeded.length)), rest = seeded.slice(sit.length);
  if (rest.length % 2 === 1) sit.push(rest.shift()!);
  const games: [TeamId, TeamId][] = [];
  for (let i = 0; i < rest.length / 2; i++) games.push([rest[i]!, rest[rest.length - 1 - i]!]);
  return { games, sit };
}

/** One playoff game: the higher seed at home, overtime until someone wins (past the cap, the higher seed goes through). */
const optStaffs = (c: Coaching | undefined, home: TeamId, away: TeamId, film: Tape, base: RotationConfig) => {
  const st = staffsOf(c, home, away, film);
  if (!st || !c) return {};
  // Each staff's rotation shares, learned from its film (src/league/usage); none yet: the league's.
  const rot = (t: TeamId): RotationConfig => learnedRotation(c.rot?.[t], base, c.staffs[t]?.style.trust ?? 1);
  return { staffs: st, ep: c.ep, ...(c.wp ? { wp: c.wp } : {}), ...(c.usage ? { usage: true, rotation: [rot(home), rot(away)] as const } : {}) };
};

/** A playoff game's week in the play log: 100 + its round (regular-season weeks stay below). */
export const PLAYOFF_WEEK = 100;

function playoffJob(state: FranchiseState, s: LeagueSeason, round: number, home: TeamId, away: TeamId, cfg: LeagueSimConfig): GameJob {
  const engine = { clock: { overtime: { rule: 'bothPossess' as const, maxPeriods: cfg.playoffs.overtimePeriods } } };
  return { home, away, seed: deriveSeed(state.seed, 'playoff', s.year, round, home, away), engine, injuries: s.injuries, season: s.year, week: PLAYOFF_WEEK + round };
}

/** The whole postseason: conference brackets (reseeded each round), then the conference champions (by record). */
export function playPlayoffs(state: FranchiseState, s: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, coaching?: Coaching, learnBase?: Record<PlayerId, Tendencies>): LeagueSeason {
  const steps = playoffSteps(state, s, cfg, coaching, learnBase);
  for (let r = steps.next(); ; r = steps.next()) if (r.done) return r.value;
}

/** The postseason one game at a time: yields the games played so far after each one, returns the season. */
export function* playoffSteps(state: FranchiseState, s: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, coaching?: Coaching, learnBase?: Record<PlayerId, Tendencies>): Generator<number, LeagueSeason, void> {
  const ctx = withFilm({ franchise: state, game: cfg.game, ...(coaching ? { coaching } : {}), ...(learnBase ? { learnBase } : {}) }, s), jobs = playoffJobs(state, s, cfg);
  let played = 0;
  for (let r = jobs.next(); ;) {
    if (r.done) return r.value;
    const result = playJob(ctx, r.value);
    yield ++played;
    r = jobs.next(result);
  }
}

/**
 * The postseason as jobs: yields the next game to play and takes its result back (whoever played it), returns the
 * season. Each game waits for the one before it (the bracket and who is hurt depend on it).
 */
export function* playoffJobs(state: FranchiseState, s: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): Generator<GameJob, LeagueSeason, GameResult> {
  const seeds = seedConferences(state, s, cfg), games: PlayoffGame[] = [], rounds = s.rounds;
  let round = 1, cur = s;
  // Playoff games a person played, by round: on film for the games of a later round that come after it
  // (the brackets are walked one conference after the other, so not for the other conference's before his), and on the
  // season's tape at the end.
  const shown: [number, Tape][] = [];
  const before = (r: number): { shown?: Tape } => { const l = shown.filter((x) => x[0] < r); return l.length ? { shown: l.map((x) => x[1]).reduce(mergeTape) } : {}; };
  function* runBracket(field: TeamId[], byes: number): Generator<GameJob, TeamId, GameResult> {
    let alive = field;
    for (let first = true; alive.length > 1; first = false, round++) {
      const p = pairings(alive, first ? byes : 0), won: TeamId[] = [];
      for (const [h, a] of p.games) {
        const result = yield { ...playoffJob(state, cur, round, h, a, cfg), ...before(round) };
        if (result.tape.live) shown.push([round, result.tape]);
        const g: PlayoffGame = { round, home: h, away: a, score: result.score, ot: result.overtime, winner: result.winner ?? h };
        games.push(g); won.push(g.winner);
        // A playoff game is a week for both teams' hurt (teams on a bye don't tick: their next game is still ahead).
        const week = s.schedule.weeks + round;
        cur = { ...cur, injuries: [...tickInjuries(cur.injuries, new Set([h, a]), false), ...fromGame(result.injuries, s.year, week, rounds - round)], ...(result.learned ? { learned: addRecords(cur.learned ?? {}, result.learned) } : {}) };
        cur = deskGame(cur, g, result.box);
      }
      // Reseed: survivors keep their original order.
      alive = field.filter((id) => p.sit.includes(id) || won.includes(id));
    }
    return alive[0]!;
  }
  // Every conference plays its rounds together: round numbers line up across conferences.
  const start = round;
  const champs: TeamId[] = [];
  for (const field of seeds) { round = start; champs.push(yield* runBracket(field, cfg.playoffs.byes)); }
  const final = rankTeams(state, s, champs);
  const champion = final.length === 1 ? final[0]! : yield* runBracket(final, 0);
  return { ...cur, ...(shown.length ? { tape: [cur.tape ?? emptyTape(), ...shown.map((x) => x[1])].reduce(mergeTape) } : {}), seeds, playoffs: games, champion };
}

/** Play out the regular season and the playoffs. */
export function playSeason(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, onWeek?: (s: LeagueSeason) => void, coaching?: Coaching, learnBase?: Record<PlayerId, Tendencies>, step?: WeekStep): LeagueSeason {
  let s = newSeason(state, cfg);
  while (!regularSeasonOver(s)) { s = playWeek(state, s, cfg, coaching, learnBase, step); onWeek?.(s); }
  return playPlayoffs(state, s, cfg, coaching, learnBase);
}
