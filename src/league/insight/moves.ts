/**
 * Ball carriers' moves, league, team and player: tackles broken by each move (juke, spin, stiff-arm, truck, hurdle)
 * per game over seasons and decades (the rollups' moves cube), each season's and every season's leaders (the player
 * lines: most broken by a move, best win rate with a minimum of tries), and the facts worth telling (the season a move
 * peaked, the career leader in each). Counted from the engine's own `move` events, never invented. Pure.
 */
import { countOf } from '../../franchise/words';
import type { Line, SeasonRollup } from '../warehouse';
import type { PlayerSeasonRow } from './source';

export const MOVES_INSIGHT = {
  /** The moves counted (the box's: a man to beat), in order. */
  kinds: ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as readonly string[],
  /** Leaders shown per move. */
  top: 5,
  /** Best win rate: tries a player needs in one season, and over a career. */
  minTriesSeason: 15,
  minTriesCareer: 40,
  /** A decade: this many seasons. */
  decade: 10,
  /** A move's peak season counts only once the league has this many seasons with moves. */
  minSeasons: 3,
};
export type MovesInsightConfig = typeof MOVES_INSIGHT;

const LABELS: Record<string, { one: string; many: string }> = {
  juke: { one: 'Juke', many: 'jukes' }, spin: { one: 'Spin', many: 'spins' }, stiffArm: { one: 'Stiff-arm', many: 'stiff-arms' },
  truck: { one: 'Truck', many: 'trucks' }, hurdle: { one: 'Hurdle', many: 'hurdles' },
};
export const moveLabel = (m: string): string => LABELS[m]?.one ?? m;
export const movePlural = (m: string): string => LABELS[m]?.many ?? m;
/** The player-line columns of a move (warehouse/lines.ts). */
const COLS: Record<string, [string, string]> = {
  juke: ['jukes', 'jukes_won'], spin: ['spins', 'spins_won'], stiffArm: ['stiff_arms', 'stiff_arms_won'], truck: ['trucks', 'trucks_won'], hurdle: ['hurdles', 'hurdles_won'],
};

export interface MoveKindStat {
  move: string;
  label: string;
  tries: number;
  /** Tackles broken by the move. */
  won: number;
  /** Won over tries (null: no tries). */
  rate: number | null;
  /** Broken tackles by the move per team game (null: games not known). */
  perGame: number | null;
  /** Yards the carrier gained after the move, per try (null: no tries). */
  afterPerTry: number | null;
  /** The plays' points added, per try (hundredths summed / tries / 100). */
  epaPerTry: number | null;
}

export interface MoveSpan {
  from: number;
  to: number;
  /** Team games in the span (each game counts twice in the league: once per team). */
  games: number;
  kinds: MoveKindStat[];
  tries: number;
  won: number;
}

/** A team's view: its offense's moves, or the moves its defense faced. */
export interface MoveScope { team?: string; side?: 'off' | 'def' }

const sum = (a: Line, b: Readonly<Line>): void => { a[0] += b[0]; a[1] += b[1]; a[2] += b[2]; a[3] += b[3]; };

/** A season's moves by kind as lines (attempts, EPA, yards after, wins), in a scope; null: the rollup predates moves. */
export function movesByKind(r: SeasonRollup, scope: MoveScope = {}): Record<string, Line> | null {
  if (!r.moves) return null;
  const out: Record<string, Line> = {};
  for (const [k, l] of Object.entries(r.moves)) {
    const [move = '', off = '', def = ''] = k.split('|');
    if (scope.team && (scope.side === 'def' ? def : off) !== scope.team) continue;
    sum((out[move] ??= [0, 0, 0, 0]), l);
  }
  return out;
}

/** Team games in a season for a scope (league: every team's games). */
export function teamGamesOf(r: SeasonRollup, scope: MoveScope = {}): number | null {
  if (scope.team) return r.teamGames?.[scope.team] ?? null;
  return r.games !== undefined ? r.games * 2 : null;
}

const stat = (move: string, l: Readonly<Line>, games: number | null): MoveKindStat => ({
  move, label: moveLabel(move), tries: l[0], won: l[3], rate: l[0] ? l[3] / l[0] : null,
  perGame: games ? l[3] / games : null, afterPerTry: l[0] ? l[2] / l[0] : null, epaPerTry: l[0] ? l[1] / 100 / l[0] : null,
});

