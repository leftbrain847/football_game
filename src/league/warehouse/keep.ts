/**
 * What the store keeps of a season's plays forever (the `keep` chunk), curated (J, 2026-12-06: "120 is way more than
 * we need. I'm thinking like a top 5 from some insanity metric (td+ tackles broken + laterals + etc), an importance
 * metric (Super Bowl winning, record breaking etc) and followed team/ players tops for 15-25 total."). Pure.
 *
 * A season keeps a few short lists, each with a cap (`DEFAULT_KEEP_CONFIG`), de-duplicated (a play on two lists is
 * kept once and remembers both):
 * - `insanity`: the wildest snaps, scored from what the row and the move table record (`insanityOf`);
 * - `importance`: the snaps that mattered most: the title game's deciders, playoff game winners, the biggest win-chance
 *   swings in close late games, league and season records (`importanceOf`);
 * - `followed`: the best-graded snaps with a player you follow;
 * - `team`: the best-graded snaps of your team.
 * Then, if the lists hold fewer than `min`, the season's best-graded snaps fill to it (`grade`); they never pass `max`
 * (lists in that order of priority). Starred snaps (`star`) are kept on top of all this and never cut. Every kept play
 * records which lists put it there and why, in words (`KeepPick`), so "Worth a look" can say why.
 */
import { MOVE_KINDS } from '../../../engine/src';
import { COL, INPUT_TYPES, MCOL, MOVE_OUTCOMES, outcomeOf, PLAY_KINDS, type Warehouse } from '../playlog';
import { PLAYOFF_WEEK } from '../season';
import { DEFAULT_GRADE_CONFIG, involvedOf, type GradePeople, type PlayGrade } from './grade';
import type { Flag } from './rollup';

export const KEEP_LISTS = ['starred', 'importance', 'insanity', 'followed', 'team', 'grade'] as const;
export type KeepList = (typeof KEEP_LISTS)[number];

export interface InsanityWeights {
  /** A touchdown on the snap (scrimmage). */
  touchdown: number;
  /** Each man the carrier beat with a move (`fact_move` outcome `beat`, aimed moves: juke, spin, stiff-arm, truck, hurdle). */
  moveWon: number;
  /** A broken tackle: the row names a defender who missed a tackle on the carrier (`missBy`; the log keeps the first). */
  brokenTackle: number;
  /** Each lateral: the `lateral` inputs of a played snap (`fact_input`; simmed snaps don't log an AI carrier's lateral). */
  lateral: number;
  /** Each yard gained past `longFromYds`. */
  perYard: number;
  longFromYds: number;
  /** An interception or a lost fumble… */
  takeaway: number;
  /** …returned for a score (the defense's points went up on the snap). */
  takeawayScore: number;
  /** A safety. */
  safety: number;
}

export interface ImportanceWeights {
  /** Win-chance swing (|after − before|, the grade's `winChance`) at which the swing part is full… */
  swingFull: number;
  /** …and what a full swing is worth in a close, late game; elsewhere `swingElsewhere` of it. */
  swing: number;
  swingElsewhere: number;
  /** Put the eventual winner ahead for good: in a playoff game at any time; in the regular season only late (`clutchSeconds`). */
  winner: number;
  clutchSeconds: number;
  /** The swing and winner parts are multiplied by the game's stage. */
  stage: { regular: number; playoff: number; title: number };
  /** The season's longest or biggest play (the rollup's records, the store's flags)… */
  seasonRecord: number;
  /** …that beats every earlier season's: a league record (only once `recordAfter` seasons came before, as the almanac). */
  leagueRecord: number;
  recordAfter: number;
}

export interface KeepConfig {
  /** Top of each list (0 turns a list off). */
  insanity: number;
  importance: number;
  followed: number;
  team: number;
  /** The kept total a season (starred snaps not counted): fill by grade to `min`, never past `max`. */
  min: number;
  max: number;
  /** A list keeps only snaps that score above 0 on it; the grade fill only snaps graded at least this. */
  fillMinScore: number;
  insanityWeights: InsanityWeights;
  importanceWeights: ImportanceWeights;
  /** Reasons in words kept per list. */
  maxWhy: number;
}

