/**
 * The league's memory: one compact summary per season (champion, records, playoff results, league averages, leaders,
 * what starters at each position look like) and a hall of notable retired players. Facts only, from the games played:
 * nothing here is generated or scripted. Kept small on purpose: 200 seasons must fit in a save.
 */
import type { SpeedStamp } from './adapt/speed';
import type { LearningStamp } from './learning/stamp';
import type { SchemeMove } from './adapt/scheme';
import { addLines, KICK_KEYS, type StatKey, type StatLine } from '../franchise/career/stats';
import { fullName, overall } from '../franchise/player';
import { POSITIONS, type Position } from '../franchise/positions';
import type { FranchiseState, Player, PlayerId, TeamId } from '../franchise/types';
import { EVO_DECISION } from './adapt/defense_evo_config';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import type { Tape } from './match';
import { tallyInjuries, type InjuryTally } from './injury';
import type { LeagueSeason } from './season';
import type { DeepPartial, GameConfig } from '../../engine/src';

/** League per-team-game averages. */
export interface LeagueAverages { points: number; plays: number; runShare: number; ypc: number; compPct: number; ypa: number; sacks: number; ints: number; brokenTackles: number }

/** What a starter at a position looks like this season (league average over every team's starters). */
export interface Archetype { n: number; heightIn: number; weightLb: number; overall: number; age: number; speed: number; strength: number }

/** A season leader: `gp` = games he played (a snap or a stat), so a total reads against real participation. */
export interface Leader { id: PlayerId; name: string; pos: Position; team: TeamId; value: number; gp: number }

export interface SeasonSummary {
  year: number;
  champion: TeamId | null;
  runnerUp: TeamId | null;
  /** Per team: wins, losses, ties, points for, points against, run share of calls (%). */
  records: Record<TeamId, [number, number, number, number, number, number]>;
  playoffs: { r: number; h: TeamId; a: TeamId; s: [number, number]; ot: boolean }[];
  averages: LeagueAverages;
  /** Read a season of the history with `leadersIn`: it keeps its kicking boards packed (`packKicks`). */
  leaders: Partial<Record<StatKey, Leader[]>>;
  archetypes: Partial<Record<Position, Archetype>>;
  /**
   * What worked this season: by play, defensive call and ball carrier's body. Only the newest seasons keep all of it
   * (`history.tapeSeasons`, film.ts); older ones keep `plays`, `runBy` and `skies`.
   */
  tape: Tape;
  /** A slimmed season's teams that ran each play (film.ts `slimFilm`); absent while the full film is kept. */
  runBy?: Record<string, number>;
  /** The rulebook in force (overrides on the engine's defaults; {} = the standard game). */
  rules: DeepPartial<GameConfig>;
  /**
   * When the rules changed during the season (J, 2026-12-11: a change applies from the next game): the rulebook of
   * each stretch, from regular-season week `week` on (past the last week: the playoffs). `rules` is the last one.
   */
  eras?: { week: number; rules: DeepPartial<GameConfig> }[];
  /**
   * Stamped at the year's end (played_games_stay.md): true when something a game reads changed while games were still
   * to play (`carryYear` dropped `YearCheckpoint.from`: a depth chart, a trade, a rule, even one undone; not a follow
   * or a saved view) or the person played any of its games on the field. Only a season stamped false is played again
   * from its start (Make again). Absent: a season from before the stamp (Make again: results check only).
   */
  changedWhilePlayed?: boolean;
  /**
   * Stamped with `changedWhilePlayed`: true when anything a game reads was edited during the year, after its last
   * game included (the draft room's pause), so the next season can't be reached by simming on from this one. The
   * person's own draft picks aren't counted (picks left to the AI are the sim's own): Make again's results check
   * catches a chain they change. Absent: from before the stamp (Make again: results check only).
   */
  changedAfterGames?: boolean;
  /** Offseason after this season: retirements, rookies drafted, trades, free-agent signings. */
  moves: { retired: number; drafted: number; trades: number };
  /**
   * Injuries: the league's tally, and per team `[injuries, out a game or more, season-ending, games lost]`. Optional:
   * histories written before injuries have none.
   */
  injuries?: { league: InjuryTally; teams: Record<TeamId, [number, number, number, number]> };
  /**
   * Adaptive league: the staffs' in-season depth chart changes (src/league/usage/inseason.ts), in order: the week it
   * took effect, the team, who got the job (his name), `promote` (a backup in the slot) or `move` (from another
   * position, `from`), the slot, the name of the man who lost it, `trial` when the film didn't back it yet.
   */
  depth?: DepthNote[];
  /** The speeds the league adapted at (./adapt/speed.ts), each from its week on (100: the playoffs). Absent: Normal throughout. */
  speeds?: SpeedStamp[];
  /** What the league learned by (./learning/stamp.ts), each from its week on. Absent: classic throughout. */
  learning?: LearningStamp[];
  /** Adaptive league: what the staffs did that offseason and how varied the books are. */
  adapt?: { invented: number; tried: number; copied: number; dropped: number; born: string[]; died: string[]; books: { distinct: number; meanBook: number; overlap: number; invented: number; base: number }; schemes?: Record<string, number>; schemeMoves?: SchemeMove[] };
}

