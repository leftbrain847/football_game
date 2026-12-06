/**
 * Milestones on a snap: what a player reached on this play of a game you play or watch, counted from his career as
 * the game began (`CareerStart`, from his career lines) and this game's running box (`tallyPlay`), never invented.
 * "First career touchdown", "Career-long 64 yards", "His first 100-yard rushing game", "His 1,000th career rushing
 * yard", "Third sack today". The screen shows one a snap (`pickMilestone`); the game's career marks and longs are
 * kept as moments when the game is recorded (`recordGame` → `gameMileMoments`). Pure and deterministic.
 */
import { fullName } from '../player';
import { deriveSeed } from '../seeds';
import type { FranchiseState, PlayerId } from '../types';
import { DEFAULT_MILESTONE_CONFIG, MILESTONE_KINDS, type MilestoneConfig, type MilestoneKind, type TodayKey } from './config';
import { STAT_UNITS, withCommas } from './memory';
import { beatsLong, careerFollowSet, careerStart, markCrossed, type CareerStart, type LeagueCareerLine } from './record';
import { addLines, STAT_KEYS, type GameBox, type StatKey, type StatLine } from './stats';

/** One milestone reached on a snap: who, which kind, the stat it counts and the number reached. */
export interface Milestone {
  id: PlayerId;
  kind: MilestoneKind;
  /** The stat: `rt`/`ct` for a first touchdown, `ry`/`cy` for a long or big game, any stat for a mark, a `TodayKey` for today. */
  st: TodayKey;
  /** The number: yards for a long or big game, the mark reached, today's count. */
  n: number;
}

const tds = (l: StatLine): number => (l.rt ?? 0) + (l.ct ?? 0);
const countOf = (l: StatLine, k: TodayKey): number => (k === 'td' ? tds(l) : l[k] ?? 0);
const keyOf = (m: Milestone): string => `${m.id}|${m.kind}|${m.st}|${m.n}`;

/**
 * The milestones each player reached on one snap: `before` and `after` are the game's box around it, `start` his
 * career as the game began (undefined = not known: he's skipped). `already`: this game's milestones so far, so a mark
 * re-crossed after a loss isn't said twice. Sorted by player id, then kind.
 */
export function snapMilestones(start: (id: PlayerId) => CareerStart | undefined, before: GameBox, after: GameBox, already: readonly Milestone[] = [], cfg: MilestoneConfig = DEFAULT_MILESTONE_CONFIG): Milestone[] {
  const seen = new Set(already.map(keyOf)), out: Milestone[] = [];
  for (const id of Object.keys(after.lines).sort()) {
    const s = start(id), b = before.lines[id] ?? {}, a = after.lines[id]!;
    if (!s || STAT_KEYS.every((k) => (a[k] ?? 0) === (b[k] ?? 0))) continue;
    const t0 = addLines(s.totals, b), t1 = addLines(s.totals, a), hits: Milestone[] = [];
    const push = (kind: MilestoneKind, st: TodayKey, n: number): void => { hits.push({ id, kind, st, n }); };
    if (tds(t0) === 0 && tds(t1) > 0) push('firstTd', (a.rt ?? 0) > (b.rt ?? 0) ? 'rt' : 'ct', ((a.rt ?? 0) > (b.rt ?? 0) ? (a.ry ?? 0) - (b.ry ?? 0) : (a.cy ?? 0) - (b.cy ?? 0)));
    if (!(t0.pt ?? 0) && (t1.pt ?? 0) > 0) push('firstTdPass', 'pt', (a.py ?? 0) - (b.py ?? 0));
    // A career long: this snap's run or catch past his longest before the game and before this snap today.
    if (s.long) {
      const today = before.long?.[id];
      const longs: readonly (readonly [StatKey, StatKey, 0 | 1])[] = [['ra', 'ry', 0], ['rc', 'cy', 1]];
      for (const [touch, yds, i] of longs) {
        if ((a[touch] ?? 0) <= (b[touch] ?? 0)) continue;
        const gain = (a[yds] ?? 0) - (b[yds] ?? 0), prior = s.long[i], todayLong = today?.[i] ?? null;
        const best = prior === null ? null : todayLong === null ? prior : Math.max(prior, todayLong);
        if (beatsLong(gain, best, t0[touch] ?? 0, cfg)) push('long', yds, gain);
      }
    }
    for (const k of STAT_KEYS) {
      const floor = cfg.game[k];
      if (floor === undefined || (b[k] ?? 0) >= floor || (a[k] ?? 0) < floor) continue;
      push(s.best && (s.best[k] ?? 0) < floor ? 'firstBig' : 'bigGame', k, floor);
    }
    for (const k of STAT_KEYS) {
      const step = cfg.marks[k], n = step === undefined ? 0 : markCrossed(step, t0[k] ?? 0, t1[k] ?? 0);
      if (n) push('mark', k, n);
    }
    for (const k of cfg.today) {
      const n = countOf(a, k);
      if (n > countOf(b, k) && n >= cfg.todayFrom) push('today', k, n);
    }
    for (const h of hits) if (!seen.has(keyOf(h))) { seen.add(keyOf(h)); out.push(h); }
  }
  return out;
}

