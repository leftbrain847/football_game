/**
 * The writer's opinions (docs/away/queue.md, lane WO): made from facts, settled later by facts, owned up to either
 * way. A take is about a man the user kept, signed or drafted, or about his team; it is said when the facts lean one
 * way and the ending isn't known yet, so it can be wrong. Everything needed to settle it is in `Take.test` when it is
 * made. Pure: the same facts and seed give the same takes, a week at a time or ten years at once. It reads facts and
 * returns opinions; nothing in the game reads it.
 */
import type { StatKey } from '../../franchise/career/stats';
import { POSITION_AGE_SHIFT } from '../../franchise/config';
import type { Position } from '../../franchise/positions';
import { deriveSeed } from '../../franchise/seeds';
import type { PlayerId, TeamId } from '../../franchise/types';
import { DEFAULT_FACTS_CONFIG } from './facts_config';
import type { Column, Fact, Take, When } from './types';

export const TAKE_KINDS = [
  /** A new deal for an older man runs too long: he won't be starting here in its last year (`by`). */
  'deal_too_long',
  /** A new deal for a starter with years left in him: he starts every year of it, through `by`. */
  'deal_will_pay',
  /** An early pick has a starting job here by `by`. */
  'pick_will_start',
  /** A man drafted here, `waited` seasons and never the starter: he won't be by `by`. */
  'wont_start',
  /** A late pick who won a job over the summer: he keeps it this year. */
  'will_keep_job',
  /** An older starter whose season ended hurt won't have the job back in `by`. */
  'wont_be_same',
  /** An older man who was `peak` in the league in `peak_year` (at `st`) won't be in its top `top` again by `by`. */
  'best_behind',
  /** A young starter on the way up: this isn't his best year. He passes its `n` (of `st`) by `by`. */
  'next_step',
  /** Two big games (over the bar in `st`) by week `week`, from a man who wasn't among the best last year: it won't last, he doesn't end the year in the league's top `top`. */
  'hot_start',
  /** After `games` games (`w` `l` `t`), a team that wasn't in the playoffs last year will be this year. */
  'playoffs_yes',
  /** After `games` games, a team that was in the playoffs last year (or a first year's) won't be. */
  'playoffs_no',
  /** `n` wins in a row: they lose one of the next `next`. */
  'run_ends',
  /** `n` losses in a row: they win one of the next `next`. */
  'slide_ends',
  /** The record flatters the team: it loses at least half of the `left` games to come (from `w` `l` `t`). */
  'record_flatters',
  /** The team is better than its record: it wins at least half of the `left` games to come. */
  'better_than_record',
  /** Last year's record (`w` `l` `t`) was kinder than the points, which earned `earned` wins: no more than that in `by`. */
  'will_slip',
  /** Last year's record was harsher than the points: at least the `earned` wins in `by`. */
  'will_climb',
] as const;
export type TakeKind = (typeof TAKE_KINDS)[number];

/** The takes that doubt somebody. */
export const DOUBTS: ReadonlySet<string> = new Set<TakeKind>(['deal_too_long', 'wont_start', 'wont_be_same', 'hot_start', 'best_behind', 'playoffs_no', 'run_ends', 'record_flatters', 'will_slip']);
/** The takes about what he does, not his job here: they can't be settled once he plays elsewhere. */
const RANKED: ReadonlySet<string> = new Set<TakeKind>(['best_behind', 'next_step', 'hot_start']);