/**
 * Defaults. Lists 5 + 5 + 6 + 4 = 20 at most, filled by grade to 15, capped at 25 (room for a larger list setting).
 * Measured on a default 32-team season (`LONG=1 test/league/playgrade.test.ts`): see docs/decisions/kept_plays_curated.md.
 */
export const DEFAULT_KEEP_CONFIG: KeepConfig = {
  insanity: 5,
  importance: 5,
  followed: 6,
  team: 4,
  min: 15,
  max: 25,
  fillMinScore: 0,
  insanityWeights: { touchdown: 3, moveWon: 2, brokenTackle: 1.5, lateral: 3, perYard: 0.1, longFromYds: 10, takeaway: 1, takeawayScore: 4, safety: 2 },
  importanceWeights: {
    swingFull: DEFAULT_GRADE_CONFIG.wpFull, swing: 4, swingElsewhere: 0.3, winner: 3, clutchSeconds: DEFAULT_GRADE_CONFIG.clutchSeconds,
    stage: { regular: 1, playoff: 1.5, title: 2.5 }, seasonRecord: 2, leagueRecord: 6, recordAfter: 2,
  },
  maxWhy: 3,
};

/** A list's score for one snap and its reasons in words (heaviest first). */
export interface ListScore { score: number; why: string[] }

const KICK_FROM = PLAY_KINDS.indexOf('kickoff');
const BEAT = MOVE_OUTCOMES.indexOf('beat');
const AIMED_BELOW = MOVE_KINDS.indexOf('burst');
const LATERAL = INPUT_TYPES.indexOf('lateral');
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const ordered = (parts: [number, string][], n: number): string[] => parts.filter(([p, w]) => p > 0 && w).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, w]) => w);

/** Rows → their move rows and lateral counts, once per season. */
export interface SeasonTables { movesBy: Map<number, number[][]>; lateralsBy: Map<number, number> }
export function seasonTables(wh: Warehouse): SeasonTables {
  const movesBy = new Map<number, number[][]>(), lateralsBy = new Map<number, number>();
  for (const m of wh.moves ?? []) { const k = m[MCOL.play]!; (movesBy.get(k) ?? movesBy.set(k, []).get(k)!).push(m); }
  for (const r of wh.inputs) if (r[2] === LATERAL) lateralsBy.set(r[0]!, (lateralsBy.get(r[0]!) ?? 0) + 1);
  return { movesBy, lateralsBy };
}

/** How wild a snap was, from its row, its moves and its inputs only. Kicks: 0. */
export function insanityOf(wh: Warehouse, row: number, grade: PlayGrade, t: SeasonTables, cfg: KeepConfig = DEFAULT_KEEP_CONFIG): ListScore {
  const r = wh.plays[row]!, W = cfg.insanityWeights;
  if (r[COL.kind]! >= KICK_FROM) return { score: 0, why: [] };
  const outcome = outcomeOf(r[COL.outcome]!), scrimmage = r[COL.kind] === 0;
  const td = scrimmage && outcome === 'touchdown' ? 1 : 0;
  const won = (t.movesBy.get(row) ?? []).filter((m) => m[MCOL.outcome] === BEAT && m[MCOL.move]! < AIMED_BELOW).length;
  const broken = r[COL.missBy]! >= 0 ? 1 : 0;
  const laterals = t.lateralsBy.get(row) ?? 0;
  const yards = r[COL.yards]! / 100, longYds = Math.max(0, yards - W.longFromYds);
  const takeaway = scrimmage && (outcome === 'interception' || outcome === 'fumbleLost') ? 1 : 0;
  const returned = takeaway && grade.facts.defScored ? 1 : 0;
  const safety = outcome === 'safety' ? 1 : 0;
  const parts: [number, string][] = [
    [td * W.touchdown, 'A touchdown'],
    [won * W.moveWon, won ? `Beat ${plural(won, 'man', 'men')} with moves` : ''],
    [broken * W.brokenTackle, 'Broke a tackle'],
    [laterals * W.lateral, laterals ? plural(laterals, 'lateral', 'laterals') : ''],
    [longYds * W.perYard, `${Math.round(yards)} yards`],
    [takeaway * W.takeaway + returned * W.takeawayScore, returned ? `${outcome === 'interception' ? 'An interception' : 'A fumble'} returned for a score` : `${outcome === 'interception' ? 'An interception' : 'A lost fumble'}`],
    [safety * W.safety, 'A safety'],
  ];
  return { score: parts.reduce((s, [p]) => s + p, 0), why: ordered(parts, cfg.maxWhy) };
}