/** Seasons `from`–`to` summed (any seasons without moves are skipped); null: none had moves. */
export function moveSpan(rs: readonly SeasonRollup[], from: number, to: number, scope: MoveScope = {}, cfg: MovesInsightConfig = MOVES_INSIGHT): MoveSpan | null {
  const lines: Record<string, Line> = {};
  let games = 0, any = false;
  for (const r of rs) {
    if (r.season < from || r.season > to) continue;
    const m = movesByKind(r, scope);
    if (!m) continue;
    any = true;
    games += teamGamesOf(r, scope) ?? 0;
    for (const [k, l] of Object.entries(m)) sum((lines[k] ??= [0, 0, 0, 0]), l);
  }
  if (!any) return null;
  const kinds = cfg.kinds.map((k) => stat(k, lines[k] ?? [0, 0, 0, 0], games || null));
  return { from, to, games, kinds, tries: kinds.reduce((a, k) => a + k.tries, 0), won: kinds.reduce((a, k) => a + k.won, 0) };
}

/** Per season, each move's broken tackles per team game and win rate (null where a season has no moves). */
export interface MoveSeries { seasons: number[]; kinds: { move: string; label: string; perGame: (number | null)[]; rate: (number | null)[]; tries: number[] }[]; total: (number | null)[] }
export function moveSeries(rs: readonly SeasonRollup[], scope: MoveScope = {}, cfg: MovesInsightConfig = MOVES_INSIGHT): MoveSeries {
  const spans = rs.map((r) => moveSpan([r], r.season, r.season, scope, cfg));
  return {
    seasons: rs.map((r) => r.season),
    kinds: cfg.kinds.map((m, i) => ({
      move: m, label: moveLabel(m),
      perGame: spans.map((s) => s?.kinds[i]!.perGame ?? null),
      rate: spans.map((s) => s?.kinds[i]!.rate ?? null),
      tries: spans.map((s) => s?.kinds[i]!.tries ?? 0),
    })),
    total: spans.map((s) => (s && s.games ? s.won / s.games : null)),
  };
}

/** Decades summed on the fly (seasons with moves only): first decade starts at the first season. */
export function moveDecades(rs: readonly SeasonRollup[], scope: MoveScope = {}, cfg: MovesInsightConfig = MOVES_INSIGHT): MoveSpan[] {
  const withMoves = rs.filter((r) => r.moves);
  if (!withMoves.length) return [];
  const first = withMoves[0]!.season, last = withMoves[withMoves.length - 1]!.season, out: MoveSpan[] = [];
  for (let from = first; from <= last; from += cfg.decade) {
    const s = moveSpan(withMoves, from, Math.min(last, from + cfg.decade - 1), scope, cfg);
    if (s) out.push(s);
  }
  return out;
}

// --- players --------------------------------------------------------------------------------------------------------

const num = (r: PlayerSeasonRow, k: string): number => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; };
/** A player-season row's tries and wins for a move (`all`: every move). */
export function rowMove(r: PlayerSeasonRow, move: string): [number, number] {
  if (move === 'all') return Object.values(COLS).reduce<[number, number]>((a, [t, w]) => [a[0] + num(r, t), a[1] + num(r, w)], [0, 0]);
  const c = COLS[move];
  return c ? [num(r, c[0]), num(r, c[1])] : [0, 0];
}

export interface MoveLeader { player_id: string; name: string; position: string; team: string; tries: number; won: number; rate: number | null; seasons: number }
export interface MoveBoard { move: string; label: string; most: MoveLeader[]; best: MoveLeader[]; minTries: number }

/**
 * Leaders per move (and `all`): the most tackles broken by it, and the best win rate among players with the minimum
 * tries. `season` given: that season's rows; else every season summed (all-time). Ties by id.
 */
export function moveLeaders(seasons: readonly { season: number; rows: readonly PlayerSeasonRow[] }[], o: { season?: number; moves?: readonly string[] } = {}, cfg: MovesInsightConfig = MOVES_INSIGHT): MoveBoard[] {
  const use = o.season === undefined ? seasons : seasons.filter((s) => s.season === o.season);
  const minTries = o.season === undefined ? cfg.minTriesCareer : cfg.minTriesSeason;
  const sorted = [...use].sort((a, b) => a.season - b.season);
  return (o.moves ?? ['all', ...cfg.kinds]).map((move) => {
    const by = new Map<string, MoveLeader>();
    for (const s of sorted) for (const r of s.rows) {
      const [t, w] = rowMove(r, move);
      if (!t) continue;
      const x = by.get(r.player_id) ?? { player_id: r.player_id, name: r.player_name, position: r.position, team: r.recent_team, tries: 0, won: 0, rate: null, seasons: 0 };
      x.tries += t; x.won += w; x.seasons++; x.name = r.player_name; x.position = r.position; x.team = r.recent_team;
      by.set(r.player_id, x);
    }
    const all = [...by.values()].map((x) => ({ ...x, rate: x.tries ? x.won / x.tries : null }));
    const id = (a: MoveLeader, b: MoveLeader): number => (a.player_id < b.player_id ? -1 : 1);
    return {
      move, label: move === 'all' ? 'Any move' : moveLabel(move), minTries,
      most: all.filter((x) => x.won > 0).sort((a, b) => b.won - a.won || a.tries - b.tries || id(a, b)).slice(0, cfg.top),
      best: all.filter((x) => x.tries >= minTries).sort((a, b) => b.rate! - a.rate! || b.tries - a.tries || id(a, b)).slice(0, cfg.top),
    };
  });
}

