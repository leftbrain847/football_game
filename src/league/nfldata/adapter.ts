/**
 * The game's league as NFL Data's input contract (vendor/nfl_data/contract.ts): a league world and its season's play
 * log become `ModelInputs`, the tables the package's model and views read. Pure and deterministic (plain data in and
 * out, so it runs in a worker). Everything comes from the simulation's own record: the play log (every snap and its
 * tracking columns), the franchise (rosters, contracts, depth charts), the world's ledger (transactions, weekly depth,
 * who was out) and, while a season is on, the season itself. Nothing is invented: a measure the sim doesn't have (a
 * dropped pass, a practice report) is left empty, and the source labels say what each table is.
 *
 * Team ids are the teams' abbreviations; player ids the franchise's. Money: millions; cap shares: percent.
 */
import { DEPTH_SLOTS, DEPTH_SLOT_SPECS, type DepthSlot } from '../../franchise/depth';
import { DEFAULT_CONTRACT_CONFIG, capHit, contractYears, lastYearOf, yearIndex, totalValue, type ContractConfig } from '../../franchise/contracts';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import type { LeagueSeason } from '../season';
import { chartInWeek, transactionsOf, type DepthSeason } from '../transactions';
import { COL, type Warehouse } from '../playlog';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../config';
import { exp } from '../../../engine/src/math/det';
import type { LeagueWorld } from '../world';
import { config as PKG, type DraftPick, type DraftValueTable, type DepthRow, type DepthSnapshot, type Game, type InjuryRow, type LeagueStructure, type ModelInputs, type NgsPassing, type NgsReceiving, type NgsRushing, type Participation, type PfrDefRow, type PfrPassRow, type PfrRecRow, type PfrRushRow, type PlayEpa, type PlayerGame, type PlayerWeek, type RosterHistory, type RosterPlayer, type SnapRow, type SourceLabels, type TeamGame, type TradeRow, type Contract as NflContract } from '../../../vendor/nfl_data/index.ts';
import { NFL_DATA_CONFIG, type NflDataConfig } from './config';
import { fitModels, type FittedModels } from './models';
import { isRegularWeek, simPlays, type SimPlay } from './plays';
import { chartRoles, gameRole, mostPlayed, rosterRole, sideRole, type GameRole, type Touches } from '../production/role';
import type { Position } from '../../franchise/positions';

export interface NflDataSource {
  world: LeagueWorld;
  /** The season shown (its year). */
  season: number;
  /** That season's play log (its logged games, merged; playoff games are left out of the season tables). */
  wh: Warehouse;
  /** The season in progress (schedule with games still to play, who's hurt and out each week); absent for a finished season. */
  live?: LeagueSeason;
}

export interface NflDataResult {
  inputs: ModelInputs;
  /** The fitted models' summary (spread of the win model, plays each model saw). */
  models: FittedModels['info'];
  /** The week the roster tables describe. */
  week: number;
}

const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const M = (thousands: number): number => Math.round(thousands) / 1000;
const nameOf = (p: Player | undefined, id: string): string => (p ? `${p.firstName} ${p.lastName}` : id);

/** The league's structure for the package, by abbreviation. */
export function leagueOf(state: FranchiseState, playoffSpots: number, payWeeks: number, draft: NflDataConfig['draft'] = NFL_DATA_CONFIG.draft): LeagueStructure {
  const abbr = new Map(state.league.teams.map((t) => [t.id, t.abbreviation] as const));
  return {
    conferences: state.league.conferences.map((c) => ({
      id: c.abbreviation,
      divisions: c.divisions.map((d) => ({ name: d.name.startsWith(`${c.abbreviation} `) ? d.name : `${c.abbreviation} ${d.name}`, teams: d.teams.map((t) => abbr.get(t) ?? t) })),
    })),
    teams: Object.fromEntries(state.league.teams.map((t) => [t.abbreviation, { name: `${t.city} ${t.nickname}` }])),
    // A small league can't send more teams than a conference has.
    playoffSpotsPerConference: Math.max(1, Math.min(playoffSpots, ...state.league.conferences.map((c) => c.divisions.reduce((n, d) => n + d.teams.length, 0)))),
    calendar: { payWeeks, draft: { firstDay: {}, fallbackMonthDay: draft.monthDay, days: draft.days, picksPerRound: state.league.teams.length } },
  };
}

