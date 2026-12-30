/**
 * The long-run verdict: does a league keep answering its best idea, and does it keep inventing? Judged from the
 * season family tables (record.ts), never from scoring. Pure; every threshold is in `VerdictConfig`.
 *
 * - A family is **dominant** in a season when it is well above the league (EPA per play ≥ league + `overLeague`),
 *   clearly the best idea (≥ the next-best family with a real share + `overNext`) and widely run (share ≥ `minShare`).
 *   Dominant for more than `warnStreak` seasons in a row warns; `failStreak` or more fails (defenses aren't answering).
 * - **Innovation**: the #1 family (most snaps) changing, and families entering the top `topN` for the first time in
 *   the run, counted per decade (the first season sets the baseline and counts as neither). A league with no #1
 *   change and no new top-`topN` family for `settledDecades` complete decades in a row has **settled**: fail.
 */
import { perPlay, type SeasonFamilies, type SnapsEpa } from './record';

export interface VerdictConfig {
  /** Dominance: EPA per play at least league average + this, and the next-best family + `overNext`. */
  overLeague: number;
  overNext: number;
  /** Dominance: share of the league's offensive snaps at least this. */
  minShare: number;
  /** Families below this share don't count as the next-best (a 30-snap fluke isn't a rival idea). */
  rivalMinShare: number;
  /** Dominance streaks: longer than `warnStreak` seasons warns, `failStreak` or more fails. */
  warnStreak: number;
  failStreak: number;
  /** Innovation: seasons per decade, how many top families count, and complete settled decades in a row that fail. */
  decade: number;
  topN: number;
  settledDecades: number;
}

export const DEFAULT_VERDICT_CONFIG: VerdictConfig = {
  overLeague: 0.5, overNext: 0.1, minShare: 0.2, rivalMinShare: 0.01,
  warnStreak: 5, failStreak: 10,
  decade: 10, topN: 5, settledDecades: 2,
};

const shareOf = (l: Readonly<SnapsEpa>, total: number): number => (total ? l[0] / total : 0);

/** The season's dominant family, or null. */
export function dominantOf(s: SeasonFamilies, cfg: VerdictConfig = DEFAULT_VERDICT_CONFIG): string | null {
  const league = perPlay([s.snaps, s.epa]);
  const entries = Object.entries(s.families).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  for (const [fam, l] of entries) {
    const epa = perPlay(l);
    if (shareOf(l, s.snaps) < cfg.minShare || epa < league + cfg.overLeague) continue;
    const rivals = entries.filter(([f, r]) => f !== fam && shareOf(r, s.snaps) >= cfg.rivalMinShare).map(([, r]) => perPlay(r));
    if (!rivals.length || epa >= Math.max(...rivals) + cfg.overNext) return fam;
  }
  return null;
}

/** The #1 family by snaps (ties by name), or null for an empty season. */
export function numberOne(s: SeasonFamilies): string | null {
  const e = Object.entries(s.families).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1));
  return e[0]?.[0] ?? null;
}

export function topFamilies(s: SeasonFamilies, n: number): string[] {
  return Object.entries(s.families).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([f]) => f);
}

export interface Streak { family: string; from: number; to: number; length: number; level: 'ok' | 'warn' | 'fail' }
export interface Decade { from: number; to: number; complete: boolean; changes: number; newTop: number; entrants: string[] }
export type Verdict = 'PASS' | 'WARN' | 'FAIL';

export interface LeagueJudgement {
  seasons: number;
  dominant: (string | null)[];
  streaks: Streak[];
  maxStreak: number;
  number1: (string | null)[];
  number1Changes: number;
  decades: Decade[];
  /** The season the league was found settled (the end of the last settled decade), or null. */
  settledAt: number | null;
  /** Whether the run is long enough to judge settling (`settledDecades` complete decades). */
  settleJudged: boolean;
  verdict: Verdict;
  reasons: string[];
}

