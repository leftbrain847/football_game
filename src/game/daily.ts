/**
 * The Daily Drive: one drive a day, the same for everyone. The date picks the situation (how far to go, how many
 * snaps), the two teams and the seed, so every player faces the same defense and the same calls. Score a touchdown
 * before the snaps run out; points reward doing it with snaps to spare, and yards gained count when you fall short.
 * The first try of the day counts (later ones are practice); a streak counts the days in a row with a counted try.
 * Pure: the date comes in as text (`YYYY-MM-DD`), the client stores the history.
 */
import type { SeriesOutcome } from '../../engine/src';
import type { PlayRecord } from './session';

export interface DailyKind {
  id: string;
  title: string;
  /** One short line under the title. `{yds}` and `{snaps}` are filled in. */
  blurb: string;
  /** Yards to the goal line at the start, inclusive range. */
  yardsToGoal: [number, number];
  /** Snaps you get, inclusive range. */
  snaps: [number, number];
}

export interface DailyConfig {
  kinds: DailyKind[];
  /** Mixed into every day's seed (change it to reshuffle every future day). */
  salt: number;
  points: { touchdown: number; perSnapLeft: number; perYard: number };
  /** One square per snap in the shared result. */
  squares: { touchdown: string; firstDown: string; gain: string; none: string; loss: string; turnover: string };
  title: string;
}

export const DEFAULT_DAILY: DailyConfig = {
  title: 'Daily Drive',
  salt: 0x6d2b79f5,
  kinds: [
    { id: 'twoMinute', title: 'Two-minute drill', blurb: '{yds} yards to go and {snaps} snaps to get there.', yardsToGoal: [70, 80], snaps: [10, 12] },
    { id: 'inside20', title: 'Inside the 20', blurb: 'Punch it in from {yds} out. You have {snaps} snaps.', yardsToGoal: [12, 22], snaps: [4, 5] },
    { id: 'comeback', title: 'Comeback', blurb: 'Win it from midfield: {yds} yards, {snaps} snaps.', yardsToGoal: [45, 55], snaps: [7, 8] },
    { id: 'backedUp', title: 'Backed up', blurb: 'Pinned at your own {own}. Go {yds} yards in {snaps} snaps.', yardsToGoal: [90, 95], snaps: [14, 15] },
  ],
  points: { touchdown: 700, perSnapLeft: 50, perYard: 5 },
  squares: { touchdown: '🏈', firstDown: '🟩', gain: '🟨', none: '⬜', loss: '🟥', turnover: '❌' },
};

export interface DailyChallenge {
  date: string;
  seed: number;
  kind: DailyKind;
  yardsToGoal: number;
  snaps: number;
  /** Indexes into the league's team list: your team and the defense (never the same). */
  offense: number;
  defense: number;
  blurb: string;
}