/** One in-season depth chart change as the history keeps it. */
export interface DepthNote { wk: number; t: TeamId; id: PlayerId; name: string; k: 'promote' | 'move'; slot: string; from: Position; out?: string; trial?: 1 }

/** A season's in-season depth chart changes, with names as the season began. */
export function depthNotes(state: FranchiseState, s: LeagueSeason): DepthNote[] {
  const name = (id: PlayerId): string => { const p = state.players[id]; return p ? fullName(p) : id; };
  return (s.depth ?? []).map((c) => ({ wk: c.week, t: c.team, id: c.id, name: name(c.id), k: c.kind, slot: c.slot, from: c.from, ...(c.benched ? { out: name(c.benched) } : {}), ...(c.trial ? { trial: 1 as const } : {}) }));
}

/**
 * A player's league career so far: games, seasons, totals, teams in order. `field`: with a season he only kicked in, the
 * same without those seasons (./mind/stay.ts reads that one, so counting kicks moves no man's say and no roster).
 * `kicked`: of his games, the ones he only kicked in (./deals.ts leaves them out, so no trade price moves).
 */
export interface CareerTotals { gp: number; seasons: number; first: number; last: number; line: StatLine; teams: TeamId[]; kicked?: number; field?: { seasons: number; last: number; teams: TeamId[] } }

/** A notable retired player. `born` and `jersey` keep his face (entries written before them have none). `coach`: the team that kept him on its staff (mind/mentor.ts, only with its switch on). */
export interface HallEntry { id: PlayerId; name: string; pos: Position; born?: number; jersey?: number; first: number; last: number; gp: number; line: StatLine; teams: TeamId[]; coach?: TeamId }

/** A man as he is remembered once he has retired: who he was and his league career. */
export const retiredEntry = (p: Player, c: CareerTotals): HallEntry =>
  ({ id: p.id, name: fullName(p), pos: p.position, born: p.birthYear, jersey: p.jersey, first: c.first, last: c.last, gp: c.gp, line: c.line, teams: c.teams });

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Season leaders kept in the history: `jkw` to `hdw` are tackles broken by a juke, spin, stiff-arm, truck, hurdle; the last four are kicking. */
export const LEADER_KEYS: readonly StatKey[] = ['py', 'pt', 'ry', 'rt', 'cy', 'rc', 'ct', 'tk', 'sk', 'ik', 'bt', 'jkw', 'snw', 'saw', 'trw', 'hdw', 'fgm', 'fgl', 'xpm', 'pny'];

/**
 * The first season whose every kick is on record, when the league has seasons from before that (they carry no kicking
 * boards at all, not empty ones); null when every season has them. `now`: the season being played, the answer when no finished one has them.
 */
export function kicksSince(history: readonly Pick<SeasonSummary, 'year' | 'leaders'>[], now: number): number | null {
  if (!history.length || history[0]!.leaders.fgm) return null;
  return history.find((h) => h.leaders.fgm)?.year ?? now;
}

/** The kicking boards, in the order a packed man's numbers are kept. */
const KICK_BOARDS = ['fgm', 'fgl', 'xpm', 'pny'] as const;
/** A man on any kicking board, once: id, name, position, his team (its place in `records`), games, then his number on each of `KICK_BOARDS` (0: he isn't on that one). */
type KickMan = [PlayerId, string, Position, number, number, number, number, number, number];

/**
 * A season as the history keeps it: its four kicking boards as one list of the men on them, under `fgm`. The same few
 * kickers lead three of the four, and four boards of full rows were a seventh of an old season's size (film.ts
 * `SLIM_BUDGET`). Nothing is lost: `leadersIn` gives each board back as it was.
 */
