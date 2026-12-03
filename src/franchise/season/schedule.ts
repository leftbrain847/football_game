/**
 * The regular-season schedule: who plays whom, where and in which week. Pure and seeded: the same league, year,
 * seed and config give the same schedule in every JavaScript engine.
 *
 * Three steps, each with its own rule:
 *  1. Opponents. Division rivals meet `divisionMeetings` times; the rest of each team's games go to teams outside
 *     its division, picked greedily by remaining need (so every team gets exactly its count) and, among equals, by
 *     preference: same conference, then this season's featured divisions (they rotate with the year).
 *  2. Home and away. Teams met twice split one each; every single game is oriented along an Euler circuit of the
 *     single-game graph, so each team's home count is within one of its away count.
 *  3. Weeks. Byes are dealt first (inside the bye window, evenly across weeks), then each week is a perfect
 *     matching of the teams that play, searched most-constrained team first, fresh opponents before rematches. A
 *     dead end retries from a fresh derived seed. Last, whole weeks are reordered (hill climbing) so rematches sit
 *     `minRematchGap` weeks apart where they can.
 */
import { DEFAULT_CALENDAR, type CalendarConfig } from '../config';
import { deriveSeed } from '../seeds';
import type { TeamId } from '../types';
import { seeded, shuffle, type Rand } from '../../teams/rng';
import type { LeagueSpec } from '../../teams';
import { DEFAULT_SCHEDULE_CONFIG, type ScheduleConfig } from './config';

export type GameKind = 'division' | 'conference' | 'interconference';

export interface ScheduledGame {
  /** `<year>-<week>-<away>@<home>`: unique in a season. */
  id: string;
  week: number;
  home: TeamId;
  away: TeamId;
  kind: GameKind;
}

export interface Schedule {
  year: number;
  /** Weeks in the regular season (byes included). */
  weeks: number;
  /** Games each team plays (after clamping the config to the league). */
  gamesPerTeam: number;
  /** Times division rivals meet (the config's, unless the league shape forced fewer). */
  divisionMeetings: number;
  /** Every game, by week then home team. */
  games: ScheduledGame[];
  /** Each team's bye weeks, ascending. */
  byes: Record<TeamId, number[]>;
}

/** Where a team sits in the league. */
export interface TeamPlace { id: TeamId; conference: number; division: number; divisionInConference: number }

/** Every team's conference and division (division indexes run across the whole league). */
export function teamPlaces(league: Pick<LeagueSpec, 'conferences'>): TeamPlace[] {
  const out: TeamPlace[] = [];
  let division = 0;
  league.conferences.forEach((c, ci) => c.divisions.forEach((d, di) => {
    for (const id of d.teams) out.push({ id, conference: ci, division, divisionInConference: di });
    division++;
  }));
  return out;
}

export function gameKind(a: TeamPlace, b: TeamPlace): GameKind {
  return a.division === b.division ? 'division' : a.conference === b.conference ? 'conference' : 'interconference';
}

/**
 * Games a team can play: at most one a week, and with an odd number of teams someone sits every week, so the total
 * can't pass `weeks × (n − 1) / 2` and `n × games` must be even.
 */
export function gamesPerTeam(n: number, weeks: number, wanted: number): number {
  if (n < 2) return 0;
  let g = Math.max(0, Math.min(Math.round(wanted), weeks));
  if (n % 2 === 1) {
    g = Math.min(g, Math.floor((weeks * (n - 1)) / n));
    if (g % 2 === 1) g--;
  }
  return g;
}

/** Round `r` (mod the rounds) of a circle-method round robin of `m` items: index pairs; with m odd, one sits. */
export function circleRound(m: number, r: number): [number, number][] {
  if (m < 2) return [];
  const size = m % 2 === 0 ? m : m + 1, rounds = size - 1, k = ((r % rounds) + rounds) % rounds;
  const ring = Array.from({ length: size - 1 }, (_, i) => 1 + ((i + k) % (size - 1)));
  const seats = [0, ...ring], out: [number, number][] = [];
  for (let i = 0; i < size / 2; i++) {
    const x = seats[i]!, y = seats[size - 1 - i]!;
    if (x < m && y < m) out.push([x, y]);
  }
  return out;
}