/** A player's moves season by season (from his rows): tries and wins by kind, and on defense beaten/stopped. */
export interface PlayerMoveSeason { season: number; team: string; kinds: { move: string; tries: number; won: number }[]; tries: number; won: number; beaten: number; stopped: number }
export function playerMoves(seasons: readonly { season: number; rows: readonly PlayerSeasonRow[] }[], id: string, cfg: MovesInsightConfig = MOVES_INSIGHT): PlayerMoveSeason[] {
  return [...seasons].sort((a, b) => a.season - b.season).flatMap((s) => {
    const r = s.rows.find((x) => x.player_id === id);
    if (!r) return [];
    const kinds = cfg.kinds.map((m) => { const [t, w] = rowMove(r, m); return { move: m, tries: t, won: w }; });
    const tries = kinds.reduce((a, k) => a + k.tries, 0), won = kinds.reduce((a, k) => a + k.won, 0), beaten = num(r, 'def_beaten_by_move'), stopped = num(r, 'def_moves_stopped');
    return tries || beaten || stopped ? [{ season: s.season, team: r.recent_team, kinds, tries, won, beaten, stopped }] : [];
  });
}

// --- facts ------------------------------------------------------------------------------------------------------------

export interface MoveFact {
  id: string;
  kind: 'peak' | 'careerLeader';
  move: string;
  text: string;
  /** How far above the usual it stands (peak: over the median season; leader: over the next man). */
  score: number;
  season?: number;
  player?: { id: string; name: string };
  evidence: Record<string, number | string>;
}

const one = (x: number): string => x.toFixed(2);

/** The season each move's broken tackles per team game peaked (against its median season). */
export function movePeaks(rs: readonly SeasonRollup[], cfg: MovesInsightConfig = MOVES_INSIGHT): MoveFact[] {
  const s = moveSeries(rs, {}, cfg), out: MoveFact[] = [];
  const n = s.total.filter((v) => v !== null).length;
  if (n < cfg.minSeasons) return out;
  for (const k of s.kinds) {
    const vals = k.perGame.map((v, i) => [v, s.seasons[i]!] as const).filter((x): x is readonly [number, number] => x[0] !== null);
    if (!vals.length) continue;
    const peak = vals.reduce((b, x) => (x[0] > b[0] ? x : b));
    if (peak[0] <= 0) continue;
    const sorted = vals.map((x) => x[0]).sort((a, b) => a - b), median = sorted[Math.floor(sorted.length / 2)]!;
    out.push({
      id: `movePeak:${k.move}`, kind: 'peak', move: k.move, season: peak[1],
      text: `${movePlural(k.move)[0]!.toUpperCase()}${movePlural(k.move).slice(1)} peaked in ${peak[1]}: ${one(peak[0])} tackles broken by a ${k.label.toLowerCase()} a team game (a usual season ${one(median)}).`,
      score: median > 0 ? peak[0] / median - 1 : 1,
      evidence: { perGame: Math.round(peak[0] * 1000) / 1000, median: Math.round(median * 1000) / 1000 },
    });
  }
  return out;
}

/** Each move's all-time leader in tackles broken by it (from the player lines), against the next man. */
export function moveCareerLeaders(seasons: readonly { season: number; rows: readonly PlayerSeasonRow[] }[], cfg: MovesInsightConfig = MOVES_INSIGHT): MoveFact[] {
  return moveLeaders(seasons, { moves: cfg.kinds }, cfg).flatMap((b) => {
    const [a, next] = b.most;
    if (!a) return [];
    return [{
      id: `moveLeader:${b.move}`, kind: 'careerLeader' as const, move: b.move, player: { id: a.player_id, name: a.name },
      text: `${a.name} has broken the most tackles with a ${b.label.toLowerCase()}: ${a.won} in ${countOf(a.tries, 'try', 'tries')} over ${countOf(a.seasons, 'season')}${next ? ` (next: ${next.name}, ${next.won})` : ''}.`,
      score: next && next.won ? a.won / next.won - 1 : 1,
      evidence: { won: a.won, tries: a.tries, next: next?.won ?? 0 },
    }];
  });
}