export interface TakeConfig {
  /** How much each kind is worth saying, 0 to 1: rarer and braver first. 0 turns a kind off. */
  worth: Readonly<Record<TakeKind, number>>;
  /** Unsettled takes at once that reach past this season; beyond it he holds his tongue (5), so each can be followed. One the season itself will settle doesn't count. */
  maxOpen: number;
  /** Of those, doubts at most (3): fair is not only finding fault. */
  maxOpenDoubts: number;
  /** Of those, of one kind at most (1): a man's deal is a story, five men's deals are a list. */
  maxSame: number;
  /** Weeks between new takes within a season (4). The offseason and the season's end are one moment each. */
  gapWeeks: number;
  /**
   * The week a season ends has more to tell than fits, so what he thinks of it is said again over the summer, and what
   * he thinks of the summer up to this week (2), until one of them runs (`onlyPrinted` forgets the ones that didn't).
   */
  sayBy: number;
  /** Years before he has another opinion about the same man (2). */
  sameManYears: number;
  /** The least a man has to matter to a reader before he is worth an opinion: the weight of the fact it starts from (0.3). A man who waits matters to few by nature, so `wont_start` has no such floor. */
  leastWeight: number;
  /** Starting this share of the team's games is having the job (0.5). */
  starterShare: number;
  /** Out hurt for this share of the deciding year, nobody learns anything: the take is dropped, not claimed (0.5). */
  hurtShare: number;
  /** Shortest new deal worth an opinion, years (3). */
  longDeal: number;
  /** The first round a late pick comes from (4): the men whose job, won or waited for, nobody counted on. */
  lateRound: number;
  /** The last round an early pick comes from (2) and the seasons he gets to win a job, his first included (2). */
  earlyRound: number;
  earlyYears: number;
  /** `wont_start`: seasons after this one he has to prove it wrong (2). */
  provesIn: number;
  /** `best_behind`: he was this high in the league (5) and gets this many years to be back in the top `topRank` (2). */
  peakRank: number;
  backIn: number;
  /** The league's best at something: as far down as the facts rank anyone (10). */
  topRank: number;
  /** `next_step`: at most this old (25), his main number up by this share on last year (0.15), and this many years to beat it (2). */
  youngAge: number;
  risingBy: number;
  /** ...and already near: about three quarters of what tenth place takes in a standard season. A stat not listed is never called. */
  near: Partial<Record<StatKey, number>>;
  risesIn: number;
  /** The first month: the games played when he says who makes the playoffs (4), the wins it takes to say yes (3) and the wins that make him say no (1). */
  firstLook: number;
  goodStart: number;
  badStart: number;
  /** `hot_start`: big games it takes (2), by this week (4), in these stats. Passing yards aren't one: most starters would qualify. */
  hotGames: number;
  hotBy: number;
  hotStats: readonly StatKey[];
  /** `run_ends`, `slide_ends`: called at exactly this many in a row (4), over this many games (2: over three it is nearly sure). */
  runOf: number;
  runNext: number;
  /** In season: the share of the schedule played before he judges a record (0.4), and the least still to play (0.3). */
  seenShare: number;
  leftShare: number;
  /** A record of this win share or better can flatter (0.6), with points a game no better than this (1). */
  goodRecord: number;
  thinMargin: number;
  /** A record of this or worse can hide a good team (0.45), with points a game at least this (1). */
  poorRecord: number;
  fatMargin: number;
  /** `will_slip`, `will_climb`: the win share above or below what the points say (0.1, about a game and a half of 17). */
  luckShare: number;
  /** Exponent of the points rule (points scored and allowed to an expected win share; 2.37 is football's usual one). */
  pointsPower: number;
  /** His character, drawn once for a franchise and kept for good: the age he starts to worry at (moved by position as the league's own ageing is, `POSITION_AGE_SHIFT`)... */
  worryAges: readonly number[];
  /** ...the seasons he waits before giving up on a man... */
  patience: readonly number[];
  /** ...and how far his interest in each kind of take leans, up or down (0.3 = 30%). */
  lean: number;
}

export const DEFAULT_TAKE_CONFIG: TakeConfig = {
  worth: {
    deal_too_long: 0.9, deal_will_pay: 0.3, pick_will_start: 0.55, wont_start: 0.8, will_keep_job: 0.4, wont_be_same: 0.75,
    best_behind: 0.8, next_step: 0.75, hot_start: 0.6, playoffs_yes: 0.65, playoffs_no: 0.65, run_ends: 0.6, slide_ends: 0.6, record_flatters: 0.85, better_than_record: 0.85, will_slip: 0.6, will_climb: 0.6,
  },
  maxOpen: 5, maxOpenDoubts: 3, maxSame: 1, gapWeeks: 4, sayBy: 2, sameManYears: 2, leastWeight: 0.3,
  starterShare: 0.5, hurtShare: 0.5,
  longDeal: 3, lateRound: 4, earlyRound: 2, earlyYears: 2, provesIn: 2,
  peakRank: 5, backIn: 2, topRank: 10, youngAge: 25, risingBy: 0.15, near: { py: 2800, ry: 1200, cy: 950, sk: 9, ik: 3, tk: 120 }, risesIn: 2,
  firstLook: 4, goodStart: 3, badStart: 1, hotGames: 2, hotBy: 4, hotStats: ['ry', 'cy'], runOf: 4, runNext: 2,
  seenShare: 0.4, leftShare: 0.3, goodRecord: 0.6, thinMargin: 1, poorRecord: 0.45, fatMargin: 1,
  luckShare: 0.1, pointsPower: 2.37,
  worryAges: [29, 30, 31], patience: [2, 3], lean: 0.3,
};