/** The game's own draft value: each pick's surplus (% of the cap a season) from its rookie scale against what such a player earns (`DRAFT_VALUE`). */
export const DRAFT_VALUE = { label: 'League draft value', picks: 256, top: 3.2, decay: 40, floor: 0.15 };
export function draftValueTable(cfg = DRAFT_VALUE, ccfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): DraftValueTable {
  return { label: cfg.label, seasons: ccfg.rookieYears, capMillions: ccfg.cap / 1000, pctOfCap: Array.from({ length: cfg.picks }, (_, i) => r3(cfg.top * exp(-i / cfg.decay) + cfg.floor)) };
}

/** What the views say about where each table came from: the game's league, never a real one. */
export function simLabels(leagueName: string): SourceLabels {
  return {
    league: leagueName,
    ruleOwner: `a ${leagueName}`,
    advancedStats: 'the sim’s tracking',
    depthCharts: 'the league’s depth charts',
    depthMethod: 'each team’s depth chart that week, with the players who were out taken off',
    weeklyStats: 'the play log of every simulated snap',
    gameLogs: 'the play log',
    contracts: 'the league’s contracts and salary cap',
    injuries: 'the league’s injury ledger',
    injuryFile: 'injury ledger',
    practiceNote: 'The simulation has no practice reports: a player is either out for the week or available.',
    seriesSuccess: 'the play log’s series results',
    draftValue: 'its surplus on the league’s own draft value table (a pick’s rookie deal against what players taken there go on to earn) × today’s cap × its rookie seasons',
    personnel: {
      accuracy: 'Not fitted to this league: the exact numbers from the play log are on this page when the season has them.',
      method: 'the package’s standard factors (not fitted to this league; the play log has every snap’s exact personnel, shown when the season has it).',
      link: { label: 'Every snap’s personnel', url: 'the play log, League section' },
      exactCredit: 'Exact personnel: who was on the field for every snap, from the game’s own play log.',
    },
    credits: ['Every number here comes from the game’s own simulation: its play log, tracking, rosters, contracts and injuries. The teams, players and league are fictional.'],
  };
}