const pairKey = (a: number, b: number): string => (a < b ? `${a}:${b}` : `${b}:${a}`);

/** Step 1: how many times each pair meets. Null on a dead end (the caller retries). */
function pickOpponents(places: TeamPlace[], g: number, year: number, cfg: ScheduleConfig, rand: Rand): Map<string, number> | null {
  const n = places.length, meets = new Map<string, number>(), need = new Array<number>(n).fill(g);
  const add = (a: number, b: number): void => { const k = pairKey(a, b); meets.set(k, (meets.get(k) ?? 0) + 1); need[a]!--; need[b]!--; };
  const divSize = (d: number): number => places.filter((p) => p.division === d).length;
  const maxDivSize = Math.max(...places.map((p) => divSize(p.division)));
  const dm = Math.max(0, Math.min(cfg.divisionMeetings, maxDivSize > 1 ? Math.floor(g / (maxDivSize - 1)) : 0));
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (places[a]!.division === places[b]!.division) for (let k = 0; k < dm; k++) add(a, b);
  if (need.some((x) => x < 0)) return null;

  // Featured divisions this season, as pairings that rotate with the year: one division in the conference and one in
  // another conference (circle-method rounds), so over a few seasons every division meets every other.
  const confs = [...new Set(places.map((p) => p.conference))].sort((x, y) => x - y);
  const divsOf = (c: number): number[] => [...new Set(places.filter((p) => p.conference === c).map((p) => p.division))].sort((x, y) => x - y);
  const feat = new Map<number, Set<number>>();
  const link = (x: number, y: number): void => {
    if (!feat.has(x)) feat.set(x, new Set());
    if (!feat.has(y)) feat.set(y, new Set());
    feat.get(x)!.add(y); feat.get(y)!.add(x);
  };
  for (const c of confs) for (const [x, y] of circleRound(divsOf(c).length, year)) link(divsOf(c)[x]!, divsOf(c)[y]!);
  for (const [x, y] of circleRound(confs.length, year)) {
    const dx = divsOf(confs[x]!), dy = divsOf(confs[y]!), shift = ((year % Math.max(1, dy.length)) + dy.length) % Math.max(1, dy.length);
    dx.forEach((d, i) => { const e = dy[(i + shift) % dy.length]; if (e !== undefined) link(d, e); });
  }
  const featured = (x: number, y: number): boolean => feat.get(x)?.has(y) ?? false;
  const jitter = places.map(() => places.map(() => rand()));
  const pref = (a: number, b: number): number => {
    const pa = places[a]!, pb = places[b]!;
    return (pa.conference === pb.conference ? cfg.weights.conference : 0)
      + (featured(pa.division, pb.division) ? cfg.weights.rotation : 0)
      + cfg.weights.jitter * (jitter[Math.min(a, b)]![Math.max(a, b)]!);
  };

  // Havel-Hakimi with preferences: the neediest team takes the neediest allowed partners, best preference first.
  // Passes widen what's allowed: new opponents outside the division, then a second meeting, then anyone.
  // The wider passes are only for leagues too small to fill a season with new opponents; otherwise a dead end
  // retries from a fresh seed, so a normal league never repeats a non-division game.
  const roomy = places.every((p, i) => places.filter((q) => q.division !== p.division).length >= need[i]!);
  const cross = (a: number, b: number): boolean => places[a]!.division !== places[b]!.division;
  const passes: ((a: number, b: number) => boolean)[] = [(a, b) => cross(a, b) && !meets.has(pairKey(a, b))];
  if (!roomy) passes.push(
    (a, b) => cross(a, b) && (meets.get(pairKey(a, b)) ?? 0) < 2,
    (a, b) => (meets.get(pairKey(a, b)) ?? 0) < Math.max(2, dm) + Math.ceil(g / Math.max(1, n - 1)),
  );
  for (const allowed of passes) {
    for (;;) {
      let a = -1;
      for (let i = 0; i < n; i++) if (need[i]! > 0 && (a < 0 || need[i]! > need[a]! || (need[i] === need[a] && jitter[i]![0]! > jitter[a]![0]!))) a = i;
      if (a < 0) return meets;
      const cands: number[] = [];
      for (let b = 0; b < n; b++) if (b !== a && need[b]! > 0 && allowed(a, b)) cands.push(b);
      if (cands.length === 0) break;
      cands.sort((x, y) => cfg.weights.need * (need[y]! - need[x]!) + pref(a, y) - pref(a, x));
      const take = cands.slice(0, need[a]!);
      for (const b of take) add(a, b);
      if (take.length === 0) break;
    }
  }
  return need.every((x) => x === 0) ? meets : null;
}