/** What is kept between weeks: his takes, and the last moment they were held against the facts. */
export interface TakeState { takes: Take[]; through: When | null }
export const noTakes = (): TakeState => ({ takes: [], through: null });

/** A take nothing could settle: he was hurt or gone before the answer came, or a season it hung on was never recorded. */
export interface Dropped { take: Take; when: When; why: 'hurt' | 'gone' | 'unknown'; by: string[] }

/** His lasting character, from the franchise's seed: it moves only what he notices and when he judges. */
export interface Temper { worryAge: number; patience: number; interest: Readonly<Record<TakeKind, number>> }

export function temperOf(seed: number, cfg: TakeConfig = DEFAULT_TAKE_CONFIG): Temper {
  const roll = (...label: string[]): number => deriveSeed(seed, 'writer', ...label) % 1000 / 999;
  const pick = (from: readonly number[], label: string): number => from[Math.min(from.length - 1, Math.floor(roll(label) * from.length))]!;
  const interest = Object.fromEntries(TAKE_KINDS.map((k) => [k, 1 + cfg.lean * (2 * roll('interest', k) - 1)])) as Record<TakeKind, number>;
  return { worryAge: pick(cfg.worryAges, 'worry'), patience: pick(cfg.patience, 'patience'), interest };
}

export const compareWhen = (a: When, b: When): number => a.year - b.year || a.week - b.week;

const num = (f: Fact, key: string): number | undefined => { const v = f.data[key]; return typeof v === 'number' ? v : undefined; };
const winShare = (w: number, l: number, t: number): number => (w + t / 2) / Math.max(1, w + l + t);
const PLAYOFFS = 100;

/** One step's view of the facts: this moment's, and all up to it. */
interface Desk { now: readonly Fact[]; all: readonly Fact[]; when: When; cfg: TakeConfig; temper: Temper; takes: readonly Take[] }

const isAbout = (f: Fact, id: PlayerId | null): boolean => id !== null && f.players[0] === id;
const recordIn = (f: Fact): [number, number, number] => [num(f, 'w') ?? 0, num(f, 'l') ?? 0, num(f, 't') ?? 0];
const played = (r: readonly [number, number, number]): number => r[0] + r[1] + r[2];
const share = (f: Fact, of: string): number => (num(f, of) ?? 0) / Math.max(1, num(f, 'of') ?? 0);
/** Did a season he is remembered for (`player_season`) have him in the job? */
const hadJob = (d: Desk, f: Fact | undefined): boolean => !!f && share(f, 'starts') >= d.cfg.starterShare;
const seasonsOf = (d: Desk, id: PlayerId): Fact[] => d.all.filter((f) => f.kind === 'player_season' && isAbout(f, id));

/** Was he out hurt for much of season `y`, as far as the facts say (games missed at each return, weeks out from each injury)? */
function wasHurt(d: Desk, id: PlayerId, y: number, games: number): boolean {
  const his = d.all.filter((f) => isAbout(f, id) && f.when.year === y && f.when.week < PLAYOFFS);
  const lastWeek = Math.max(0, ...d.all.filter((f) => f.kind === 'game' && f.when.year === y && f.when.week < PLAYOFFS).map((f) => f.when.week));
  const out = his.filter((f) => f.kind === 'injury').reduce((a, f) => { const left = Math.max(0, lastWeek - f.when.week); return a + Math.min(left, f.data['seasonEnding'] === true ? left : num(f, 'weeks') ?? 0); }, 0);
  const missed = Math.max(out, ...his.filter((f) => f.kind === 'return').map((f) => num(f, 'missed') ?? 0));
  return missed >= d.cfg.hurtShare * games;
}

// --- settling ------------------------------------------------------------------------------------------------------

type Verdict = { right: boolean; by: Fact } | { drop: Dropped['why']; by: Fact | null } | null;