/** FNV-1a over the text: the same 32-bit number in every JavaScript engine. */
export function hashText(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/** A small seeded stream (mulberry32) for the day's picks. */
function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a `YYYY-MM-DD` date (proleptic Gregorian), or null if it isn't one. */
export function dayNumber(date: string): number | null {
  const m = DATE.exec(date);
  if (!m) return null;
  const y0 = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const y = mo <= 2 ? y0 - 1 : y0;
  const era = Math.floor(y / 400), yoe = y - era * 400;
  const doy = Math.floor((153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The day's challenge, for a league of `teams` teams. Same date, same challenge. */
export function dailyChallenge(date: string, teams: number, cfg: DailyConfig = DEFAULT_DAILY): DailyChallenge {
  if (dayNumber(date) === null) throw new Error(`not a date: ${date}`);
  if (teams < 2) throw new Error('the Daily Drive needs two teams');
  const seed = (hashText(`daily:${date}`) ^ cfg.salt) >>> 0;
  const r = stream(seed);
  const pick = ([lo, hi]: [number, number]): number => lo + Math.floor(r() * (hi - lo + 1));
  const kind = cfg.kinds[Math.floor(r() * cfg.kinds.length)]!;
  const yardsToGoal = pick(kind.yardsToGoal), snaps = pick(kind.snaps);
  const offense = Math.floor(r() * teams);
  const defense = (offense + 1 + Math.floor(r() * (teams - 1))) % teams;
  const blurb = kind.blurb.replace('{yds}', String(yardsToGoal)).replace('{snaps}', String(snaps)).replace('{own}', String(100 - yardsToGoal));
  return { date, seed, kind, yardsToGoal, snaps, offense, defense, blurb };
}

export interface DailyResult {
  touchdown: boolean;
  /** Your snaps run. */
  snapsUsed: number;
  /** Net yards toward the goal line (a turnover keeps what was gained before it). */
  yards: number;
  points: number;
  /** One line: "Touchdown in 6 of 10 snaps" / "Stopped 12 yards short". */
  line: string;
  squares: string;
}

const TURNOVERS: ReadonlySet<SeriesOutcome> = new Set(['interception', 'fumbleLost', 'turnoverOnDowns', 'safety']);

/** One square for a snap of yours. */
export function squareOf(p: Pick<PlayRecord, 'outcome' | 'yards'>, cfg: DailyConfig = DEFAULT_DAILY): string {
  const s = cfg.squares;
  if (p.outcome === 'touchdown') return s.touchdown;
  if (TURNOVERS.has(p.outcome)) return s.turnover;
  if (p.outcome === 'firstDown') return s.firstDown;
  const y = Math.round(p.yards);
  return y > 0 ? s.gain : y < 0 ? s.loss : s.none;
}

/** Score a finished drive from the game log (your plays only: offense 0). */
export function scoreDaily(ch: DailyChallenge, log: readonly Pick<PlayRecord, 'offense' | 'outcome' | 'yards'>[], cfg: DailyConfig = DEFAULT_DAILY): DailyResult {
  const mine = log.filter((p) => p.offense === 0).slice(0, ch.snaps);
  const touchdown = mine.some((p) => p.outcome === 'touchdown');
  let yards = 0;
  for (const p of mine) {
    if (p.outcome === 'interception' || p.outcome === 'fumbleLost') break;
    yards += p.yards;
  }
  yards = Math.round(touchdown ? ch.yardsToGoal : Math.max(0, Math.min(ch.yardsToGoal - 1, yards)));
  const left = ch.snaps - mine.length;
  const points = touchdown ? cfg.points.touchdown + cfg.points.perSnapLeft * left : cfg.points.perYard * yards;
  const short = ch.yardsToGoal - yards;
  const line = touchdown ? `Touchdown in ${mine.length} of ${ch.snaps} snaps` : `Stopped ${short} ${short === 1 ? 'yard' : 'yards'} short`;
  return { touchdown, snapsUsed: mine.length, yards, points, line, squares: mine.map((p) => squareOf(p, cfg)).join('') };
}

/** A short date for people: "Dec 3". */
export function shortDate(date: string): string {
  const m = DATE.exec(date);
  if (!m) return date;
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${Number(m[3])}`;
}

/** The text to share: no names, no links. */
export function shareText(ch: DailyChallenge, r: DailyResult, streak: number, cfg: DailyConfig = DEFAULT_DAILY): string {
  const lines = [`${cfg.title} · ${shortDate(ch.date)} · ${ch.kind.title}`, `${r.line} · ${r.points} pts`, r.squares];
  if (streak > 1) lines.push(`${streak}-day streak`);
  return lines.join('\n');
}

/** The days played (first try of each day counts). Plain JSON, kept by the client. */
export interface DailyHistory {
  days: Record<string, { points: number; touchdown: boolean; snaps: number; squares: string }>;
}

export const emptyDailyHistory = (): DailyHistory => ({ days: {} });

/** Record a finished try. Only the first one of a day counts: a later one leaves the history as it was. */
export function recordDaily(h: DailyHistory, ch: DailyChallenge, r: DailyResult): { history: DailyHistory; counted: boolean } {
  if (h.days[ch.date]) return { history: h, counted: false };
  return { history: { days: { ...h.days, [ch.date]: { points: r.points, touchdown: r.touchdown, snaps: r.snapsUsed, squares: r.squares } } }, counted: true };
}

export interface DailyStats {
  played: number;
  touchdowns: number;
  /** Days in a row ending today, or ending yesterday if today isn't played yet. */
  streak: number;
  best: number;
  bestPoints: number;
}

/** Totals and streaks as of `today`. */
export function dailyStats(h: DailyHistory, today: string): DailyStats {
  const days = Object.keys(h.days).map((d) => dayNumber(d)).filter((n): n is number => n !== null).sort((a, b) => a - b);
  const set = new Set(days);
  let best = 0, run = 0, prev: number | null = null;
  for (const d of days) { run = prev !== null && d === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  const t = dayNumber(today);
  let streak = 0;
  if (t !== null) {
    let d = set.has(t) ? t : t - 1;
    while (set.has(d)) { streak++; d--; }
  }
  const all = Object.values(h.days);
  return { played: all.length, touchdowns: all.filter((x) => x.touchdown).length, streak, best, bestPoints: all.reduce((m, x) => Math.max(m, x.points), 0) };
}

/** A saved history read back: anything malformed is dropped, never thrown. */
export function readDailyHistory(raw: string | null): DailyHistory {
  if (!raw) return emptyDailyHistory();
  try {
    const j = JSON.parse(raw) as { days?: unknown };
    const out: DailyHistory = emptyDailyHistory();
    if (!j || typeof j.days !== 'object' || j.days === null) return out;
    for (const [d, v] of Object.entries(j.days as Record<string, unknown>)) {
      const x = v as { points?: unknown; touchdown?: unknown; snaps?: unknown; squares?: unknown };
      if (dayNumber(d) === null || typeof x?.points !== 'number' || typeof x.touchdown !== 'boolean' || typeof x.snaps !== 'number' || typeof x.squares !== 'string') continue;
      out.days[d] = { points: x.points, touchdown: x.touchdown, snaps: x.snaps, squares: x.squares };
    }
    return out;
  } catch {
    return emptyDailyHistory();
  }
}
