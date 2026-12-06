/**
 * Careers: every player's games, stat lines, snaps by position and remembered moments, kept in the franchise save
 * (`extra.career`, save version 3), plus the players the person follows. Nothing here is scripted: a moment is
 * written only when the simulation produced the fact behind it (a game's box score, a depth chart change, a trade,
 * a position learned). The words are chosen later (`memory.ts`).
 *
 * Storage is compact on purpose (a franchise is ~1.5 MB already): a game is one entry in `games`; a player's game is
 * `[gameNo, side, ...stats]` (stats in STAT_KEYS order, trailing zeros dropped); moments hold facts (ids, numbers),
 * not sentences. Totals are summed when shown, never stored.
 */
import { CHART_SLOTS, depthDataOf, gameSnaps, isRoleSlot, PACKAGES, playedGame, repsOf, teamChart, DEFAULT_REPS_CONFIG, type PackageId } from '../chart';
import { learnOutlook } from '../fit';
import { fullName } from '../player';
import type { Position } from '../positions';
import { whereIs } from '../roster';
import type { Asset } from '../trade/assets';
import { ordinal } from '../trade/value';
import type { TradeSides } from '../trade/evaluate';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { DEFAULT_CAREER_CONFIG, type CareerConfig } from './config';
import { addLines, packLine, STAT_KEYS, unpackLine, type GameBox, type StatKey, type StatLine } from './stats';

/** One game played from the hub: season year, home and away team, final score. */
/** A game from the hub. `k`: a league game's key (src/league/myseason `gameKey`) when it was one of the league season's games. */
export interface GameEntry { y: number; h: TeamId; a: TeamId; s: [number, number]; k?: string }

/** A remembered fact. `y` is the season year; `g` the game (an index into `games`) when it happened in one. */
export type Moment =
  | { k: 'debut'; y: number; g: number; vs: TeamId }
  | { k: 'td'; y: number; g: number; vs: TeamId; how: 'run' | 'catch' | 'throw'; yd: number; bt: number; first: boolean; to?: PlayerId }
  | { k: 'big'; y: number; g: number; vs: TeamId; st: StatKey; n: number }
  | { k: 'moved'; y: number; from: Position; to: Position }
  | { k: 'starter'; y: number; pos: Position }
  | { k: 'up'; y: number; pos: Position; d: number }
  | { k: 'benched'; y: number; pos: Position }
  | { k: 'traded'; y: number; from: TeamId; to: TeamId; for: string[] }
  | { k: 'released'; y: number; from: TeamId }
  | { k: 'learned'; y: number; pos: Position; ovr: number }
  /** Hurt in week `wk` against `vs`: what (an injury id, read as words), weeks out; `se` = for the rest of the season. */
  | { k: 'hurt'; y: number; wk: number; vs: TeamId; what: string; out: number; se?: 1 }
  /** Back from an injury after missing `n` games. */
  | { k: 'back'; y: number; what: string; n: number };

export interface PlayerCareer {
  /** Games: `[gameNo, side (0 home, 1 away), ...packed stat line]`. */
  l: number[][];
  /** Game snaps by position (practice not counted). */
  sn: Partial<Record<Position, number>>;
  /** Moments, oldest first (capped at `maxMoments`). */
  m: Moment[];
}

export interface CareerData {
  games: GameEntry[];
  players: Record<PlayerId, PlayerCareer>;
  /** Followed players, in the order they were followed. */
  follow: PlayerId[];
}

export const emptyCareer = (): CareerData => ({ games: [], players: {}, follow: [] });
const emptyPlayer = (): PlayerCareer => ({ l: [], sn: {}, m: [] });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The franchise's career data (empty when it has none). */
export function careerOf(state: FranchiseState): CareerData {
  const c = state.extra?.['career'];
  if (!isObj(c)) return emptyCareer();
  return {
    games: Array.isArray(c['games']) ? (c['games'] as GameEntry[]) : [],
    players: isObj(c['players']) ? (c['players'] as Record<PlayerId, PlayerCareer>) : {},
    follow: Array.isArray(c['follow']) ? (c['follow'] as unknown[]).filter((x): x is PlayerId => typeof x === 'string') : [],
  };
}

export const withCareer = (state: FranchiseState, c: CareerData): FranchiseState => ({ ...state, extra: { ...state.extra, career: c } });

/** One player's career (empty if he has none yet). */
export const playerCareer = (state: FranchiseState, id: PlayerId): PlayerCareer => careerOf(state).players[id] ?? emptyPlayer();

/** Career totals: games played, summed stat line. */
export function careerTotals(c: PlayerCareer, skip?: (game: number) => boolean): { games: number; line: StatLine } {
  const l = skip ? c.l.filter((g) => !skip(g[0]!)) : c.l;
  return { games: l.length, line: l.reduce<StatLine>((t, g) => addLines(t, unpackLine(g.slice(2))), {}) };
}

/**
 * The hub's games a league's career totals already hold: league games you played (they go into the league season as
 * its result, `GameEntry.k`) of a season through `through` (the newest season folded into the league's careers).
 * Summing hub and league careers, leave these out so each game counts once.
 */