export function packKicks<T extends Pick<SeasonSummary, 'leaders' | 'records'>>(h: T): T {
  if (!h.leaders.fgm || !h.leaders.pny) return h; // no kicks counted, or packed already
  const { fgm, fgl, xpm, pny, ...leaders } = h.leaders, boards = [fgm, fgl, xpm, pny].map((b) => b ?? []), teams = Object.keys(h.records);
  const men = new Map(boards.flat().map((l) => [l.id, l] as const));
  const packed: KickMan[] = [...men.values()].map((l) => [l.id, l.name, l.pos, teams.indexOf(l.team), l.gp, ...(boards.map((b) => b.find((x) => x.id === l.id)?.value ?? 0) as [number, number, number, number])]);
  return { ...h, leaders: { ...leaders, fgm: packed as unknown as Leader[] } };
}

/** A season's board for a stat, best first, however the history keeps it (`packKicks`); undefined: that season has none. */
export function leadersIn(h: Pick<SeasonSummary, 'leaders'> & Partial<Pick<SeasonSummary, 'records'>>, key: StatKey): Leader[] | undefined {
  const at = (KICK_BOARDS as readonly string[]).indexOf(key), kept = h.leaders.fgm as unknown as (Leader | KickMan)[] | undefined;
  if (at < 0 || !kept || h.leaders.pny || (kept[0] && !Array.isArray(kept[0]))) return h.leaders[key];
  const teams = Object.keys(h.records ?? {}), i = (5 + at) as 5 | 6 | 7 | 8;
  return (kept as KickMan[]).filter((m) => m[i] > 0)
    .map((m): Leader => ({ id: m[0], name: m[1], pos: m[2], team: teams[m[3]] ?? '', value: m[i], gp: m[4] }))
    .sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1));
}

export function averagesOf(s: LeagueSeason): LeagueAverages {
  const tg = Math.max(1, s.games.length * 2), t: StatLine = Object.values(s.players).reduce<StatLine>((a, p) => addLines(a, p.line), {});
  const run = Object.values(s.records).reduce((a, r) => a + r.run, 0), pass = Object.values(s.records).reduce((a, r) => a + r.pass, 0);
  const g = (k: StatKey): number => t[k] ?? 0;
  return {
    points: r1(s.games.reduce((a, x) => a + x.score[0] + x.score[1], 0) / tg),
    plays: r1(s.games.reduce((a, x) => a + x.plays, 0) / tg),
    runShare: r1((100 * run) / Math.max(1, run + pass)),
    ypc: r1(g('ry') / Math.max(1, g('ra'))), compPct: r1((100 * g('pc')) / Math.max(1, g('pa'))), ypa: r1(g('py') / Math.max(1, g('pa'))),
    sacks: r1(g('sk') / tg), ints: r1(g('pi') / tg), brokenTackles: r1(g('bt') / tg),
  };
}

/** Starters (the first name in every depth-chart slot), by position. */
export function archetypesOf(state: FranchiseState): Partial<Record<Position, Archetype>> {
  const year = state.clock.year, by = new Map<Position, Player[]>(), seen = new Set<PlayerId>();
  for (const d of Object.values(state.depthCharts)) for (const ids of Object.values(d.slots)) {
    const id = ids[0];
    if (!id || seen.has(id) || !state.players[id]) continue;
    seen.add(id);
    const p = state.players[id]!;
    by.set(p.position, [...(by.get(p.position) ?? []), p]);
  }
  const out: Partial<Record<Position, Archetype>> = {};
  for (const pos of POSITIONS) {
    const ps = by.get(pos);
    if (!ps?.length) continue;
    const avg = (f: (p: Player) => number): number => r1(ps.reduce((a, p) => a + f(p), 0) / ps.length);
    out[pos] = { n: ps.length, heightIn: avg((p) => p.heightIn), weightLb: avg((p) => p.weightLb), overall: avg(overall), age: avg((p) => year - p.birthYear), speed: avg((p) => p.ratings.speed), strength: avg((p) => p.ratings.strength) };
  }
  return out;
}

