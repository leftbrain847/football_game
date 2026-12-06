/**
 * The play grade (J, 2026-12-06: "some grading system that marks which get indexed for expected retrieval (and
 * suggested)"): a 0–100 "worth remembering" score per snap, from counted facts in the season's play log only, and the
 * few reasons behind it in words. Pure. Seven parts, each worth up to its weight (`DEFAULT_GRADE_CONFIG.weights`),
 * summed and held to 100:
 * - points: the expected points the snap added or took away (either side: a pick-six counts as much as a bomb);
 * - win chance: how far it moved the offense's chance to win (a plain score-and-time model, `winChance`);
 * - clutch: it put the eventual winner ahead for good (or tied it) late in the game;
 * - leverage: late, close, fourth down, inside the 20;
 * - rarity: its yards against the season's other snaps, a carrier who beat 2+ men with moves;
 * - firsts: a concept's or a program's first snap ever, the season's longest or biggest play (the store's flags);
 * - people: a player you follow, a hall of famer, your team.
 * Kicks aren't graded (they replay another way: `recomputeKick`); tries are, as snaps.
 *
 * Then `keepPicks` decides which snaps the store keeps forever (the `keep` chunk): the best few of every game, week
 * and season, within a budget, so the plays worth a look always replay without a re-sim.
 */
import { DEFAULT_EPA_TABLE, DEFAULT_GAME_CONFIG, deepMerge, expectedPoints, MOVE_KINDS, type GameConfig } from '../../../engine/src';
import { COL, MCOL, MOVE_OUTCOMES, outcomeOf, PLAY_KINDS, type Warehouse } from '../playlog';
import type { Flag } from './rollup';

export const GRADE_PARTS = ['points', 'winChance', 'clutch', 'leverage', 'rarity', 'firsts', 'people'] as const;
export type GradePart = (typeof GRADE_PARTS)[number];

export interface GradeConfig {
  /** Most each part adds to the 0–100 grade (they may sum past 100: the grade is held to 100). */
  weights: Record<GradePart, number>;
  /** Points: |EPA| at which the part is full. */
  epaFull: number;
  /** Win chance: a swing (0–1) at which the part is full. */
  wpFull: number;
  /** The win-chance model: the spread of the final margin over a whole game, in points (shrinks with √ of the time left). */
  wpSigma: number;
  /** Clutch: seconds left in the game (last quarter or overtime) inside which a go-ahead or tying snap counts. */
  clutchSeconds: number;
  /** A tying snap's share of the clutch part. */
  tieShare: number;
  /** Leverage parts (summed, held to 1): late (last quarter or overtime, inside `lateSeconds`), close (inside `closePoints`), 4th down, near the goal (inside `nearYds` yards). */
  leverage: { late: number; close: number; fourth: number; nearGoal: number; lateSeconds: number; closePoints: number; nearYds: number };
  /** Rarity: the yards percentile in the season the part starts at (full at the top). */
  rarityFrom: number;
  /** Rarity: men beaten with moves on the snap that make it rare (full at `movesFull`). */
  movesFrom: number;
  movesFull: number;
  /** Firsts: each flag kind's share of the part. */
  firsts: Record<Flag['kind'], number>;
  /** People: each kind's share of the part (the most of them counts). */
  people: { follow: number; hall: number; team: number };
  /** A part needs this share of its weight before it gives a reason. */
  reasonFrom: number;
  /** Reasons kept per snap, the heaviest first. */
  maxReasons: number;
}

export const DEFAULT_GRADE_CONFIG: GradeConfig = {
  weights: { points: 20, winChance: 25, clutch: 20, leverage: 10, rarity: 15, firsts: 15, people: 15 },
  epaFull: 5,
  wpFull: 0.35,
  wpSigma: 13,
  clutchSeconds: 120,
  tieShare: 0.6,
  leverage: { late: 0.35, close: 0.3, fourth: 0.2, nearGoal: 0.15, lateSeconds: 300, closePoints: 8, nearYds: 20 },
  rarityFrom: 0.9,
  movesFrom: 2,
  movesFull: 3,
  firsts: { firstFamily: 1, firstProgram: 0.5, longestPlay: 1, biggestEpa: 1, starred: 1 },
  people: { follow: 1, hall: 0.6, team: 0.4 },
  reasonFrom: 0.3,
  maxReasons: 3,
};