/** Build the contract tables. */
export function contractOf(src: NflDataSource, cfg: NflDataConfig = NFL_DATA_CONFIG, ccfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): NflDataResult {
  const { world, season, wh, live } = src, f = world.franchise, players = f.players;
  const abbr = (t: TeamId): string => f.league.teams.find((x) => x.id === t)?.abbreviation ?? t;
  const abbrOf = new Map(f.league.teams.map((t) => [t.id, t.abbreviation] as const));
  const A = (t: TeamId): string => abbrOf.get(t) ?? abbr(t);
  // Roles played (src/league/production): the season's depth chart (its opening chart from the ledger, or today's
  // while it's on) names the position a player filled on each side; his place on a roster is today's chart slot.
  const ledgerDepth = live ? null : (world.ledger?.depth.find((d) => d.year === season) ?? null);
  const nowCharts = Object.values(f.depthCharts).map((c) => c.slots);
  const seasonRoles = chartRoles(ledgerDepth ? Object.values(ledgerDepth.charts) : nowCharts), nowRoles = chartRoles(nowCharts);
  // Charted on both sides: the side he took more snaps on this season (filled in once the snaps are counted).
  const sideSnaps = new Map<string, { off: number; def: number }>();
  const rosterPos = (id: string): string => {
    const p = players[id], c = nowRoles.get(id), n = sideSnaps.get(id);
    if (!p) return '';
    const both = c?.offense && c.defense && n && n.off !== n.def ? (n.off > n.def ? c.offense : c.defense) : null;
    return cfg.depthOf[both ?? rosterRole(p.position, c)];
  };
  const d0 = Date.UTC(season, cfg.calendar.month - 1, cfg.calendar.day);
  const day = (wk: number): string => new Date(d0 + 7 * 86400000 * (wk - 1)).toISOString().slice(0, 10);

  // ---- games: the schedule (live) or the logged regular-season games, with their final scores.
  const logged = new Map<string, number>();
  wh.games.forEach((g, i) => { if (g.week !== undefined && isRegularWeek(g.week)) logged.set(`${g.week}|${g.away}|${g.home}`, i); });
  const sched = live ? live.schedule.games.map((g) => ({ week: g.week, home: g.home, away: g.away })) : wh.games.filter((g) => g.week !== undefined && isRegularWeek(g.week)).map((g) => ({ week: g.week!, home: g.home, away: g.away }));
  const gidOf = (wk: number, away: TeamId, home: TeamId): string => `${season}_${String(wk).padStart(2, '0')}_${A(away)}_${A(home)}`;
  const gameId = new Map<number, string>();
  const games: Game[] = sched.map((g) => {
    const i = logged.get(`${g.week}|${g.away}|${g.home}`), final = i !== undefined ? wh.games[i]!.final : undefined;
    const id = gidOf(g.week, g.away, g.home);
    if (i !== undefined) gameId.set(i, id);
    return { id, week: g.week, gameday: day(g.week), home: A(g.home), away: A(g.away), homeScore: final ? final[0] : null, awayScore: final ? final[1] : null, neutral: false };
  });

  // ---- plays and the models fitted on them.
  const plays = simPlays(wh, f).filter((p) => gameId.has(p.game));
  const finals = new Map<number, number>();
  for (const [i] of gameId) { const fin = wh.games[i]!.final; if (fin) finals.set(i, fin[0] - fin[1]); }
  const models = fitModels(plays, finals);

  // Series success (a series earned a first down or a touchdown), by play.
  const ss = new Map<SimPlay, number>();
  let series: SimPlay[] = [];
  const flush = (ok: boolean): void => { for (const x of series) ss.set(x, ok ? 1 : 0); series = []; };
  plays.forEach((x, i) => {
    const prev = plays[i - 1];
    if (prev && (prev.game !== x.game || prev.off !== x.off || x.down === 1)) flush(false);
    series.push(x);
    if (x.outcome === 'firstDown' || x.outcome === 'touchdown') flush(true);
  });
  flush(false);

  const teamGames = new Map<string, TeamGame>(), pg = new Map<string, PlayerGame>();
  const pfrPass = new Map<string, PfrPassRow>(), pfrRush = new Map<string, PfrRushRow>(), pfrRec = new Map<string, PfrRecRow>(), pfrDef = new Map<string, PfrDefRow & { tds: number }>();
  const box = new Map<string, Record<string, number> & { _t: string; _opp: string; _g: string; _wk: number }>();
  const ngsP = new Map<string, { att: number; cpoe: number }>(), ngsR = new Map<string, { tgt: number; sepN: number; sep: number; catches: number; yacoe: number }>(), ngsU = new Map<string, { att: number; ryoe: number }>();
  const playEpa: PlayEpa = {}, part: Participation = {};
  const key = (p: string, g: string): string => `${p}|${g}`;
  const P = (p: string, g: string, t: string): PlayerGame => { const k = key(p, g); let x = pg.get(k); if (!x) { x = { p, g, t }; pg.set(k, x); } return x; };
  const add = (o: object, k: string, v: number): void => { const r = o as Record<string, number | undefined>; r[k] = (r[k] ?? 0) + v; };
  const B = (p: string, g: string, t: string, opp: string, wk: number): Record<string, number> => { const k = key(p, g); let x = box.get(k); if (!x) { x = { _t: t, _opp: opp, _g: g, _wk: wk } as never; box.set(k, x!); } return x!; };
  const def = (p: string, g: string, t: string): PfrDefRow & { tds: number } => { const k = key(p, g); let x = pfrDef.get(k); if (!x) { x = { p, g, t, targets: 0, completions: 0, yards: 0, ratingSum: 0, ints: 0, pressures: 0, tackles: 0, missed: 0, tds: 0 }; pfrDef.set(k, x); } return x; };
  // The package's red-zone bands (PlayerGame.rz: [targets, carries] per band, flattened).
  const bands = PKG.RED_ZONE.zones.map((z) => z.maxYardline);

  for (const x of plays) {
    const g = gameId.get(x.game)!, off = A(x.off), dfn = A(x.def), wk = x.week;
    (playEpa[g] ??= []).push([x.n, r3(x.epa)]);
    const wp = models.wp(x), garbage = wp < cfg.garbage.low || wp > cfg.garbage.high;
    const tg = teamGames.get(`${g}|${off}`) ?? { game: g, off, def: dfn, offHome: x.offHome ? 1 : 0, passN: 0, passEpa: 0, rushN: 0, rushEpa: 0, rushHits: 0, covN: 0, covEpa: 0, passSs: 0, rushSs: 0 };
    teamGames.set(`${g}|${off}`, tg);
    const s = ss.get(x) ?? 0, succ = x.epa > 0 ? 1 : 0;
    if (!garbage) {
      if (x.pass) { tg.passN++; tg.passEpa += x.epa; tg.passSs! += s; if (x.sack) tg.rushHits++; else { tg.covN++; tg.covEpa += x.epa; if (x.hitBy) tg.rushHits++; } }
      else { tg.rushN++; tg.rushEpa += x.epa; tg.rushSs! += s; }
    }
    const inRz = bands.map((b) => x.yardsToGoal <= b);
    if (x.pass) {
      if (x.qb) {
        const q = P(x.qb, g, off);
        add(q, 'db', 1); add(q, 'dbEpa', x.epa); add(q, 'dbSucc', succ);
        if (x.sack) add(q, 'sk', 1);
        const pp = pfrPass.get(key(x.qb, g)) ?? { p: x.qb, g, t: off, pressured: 0, sacked: 0 };
        pfrPass.set(key(x.qb, g), pp);
        if (x.pressBy || x.sack) pp.pressured++;
        if (x.sack) pp.sacked++;
        const b = B(x.qb, g, off, dfn, wk);
        if (x.sack) add(b, 'sacks_suffered', 1);
        else if (x.target) {
          add(b, 'attempts', 1);
          if (x.complete) { add(b, 'completions', 1); add(b, 'passing_yards', x.yards); if (x.touchdown) add(b, 'passing_tds', 1); }
          if (x.interception) add(b, 'passing_interceptions', 1);
          const cp = models.cp(x), c = ((x.complete ? 1 : 0) - cp) * 100;
          add(q, 'cpoeSum', c); add(q, 'cpoeN', 1);
          const n = ngsP.get(x.qb) ?? { att: 0, cpoe: 0 }; n.att++; n.cpoe += c; ngsP.set(x.qb, n);
        }
        add(b, 'passing_epa', x.scramble ? 0 : x.epa);
      }
      if (x.scramble && x.carrier) {
        const c = P(x.carrier, g, off); add(c, 'car', 1); add(c, 'carEpa', x.epa); add(c, 'carSucc', succ);
        const b = B(x.carrier, g, off, dfn, wk); add(b, 'carries', 1); add(b, 'rushing_yards', x.yards); add(b, 'rushing_epa', x.epa); if (x.touchdown) add(b, 'rushing_tds', 1);
      }
      if (x.target) {
        const r = P(x.target, g, off); add(r, 'tgt', 1); add(r, 'tgtEpa', x.epa);
        const rz = (r.rz as number[] | undefined) ?? bands.flatMap(() => [0, 0]);
        inRz.forEach((on, i) => { if (on) rz[2 * i] = rz[2 * i]! + 1; });
        r.rz = rz;
        const b = B(x.target, g, off, dfn, wk); add(b, 'targets', 1);
        const n = ngsR.get(x.target) ?? { tgt: 0, sepN: 0, sep: 0, catches: 0, yacoe: 0 };
        n.tgt++; if (x.sep >= 0) { n.sepN++; n.sep += x.sep; }
        if (x.complete) {
          add(b, 'receptions', 1); add(b, 'receiving_yards', x.yards); add(b, 'receiving_epa', x.epa); if (x.touchdown) add(b, 'receiving_tds', 1);
          n.catches++; n.yacoe += (x.yards - x.air) - models.xyac(x);
          if (x.missBy) { const rr = pfrRec.get(key(x.target, g)) ?? { p: x.target, g, t: off, drops: 0, btRec: 0 }; rr.btRec++; pfrRec.set(key(x.target, g), rr); const ru = pfrRush.get(key(x.target, g)); if (ru) ru.btRec++; }
        }
        ngsR.set(x.target, n);
        if (x.covBy) {
          const d = def(x.covBy, g, dfn); d.targets++;
          if (x.complete) { d.completions++; d.yards += x.yards; if (x.touchdown) d.tds++; }
          if (x.interception) d.ints++;
        }
      }
    } else if (x.carrier) {
      const c = P(x.carrier, g, off); add(c, 'car', 1); add(c, 'carEpa', x.epa); add(c, 'carSucc', succ);
      const rz = (c.rz as number[] | undefined) ?? bands.flatMap(() => [0, 0]);
      inRz.forEach((on, i) => { if (on) rz[2 * i + 1] = rz[2 * i + 1]! + 1; });
      c.rz = rz;
      const b = B(x.carrier, g, off, dfn, wk); add(b, 'carries', 1); add(b, 'rushing_yards', x.yards); add(b, 'rushing_epa', x.epa); if (x.touchdown) add(b, 'rushing_tds', 1);
      const ru = pfrRush.get(key(x.carrier, g)) ?? { p: x.carrier, g, t: off, carries: 0, ybc: 0, yac: 0, btRush: 0, btRec: 0 };
      ru.carries++; ru.ybc += x.ybc; ru.yac += x.yards - x.ybc; if (x.missBy) ru.btRush++;
      pfrRush.set(key(x.carrier, g), ru);
      const u = ngsU.get(x.carrier) ?? { att: 0, ryoe: 0 }; u.att++; u.ryoe += x.yards - models.xry(x); ngsU.set(x.carrier, u);
    }
    // The defense: tackles, sacks, hits, passes defended, picks, forced fumbles, misses, pressure.
    const D = (p: string | null, f: (pg: PlayerGame, b: Record<string, number>, d: PfrDefRow) => void): void => { if (p) f(P(p, g, dfn), B(p, g, dfn, off, wk), def(p, g, dfn)); };
    D(x.tklBy, (q, b, d) => { add(q, 'tkl', 1); add(b, 'def_tackles_solo', 1); d.tackles++; if (!x.pass && x.yards < 0) { add(q, 'tfl', 1); add(b, 'def_tackles_for_loss', 1); add(q, 'big', -x.epa); } });
    if (x.sack) D(x.pressBy, (q, b, d) => { add(q, 'sck', 1); add(b, 'def_sacks', 1); add(q, 'big', -x.epa); d.pressures++; });
    else D(x.pressBy, (_q, _b, d) => { d.pressures++; });
    D(x.hitBy, (q, b) => { add(q, 'qbh', 1); add(b, 'def_qb_hits', 1); });
    D(x.pdBy, (q, b) => { add(q, 'pd', 1); add(b, 'def_pass_defended', 1); if (x.interception) { add(q, 'int', 1); add(b, 'def_interceptions', 1); add(q, 'big', -x.epa); } });
    D(x.ffBy, (q, b) => { add(q, 'ff', 1); add(b, 'def_fumbles_forced', 1); if (x.fumbleLost) add(q, 'big', -x.epa); });
    D(x.missBy, (_q, _b, d) => { d.missed++; });
  }
  // Snaps: from each snap's 11 a side.
  const snapC = new Map<string, SnapRow>(), offIds = new Map<SimPlay, string[]>();
  for (const x of plays) {
    const g = gameId.get(x.game)!, row = wh.plays[x.row]!;
    for (const side of [0, 1] as const) {
      const u = wh.units[row[side === 0 ? COL.unitO : COL.unitD]!] ?? [], ids: string[] = [];
      for (const k of u) {
        const id = k >= 0 ? wh.players[k]?.id : undefined;
        if (!id) continue;
        const team = A(side === 0 ? x.off : x.def), s = snapC.get(key(id, g)) ?? { p: id, g, t: team, off: 0, def: 0, n: nameOf(players[id], id), pos: '' };
        if (side === 0) s.off++; else s.def++;
        snapC.set(key(id, g), s);
        ids.push(id);
      }
      if (side === 0) offIds.set(x, ids);
    }
  }
  // Each player's role in each game: the chart's position on each side he took snaps, the main one by snaps.
  const roles = new Map<string, GameRole>();
  const touchesOf = (k: string): Touches => { const b = box.get(k); return { pass: (b?.['attempts'] ?? 0) + (b?.['sacks_suffered'] ?? 0), carry: b?.['carries'] ?? 0, catch: b?.['targets'] ?? 0 }; };
  const listedOf = (id: string): Position | undefined => players[id]?.position;
  const roleOf = (id: string, g: string): GameRole => {
    const k = key(id, g);
    let r = roles.get(k);
    if (!r) { const s = snapC.get(k); r = gameRole(listedOf(id), seasonRoles.get(id), { off: s?.off ?? 0, def: s?.def ?? 0 }, touchesOf(k), cfg.roles); roles.set(k, r); }
    return r;
  };
  for (const s of snapC.values()) {
    const r = roleOf(s.p, s.g), n = sideSnaps.get(s.p) ?? { off: 0, def: 0 };
    s.pos = r.main ? cfg.depthOf[r.main] : '';
    n.off += s.off; n.def += s.def; sideSnaps.set(s.p, n);
  }
  // Personnel by the roles played: backs and tight ends on the field for each snap.
  for (const x of plays) {
    if (!x.qb) continue;
    const g = gameId.get(x.game)!;
    let rb = 0, te = 0;
    for (const id of offIds.get(x) ?? []) { const pos = roleOf(id, g).offense; if (pos === 'RB') rb++; else if (pos === 'TE') te++; }
    (part[g] ??= []).push([x.n, A(x.off), `${rb}${te}`]);
  }
  // A player's season role: snaps by role played (each game's role on each side); his game logs follow it.
  const seasonRole = new Map<string, string>();
  {
    const by = new Map<string, { role: string | null; snaps: number }[]>();
    for (const s of snapC.values()) { const r = roleOf(s.p, s.g), l = by.get(s.p) ?? []; l.push({ role: r.offense, snaps: s.off }, { role: r.defense, snaps: s.def }); by.set(s.p, l); }
    for (const [id, l] of by) { const r = mostPlayed(l, listedOf(id)); if (r) seasonRole.set(id, r); }
  }

  // ---- the box score as the package's game log (by role played), and fantasy points (PPR). Offense columns read
  // only offensive keys and DEF only defensive ones, so a player who played both sides gets a line in each kind and
  // every stat lands once; his season role's kind goes last in a game, so his page shows that log.
  const playerWeeks: PlayerWeek[] = [];
  for (const [k, b] of box) {
    const id = k.slice(0, k.indexOf('|')), p = players[id];
    if (!p) continue;
    const v = (n: string): number => b[n] ?? 0;
    b['fantasy_points_ppr'] = v('passing_yards') / 25 + 4 * v('passing_tds') - 2 * v('passing_interceptions') + (v('rushing_yards') + v('receiving_yards')) / 10 + 6 * (v('rushing_tds') + v('receiving_tds')) + v('receptions');
    const g = b._g as unknown as string, r = roleOf(id, g), touches = touchesOf(k), chart = seasonRoles.get(id);
    const offRole = r.offense ?? sideRole('offense', p.position, chart, touches, cfg.roles), defRole = r.defense ?? sideRole('defense', p.position, chart, undefined, cfg.roles);
    const sides = ([[offRole, cfg.logKind[offRole] ?? cfg.logKind[sideRole('offense', undefined, undefined, touches, cfg.roles)]], [defRole, cfg.logKind[defRole]]] as const)
      .flatMap(([role, kind]) => (kind ? [{ role, kind, v: PKG.GAME_LOG.columns[kind].map((c) => r3((cfg.gameLog[kind][c.title] ?? []).reduce((a, s) => a + (b[s] ?? 0), 0))) }] : []));
    const main = seasonRole.get(id) ?? r.main ?? p.position, mainKind = cfg.logKind[main as Position];
    let lines = sides.filter((x) => x.v.some((n) => n !== 0));
    if (!lines.length) lines = sides.filter((x) => x.role === r.main).slice(0, 1);
    lines.sort((a, c) => (a.kind === mainKind ? 1 : 0) - (c.kind === mainKind ? 1 : 0));
    for (const x of lines) playerWeeks.push({ p: id, name: nameOf(p, id), pos: cfg.depthOf[x.role], kind: x.kind, t: b._t as unknown as string, opp: b._opp as unknown as string, g, wk: b._wk, v: x.v });
  }

  // Passer rating allowed per defender: the rating of the throws at him, times their number.
  const rating = (att: number, cmp: number, yds: number, td: number, int: number): number => {
    const c = (x: number): number => Math.max(0, Math.min(2.375, x));
    return att ? ((c((cmp / att - 0.3) * 5) + c((yds / att - 3) * 0.25) + c((td / att) * 20) + c(2.375 - (int / att) * 25)) / 6) * 100 : 0;
  };
  const pfrDefRows: PfrDefRow[] = [...pfrDef.values()].map(({ tds, ...d }) => ({ ...d, yards: r3(d.yards), ratingSum: r3(rating(d.targets, d.completions, d.yards, tds, d.ints) * d.targets) }));

  // ---- the roster this week, contracts, history, draft, depth, injuries.
  const lastPlayed = games.filter((g) => g.homeScore !== null).reduce((m, g) => Math.max(m, g.week), 0);
  const week = live ? Math.min(live.schedule.weeks, live.week + 1) : lastPlayed;
  const roster: RosterPlayer[] = [];
  for (const [t, r] of Object.entries(f.rosters)) {
    for (const [list, status] of [['active', 'ACT'], ['practice', 'DEV'], ['reserve', 'RES']] as const) for (const id of r[list]) {
      const p = players[id];
      if (p) roster.push({ gsis: id, pfr: id, name: nameOf(p, id), team: A(t), depth: rosterPos(id), week, status });
    }
  }
  const contracts: NflContract[] = [];
  const on = new Set(roster.map((r) => r.gsis));
  for (const id of on) {
    const c = players[id]!.contract;
    if (!c) continue;
    const apy = totalValue(c) / Math.max(1, contractYears(c)), i = yearIndex(c, season);
    contracts.push({
      gsis: id, apyMillions: M(apy), capPct: r3((apy / ccfg.cap) * 100), lastYear: lastYearOf(c),
      baseSalaryMillions: i >= 0 ? M(c.salaries[i]!) : null, yearSigned: c.startYear, years: contractYears(c), valueMillions: M(totalValue(c)), guaranteedMillions: M(c.guaranteed),
      seasons: c.salaries.map((s, j) => ({ year: c.startYear + j, base: M(s), cap: M(capHit(c, c.startYear + j)), cash: M(s + (j === 0 ? c.signingBonus : 0)) })).filter((x) => x.year >= season),
    });
  }

  // Moves: the season's transactions as roster history (offseason moves are week 0; the week before them, -1).
  const tx = world.ledger ? transactionsOf(world.ledger, season) : [];
  const hist = new Map<string, RosterHistory>();
  const H = (id: string): RosterHistory => { let h = hist.get(id); if (!h) { const p = players[id]; h = { p: id, f: id, n: nameOf(p, id), pos: rosterPos(id), h: [] }; hist.set(id, h); } return h; };
  const trades: TradeRow[] = [];
  const tradeDay = `${season}-${cfg.draft.monthDay}`;
  let tradeNo = 0, lastTrade = '';
  for (const t of tx) {
    if (t.kind === 'sign' && t.team) H(t.player).h.push([t.week, A(t.team), 'ACT']);
    else if (t.kind === 'release' && t.from) { const h = H(t.player).h; h.push([t.week - 1, A(t.from), 'ACT'], [t.week, A(t.from), 'CUT']); }
    else if (t.kind === 'retire' && t.from) { const h = H(t.player).h; h.push([t.week - 1, A(t.from), 'ACT'], [t.week, A(t.from), 'RET']); }
    else if (t.kind === 'trade' && t.team && t.from) {
      const h = H(t.player).h; h.push([t.week - 1, A(t.from), 'ACT'], [t.week, A(t.team), 'ACT']);
      // Players sent the same way in a row of moves are one trade.
      const pair = [t.from, t.team].sort().join('|');
      if (pair !== lastTrade) { tradeNo++; lastTrade = pair; }
      trades.push({ id: `${season}-T${tradeNo}`, date: tradeDay, gave: A(t.from), received: A(t.team), pfr: t.player, name: nameOf(players[t.player], t.player), pickSeason: null, pickRound: null });
    } else if (t.kind === 'hurt' && t.team && (t.weeks ?? 0) >= cfg.reserveWeeks) H(t.player).h.push([t.week, A(t.team), 'RES']);
    else if (t.kind === 'back' && t.team && hist.get(t.player)?.h.some((e) => e[2] === 'RES')) H(t.player).h.push([t.week, A(t.team), 'ACT']);
  }
  for (const h of hist.values()) h.h.sort((a, b) => a[0] - b[0]);
  const draft: DraftPick[] = Object.values(players).filter((p) => p.draft && p.draft.year === season - 1 && p.draft.pick > 0)
    .map((p) => ({ season, round: p.draft!.round, pick: p.draft!.pick, team: A(p.draft!.teamId), gsis: p.id, name: nameOf(p, p.id), pos: cfg.depthOf[p.position] }))
    .sort((a, b) => a.pick - b.pick);

  // Depth charts: this week's (the season's opening chart without who's out) against last week's.
  const depthSeason: DepthSeason | null = live
    ? { year: season, charts: Object.fromEntries(Object.entries(f.depthCharts).map(([t, c]) => [t, c.slots])), out: live.out ?? [] }
    : ledgerDepth;
  const depthCharts: DepthSnapshot[] = [];
  if (depthSeason) {
    const rowsOf = (team: TeamId, wk: number): DepthRow[] => {
      const chart = chartInWeek(depthSeason, team, Math.max(1, wk)), out: DepthRow[] = [];
      for (const slot of DEPTH_SLOTS) {
        const side = DEPTH_SLOT_SPECS[slot].side;
        if (side === 'special') continue;
        (chart[slot as DepthSlot] ?? []).forEach((id, i) => out.push({ grp: side === 'offense' ? cfg.depthGroups.offense : cfg.depthGroups.defense, pos: slot, slot: DEPTH_SLOTS.indexOf(slot) + 1, rank: i + 1, id, name: nameOf(players[id], id) }));
      }
      return out;
    };
    const w = Math.max(1, Math.min(week, depthSeason.out.length || week));
    for (const t of Object.keys(depthSeason.charts).sort()) {
      depthCharts.push({ team: A(t), dt: `${day(w)}T12:00:00Z`, rows: rowsOf(t, w), prevDt: w > 1 ? `${day(w - 1)}T12:00:00Z` : null, prev: w > 1 ? rowsOf(t, w - 1) : [] });
    }
  }

  // Injuries: each week, who was out (Out), with the injury's kind when the season's ledger has it.
  const injuries: InjuryRow[] = [];
  const outWeeks = live?.out ?? depthSeason?.out ?? [];
  const kindOf = new Map<PlayerId, string>();
  for (const i of live?.injuries ?? []) kindOf.set(i.id, i.kind);
  const teamNow = new Map<string, string>(roster.map((r) => [r.gsis, r.team] as const));
  outWeeks.forEach((ids, wi) => {
    for (const id of ids) {
      const p = players[id];
      if (!p) continue;
      injuries.push({ p: id, t: teamNow.get(id) ?? '', wk: wi + 1, name: nameOf(p, id), pos: rosterPos(id), report: 'Out', practice: '', injury: kindOf.get(id) ?? '' });
    }
  });

  const ngsPassing: NgsPassing[] = [...ngsP].map(([p, n]) => ({ p, att: n.att, cpoe: r3(n.cpoe / Math.max(1, n.att)) }));
  const ngsReceiving: NgsReceiving[] = [...ngsR].map(([p, n]) => ({ p, tgt: n.tgt, separation: r3(n.sepN ? n.sep / n.sepN : 0), yacOverExpected: r3(n.catches ? n.yacoe / n.catches : 0) }));
  const ngsRushing: NgsRushing[] = [...ngsU].map(([p, n]) => ({ p, att: n.att, ryoePerAtt: r3(n.ryoe / Math.max(1, n.att)) }));
  const round = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? r3(v) : v])) as T;

  const inputs: ModelInputs = {
    season,
    league: leagueOf(f, DEFAULT_LEAGUE_SIM_CONFIG.playoffs.perConference, live?.schedule.weeks ?? Math.max(1, lastPlayed)),
    draftValue: draftValueTable(DRAFT_VALUE, ccfg),
    depthGroups: { [cfg.depthGroups.offense]: 'offense', [cfg.depthGroups.defense]: 'defense' },
    participationCredit: 'Who was on the field for every snap, from the game’s own play log.',
    games,
    teamGames: [...teamGames.values()].map(round),
    playerGames: [...pg.values()].map(round),
    pfrPass: [...pfrPass.values()],
    pfrRush: [...pfrRush.values()].map(round),
    pfrRec: [...pfrRec.values()],
    pfrDef: pfrDefRows,
    snaps: [...snapC.values()],
    ngsPassing, ngsReceiving, ngsRushing,
    roster, contracts, playerWeeks,
    rosterHistory: [...hist.values()].filter((h) => h.h.length),
    trades, draft, depthCharts, injuries,
    plays: playEpa, participation: part,
  };
  return { inputs, models: models.info, week };
}