/** Step 2: each meeting as a directed game [home, away]. Pairs met k times split evenly; singles follow an Euler circuit. */
function orient(n: number, meets: Map<string, number>, rand: Rand): [number, number][] {
  const games: [number, number][] = [], single: [number, number][] = [];
  for (const [k, c] of [...meets.entries()].sort(([x], [y]) => (x < y ? -1 : 1))) {
    const [a, b] = k.split(':').map(Number) as [number, number];
    for (let i = 0; i < Math.floor(c / 2); i++) games.push([a, b], [b, a]);
    if (c % 2 === 1) single.push(rand() < 0.5 ? [a, b] : [b, a]);
  }
  // Euler: join every odd-degree team to a dummy, walk circuits, orient each edge the way it is walked.
  const dummy = n, edges = [...single], deg = new Array<number>(n + 1).fill(0);
  for (const [a, b] of single) { deg[a]!++; deg[b]!++; }
  for (let v = 0; v < n; v++) if (deg[v]! % 2 === 1) edges.push([v, dummy]);
  const adj: number[][] = Array.from({ length: n + 1 }, () => []);
  edges.forEach(([a, b], i) => { adj[a]!.push(i); adj[b]!.push(i); });
  for (const list of adj) list.splice(0, list.length, ...shuffle(rand, list));
  const used = new Array<boolean>(edges.length).fill(false), ptr = new Array<number>(n + 1).fill(0);
  for (let start = 0; start <= n; start++) {
    // Hierholzer, iterative: the walk direction of each edge is its orientation.
    const stack: number[] = [start];
    while (stack.length) {
      const v = stack[stack.length - 1]!, list = adj[v]!;
      while (ptr[v]! < list.length && used[list[ptr[v]!]!]) ptr[v]!++;
      if (ptr[v]! === list.length) { stack.pop(); continue; }
      const e = list[ptr[v]!]!, [a, b] = edges[e]!, w = a === v ? b : a;
      used[e] = true;
      if (e < single.length) games.push([v, w]);
      stack.push(w);
    }
  }
  return games;
}

/** The weeks byes may fall in: the config's window, or the whole season if an odd league or too many byes need it. */
export function byeWindowOf(n: number, weeks: number, g: number, cfg: ScheduleConfig = DEFAULT_SCHEDULE_CONFIG): { first: number; last: number } {
  const first = Math.max(1, Math.min(weeks, cfg.byeWindow.first)), last = Math.max(first, Math.min(weeks, cfg.byeWindow.last));
  return n % 2 === 1 || last - first + 1 < weeks - g ? { first: 1, last: weeks } : { first, last };
}

/** Bye weeks per team: evenly spread over the window, every team's byes in different weeks. */
function dealByes(n: number, weeks: number, g: number, cfg: ScheduleConfig, rand: Rand): number[][] {
  const b = weeks - g, out: number[][] = Array.from({ length: n }, () => []);
  if (b <= 0) return out;
  const { first, last } = byeWindowOf(n, weeks, g, cfg);
  const window = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const count = new Map(window.map((w) => [w, n % 2]));
  let left = n * b - (n % 2) * window.length, cap = Math.max(cfg.maxByesPerWeek, 2);
  const order = shuffle(rand, window);
  while (left > 0) {
    let placed = false;
    for (const w of order) {
      if (left <= 0) break;
      if (count.get(w)! + 2 <= Math.min(cap, n)) { count.set(w, count.get(w)! + 2); left -= 2; placed = true; }
    }
    if (!placed) cap += 2;
  }
  const slots: number[] = [];
  for (const w of window) for (let i = 0; i < count.get(w)!; i++) slots.push(w);
  const teams = shuffle(rand, Array.from({ length: n }, (_, i) => i));
  slots.forEach((w, i) => out[teams[i % n]!]!.push(w));
  for (const list of out) list.sort((x, y) => x - y);
  return out;
}