export function inLeagueCareers(state: FranchiseState, through: number | null | undefined): (game: number) => boolean {
  if (through === null || through === undefined) return () => false;
  const games = careerOf(state).games;
  return (i) => { const e = games[i]; return !!e?.k && e.y <= through; };
}

// --- following --------------------------------------------------------------------------------------------------------

export const isFollowed = (state: FranchiseState, id: PlayerId): boolean => careerOf(state).follow.includes(id);

/** Follow or unfollow a player (any player in the league). Past `maxFollowed` a follow is refused (same state back). */
export function toggleFollow(state: FranchiseState, id: PlayerId, cfg: CareerConfig = DEFAULT_CAREER_CONFIG): FranchiseState {
  const c = careerOf(state);
  if (c.follow.includes(id)) return withCareer(state, { ...c, follow: c.follow.filter((x) => x !== id) });
  if (!state.players[id] || c.follow.length >= cfg.maxFollowed) return state;
  return withCareer(state, { ...c, follow: [...c.follow, id] });
}

// --- writing moments ----------------------------------------------------------------------------------------------------

function remember(players: Record<PlayerId, PlayerCareer>, id: PlayerId, ms: readonly Moment[], cfg: CareerConfig): void {
  if (!ms.length) return;
  const cur = players[id] ?? emptyPlayer(), m = [...cur.m, ...ms];
  players[id] = { ...cur, m: m.slice(Math.max(0, m.length - cfg.maxMoments)) };
}

/**
 * The franchise after a game from the hub: snaps credited (familiarity, as `playedGame`), the game logged, every
 * player who took a snap or made a stat gets his line, and the moments the game produced: a debut, touchdowns (the
 * first, or a long one), a career-best game, a position learned.
 */
export function recordGame(state: FranchiseState, g: { home: TeamId; away: TeamId; score: readonly [number, number]; box: GameBox; key?: string }, cfg: CareerConfig = DEFAULT_CAREER_CONFIG): FranchiseState {
  const teams = [g.home, g.away] as const, year = state.clock.year;
  const snaps = teams.map((t) => gameSnaps(state, t, { ...DEFAULT_REPS_CONFIG, practiceSnaps: 0 }));
  // A position is learned in this game when he still had reps to go before it and none after.
  const learning = snaps.flat().filter((s) => state.players[s.id] && state.players[s.id]!.position !== s.position && learnOutlook(state.players[s.id]!, s.position, { reps: repsOf(state, s.id) }).repsLeft > 0);
  const after = playedGame(state, teams);
  const c = careerOf(after), gameNo = c.games.length, players = { ...c.players };
  const side = new Map<PlayerId, number>();
  teams.forEach((t, i) => { for (const id of [...(state.rosters[t]?.active ?? []), ...(state.rosters[t]?.practice ?? [])]) side.set(id, i); });
  const inGame = new Set<PlayerId>([...snaps.flat().map((s) => s.id), ...Object.keys(g.box.lines)].filter((id) => side.has(id)));
  for (const id of [...inGame].sort()) {
    const cur = players[id] ?? emptyPlayer(), s = side.get(id)!, vs = teams[1 - s]!, line = g.box.lines[id] ?? {};
    const prev = careerTotals(cur).line, ms: Moment[] = [];
    if (cur.l.length === 0) ms.push({ k: 'debut', y: year, g: gameNo, vs });
    let firstScore = !(prev.rt || prev.ct), firstThrow = !prev.pt;
    for (const sc of g.box.scores.filter((x) => x.id === id)) {
      const first = sc.how === 'throw' ? firstThrow : firstScore;
      if (sc.how === 'throw') firstThrow = false; else firstScore = false;
      if (first || sc.yards >= cfg.longScoreYds) ms.push({ k: 'td', y: year, g: gameNo, vs, how: sc.how, yd: sc.yards, bt: sc.brokenTackles, first, ...(sc.to ? { to: sc.to } : {}) });
    }
    for (const k of STAT_KEYS) {
      const n = line[k] ?? 0, floor = cfg.bigGame[k];
      if (floor !== undefined && n >= floor && cur.l.every((gl) => (unpackLine(gl.slice(2))[k] ?? 0) < n)) ms.push({ k: 'big', y: year, g: gameNo, vs, st: k, n });
    }
    const sn = { ...cur.sn };
    for (const x of snaps.flat()) if (x.id === id) sn[x.position] = (sn[x.position] ?? 0) + x.snaps;
    players[id] = { ...cur, l: [...cur.l, [gameNo, s, ...packLine(line)]], sn };
    remember(players, id, ms, cfg);
  }
  for (const s of learning) {
    const p = after.players[s.id]!, o = learnOutlook(p, s.position, { reps: repsOf(after, s.id) });
    if (o.repsLeft <= 0) remember(players, s.id, [{ k: 'learned', y: year, pos: s.position, ovr: o.now }], cfg);
  }
  return withCareer(after, { ...c, games: [...c.games, { y: year, h: g.home, a: g.away, s: [g.score[0], g.score[1]], ...(g.key ? { k: g.key } : {}) }], players });
}