/** What this moment's facts say about a take, or null while it is still open. */
function verdict(t: Take, d: Desk): Verdict {
  const by = Number(t.test['by']), season = d.now.find((f) => f.kind === 'season');
  if (season) {
    const v = t.about === null ? teamVerdict(t, season, by) : manVerdict(t, d, season, by);
    // "He never did" can only be said when every season since was recorded.
    if (v && 'right' in v) for (let y = t.made.year; y < season.when.year; y++) {
      if (!(y === t.made.year && t.made.week >= PLAYOFFS) && !d.all.some((f) => f.kind === 'season' && f.when.year === y)) return { drop: 'unknown', by: null };
    }
    if (v) return v;
  }
  // In or out is known when the regular season ends.
  const berth = t.kind === 'playoffs_yes' || t.kind === 'playoffs_no' ? d.now.find((f) => f.kind === 'playoffs' && f.when.year === by) : undefined;
  if (berth) return { right: (berth.data['made'] === true) === (t.kind === 'playoffs_yes'), by: berth };
  if (t.kind === 'run_ends' || t.kind === 'slide_ends') return runVerdict(t, d, by);
  const went = d.now.find((f) => (f.kind === 'left' || f.kind === 'retired') && isAbout(f, t.about));
  if (went) {
    if (went.data['way'] === 'traded' || (RANKED.has(t.kind) && went.kind === 'left')) return { drop: 'gone', by: went };
    return { right: DOUBTS.has(t.kind), by: went };
  }
  return d.when.year > by ? { drop: 'unknown', by: null } : null;
}

/** The last word of year `y` on his job, when it changed hands: the fact that gave it to him, or took it away. */
const jobNews = (d: Desk, id: PlayerId, y: number): Fact | undefined =>
  d.all.filter((f) => f.when.year === y && f.when.week < PLAYOFFS && isAbout(f, id) && (f.kind === 'won_job' || f.kind === 'lost_job')).at(-1);

/**
 * At a season's end. A man has a job here when he started half the games, or took one and still held it at the end:
 * the column prints a job won in week 17, so an opinion about his job can't be settled as if it never was.
 * No `player_season` means he never started a game in it (facts.ts). */
function manVerdict(t: Take, d: Desk, season: Fact, by: number): Verdict {
  const y = season.when.year, last = y >= by, kind = t.kind as TakeKind;
  const his = d.now.find((f) => f.kind === 'player_season' && isAbout(f, t.about)), starter = hadJob(d, his), news = jobNews(d, t.about!, y);
  const took = !starter && news?.kind === 'won_job' ? news : undefined, lost = starter && news?.kind === 'lost_job' && news.when.week > 0 ? news : undefined, job = starter || took !== undefined;
  const hurt = !starter && wasHurt(d, t.about!, y, played(recordIn(season)));
  const lastWord = (right: boolean): Verdict => (!last ? null : hurt ? { drop: 'hurt', by: his ?? season } : { right, by: his ?? season });
  switch (kind) {
    // These hang on one year alone.
    case 'deal_too_long': case 'wont_be_same': return job ? (last ? { right: false, by: took ?? his! } : null) : lastWord(true);
    case 'will_keep_job': return starter ? (last ? { right: true, by: his! } : null) : lastWord(false);
    // These can be answered early.
    case 'wont_start': return job ? { right: false, by: took ?? his! } : lastWord(true);
    case 'pick_will_start': return job ? { right: true, by: took ?? his! } : lastWord(false);
    case 'deal_will_pay': return lost ? { right: false, by: lost } : job ? lastWord(true) : hurt ? { drop: 'hurt', by: his ?? season } : { right: false, by: his ?? season };
    case 'next_step': {
      if (his && his.data['st'] !== t.test['st']) return last ? { drop: 'unknown', by: his } : null;
      if (his && his.data['st'] === t.test['st'] && (num(his, 'n') ?? 0) > Number(t.test['n'])) return { right: true, by: his };
      return last && !his && !hurt ? { drop: 'unknown', by: season } : lastWord(false);
    }
    case 'hot_start': case 'best_behind': {
      // His year was told by another number (he changed position): nobody can say where he stood in this one.
      if (his && his.data['st'] !== t.test['st']) return last ? { drop: 'unknown', by: his } : null;
      const rank = his && his.data['st'] === t.test['st'] ? num(his, 'rank') : undefined, up = rank !== undefined && rank <= Number(t.test['top']);
      if (up) return { right: false, by: his! };
      // Without a season to read there is no saying where he stood.
      return last && !his && !hurt ? { drop: 'unknown', by: season } : lastWord(true);
    }
    default: return null;
  }
}

/** The next few games, one at a time: the first that breaks the run settles it, or the last that doesn't. */
function runVerdict(t: Take, d: Desk, by: number): Verdict {
  if (d.when.year > by || d.when.week >= PLAYOFFS) return { drop: 'unknown', by: null };
  const g = d.now.find((f) => f.kind === 'game');
  if (!g) return null;
  const [w, l, tie] = recordIn(g), since = played([w, l, tie]) - Number(t.test['w']) - Number(t.test['l']) - Number(t.test['t']);
  if (t.kind === 'run_ends' ? l > Number(t.test['l']) : w > Number(t.test['w'])) return { right: true, by: g };
  return since >= Number(t.test['next']) ? { right: false, by: g } : null;
}