/** Step 3: games into weeks. Null on a dead end. */
function placeWeeks(n: number, weeks: number, games: [number, number][], byes: number[][], rand: Rand): Placed | null {
  const remaining = new Map<string, [number, number][]>();
  for (const gm of shuffle(rand, games)) { const k = pairKey(gm[0], gm[1]); if (!remaining.has(k)) remaining.set(k, []); remaining.get(k)!.push(gm); }
  const lastMet = new Map<string, number>(), lastHome = new Array<boolean | null>(n).fill(null);
  const left = new Array<number>(n).fill(0);
  for (const [a, b] of games) { left[a]!++; left[b]!++; }
  const out: Placed = [];
  const tie = Array.from({ length: n }, () => rand());
  for (let w = 1; w <= weeks; w++) {
    const playing = new Set<number>();
    for (let t = 0; t < n; t++) if (!byes[t]!.includes(w) && left[t]! > 0) playing.add(t);
    const ok = (a: number, b: number): boolean => {
      const k = pairKey(a, b);
      return (remaining.get(k)?.length ?? 0) > 0;
    };
    const partner = new Map<number, number>();
    let budget = MATCH_BUDGET * n;
    const solve = (): boolean => {
      if (--budget < 0) return false;
      let best = -1, bestOpts: number[] = [];
      for (const a of playing) {
        if (partner.has(a)) continue;
        const opts: number[] = [];
        for (const b of playing) if (b !== a && !partner.has(b) && ok(a, b)) opts.push(b);
        if (best < 0 || opts.length < bestOpts.length) { best = a; bestOpts = opts; if (opts.length === 0) return false; }
      }
      if (best < 0) return true;
      // Fresh opponents first (a rematch soon after the first meeting comes last), then the busier team.
      const since = (b: number): number => w - (lastMet.get(pairKey(best, b)) ?? -99);
      bestOpts.sort((x, y) => Math.min(since(y), 99) - Math.min(since(x), 99) || left[y]! - left[x]! || tie[x]! - tie[y]!);
      for (const b of bestOpts) {
        partner.set(best, b); partner.set(b, best);
        if (solve()) return true;
        partner.delete(best); partner.delete(b);
      }
      return false;
    };
    if (playing.size % 2 === 1 || !solve()) return null;
    for (const [a, b] of partner) {
      if (a > b) continue;
      const k = pairKey(a, b), list = remaining.get(k)!;
      // Of the pair's games left, take the one that breaks a home (or away) streak when there's a choice.
      const pick = list.findIndex(([h, v]) => lastHome[h] !== true || lastHome[v] !== false);
      const [h, v] = list.splice(pick < 0 ? 0 : pick, 1)[0]!;
      lastMet.set(k, w); lastHome[h] = true; lastHome[v] = false; left[h]!--; left[v]!--;
      out.push({ week: w, game: [h, v] });
    }
  }
  return left.every((x) => x === 0) ? out : null;
}

/** Search steps per team a week's matching may take before the attempt is abandoned. */
const MATCH_BUDGET = 20;

type Placed = { week: number; game: [number, number] }[];

/** How far short of `minRematchGap` the season's rematches fall, summed (0 = every rematch is spaced). */
function rematchShortfall(placed: Placed, order: number[], minGap: number): number {
  const at = new Map<string, number[]>();
  for (const { week, game: [a, b] } of placed) { const k = pairKey(a, b); if (!at.has(k)) at.set(k, []); at.get(k)!.push(order[week]!); }
  let short = 0;
  for (const ws of at.values()) { ws.sort((x, y) => x - y); for (let i = 1; i < ws.length; i++) short += Math.max(0, minGap - (ws[i]! - ws[i - 1]!)); }
  return short;
}

/**
 * Space rematches by reordering whole weeks: a week keeps its games and byes, so every other rule still holds, as
 * long as a week with byes stays inside the bye window. Hill climbing over week swaps, in a fixed order.
 */