/** Where a team plays each player in its base packages: the position of his best spot and his place there (0 = starter). */
const BASE: readonly PackageId[] = ['off_base', 'def_base'];
function rolesOf(state: FranchiseState, teamId: TeamId): Map<PlayerId, { pos: Position; depth: number }> {
  const out = new Map<PlayerId, { pos: Position; depth: number }>(), chart = teamChart(state, teamId);
  for (const pkg of BASE) for (const slot of PACKAGES[pkg].slots) {
    if (isRoleSlot(slot)) continue;
    (chart.packages[pkg][slot] ?? []).forEach((id, depth) => {
      const cur = out.get(id);
      if (!cur || depth < cur.depth) out.set(id, { pos: CHART_SLOTS[slot].position, depth });
    });
  }
  return out;
}

/** Where his team plays him now (his base-package spot), or null when he isn't on a team's chart. */
export function roleOf(state: FranchiseState, id: PlayerId): { teamId: TeamId; pos: Position; depth: number } | null {
  const teamId = whereIs(state, id)?.teamId, r = teamId ? rolesOf(state, teamId).get(id) : undefined;
  return teamId && r ? { teamId, ...r } : null;
}

/** Teams whose stored depth chart differs between two states (what an edit session touched). */
export function changedTeams(before: FranchiseState, after: FranchiseState): TeamId[] {
  const a = depthDataOf(before).teams, b = depthDataOf(after).teams;
  return after.league.teams.map((t) => t.id).filter((t) => a[t] !== b[t]);
}

/**
 * Moments from depth chart changes between two states of the same franchise, for these teams: moved to a new
 * position, named the starter, moved up, lost the job. Call it once per finished edit (leaving the depth chart, a
 * trade), not per tap, so an undone tweak leaves no trace.
 */
export function noteRoleChanges(before: FranchiseState, after: FranchiseState, teamIds: readonly TeamId[], cfg: CareerConfig = DEFAULT_CAREER_CONFIG): FranchiseState {
  const c = careerOf(after), players = { ...c.players }, year = after.clock.year;
  let any = false;
  for (const t of teamIds) {
    const was = rolesOf(before, t), now = rolesOf(after, t);
    for (const [id, a] of [...now].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
      const p = after.players[id];
      if (!p) continue;
      const b = whereIs(before, id)?.teamId === t ? was.get(id) : undefined, from = b?.pos ?? p.position, ms: Moment[] = [];
      if (a.pos !== from) ms.push({ k: 'moved', y: year, from, to: a.pos });
      if (a.depth === 0 && (!b || b.depth > 0 || b.pos !== a.pos)) ms.push({ k: 'starter', y: year, pos: a.pos });
      else if (b && b.pos === a.pos && a.depth < b.depth) ms.push({ k: 'up', y: year, pos: a.pos, d: a.depth + 1 });
      else if (b && b.pos === a.pos && b.depth === 0 && a.depth > 0) ms.push({ k: 'benched', y: year, pos: a.pos });
      if (ms.length) { remember(players, id, ms, cfg); any = true; }
    }
  }
  return any ? withCareer(after, { ...c, players }) : after;
}

/** Remember moments the league produced (injuries and returns), in order. */
export function addMoments(state: FranchiseState, ms: readonly (readonly [PlayerId, Moment])[], cfg: CareerConfig = DEFAULT_CAREER_CONFIG): FranchiseState {
  if (!ms.length) return state;
  const c = careerOf(state), players = { ...c.players };
  for (const [id, m] of ms) remember(players, id, [m], cfg);
  return withCareer(state, { ...c, players });
}

/** A trade's pieces in words, as of the trade: "Jo Smith", "a 2027 4th-round pick". */
function assetWords(state: FranchiseState, a: Asset): string {
  if (a.kind === 'player') { const p = state.players[a.playerId]; return p ? `${p.position} ${fullName(p)}` : 'a player'; }
  return `a ${a.year} ${ordinal(a.round)}-round pick`;
}

/** Moments from an executed trade: who went where for what, anyone released to make room, and the new roles. */
export function noteTrade(before: FranchiseState, after: FranchiseState, t: TradeSides, cfg: CareerConfig = DEFAULT_CAREER_CONFIG): FranchiseState {
  const c = careerOf(after), players = { ...c.players }, year = after.clock.year;
  const legs: [Asset[], Asset[], TeamId, TeamId][] = [[t.gives, t.gets, t.teamId, t.otherTeamId], [t.gets, t.gives, t.otherTeamId, t.teamId]];
  for (const [out, back, from, to] of legs) for (const a of out) {
    if (a.kind === 'player') remember(players, a.playerId, [{ k: 'traded', y: year, from, to, for: back.map((x) => assetWords(before, x)) }], cfg);
  }
  for (const team of [t.teamId, t.otherTeamId]) for (const id of before.rosters[team]?.active ?? []) {
    if (!whereIs(after, id)) remember(players, id, [{ k: 'released', y: year, from: team }], cfg);
  }
  return noteRoleChanges(before, withCareer(after, { ...c, players }), [t.teamId, t.otherTeamId], cfg);
}