function teamVerdict(t: Take, season: Fact, by: number): Verdict {
  if (season.when.year !== by) return null;
  const [w, l, tie] = recordIn(season), [w0, l0] = [Number(t.test['w']), Number(t.test['l'])];
  switch (t.kind as TakeKind) {
    case 'playoffs_yes': case 'playoffs_no': return { right: (season.data['playoffs'] === true) === (t.kind === 'playoffs_yes'), by: season };
    case 'record_flatters': return { right: 2 * (l - l0) >= Number(t.test['left']), by: season };
    case 'better_than_record': return { right: 2 * (w - w0) >= Number(t.test['left']), by: season };
    case 'will_slip': return { right: w + tie / 2 <= Number(t.test['earned']), by: season };
    case 'will_climb': return { right: w + tie / 2 >= Number(t.test['earned']), by: season };
    default: return null;
  }
}

// --- forming an opinion ----------------------------------------------------------------------------------------------

/** `size`: how big it is beside the moment's other ideas of its sort, 0 to 1 (a deal: its money against the biggest). */
interface Idea { size?: number; kind: TakeKind; about: PlayerId | null; because: Fact[]; test: Record<string, string | number> }

/** What there is to have an opinion on: this moment's facts and, early in the year, the summer's and last season's. */
function onHisMind(d: Desk): Fact[] {
  const { year, week } = d.when;
  if (week > d.cfg.sayBy) return [...d.now];
  return [...d.now, ...d.all.filter((f) => (f.when.year === year && f.when.week === 0 && week > 0) || (f.when.year === year - 1 && f.when.week >= PLAYOFFS && (f.kind === 'player_season' || f.kind === 'season')))];
}

/** Has the summer already changed what last season said of him: gone, or a job won or lost? */
const overtaken = (d: Desk, id: PlayerId): boolean =>
  d.all.some((f) => f.when.year === d.when.year && isAbout(f, id) && ['left', 'retired', 'won_job', 'lost_job'].includes(f.kind));

/** Every opinion the facts on his mind support; `sayOne` picks from them. */
function ideas(d: Desk): Idea[] {
  const out: Idea[] = [];
  for (const f of onHisMind(d)) {
    const id = f.players[0], old = f.when.year < d.when.year;
    if (f.kind === 'game') out.push(...recordIdeas(d, f), ...startIdeas(d, f), ...runIdeas(d, f));
    else if (f.kind === 'season') out.push(...luckIdeas(d, f));
    else if (id && !(old && overtaken(d, id)) && !(d.when.week > 0 && f.when.week !== d.when.week && moved(d, id))) {
      out.push(...manIdeas(d, f, id).filter((i) => (i.kind === 'wont_start' ? !old || here(d, id) : f.weight >= d.cfg.leastWeight)));
    }
  }
  const most = Math.max(1, ...out.map((i) => Number(i.test['apy'] ?? 0)));
  return out.map((i) => (i.test['apy'] === undefined ? i : { ...i, size: Number(i.test['apy']) / most }));
}

/** A year's regular-season facts of one kind so far. */
const seen = (d: Desk, kind: string, y: number): Fact[] => d.all.filter((g) => g.kind === kind && g.when.year === y && g.when.week > 0 && g.when.week < PLAYOFFS);

/** Have the first weeks already answered, or changed, what the summer said of him? */
const moved = (d: Desk, id: PlayerId): boolean =>
  d.all.some((f) => f.when.year === d.when.year && f.when.week > 0 && isAbout(f, id) && ['left', 'first_start', 'stand_in', 'won_job', 'lost_job', 'injury'].includes(f.kind));
/** Is he on the team this summer? A backup who goes leaves no fact, so only the list of men (`roster`, parts.ts) can say. */
const here = (d: Desk, id: PlayerId): boolean => d.now.some((f) => f.kind === 'roster' && f.players.includes(id));