/**
 * The one caption a snap gets: followed players first (any milestone), else the big kinds only (`cfg.big`); among
 * those the kind that outranks (`MILESTONE_KINDS` order), then the bigger number, then the player id. Null: none.
 */
export function pickMilestone(hits: readonly Milestone[], followed: ReadonlySet<PlayerId>, cfg: MilestoneConfig = DEFAULT_MILESTONE_CONFIG): Milestone | null {
  const ok = hits.filter((h) => followed.has(h.id) || cfg.big[h.kind]);
  const rank = (h: Milestone): number => MILESTONE_KINDS.indexOf(h.kind);
  ok.sort((x, y) => Number(followed.has(y.id)) - Number(followed.has(x.id)) || rank(x) - rank(y) || y.n - x.n || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return ok[0] ?? null;
}

/** Phrase templates per kind; `{name}` and the others are filled from the milestone. */
export const MILESTONE_PHRASES: Record<MilestoneKind, readonly string[]> = {
  firstTd: ['{name}: first career touchdown', 'First career touchdown for {name}', '{name} scores for the first time'],
  firstTdPass: ['{name}: first career touchdown pass', 'First career touchdown pass for {name}'],
  long: ['{name}: career-long {n} yards', 'Career-long {n}-yard {play} for {name}'],
  firstBig: ["{name}'s first {n}-yard {what} game", 'First {n}-yard {what} game for {name}'],
  bigGame: ['{n} {units} today for {name}', '{name}: a {n}-yard {what} game'],
  mark: ["{name}'s {nth} career {unit}", '{nth} career {unit} for {name}'],
  today: ['{Nth} {unit} today for {name}', "{name}'s {nth} {unit} today"],
};

const TODAY_UNITS: Readonly<Record<string, readonly [string, string]>> = { td: ['touchdown', 'touchdowns'] };
const ORDINAL_WORDS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

/** A number as an ordinal: words to ten ("third"), then figures with commas ("1,000th"). */
export function ordinalWords(n: number): string {
  if (n >= 1 && n <= 10 && Number.isInteger(n)) return ORDINAL_WORDS[n]!;
  const t = n % 100, u = n % 10, suf = t >= 11 && t <= 13 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th';
  return `${withCommas(n)}${suf}`;
}

const WHAT: Partial<Record<StatKey, string>> = { py: 'passing', ry: 'rushing', cy: 'receiving' };

/** The caption in words. The phrasing is picked by the seed and the milestone, so the same snap always reads the same. */
export function milestoneText(m: Milestone, name: string, seed: number): string {
  const units = (m.st in TODAY_UNITS ? TODAY_UNITS[m.st] : STAT_UNITS[m.st as StatKey]) ?? [m.st, m.st];
  const nth = ordinalWords(m.n);
  const v: Record<string, string> = {
    name, n: withCommas(m.n), nth, Nth: nth.charAt(0).toUpperCase() + nth.slice(1),
    unit: units[0], units: units[1], what: WHAT[m.st as StatKey] ?? '', play: m.st === 'cy' ? 'catch' : 'run',
  };
  const options = MILESTONE_PHRASES[m.kind];
  const t = options[deriveSeed(seed, 'milestone', keyOf(m)) % options.length]!;
  return t.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
}

/** What the game screen needs for milestones in a franchise game: careers as the game began, follows, names, the seed. */
export interface GameMilestones {
  start: (id: PlayerId) => CareerStart | undefined;
  followed: ReadonlySet<PlayerId>;
  name: (id: PlayerId) => string;
  seed: number;
}

/** The simmed league's careers for milestones: totals by player, and the hub games they already hold. */
export interface LeagueCareers {
  /** League totals by player: folded seasons plus a season in progress. */
  line: (id: PlayerId) => LeagueCareerLine | null;
  /** Hub games those totals already hold (each game counts once). */
  skip: (game: number) => boolean;
}

/**
 * Milestones for a game from this franchise state. `league`: the simmed league's careers (`LeagueCareers`); none = the
 * hub's games only. A player not in the franchise has no career: he gets none.
 */
export function gameMilestones(state: FranchiseState, league: LeagueCareers | null = null): GameMilestones {
  const memo = new Map<PlayerId, CareerStart>();
  return {
    start: (id) => {
      if (!state.players[id]) return undefined;
      let s = memo.get(id);
      if (!s) { s = careerStart(state, id, league?.line(id) ?? null, league?.skip); memo.set(id, s); }
      return s;
    },
    followed: careerFollowSet(state),
    name: (id) => { const p = state.players[id]; return p ? fullName(p) : 'He'; },
    seed: state.seed,
  };
}
