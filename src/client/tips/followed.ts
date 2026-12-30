/**
 * The line under a tip: something true right now about a player you follow, counted from the save ("Isom needs 41
 * rushing yards for 4,000."). Career marks are the ones the game calls out (`MilestoneConfig.marks`), so the line and the
 * call-out agree. Pure, and cheap on purpose: it is read while a league sims (never `usableCheckpoint`, which reads the
 * whole file).
 */
import { addLines, ageOf, careerOf, careerTotals, fullName, overallOf, playerCareer, DEFAULT_MILESTONE_CONFIG, STAT_UNITS, withCommas, type FranchiseState, type MilestoneConfig, type PlayerId, type StatKey, type StatLine, type TeamId } from '../../franchise';
import { leagueOf } from '../../league/saved';
import type { GameResult } from '../../league/match';
import { PLAYOFF_WEEK, type LeagueSeason } from '../../league/season';
import { checkpointIn } from '../../league/store/rewind';

export interface FollowLinesConfig {
  /** A mark is told once he is within this share of its step (0.25: the last 250 yards before 4,000). */
  near: number;
  /** The stats told, in this order: a mark in reach, this season, his career. */
  stats: readonly StatKey[];
  /** At most this many stats in one line. */
  perLine: number;
}
export const DEFAULT_FOLLOW_LINES: FollowLinesConfig = { near: 0.25, stats: ['py', 'pt', 'ry', 'rt', 'cy', 'ct', 'sk', 'ik', 'tk'], perLine: 2 };

interface Count { gp: number; line: StatLine }

/** This game is in the season's own results already (`k`: `gameKey`, "year:week:away@home"; a playoff week is 100 + its round). */
function inResults(s: LeagueSeason, done: readonly GameResult[], g: { h: TeamId; a: TeamId; k?: string }): boolean {
  const week = Number(g.k?.split(':')[1]);
  return week > PLAYOFF_WEEK
    ? s.playoffs.some((p) => PLAYOFF_WEEK + p.round === week && p.home === g.h && p.away === g.a) || done.some((r) => r.home === g.h && r.away === g.a)
    : s.games.some((x) => x.week === week && x.home === g.h && x.away === g.a);
}

/** A season line with these games' boxes on top (a game played: a snap or a stat in it, as the season counts them). */
function withBoxes(line: Count | undefined, games: readonly GameResult[], id: PlayerId): Count | undefined {
  const his = games.filter((r) => r.box.lines[id] || r.snaps?.[id] !== undefined);
  return his.length ? { gp: (line?.gp ?? 0) + his.length, line: his.reduce<StatLine>((t, r) => addLines(t, r.box.lines[id] ?? {}), line?.line ?? {}) } : line;
}

/** His season so far and his career, each game once: the league's years, this year's saved weeks, and the games you played that are in neither yet. */
export function countsOf(state: FranchiseState, id: PlayerId): { season: Count | null; career: Count } {
  const league = leagueOf(state), through = league?.history.at(-1)?.year ?? null, cp = checkpointIn(state);
  const s = cp && cp.year === state.clock.year && (through === null || cp.year > through) ? cp.season : null;
  // A pause in the playoffs: the rounds played so far wait beside the season until the last one is in.
  const done = (s && cp?.bracket?.results) || [];
  const games = careerOf(state).games, own = playerCareer(state, id);
  const folded = (i: number): boolean => { const g = games[i]; return !!g?.k && ((through !== null && g.y <= through) || (!!s && g.y === s.year && inResults(s, done, g))); };
  const past = league?.careers[id], now = withBoxes(s?.players[id], done, id);
  const rest = careerTotals(own, folded);
  const career: Count = { gp: (past?.gp ?? 0) + (now?.gp ?? 0) + rest.games, line: addLines(addLines(past?.line ?? {}, now?.line ?? {}), rest.line) };
  if (!s) return { season: null, career };
  // This season: its league games only (an exhibition counts in a career, not in a season).
  const fresh = careerTotals(own, (i) => { const g = games[i]; return !g?.k || g.y !== s.year || inResults(s, done, g); });
  return { season: { gp: (now?.gp ?? 0) + fresh.games, line: addLines(now?.line ?? {}, fresh.line) }, career };
}

const units = (k: StatKey, n: number): string => STAT_UNITS[k]![n === 1 ? 0 : 1];
/** "812 rushing yards and 6 rushing touchdowns", or '' with nothing to count. */
function did(line: StatLine, cfg: FollowLinesConfig): string {
  return cfg.stats.filter((k) => (line[k] ?? 0) > 0).slice(0, cfg.perLine).map((k) => `${withCommas(line[k]!)} ${units(k, line[k]!)}`).join(' and ');
}

/** What can be said of one man, `name` first: the marks in reach, his season so far, his career; with none of them, his age and rating. */
export function linesOf(state: FranchiseState, id: PlayerId, name: string, cfg: FollowLinesConfig = DEFAULT_FOLLOW_LINES, marks: MilestoneConfig['marks'] = DEFAULT_MILESTONE_CONFIG.marks): string[] {
  const { season, career } = countsOf(state, id), out: string[] = [];
  for (const k of cfg.stats) {
    const step = marks[k], n = career.line[k] ?? 0;
    if (!step || n <= 0) continue;
    const next = (Math.floor(n / step) + 1) * step, needs = next - n;
    if (needs <= step * cfg.near) out.push(`${name} needs ${withCommas(needs)} ${units(k, needs)} for ${withCommas(next)}.`);
  }
  const now = season && did(season.line, cfg);
  if (now) out.push(`${name} has ${now} this season.`);
  const all = did(career.line, cfg);
  // His first season: his career is the line above.
  if (all && all !== now) out.push(`${name} has ${all} in his career.`);
  if (out.length) return out;
  // Nothing to count (his first game is ahead of him, or he blocks): who he is.
  const p = state.players[id]!;
  return [`${name}, ${p.position}, is ${ageOf(p, state.clock.year)} years old and rated ${overallOf(p.position, p.ratings)} overall.`];
}

/**
 * Every line there is, newest follow first, a line from each man in turn. `teams`: a wait before one game, so only men
 * on those two teams. Nobody you follow there: none.
 */
export function followedLines(state: FranchiseState, teams?: readonly TeamId[], cfg: FollowLinesConfig = DEFAULT_FOLLOW_LINES): string[] {
  const all = careerOf(state).follow.filter((id) => state.players[id]);
  const here = teams && new Set(teams.flatMap((t) => state.rosters[t]?.active ?? []));
  const last = (id: PlayerId): string => state.players[id]!.lastName;
  // Two men with one last name: say which.
  const name = (id: PlayerId): string => (all.some((x) => x !== id && last(x) === last(id)) ? fullName(state.players[id]!) : last(id));
  const each = all.filter((id) => !here || here.has(id)).reverse().map((id) => linesOf(state, id, name(id), cfg));
  const out: string[] = [];
  for (let i = 0; each.some((l) => i < l.length); i++) for (const l of each) if (l[i]) out.push(l[i]!);
  return out;
}