function manIdeas(d: Desk, f: Fact, id: PlayerId): Idea[] {
  const { cfg, temper } = d, y = f.when.year, age = num(f, 'age') ?? 0, worry = temper.worryAge + (POSITION_AGE_SHIFT[f.data['pos'] as Position] ?? 0), old = age >= worry;
  const idea = (kind: TakeKind, because: Fact[], test: Idea['test']): Idea[] => [{ kind, about: id, because, test: { ...test, age: kind === 'best_behind' ? age + d.when.year - y : age } }];
  switch (f.kind) {
    case 'kept': case 'signed': {
      const years = num(f, 'years') ?? 0, apy = num(f, 'apy') ?? 0, by = y + years - 1;
      if (years < cfg.longDeal || f.data['starts'] !== true) return [];
      if (old) return idea('deal_too_long', [f], { by, years, apy, age_then: age + years - 1 });
      return age + years - 1 < worry ? idea('deal_will_pay', [f], { by, years, apy }) : [];
    }
    case 'drafted': {
      const round = num(f, 'round') ?? 99;
      // One who starts at once leaves nothing to wonder about.
      return round <= cfg.earlyRound && f.data['starts'] !== true ? idea('pick_will_start', [f], { by: y + cfg.earlyYears - 1, round, pick: num(f, 'pick') ?? 0 }) : [];
    }
    case 'won_job': {
      const waited = num(f, 'seasons') ?? 0;
      return f.data['summer'] === true && waited > 0 && !old && f.data['how'] === 'drafted' && (num(f, 'round') ?? 0) >= cfg.lateRound ? idea('will_keep_job', [f], { by: y, waited, round: num(f, 'round')!, slot: String(f.data['slot'] ?? '') }) : [];
    }
    case 'injury': {
      const before = seasonsOf(d, id).find((g) => g.when.year === y - 1);
      return f.data['seasonEnding'] === true && old && before && hadJob(d, before) ? idea('wont_be_same', [before, f], { by: y + 1 }) : [];
    }
    case 'big_game': {
      // Only the number his season will be told by can be held against him then (a back's catches can't).
      const main = DEFAULT_FACTS_CONFIG.statsOf[f.data['pos'] as Position]?.[0];
      if (main !== undefined && f.data['st'] !== main) return [];
      const st = f.data['st'], early = seen(d, 'big_game', y).filter((g) => isAbout(g, id) && g.data['st'] === st), last = seasonsOf(d, id).find((g) => g.when.year === y - 1);
      if (f.when.week > cfg.hotBy || early.length !== cfg.hotGames || !(cfg.hotStats as readonly unknown[]).includes(st) || (last && last.data['rank'] !== undefined)) return [];
      return idea('hot_start', [...early], { by: y, week: f.when.week, top: cfg.topRank, st: String(st) });
    }
    case 'player_season': return seasonIdeas(d, f, id, idea, old);
    default: return [];
  }
}

/** What a man's season just finished says about the next ones. */
function seasonIdeas(d: Desk, f: Fact, id: PlayerId, idea: (k: TakeKind, because: Fact[], test: Idea['test']) => Idea[], old: boolean): Idea[] {
  const { cfg, temper } = d, y = f.when.year, his = seasonsOf(d, id), st = f.data['st'], rank = num(f, 'rank'), n = num(f, 'n') ?? 0, prev = num(f, 'prev');
  if (wasHurt(d, id, y, num(f, 'of') ?? 0)) return [];
  const waited = (num(f, 'seasons') ?? 0) + 1;
  if (f.data['how'] === 'drafted' && (num(f, 'round') ?? 0) > cfg.earlyRound && waited >= temper.patience && !his.some((g) => hadJob(d, g)) && !d.all.some((g) => g.kind === 'won_job' && isAbout(g, id))) {
    // Never the starter, only if every one of his seasons here was recorded.
    const seen = Array.from({ length: waited }, (_, i) => y - i).every((x) => d.all.some((g) => g.kind === 'season' && g.when.year === x));
    return seen ? idea('wont_start', his, { by: y + cfg.provesIn, waited, round: num(f, 'round') ?? 0 }) : [];
  }
  if (typeof st !== 'string' || !hadJob(d, f)) return [];
  if (old && rank === undefined) {
    const best = his.filter((g) => g.data['st'] === st && num(g, 'rank') !== undefined).sort((a, b) => num(a, 'rank')! - num(b, 'rank')! || b.when.year - a.when.year)[0];
    const peak = best && num(best, 'rank')!;
    return best && peak! <= cfg.peakRank ? idea('best_behind', [best, f], { by: y + cfg.backIn, top: cfg.topRank, peak: peak!, peak_year: best.when.year, st, n }) : [];
  }
  if (rank === undefined && (num(f, 'age') ?? 99) <= cfg.youngAge && prev !== undefined && prev > 0 && n >= (cfg.near[st as StatKey] ?? Infinity) && n >= prev * (1 + cfg.risingBy)) {
    return idea('next_step', [f], { by: y + cfg.risesIn, st, n, prev });
  }
  return [];
}