/** Who matters to this player: followed players, the hall of fame, his team; names for the reasons' words. */
export interface GradePeople {
  follow?: readonly string[];
  hall?: readonly string[];
  team?: string | null;
  names?: Readonly<Record<string, string>>;
}

export interface GradeReason { part: GradePart; points: number; words: string }

export interface PlayGrade {
  row: number;
  /** 0–100, whole. */
  score: number;
  /** Each part's points (a tenth of a point), in `GRADE_PARTS` order. */
  parts: number[];
  /** The heaviest reasons, in words. */
  reasons: GradeReason[];
}

/** The offense's chance to win: its lead plus the expected points of the ball, against a spread that shrinks with the time left. */
export function winChance(lead: number, secondsLeft: number, gameSeconds: number, sigma: number): number {
  if (secondsLeft <= 0) return lead > 0 ? 1 : lead < 0 ? 0 : 0.5;
  const sd = sigma * Math.sqrt(Math.min(1, secondsLeft / gameSeconds));
  return phi(lead / sd);
}

// Abramowitz–Stegun 7.1.26 (|error| < 1.5e-7).
function phi(z: number): number {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const DOWN = ['', '1st', '2nd', '3rd', '4th'];
const KICK_FROM = PLAY_KINDS.indexOf('kickoff');
const TRY = PLAY_KINDS.indexOf('twoPoint');
const BEAT = MOVE_OUTCOMES.indexOf('beat');

/** A row's player id at a slot (0–10 offense, 11–21 defense; -1 none). */
function idAt(wh: Warehouse, r: readonly number[], slot: number): string | null {
  if (slot < 0) return null;
  const unit = wh.units[r[slot < 11 ? COL.unitO : COL.unitD]!];
  const k = unit?.[slot < 11 ? slot : slot - 11] ?? -1;
  return k >= 0 ? wh.players[k]?.id ?? null : null;
}

/** The players a snap is about: the carrier, the target, the tackler, who defended, forced, pressured or missed, and every man in a move. */
export function involvedOf(wh: Warehouse, i: number, movesOf: readonly (readonly number[])[] = []): string[] {
  const r = wh.plays[i]!, out = new Set<string>();
  for (const c of ['carrier', 'target', 'tklBy', 'pdBy', 'ffBy', 'pressBy', 'missBy'] as const) { const id = idAt(wh, r, r[COL[c]] ?? -1); if (id) out.add(id); }
  for (const m of movesOf) for (const s of [m[MCOL.carrier]!, m[MCOL.defender]!]) { const id = idAt(wh, r, s); if (id) out.add(id); }
  return [...out];
}

/**
 * Every snap of a season graded (one per row; kicks get 0 and no reasons). `flags`: the season's flags (firsts and
 * records, `seasonFlags`) by row; `people`: who matters to the player.
 */
export function gradeSeason(wh: Warehouse, o: { flags?: readonly Flag[]; people?: GradePeople; cfg?: GradeConfig } = {}): PlayGrade[] {
  const cfg = o.cfg ?? DEFAULT_GRADE_CONFIG, W = cfg.weights, pp = o.people ?? {};
  const follow = new Set(pp.follow ?? []), hall = new Set(pp.hall ?? []), name = (id: string): string => pp.names?.[id] ?? 'a player';
  const flagsBy = new Map<number, Flag[]>();
  for (const f of o.flags ?? []) flagsBy.set(f.row, [...(flagsBy.get(f.row) ?? []), f]);
  const movesBy = new Map<number, number[][]>();
  for (const m of wh.moves ?? []) { const k = m[MCOL.play]!; (movesBy.get(k) ?? movesBy.set(k, []).get(k)!).push(m); }
  // The season's yards, for the percentile (scrimmage snaps).
  const yards = wh.plays.filter((r) => r[COL.kind] === 0).map((r) => r[COL.yards]!).sort((a, b) => a - b);
  const pctOf = (y: number): number => { let lo = 0, hi = yards.length; while (lo < hi) { const m = (lo + hi) >> 1; if (yards[m]! <= y) lo = m + 1; else hi = m; } return yards.length ? lo / yards.length : 0; };
  // Each game's rows in order, its clock and the score after each row.
  const byGame = new Map<number, number[]>();
  wh.plays.forEach((r, i) => { const g = r[COL.game]!; (byGame.get(g) ?? byGame.set(g, []).get(g)!).push(i); });
  const out: PlayGrade[] = wh.plays.map((_, row) => ({ row, score: 0, parts: GRADE_PARTS.map(() => 0), reasons: [] }));
  for (const [g, rows] of byGame) {
    const game = wh.games[g]!;
    const clock = (deepMerge(DEFAULT_GAME_CONFIG, ...game.engine) as GameConfig).clock;
    const full = clock.quarters * clock.quarterSeconds;
    const leftOf = (r: readonly number[]): number => { const q = r[COL.quarter]!; return q > clock.quarters ? r[COL.clock]! / 10 : (clock.quarters - q) * clock.quarterSeconds + r[COL.clock]! / 10; };
    const late = (r: readonly number[], within: number): boolean => r[COL.quarter]! >= clock.quarters && r[COL.clock]! / 10 <= within;
    // Score [home, away] before each row, and after the game.
    const hs = (r: readonly number[]): number[] => (r[COL.offense] === 0 ? [r[COL.scoreOff]!, r[COL.scoreDef]!] : [r[COL.scoreDef]!, r[COL.scoreOff]!]);
    const after: number[][] = rows.map((_, k) => (k + 1 < rows.length ? hs(wh.plays[rows[k + 1]!]!) : (game.final ?? hs(wh.plays[rows[k]!]!))));
    const final: number[] = game.final ?? after[after.length - 1] ?? [0, 0];
    const winner = final[0]! > final[1]! ? 0 : final[1]! > final[0]! ? 1 : -1;
    // The last row after which the winner was not ahead: a snap that put him ahead after it, for good.
    let lastNotAhead = -1;
    if (winner >= 0) after.forEach((s, k) => { if (s[winner]! <= s[1 - winner]!) lastNotAhead = k; });
    rows.forEach((i, k) => {
      const r = wh.plays[i]!;
      if (r[COL.kind]! >= KICK_FROM) return;
      const at = (c: keyof typeof COL): number => r[COL[c]]!;
      const off = at('offense'), before = hs(r), aft = after[k]!;
      const leadB = before[off]! - before[1 - off]!, leadA = aft[off]! - aft[1 - off]!;
      const secs = leftOf(r), secsA = Math.max(0, secs - at('ticks') * DEFAULT_GAME_CONFIG.sim.tickMs / 1000);
      const isTry = at('kind') === TRY;
      const ep = isTry ? 0 : expectedPoints(DEFAULT_EPA_TABLE, at('down'), at('distance'), at('yardsToGoal'));
      const epa = at('epa') / 100;
      // After the snap: the offense's lead plus what the ball is worth now (its EP before plus what the snap added, less the points that went on the board).
      const scored = leadA - leadB;
      const wpB = winChance(leadB + ep, secs, full, cfg.wpSigma);
      const wpA = winChance(leadA + (isTry ? 0 : ep + epa - scored), secsA, full, cfg.wpSigma);
      const swing = Math.abs(wpA - wpB);
      const mv = movesBy.get(i) ?? [];
      const beat = mv.filter((m) => m[MCOL.outcome] === BEAT && m[MCOL.move]! < MOVE_KINDS.indexOf('burst')).length;
      const pct = pctOf(at('yards'));
      const flags = flagsBy.get(i) ?? [];
      const reasons: GradeReason[] = [];
      const parts: Record<GradePart, number> = { points: 0, winChance: 0, clutch: 0, leverage: 0, rarity: 0, firsts: 0, people: 0 };
      const add = (part: GradePart, share: number, words: string): void => {
        const p = clamp01(share) * W[part];
        parts[part] = p;
        if (p >= cfg.reasonFrom * W[part] && words) reasons.push({ part, points: Math.round(p * 10) / 10, words });
      };
      const outcome = outcomeOf(at('outcome'));
      const takeaway = outcome === 'interception' || outcome === 'fumbleLost';
      add('points', Math.abs(epa) / cfg.epaFull, isTry ? '' : epa >= 0 ? `${epa.toFixed(1)} points added` : `${Math.abs(epa).toFixed(1)} points taken away${takeaway ? ` (${outcome === 'interception' ? 'an interception' : 'a fumble'})` : ''}`);
      const pc = (x: number): number => Math.min(99, Math.max(1, Math.round(x * 100)));
      add('winChance', swing / cfg.wpFull, `The offense's win chance: ${pc(wpB)}% → ${pc(wpA)}%`);
      // Clutch: this snap put the winner ahead for good, or tied it, late.
      if (winner >= 0 && late(r, cfg.clutchSeconds)) {
        const ahead = k === lastNotAhead + 1 && aft[winner]! > aft[1 - winner]! && before[winner]! <= before[1 - winner]!;
        if (ahead) add('clutch', 1, `Won the game with ${mmss(secs)} left`);
      }
      if (!parts.clutch && late(r, cfg.clutchSeconds) && aft[0] === aft[1] && before[0] !== before[1]) add('clutch', cfg.tieShare, `Tied it with ${mmss(secs)} left`);
      const L = cfg.leverage, isLate = late(r, L.lateSeconds), close = Math.abs(leadB) <= L.closePoints;
      const lev = (isLate ? L.late : 0) + (close && isLate ? L.close : close ? L.close / 2 : 0) + (at('down') === 4 ? L.fourth : 0) + (at('yardsToGoal') <= L.nearYds ? L.nearGoal : 0);
      const levWords = [
        isTry ? 'A try' : `${DOWN[at('down')] ?? at('down')} and ${Math.max(1, Math.round(at('distance'))) >= Math.round(at('yardsToGoal')) ? 'goal' : Math.max(1, Math.round(at('distance')))}`,
        close ? (leadB === 0 ? 'tied' : `${leadB > 0 ? 'up' : 'down'} ${Math.abs(leadB)}`) : '',
        isLate ? (r[COL.quarter]! > clock.quarters ? 'in overtime' : `${mmss(r[COL.clock]! / 10)} left`) : '',
      ].filter(Boolean).join(', ');
      add('leverage', lev, levWords);
      const rareYds = at('kind') === 0 ? clamp01((pct - cfg.rarityFrom) / (1 - cfg.rarityFrom)) : 0;
      const rareMoves = beat >= cfg.movesFrom ? clamp01((beat - cfg.movesFrom + 1) / (cfg.movesFull - cfg.movesFrom + 1)) : 0;
      const top = Math.max(0.1, Math.round((1 - pct) * 1000) / 10);
      add('rarity', Math.max(rareYds, rareMoves), rareMoves >= rareYds ? `Beat ${beat} men with moves` : `${Math.round(at('yards') / 100)} yards: the season's top ${top}%`);
      const fl = flags.reduce((best, f) => (cfg.firsts[f.kind] > (best ? cfg.firsts[best.kind] : 0) ? f : best), null as Flag | null);
      if (fl) add('firsts', cfg.firsts[fl.kind], fl.kind === 'firstFamily' ? 'The first snap ever of its concept' : fl.kind === 'firstProgram' ? 'The first snap ever of its play' : fl.kind === 'longestPlay' ? 'The longest play of the season' : fl.kind === 'biggestEpa' ? 'The biggest play of the season' : 'Starred');
      const who = involvedOf(wh, i, mv);
      const f1 = who.find((id) => follow.has(id)), h1 = who.find((id) => hall.has(id));
      const teams = off === 0 ? [game.home, game.away] : [game.away, game.home];
      const mine = pp.team != null && teams.includes(pp.team);
      const P = cfg.people;
      if (f1) add('people', P.follow, `${name(f1)}, who you follow`);
      else if (h1) add('people', P.hall, `${name(h1)}, a hall of famer`);
      else if (mine) add('people', P.team, 'Your team');
      const g1 = out[i]!;
      g1.parts = GRADE_PARTS.map((p) => Math.round(parts[p] * 10) / 10);
      g1.score = Math.min(100, Math.round(GRADE_PARTS.reduce((s, p) => s + parts[p], 0)));
      g1.reasons = reasons.sort((a, b) => b.points - a.points).slice(0, cfg.maxReasons);
    });
  }
  return out;
}

// --- what the store keeps --------------------------------------------------------------------------------------

export interface KeepConfig {
  /** The best this many snaps of every game… */
  perGame: number;
  /** …of every week… */
  perWeek: number;
  /** …and of the season. */
  perSeason: number;
  /** Only snaps graded at least this. */
  minScore: number;
  /** At most this many graded snaps a season in all (the best first), whatever the league's size. */
  maxPerSeason: number;
}

/**
 * Measured on a default 32-team season (46,286 rows, 285 games, `LONG=1 test/league/playgrade.test.ts`): kept plays
 * carry their 22 players as they were (to replay exactly), so a keep chunk is mostly players: 254 kept rows were
 * 203 KB gzipped, 859 were 498 KB. The cap of 120 keeps the season's best (the best snap of every game only where the
 * cap allows: a 32-team season has more games than that): 134 rows with the flags, 104 KB gzipped a season.
 */
export const DEFAULT_KEEP_CONFIG: KeepConfig = { perGame: 1, perWeek: 5, perSeason: 25, minScore: 25, maxPerSeason: 120 };

/** The snaps (rows) to keep for their grade: the best of every game, week and season, within the budget. */
export function keepPicks(wh: Warehouse, grades: readonly PlayGrade[], cfg: KeepConfig = DEFAULT_KEEP_CONFIG): number[] {
  const byScore = (a: PlayGrade, b: PlayGrade): number => b.score - a.score || a.row - b.row;
  const ok = grades.filter((g) => g.score >= cfg.minScore && wh.plays[g.row]![COL.kind]! < KICK_FROM);
  const pick = new Set<number>();
  const best = (groups: Map<number, PlayGrade[]>, n: number): void => { for (const list of groups.values()) list.sort(byScore).slice(0, n).forEach((g) => pick.add(g.row)); };
  const group = (key: (g: PlayGrade) => number): Map<number, PlayGrade[]> => { const m = new Map<number, PlayGrade[]>(); for (const g of ok) { const k = key(g); (m.get(k) ?? m.set(k, []).get(k)!).push(g); } return m; };
  best(group((g) => wh.plays[g.row]![COL.game]!), cfg.perGame);
  best(group((g) => wh.games[wh.plays[g.row]![COL.game]!]?.week ?? -1), cfg.perWeek);
  best(group(() => 0), cfg.perSeason);
  return ok.filter((g) => pick.has(g.row)).sort(byScore).slice(0, cfg.maxPerSeason).map((g) => g.row).sort((a, b) => a - b);
}

/** A grade as the store keeps it: score and reason words. */
export interface KeptGrade { row: number; score: number; reasons: string[] }
export const keptGrade = (g: PlayGrade): KeptGrade => ({ row: g.row, score: g.score, reasons: g.reasons.map((x) => x.words) });