/** The league's best before this season, from earlier seasons' rollup records (the digest state), in the season index's units: whole yards, EPA hundredths. */
export interface LeagueBest { longest: number; biggestEpa: number; seasons: number }

/** The game's stage: the title game (the one game of the last playoff round), a playoff game, or the regular season. */
export function stagesOf(wh: Warehouse): ('regular' | 'playoff' | 'title')[] {
  const weeks = wh.games.map((g) => g.week ?? -1);
  const last = Math.max(-1, ...weeks.filter((w) => w >= PLAYOFF_WEEK));
  const titleGames = last >= PLAYOFF_WEEK ? weeks.filter((w) => w === last).length : 0;
  return weeks.map((w) => (w >= PLAYOFF_WEEK ? (w === last && titleGames === 1 ? 'title' : 'playoff') : 'regular'));
}

/** How much a snap mattered: its stage, whether it won the game, its win-chance swing, records. Kicks: 0. */
export function importanceOf(wh: Warehouse, row: number, grade: PlayGrade, ctx: { stages: readonly ('regular' | 'playoff' | 'title')[]; flags: readonly Flag[]; best: LeagueBest | null }, cfg: KeepConfig = DEFAULT_KEEP_CONFIG): ListScore {
  const r = wh.plays[row]!, W = cfg.importanceWeights, f = grade.facts;
  if (r[COL.kind]! >= KICK_FROM) return { score: 0, why: [] };
  const stage = ctx.stages[r[COL.game]!] ?? 'regular', mult = W.stage[stage];
  const lateClose = f.late && f.close;
  const swing = Math.min(1, f.swing / W.swingFull) * W.swing * (lateClose ? 1 : W.swingElsewhere) * mult;
  const pc = (x: number): number => Math.min(99, Math.max(1, Math.round(x * 100)));
  const winsIt = f.goAhead && (stage !== 'regular' || f.secondsLeft <= W.clutchSeconds && f.late);
  const winner = winsIt ? W.winner * mult : 0;
  const winWords = stage === 'title' ? 'Won the title game' : stage === 'playoff' ? 'Won a playoff game' : `Won the game with ${mmss(f.secondsLeft)} left`;
  let record = 0, recordWords = '';
  for (const fl of ctx.flags) {
    if (fl.row !== row || (fl.kind !== 'longestPlay' && fl.kind !== 'biggestEpa')) continue;
    // As the season index counts them (whole yards, EPA hundredths), so a record compares like with like.
    const v = fl.kind === 'longestPlay' ? Math.round(r[COL.yards]! / 100) : r[COL.epa]!;
    const prior = ctx.best ? (fl.kind === 'longestPlay' ? ctx.best.longest : ctx.best.biggestEpa) : null;
    const league = prior !== null && ctx.best!.seasons >= W.recordAfter && v > prior;
    const what = fl.kind === 'longestPlay' ? `the longest play (${v} yards)` : `the biggest play (${(v / 100).toFixed(1)} points added)`;
    const p = league ? W.leagueRecord : W.seasonRecord;
    if (p > record) { record = p; recordWords = league ? `A league record: ${what}` : `The season's record: ${what}`; }
  }
  const parts: [number, string][] = [
    [winner, winWords],
    [swing, `Win chance ${pc(f.wpBefore)}% → ${pc(f.wpAfter)}%${lateClose ? ', late and close' : ''}${stage === 'title' ? ' in the title game' : stage === 'playoff' ? ' in the playoffs' : ''}`],
    [record, recordWords],
  ];
  return { score: parts.reduce((s, [p]) => s + p, 0), why: ordered(parts, cfg.maxWhy) };
}