export function summarize(state: FranchiseState, s: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, rules: DeepPartial<GameConfig> = {}): Omit<SeasonSummary, 'moves'> {
  const records: SeasonSummary['records'] = {};
  for (const [id, r] of Object.entries(s.records)) records[id] = [r.w, r.l, r.t, r.pf, r.pa, Math.round((100 * r.run) / Math.max(1, r.run + r.pass))];
  const final = s.playoffs[s.playoffs.length - 1];
  const runnerUp = final ? (final.winner === final.home ? final.away : final.home) : null;
  const leaders: SeasonSummary['leaders'] = {};
  for (const k of LEADER_KEYS) {
    // No board at all for a season whose kicks weren't all counted (`kicksSince`), rather than an empty or a short one.
    if (!s.kicks && KICK_KEYS.includes(k)) continue;
    leaders[k] = Object.entries(s.players).filter(([, p]) => (p.line[k] ?? 0) > 0)
      .sort((a, b) => (b[1].line[k] ?? 0) - (a[1].line[k] ?? 0) || (a[0] < b[0] ? -1 : 1)).slice(0, cfg.history.leadersPerStat)
      .map(([id, p]) => { const pl = state.players[id]; return { id, name: pl ? fullName(pl) : id, pos: pl?.position ?? 'QB', team: p.team, value: p.line[k] ?? 0, gp: p.gp }; });
  }
  const inj = tallyInjuries(s.injuries ?? []), teams: NonNullable<SeasonSummary['injuries']>['teams'] = {};
  for (const [t, x] of Object.entries(inj.teams)) teams[t] = [x.n, x.notable, x.seasonEnding, x.gamesLost];
  const depth = depthNotes(state, s);
  return {
    injuries: { league: inj.league, teams },
    ...(depth.length ? { depth } : {}),
    ...(s.speeds?.length ? { speeds: s.speeds } : {}),
    ...(s.learning?.length ? { learning: s.learning } : {}),
    year: s.year, champion: s.champion, runnerUp, records,
    playoffs: s.playoffs.map((g) => ({ r: g.round, h: g.home, a: g.away, s: g.score, ot: g.ot })),
    averages: averagesOf(s), leaders, archetypes: archetypesOf(state), tape: { ...withoutUsage(s.tape), matchups: keyMatchups(s.tape, cfg.history.matchupShare) }, rules,
  };
}

/** The matchups (defensive call against play) of plays with at least `share` of the season's snaps: enough to see counters, small enough to keep. */
export function keyMatchups(t: Tape, share: number): Tape['matchups'] {
  const total = Object.values(t.plays).reduce((a, l) => a + l[0], 0), keep = new Set(Object.entries(t.plays).filter(([, l]) => l[0] >= share * total).map(([k]) => k));
  return Object.fromEntries(Object.entries(t.matchups).filter(([k]) => keep.has(k.slice(k.indexOf('|') + 1))));
}

/** Add a season's lines to the running careers. */
export function addCareers(careers: Record<PlayerId, CareerTotals>, s: LeagueSeason): Record<PlayerId, CareerTotals> {
  const out = { ...careers };
  for (const [id, p] of Object.entries(s.players)) {
    const c: CareerTotals = out[id] ?? { gp: 0, seasons: 0, first: s.year, last: s.year, line: {}, teams: [] }, onlyKicked = !!p.kicked && p.kicked === p.gp;
    const withTeam = (teams: TeamId[]): TeamId[] => (teams[teams.length - 1] === p.team ? teams : [...teams, p.team]);
    const was = c.field ?? { seasons: c.seasons, last: c.last, teams: c.teams };
    const field = onlyKicked ? was : c.field ? { seasons: was.seasons + 1, last: s.year, teams: withTeam(was.teams) } : null;
    out[id] = { gp: c.gp + p.gp, seasons: c.seasons + 1, first: c.first, last: s.year, line: addLines(c.line, p.line), teams: withTeam(c.teams), ...(c.kicked || p.kicked ? { kicked: (c.kicked ?? 0) + (p.kicked ?? 0) } : {}), ...(field ? { field } : {}) };
  }
  return out;
}

/** Is a finished career worth keeping? */
export function isNotable(c: CareerTotals, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): boolean {
  if (c.gp >= cfg.history.notableGames) return true;
  return Object.entries(cfg.history.notableTotals).some(([k, v]) => (c.line[k as StatKey] ?? 0) >= (v ?? Infinity));
}

/**
 * The season's film without who played where (`Tape.usage`), the win-probability samples (`Tape.wp`) or the side record
 * (`Tape.sides`), the defense designs' snaps (`Tape.defDesigns`) where throws came down (`Tape.landings`, `Tape.faced`) or each team's own film (`Tape.own`): the staffs read the first two once, after the season, and the defense reads the side record only
 * within its own season (`staffsOf`); the history keeps the rest.
 */
function withoutUsage(t: Tape): Tape {
  if (!t.usage && !t.wp && !t.sides && !t.defDesigns && !t.landings && !t.faced && !t.live && !t.epBy && !t.own) return t;
  const { usage: _u, wp: _w, sides: _s, defDesigns: _d, landings: _l, faced: _f, live: _v, epBy: _e, own: _o, ...rest } = t;
  // Which of its own defenses each staff played (./adapt/defense_evo.ts) is read once too, after the season.
  return t.faced && rest.decisions ? { ...rest, decisions: Object.fromEntries(Object.entries(rest.decisions).filter(([k]) => !k.startsWith(`${EVO_DECISION}@`))) } : rest;
}