/** The first month: who makes the playoffs, when that would be news. */
function startIdeas(d: Desk, f: Fact): Idea[] {
  const { cfg } = d, [w, l, t] = recordIn(f), games = seen(d, 'game', f.when.year), last = d.all.filter((g) => g.kind === 'season').at(-1);
  if (f.when.week >= PLAYOFFS || w + l + t !== cfg.firstLook || games.length !== cfg.firstLook) return [];
  const test = { by: f.when.year, games: cfg.firstLook, w, l, t }, was = last?.data['playoffs'];
  if (w >= cfg.goodStart && was !== true) return [{ kind: 'playoffs_yes', about: null, because: games, test }];
  if (w <= cfg.badStart && was !== false) return [{ kind: 'playoffs_no', about: null, because: games, test }];
  return [];
}

/** A run just grown long enough to doubt, with enough of the season left to see. */
function runIdeas(d: Desk, f: Fact): Idea[] {
  const { cfg } = d, year = f.when.year, streak = d.now.find((g) => g.kind === 'streak' && g.data['over'] !== true), last = d.all.filter((g) => g.kind === 'season').at(-1);
  const [w, l, t] = recordIn(f);
  if (!streak || !last || num(streak, 'n') !== cfg.runOf || f.when.week >= PLAYOFFS || played(recordIn(last)) - (w + l + t) < cfg.runNext) return [];
  return [{ kind: streak.data['won'] === true ? 'run_ends' : 'slide_ends', about: null, because: [streak, f], test: { by: year, n: cfg.runOf, next: cfg.runNext, w, l, t } }];
}

/** In season: does the record say more, or less, than the points do? Only when every game so far is in the facts. */
function recordIdeas(d: Desk, f: Fact): Idea[] {
  const { cfg } = d, last = d.all.filter((g) => g.kind === 'season').at(-1);
  if (!last || f.when.week >= PLAYOFFS) return [];
  const [w, l, t] = recordIn(f), n = w + l + t, whole = played(recordIn(last)), left = whole - n;
  const games = seen(d, 'game', f.when.year);
  if (games.length !== n || n < cfg.seenShare * whole || left < cfg.leftShare * whole) return [];
  const points = games.reduce((a, g) => a + (num(g, 'us') ?? 0) - (num(g, 'them') ?? 0), 0), wins = winShare(w, l, t);
  const test = { by: f.when.year, w, l, t, points, left };
  if (wins >= cfg.goodRecord && points / n <= cfg.thinMargin) return [{ kind: 'record_flatters', about: null, because: games, test }];
  if (wins <= cfg.poorRecord && points / n >= cfg.fatMargin) return [{ kind: 'better_than_record', about: null, because: games, test }];
  return [];
}

/** At a season's end: wins the points didn't earn, or earned and didn't get, seldom come twice. */
function luckIdeas(d: Desk, f: Fact): Idea[] {
  const { cfg } = d, [w, l, t] = recordIn(f), pf = num(f, 'pf') ?? 0, pa = num(f, 'pa') ?? 0;
  if (!pf && !pa) return [];
  const due = pf ** cfg.pointsPower / (pf ** cfg.pointsPower + pa ** cfg.pointsPower), luck = winShare(w, l, t) - due;
  const test = { by: f.when.year + 1, w, l, t, points: pf - pa, earned: Math.round(due * (w + l + t)) };
  // A good team that should have been better still, or a bad one worse, is no story.
  if (Math.abs(luck) < cfg.luckShare || (luck > 0) !== (w > l)) return [];
  return [{ kind: luck > 0 ? 'will_slip' : 'will_climb', about: null, because: [f], test }];
}