/** A kept snap: which lists put it there and why, in words (each list's reasons, the list's order). */
export interface KeepPick { row: number; lists: KeepList[]; why: string[] }

const top = (cands: { row: number; score: number }[], n: number): number[] =>
  n <= 0 ? [] : cands.filter((c) => c.score > 0).sort((a, b) => b.score - a.score || a.row - b.row).slice(0, n).map((c) => c.row);

/**
 * The season's kept snaps (rows ascending): starred, then the lists in priority order (importance, insanity, followed,
 * team) up to `max`, then the grade fill to `min`. `best`: the league's records before this season (null: unknown,
 * so no league record is claimed).
 */
export function keepPicks(wh: Warehouse, grades: readonly PlayGrade[], o: { flags?: readonly Flag[]; people?: GradePeople; best?: LeagueBest | null; cfg?: KeepConfig } = {}): KeepPick[] {
  const cfg = o.cfg ?? DEFAULT_KEEP_CONFIG, flags = o.flags ?? [], pp = o.people ?? {};
  const t = seasonTables(wh), stages = stagesOf(wh);
  const snaps = grades.filter((g) => wh.plays[g.row]![COL.kind]! < KICK_FROM);
  const follow = new Set(pp.follow ?? []);
  const picks = new Map<number, KeepPick>();
  const add = (row: number, list: KeepList, why: readonly string[]): void => {
    const p = picks.get(row) ?? picks.set(row, { row, lists: [], why: [] }).get(row)!;
    if (!p.lists.includes(list)) p.lists.push(list);
    for (const w of why) if (!p.why.includes(w)) p.why.push(w);
  };
  for (const f of flags) if (f.kind === 'starred' && wh.plays[f.row]) add(f.row, 'starred', [f.note ? `Starred: ${f.note}` : 'Starred']);
  const starred = picks.size;
  const room = (): boolean => picks.size - starred < cfg.max;
  const scored = new Map<number, ListScore>();
  const lists: [KeepList, number, (g: PlayGrade) => ListScore][] = [
    ['importance', cfg.importance, (g) => importanceOf(wh, g.row, g, { stages, flags, best: o.best ?? null }, cfg)],
    ['insanity', cfg.insanity, (g) => insanityOf(wh, g.row, g, t, cfg)],
    ['followed', follow.size ? cfg.followed : 0, (g) => {
      const id = involvedOf(wh, g.row, t.movesBy.get(g.row) ?? []).find((x) => follow.has(x));
      return id ? { score: g.score + 1, why: [`${pp.names?.[id] ?? 'A player'}, who you follow`] } : { score: 0, why: [] };
    }],
    ['team', pp.team != null ? cfg.team : 0, (g) => { const game = wh.games[wh.plays[g.row]![COL.game]!]!; return game.home === pp.team || game.away === pp.team ? { score: g.score + 1, why: ['Your team'] } : { score: 0, why: [] }; }],
  ];
  for (const [list, n, score] of lists) {
    if (n <= 0) continue;
    const cands = snaps.map((g) => { const s = score(g); scored.set(g.row, s); return { row: g.row, score: s.score }; });
    for (const row of top(cands, n)) { if (!picks.has(row) && !room()) break; add(row, list, scored.get(row)!.why); }
  }
  if (picks.size - starred < cfg.min) {
    for (const g of [...snaps].filter((x) => x.score >= cfg.fillMinScore).sort((a, b) => b.score - a.score || a.row - b.row)) {
      if (picks.size - starred >= cfg.min) break;
      if (!picks.has(g.row)) add(g.row, 'grade', g.reasons.slice(0, cfg.maxWhy).map((x) => x.words));
    }
  }
  return [...picks.values()].sort((a, b) => a.row - b.row);
}

/** A grade as the store keeps it: score and reason words, and (curated keeps) the lists that kept it and why. */
export interface KeptGrade { row: number; score: number; reasons: string[]; lists?: KeepList[]; why?: string[] }
export const keptGrade = (g: PlayGrade, pick?: KeepPick): KeptGrade => ({
  row: g.row, score: g.score, reasons: g.reasons.map((x) => x.words), ...(pick ? { lists: pick.lists, why: pick.why } : {}),
});