/** Judge one league's run (seasons in order, numbered from 1). */
export function judgeLeague(seasons: readonly SeasonFamilies[], cfg: VerdictConfig = DEFAULT_VERDICT_CONFIG): LeagueJudgement {
  const ss = [...seasons].sort((a, b) => a.season - b.season);
  const dominant = ss.map((s) => dominantOf(s, cfg));
  const streaks: Streak[] = [];
  dominant.forEach((f, i) => {
    if (f === null) return;
    const cur = streaks[streaks.length - 1];
    if (cur && cur.family === f && cur.to === ss[i - 1]?.season) { cur.to = ss[i]!.season; cur.length++; } else streaks.push({ family: f, from: ss[i]!.season, to: ss[i]!.season, length: 1, level: 'ok' });
  });
  for (const s of streaks) s.level = s.length >= cfg.failStreak ? 'fail' : s.length > cfg.warnStreak ? 'warn' : 'ok';
  const maxStreak = Math.max(0, ...streaks.map((s) => s.length));
  const number1 = ss.map(numberOne);
  const everTop = new Set<string>();
  const changed: boolean[] = [], entrants: string[][] = [];
  ss.forEach((s, i) => {
    const top = topFamilies(s, cfg.topN), fresh = top.filter((f) => !everTop.has(f));
    for (const f of top) everTop.add(f);
    changed.push(i > 0 && number1[i] !== number1[i - 1]);
    entrants.push(i > 0 ? fresh : []);
  });
  const decades: Decade[] = [];
  for (let start = 0; start < ss.length; start += cfg.decade) {
    const idx = ss.slice(start, start + cfg.decade).map((_, k) => start + k);
    decades.push({
      from: ss[start]!.season, to: ss[idx[idx.length - 1]!]!.season, complete: idx.length === cfg.decade,
      changes: idx.filter((i) => changed[i]).length, newTop: idx.reduce((x, i) => x + entrants[i]!.length, 0), entrants: idx.flatMap((i) => entrants[i]!),
    });
  }
  let settledAt: number | null = null, run = 0;
  for (const d of decades) {
    if (!d.complete) break;
    run = d.changes === 0 && d.newTop === 0 ? run + 1 : 0;
    if (run >= cfg.settledDecades && settledAt === null) settledAt = d.to;
  }
  const reasons: string[] = [];
  for (const s of streaks) if (s.level !== 'ok') reasons.push(`${s.level === 'fail' ? 'FAIL' : 'warn'}: ${s.family} dominant ${s.length} seasons in a row (${s.from}–${s.to})`);
  if (settledAt !== null) reasons.push(`FAIL: settled (no #1 change and no new top-${cfg.topN} family for ${cfg.settledDecades} decades, by season ${settledAt})`);
  const verdict: Verdict = streaks.some((s) => s.level === 'fail') || settledAt !== null ? 'FAIL' : streaks.some((s) => s.level === 'warn') ? 'WARN' : 'PASS';
  return {
    seasons: ss.length, dominant, streaks, maxStreak, number1, number1Changes: changed.filter(Boolean).length, decades,
    settledAt, settleJudged: decades.filter((d) => d.complete).length >= cfg.settledDecades, verdict, reasons,
  };
}

/**
 * What else counts as one idea taking over, for the league's own people. Dominance asks a family to beat the league's
 * average by `overLeague`, and a family run on most snaps nearly is the league's average, so it can hardly ever pass:
 * in a 22-season league one concept was 82% of snaps and never dominant. `share`: of all snaps, at least, in each of
 * the last `failStreak` seasons. Not part of the long-run test's verdict.
 */
export const DEFAULT_GRIP = { share: 0.5 };

/** Where a league stands now, for its own people (the League section's Story): the verdict's two tests read up to its last season. */
export interface SettledNow {
  seasons: number;
  /** `takenOver`: one family dominant, or run on most snaps (`DEFAULT_GRIP`), in each of the last `failStreak` seasons or more; `settled`: `settledDecades` decades of seasons with no new #1 and no family new to the top `topN`; else `open`. */
  answer: 'takenOver' | 'settled' | 'open';
  /** The dominant family's run up to the last season, or null when the last season had none. */
  streak: { family: string; from: number; length: number } | null;
  /** The family run on most snaps, its run of such seasons up to the last one, and its share of the last; or null. */
  grip: { family: string; from: number; length: number; share: number } | null;
  /** The #1 family now, and the season it last took over (null: #1 since the first season), and from whom. */
  number1: string | null;
  since: number | null;
  from: string | null;
  /** The last season a family was new to the top `topN`, and which (null: none after the first season). */
  lastNew: { season: number; families: string[] } | null;
  /** Seasons after the later of the two (after the first season when neither happened). */
  quiet: number;
}

/** Null before `settledDecades` decades of seasons: too short a run to say. */
export function settledNow(seasons: readonly SeasonFamilies[], cfg: VerdictConfig = DEFAULT_VERDICT_CONFIG, grip = DEFAULT_GRIP): SettledNow | null {
  const ss = [...seasons].sort((a, b) => a.season - b.season), needed = cfg.decade * cfg.settledDecades, n = ss.length;
  if (n < needed) return null;
  const ones = ss.map(numberOne), last = n - 1, seen = new Set<string>();
  let change = 0, fresh = 0, news: string[] = [];
  ss.forEach((s, i) => {
    if (i > 0 && ones[i] !== ones[i - 1]) change = i;
    const add = topFamilies(s, cfg.topN).filter((f) => !seen.has(f));
    for (const f of add) seen.add(f);
    if (i > 0 && add.length) { fresh = i; news = add; }
  });
  /** The run of neighbouring seasons up to the last that `of` names the same family for. */
  const runOf = (of: (s: SeasonFamilies) => string | null): { family: string; from: number; length: number } | null => {
    const family = of(ss[last]!);
    if (family === null) return null;
    let at = last;
    while (at > 0 && ss[at - 1]!.season === ss[at]!.season - 1 && of(ss[at - 1]!) === family) at--;
    return { family, from: ss[at]!.season, length: last - at + 1 };
  };
  const shareIn = (s: SeasonFamilies, f: string | null): number => (f === null ? 0 : shareOf(s.families[f] ?? [0, 0], s.snaps));
  const streak = runOf((s) => dominantOf(s, cfg)), most = runOf((s) => { const f = numberOne(s); return shareIn(s, f) >= grip.share ? f : null; });
  const quiet = last - Math.max(change, fresh), long = (r: { length: number } | null): boolean => !!r && r.length >= cfg.failStreak;
  return {
    seasons: n, answer: long(streak) || long(most) ? 'takenOver' : quiet >= needed ? 'settled' : 'open', streak,
    grip: most && { ...most, share: shareIn(ss[last]!, most.family) },
    number1: ones[last]!, since: change ? ss[change]!.season : null, from: change ? ones[change - 1]! : null,
    lastNew: fresh ? { season: ss[fresh]!.season, families: news } : null, quiet,
  };
}