function spaceRematches(placed: Placed, byes: number[][], weeks: number, g: number, cfg: ScheduleConfig): { placed: Placed; byes: number[][] } {
  const order = Array.from({ length: weeks + 1 }, (_, i) => i);
  const hasBye = new Set(byes.flat());
  const { first, last } = byeWindowOf(byes.length, weeks, g, cfg);
  const canSit = (src: number, dst: number): boolean => !hasBye.has(src) || (dst >= first && dst <= last);
  let best = rematchShortfall(placed, order, cfg.minRematchGap);
  for (let improved = best > 0; improved;) {
    improved = false;
    for (let a = 1; a <= weeks && best > 0; a++) for (let b = a + 1; b <= weeks && best > 0; b++) {
      // order[w] = where week w ends up.
      const wa = order.indexOf(a), wb = order.indexOf(b);
      if (!canSit(wa, b) || !canSit(wb, a)) continue;
      order[wa] = b; order[wb] = a;
      const s = rematchShortfall(placed, order, cfg.minRematchGap);
      if (s < best) { best = s; improved = true; } else { order[wa] = a; order[wb] = b; }
    }
  }
  return { placed: placed.map(({ week, game }) => ({ week: order[week]!, game })), byes: byes.map((ws) => ws.map((w) => order[w]!).sort((x, y) => x - y)) };
}

export interface ScheduleOptions {
  league: Pick<LeagueSpec, 'conferences'>;
  year: number;
  /** The season's seed, e.g. `deriveSeed(franchise.seed, 'schedule', year)`. */
  seed: number;
  config?: ScheduleConfig;
  calendar?: CalendarConfig;
}

/** The regular season. Throws only if no schedule exists for the league and config (a test covers the ranges). */
export function generateSchedule({ league, year, seed, config = DEFAULT_SCHEDULE_CONFIG, calendar = DEFAULT_CALENDAR }: ScheduleOptions): Schedule {
  const places = teamPlaces(league), n = places.length, weeks = calendar.regularSeasonWeeks;
  const wanted = gamesPerTeam(n, weeks, config.gamesPerSeason);
  // The config first; if a league shape can't take it (a tiny or very wide division), rivals meet fewer times, then
  // each team plays a game fewer, until a schedule exists. The schedule records what it settled on.
  for (let drop = 0; drop <= wanted; drop++) {
    const g = gamesPerTeam(n, weeks, wanted - drop);
    for (let dm = Math.max(0, config.divisionMeetings); dm >= 0; dm--) {
      const cfg = { ...config, divisionMeetings: dm }, first = drop === 0 && dm === config.divisionMeetings;
      const tries = first ? config.attempts : Math.ceil(config.attempts / 4);
      for (let attempt = 0; attempt < tries; attempt++) {
        const rand = seeded(deriveSeed(seed, 'schedule', drop, dm, attempt));
        const meets = pickOpponents(places, g, year, cfg, rand);
        if (!meets) continue;
        const games = orient(n, meets, rand);
        const byes = dealByes(n, weeks, g, cfg, rand);
        const raw = placeWeeks(n, weeks, games, byes, rand);
        if (!raw) continue;
        const placed = spaceRematches(raw, byes, weeks, g, cfg);
        const list: ScheduledGame[] = placed.placed.map(({ week, game: [h, a] }) => {
          const home = places[h]!, away = places[a]!;
          return { id: `${year}-${week}-${away.id}@${home.id}`, week, home: home.id, away: away.id, kind: gameKind(home, away) };
        });
        list.sort((x, y) => x.week - y.week || (x.home < y.home ? -1 : x.home > y.home ? 1 : 0));
        const byeMap: Record<TeamId, number[]> = {};
        places.forEach((p, i) => { byeMap[p.id] = placed.byes[i]!; });
        return { year, weeks, gamesPerTeam: g, divisionMeetings: dm, games: list, byes: byeMap };
      }
    }
  }
  throw new Error(`no schedule found for ${n} teams in ${weeks} weeks`);
}

/** One team's games in week order. */
export const teamGames = (s: Schedule, teamId: TeamId): ScheduledGame[] => s.games.filter((g) => g.home === teamId || g.away === teamId);

/** The games of one week. */
export const weekGames = (s: Schedule, week: number): ScheduledGame[] => s.games.filter((g) => g.week === week);