/** At most one new take: the one most worth saying, if he has room for it and hasn't said enough about this man. */
function sayOne(d: Desk): Take | null {
  const { cfg, temper, when, takes } = d;
  const open = takes.filter((t) => !t.settled), latest = takes.at(-1);
  if (latest && latest.made.year === when.year && when.week - latest.made.week < cfg.gapWeeks && latest.made.week < 100) return null;
  const long = open.filter((t) => Number(t.test['by']) > when.year);
  const full = long.length >= cfg.maxOpen, doubtsFull = long.filter((t) => DOUBTS.has(t.kind)).length >= cfg.maxOpenDoubts;
  const allowed = (i: Idea): boolean => {
    const doubt = DOUBTS.has(i.kind);
    const lasts = Number(i.test['by']) > when.year;
    if (cfg.worth[i.kind] <= 0 || (lasts && (full || (doubt && doubtsFull))) || open.filter((t) => t.kind === i.kind).length >= cfg.maxSame) return false;
    const before = takes.filter((t) => t.about === i.about);
    if (i.about === null) return !before.some((t) => !t.settled);
    // One opinion a man at a time, not too often, and nobody who has proved a doubt wrong is doubted again.
    return !before.some((t) => !t.settled || when.year - t.made.year < cfg.sameManYears || (doubt && t.settled.right === false && DOUBTS.has(t.kind)));
  };
  const score = (i: Idea): number => cfg.worth[i.kind] * temper.interest[i.kind] * (0.5 + 0.5 * Math.max(...i.because.map((f) => f.weight))) * (0.5 + 0.5 * (i.size ?? 1));
  const best = ideas(d).filter(allowed).map((i) => ({ i, s: score(i), id: `take:${i.kind}:${i.about ?? 'team'}:${when.year}.${when.week}` }))
    .sort((a, b) => b.s - a.s || (a.id < b.id ? -1 : 1))[0];
  if (!best) return null;
  return { id: best.id, made: { ...when }, kind: best.i.kind, because: [...new Set(best.i.because.map((f) => f.id))], about: best.i.about, test: best.i.test, settled: null };
}

// --- the season goes by ------------------------------------------------------------------------------------------------

/**
 * His takes after everything up to `until`: each moment with facts in turn, first the open takes held against them,
 * then at most one new one. `facts` are the franchise's (any order; only `team`'s are read). Those up to `state.through`
 * are only looked back on; without them he notices less and drops a take he can't be sure of.
 */
export function takesThrough(state: TakeState, facts: readonly Fact[], until: When, team: TeamId, seed: number, cfg: TakeConfig = DEFAULT_TAKE_CONFIG): TakeState & { dropped: Dropped[] } {
  const temper = temperOf(seed, cfg);
  const mine = facts.filter((f) => f.team === team && compareWhen(f.when, until) <= 0)
    .sort((a, b) => compareWhen(a.when, b.when) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const dropped: Dropped[] = [];
  let takes = [...state.takes], through = state.through;
  for (let i = 0; i < mine.length;) {
    const when = mine[i]!.when;
    let end = i;
    while (end < mine.length && compareWhen(mine[end]!.when, when) === 0) end++;
    if (!through || compareWhen(when, through) > 0) {
      const d: Desk = { now: mine.slice(i, end), all: mine.slice(0, end), when, cfg, temper, takes };
      takes = takes.flatMap((t) => {
        if (t.settled) return [t];
        const v = verdict(t, d);
        if (!v) return [t];
        if ('right' in v) return [{ ...t, settled: { when: { ...when }, right: v.right, by: [v.by.id] } }];
        dropped.push({ take: t, when: { ...when }, why: v.drop, by: v.by ? [v.by.id] : [] });
        return [];
      });
      const said = sayOne({ ...d, takes });
      if (said) takes = [...takes, said];
      through = { ...when };
    }
    i = end;
  }
  return { takes, through, dropped };
}

// --- owning up -----------------------------------------------------------------------------------------------------------

/** A settled take beside the line that was really printed. `years`: how long ago he wrote it. */
export interface OwnedUp { take: Take; line: string; printed: When; right: boolean; years: number }

/** The words a take first ran with, from the columns themselves. */
export function printedLine(take: Take, columns: readonly Column[]): { line: string; printed: When } | null {
  for (const c of columns) {
    if (compareWhen(c.when, take.made) < 0) continue;
    const item = [c.headline, ...c.items].find((i) => i.take === take.id);
    if (item) return { line: item.text, printed: c.when };
  }
  return null;
}

/** A settled take to own up to, right or wrong; null while it is open, or when it never ran. */
export function ownUp(take: Take, columns: readonly Column[]): OwnedUp | null {
  const p = take.settled && printedLine(take, columns);
  // The line must have run before the answer was known.
  if (!take.settled || !p || compareWhen(p.printed, take.settled.when) >= 0) return null;
  return { take, line: p.line, printed: p.printed, right: take.settled.right, years: take.settled.when.year - p.printed.year };
}

/** Forgets the takes that never ran, so he is only ever held to what a reader saw. Call it once a moment's column is made. */
export const onlyPrinted = (state: TakeState, columns: readonly Column[]): TakeState => ({ ...state, takes: state.takes.filter((t) => printedLine(t, columns) !== null) });

/** How he has done so far, counted from what ran and settled. */
export function takeRecord(takes: readonly Take[]): { right: number; wrong: number; open: number } {
  const done = takes.filter((t) => t.settled);
  const right = done.filter((t) => t.settled!.right).length;
  return { right, wrong: done.length - right, open: takes.length - done.length };
}
