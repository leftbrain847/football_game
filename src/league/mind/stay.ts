/**
 * A man has a say when his contract ends (J, 2026-12-29: who a man is "impacts decisions - not on field play. And the
 * user should be able to understand the impacts."). When a team wants him back he weighs true facts: how long he has
 * been here, how much this team won, whether he starts, how late it is in his career, how good he is. Loyalty says how
 * much his years here count; ambition how much the winning, the job and the money count. Each reason is a share of his
 * price in percent; the shares add up to what he asks over or under the market, and a man who would need more than any
 * team pays over the market (`leaveAt`) leaves for free agency instead. The same rules for every team.
 *
 * Pure. Nothing here touches a snap or a rating. Off, nothing calls it: every re-signing is as it was before 2026-12-30.
 */
import { playerCareer } from '../../franchise/career/record';
import type { PersonalityKey } from '../../franchise/config';
import { marketValue, percentileOf, type ContractConfig, type Market } from '../../franchise/contracts';
import { DEPTH_SLOT_SPECS, type DepthSlot } from '../../franchise/depth';
import { ageOf, overall } from '../../franchise/player';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import type { CareerTotals } from '../history';
import { unpackTx, type Ledger } from '../transactions';

export interface StayConfig {
  /** The one switch. Off: re-signing, free agency and the save are what they were before this existed. */
  enabled: boolean;
  /**
   * All points are percent of his market price. The market is what a man with the usual ties takes, `usualYears` with a
   * team (a rookie deal's length); one here `fullYears` takes this much off for a loyalty of 100, and one who has just
   * come asks more, in proportion. Where the league's memory runs out short of the usual, he counts as the usual man.
   */
  yearsPoints: number;
  usualYears: number;
  fullYears: number;
  /** A winless season adds this for a man of ambition 100, an unbeaten one takes it off; an even record is nothing. */
  recordPoints: number;
  /** From this age the record counts this many points more, either way (few seasons left to win one). */
  lateAge: number;
  latePoints: number;
  /** Good enough to start on most teams and he sits here: this is added (ambition 100). */
  benchPoints: number;
  /** He starts here and would not on most teams: this comes off (ambition 100). */
  jobPoints: number;
  /** An ambition of 100 adds this for its own sake; `middle` (the usual man) adds nothing; less than that takes some off. */
  moneyPoints: number;
  middle: number;
  /** Every team wants the best at a position: the very best adds this, falling to nothing at percentile `starFrom`. */
  starPoints: number;
  starFrom: number;
  /** The most he ever takes off. */
  mostOff: number;
  /** The most any team pays over the market to keep a man: one who would need more leaves. */
  leaveAt: number;
}

export const DEFAULT_STAY_CONFIG: StayConfig = {
  enabled: true,
  yearsPoints: 20, usualYears: 4, fullYears: 8,
  recordPoints: 16, lateAge: 31, latePoints: 8,
  benchPoints: 14, jobPoints: 6,
  moneyPoints: 12, middle: 55,
  starPoints: 6, starFrom: 0.8,
  mostOff: 25, leaveAt: 12,
};

/** What he weighs, in the order it is told. */
export const STAY_REASONS = ['years', 'record', 'late', 'job', 'money', 'star'] as const;
/** What a team's word adds, after them (word.ts): there only while that switch is on. */
export const WORD_REASONS = ['promise', 'word', 'name'] as const;
export const ALL_REASONS = [...STAY_REASONS, ...WORD_REASONS] as const;
type WordReason = (typeof WORD_REASONS)[number];
export type StayReason = (typeof ALL_REASONS)[number];
type Reasons<T> = Record<(typeof STAY_REASONS)[number], T> & Partial<Record<WordReason, T>>;
export type StayPoints = Reasons<number>;

/** The two scores of his that count here, 0 to 100. */
export type StayMind = Pick<Record<PersonalityKey, number>, 'loyalty' | 'ambition'>;

/** What this team's word is worth to him (word.ts), only with that switch on. */
export interface StayWord {
  /** Promised a job: how much of it he believes (0 to 1); 0 when he wasn't. */
  start: number;
  /** Promised he won't be traded or cut: percent off his price at a loyalty of 100. */
  safe: number;
  /** Promises kept or broken to him, and what the team is known for: percent of his price. */
  him: number;
  name: number;
}

/** The true facts he weighs. */
export interface StayFacts {
  /** Seasons in a row with this team; `atLeast` when the league's memory goes no further back. */
  years: number;
  atLeast: boolean;
  /** The season just played (or so far). */
  won: number; lost: number; tied: number;
  /** First in a spot on offense or defense, or the kicker or punter. */
  starts: boolean;
  /** As good as the last starter at his position on more than half the teams (or a part-time starter here: his job counts neither way). */
  wouldStart: boolean;
  age: number;
  /** His place at his position, 0 to 1. */
  pct: number;
  word?: StayWord;
}

/** What he asks: each reason's points, their sum (held to `mostOff`), and whether he would rather leave. */
export interface StayAsk { points: StayPoints; total: number; leaves: boolean }

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** Every reason's points, for a man of this mind. Each is linear in one score, so a range of a score gives the range of the ask at its ends. */
export function stayPoints(f: StayFacts, mind: StayMind, cfg: StayConfig = DEFAULT_STAY_CONFIG): StayPoints {
  const loyal = mind.loyalty / 100, driven = mind.ambition / 100, games = f.won + f.lost + f.tied;
  const years = f.atLeast ? Math.max(f.years, cfg.usualYears) : f.years;
  // -1 unbeaten, 0 even (or nothing played), 1 winless.
  const losing = games ? (f.lost - f.won) / games : 0;
  const job = (starts: boolean): number => (f.wouldStart === starts ? 0 : (f.wouldStart ? cfg.benchPoints : -cfg.jobPoints) * driven);
  return {
    years: -cfg.yearsPoints * clamp((years - cfg.usualYears) / (cfg.fullYears - cfg.usualYears), -1, 1) * loyal,
    record: cfg.recordPoints * losing * driven,
    late: f.age >= cfg.lateAge ? cfg.latePoints * losing * driven : 0,
    job: job(f.starts),
    money: (cfg.moneyPoints * (mind.ambition - cfg.middle)) / (100 - cfg.middle),
    star: cfg.starPoints * clamp((f.pct - cfg.starFrom) / (1 - cfg.starFrom), 0, 1),
    // Promised a job, he weighs his place as if he had it, as far as he believes it.
    ...(f.word ? { promise: f.word.start * (job(true) - job(f.starts)) - f.word.safe * loyal, word: f.word.him, name: f.word.name } : {}),
  };
}

const sum = (p: StayPoints): number => ALL_REASONS.reduce((a, r) => a + (p[r] ?? 0), 0);

export function stayAsk(f: StayFacts, mind: StayMind, cfg: StayConfig = DEFAULT_STAY_CONFIG): StayAsk {
  const points = stayPoints(f, mind, cfg), raw = sum(points);
  return { points, total: Math.max(-cfg.mostOff, raw), leaves: raw > cfg.leaveAt };
}

/** His price a season with his ask on it (thousands), never under the minimum. */
export const askedPrice = (market: number, total: number, min: number): number => Math.max(min, Math.round((market * (1 + total / 100)) / 5) * 5);

// ---- before: what you can know of it ----

/** What you know of a score: a range. Not known at all: 0 to 100. */
export interface Range { lo: number; hi: number }
export type KnownMind = Partial<Record<PersonalityKey, Range>>;

export interface StayRange {
  /** Each reason's points from the least to the most it can be, by what you know of him. */
  points: Reasons<Range>;
  total: Range;
  leaves: 'no' | 'maybe' | 'yes';
}

/** What he would ask if he stays, by what you know of him: never the true scores, so a preview gives nothing away. Never more than any team pays: past that he leaves. */
export function stayRange(f: StayFacts, known: KnownMind = {}, cfg: StayConfig = DEFAULT_STAY_CONFIG): StayRange {
  const all: Range = { lo: 0, hi: 100 }, l = known.loyalty ?? all, a = known.ambition ?? all;
  const ends = [l.lo, l.hi].flatMap((loyalty) => [a.lo, a.hi].map((ambition) => stayAsk(f, { loyalty, ambition }, cfg)));
  const over = (xs: number[]): Range => ({ lo: Math.min(...xs), hi: Math.max(...xs) });
  const points = Object.fromEntries(ALL_REASONS.filter((r) => ends[0]!.points[r] !== undefined).map((r) => [r, over(ends.map((e) => e.points[r] ?? 0))])) as StayRange['points'];
  const n = ends.filter((e) => e.leaves).length;
  const total = over(ends.map((e) => e.total)), stays = n < ends.length;
  return { points, total: stays ? { lo: total.lo, hi: Math.min(total.hi, cfg.leaveAt) } : total, leaves: n === 0 ? 'no' : n === ends.length ? 'yes' : 'maybe' };
}

// ---- the facts ----

/** What the facts are read from: the world as the season ended (or stands), and that season's records. */
export interface StaySource {
  franchise: FranchiseState;
  careers?: Readonly<Record<PlayerId, CareerTotals>>;
  ledger?: Ledger;
  /** The season just played, or being played. */
  season: number;
  records: Readonly<Record<TeamId, { w: number; l: number; t: number }>>;
  /** Starters a team has at each position (`AiTradeConfig.starters`). */
  starters: Readonly<Record<string, number>>;
  /** What a team's word is worth to a man (word.ts). Absent: that switch is off. */
  word?: (id: PlayerId, team: TeamId) => StayWord;
}

const special = (slot: DepthSlot): boolean => slot === 'KR' || slot === 'PR';
/** Spots a team fields only some of the time: first here is a real job, but not one of the starting spots counted at the position. */
const PART_TIME: ReadonlySet<DepthSlot> = new Set<DepthSlot>(['RB2', 'Y2', 'NB']);

/** Everyone first in a spot on his team's depth chart (returners aside): `full`, a starting spot; `any`, a part-time one too. */
export function startersOf(state: FranchiseState): { full: Set<PlayerId>; any: Set<PlayerId> } {
  const full = new Set<PlayerId>(), any = new Set<PlayerId>();
  for (const c of Object.values(state.depthCharts)) for (const slot of Object.keys(DEPTH_SLOT_SPECS) as DepthSlot[]) { const id = c.slots[slot]?.[0]; if (!id || special(slot)) continue; any.add(id); if (!PART_TIME.has(slot)) full.add(id); }
  return { full, any };
}

/**
 * Seasons in a row with his team, read off what the league keeps (transactions.ts, the newest few seasons): the last
 * year he joined it (a trade the person made is in his career, not a row), or the last opening depth chart elsewhere.
 * Nothing says otherwise in all of it: at least that long, and as long as his whole career if it was all here.
 */
export function yearsHere(src: Pick<StaySource, 'ledger' | 'careers' | 'season'> & { franchise?: FranchiseState }): (id: PlayerId, team: TeamId) => { years: number; atLeast: boolean } {
  const joined = new Map<PlayerId, { year: number; team: TeamId }>(), elsewhere = new Map<PlayerId, [number, TeamId][]>(), kept = new Set<number>([src.season]);
  for (const s of src.ledger?.tx ?? []) {
    if (s.year > src.season) continue;
    kept.add(s.year);
    const left = new Map<PlayerId, TeamId>();
    for (const row of s.rows) {
      const t = unpackTx(s.year, row);
      if ((t.kind === 'expire' || t.kind === 'release') && t.from) left.set(t.player, t.from);
      // Let go and signed again the same summer: he never left.
      else if (t.team && (t.kind === 'draft' || t.kind === 'trade' || (t.kind === 'sign' && left.get(t.player) !== t.team))) joined.set(t.player, { year: s.year, team: t.team });
    }
  }
  for (const d of src.ledger?.depth ?? []) {
    if (d.year > src.season) continue;
    kept.add(d.year);
    for (const [t, slots] of Object.entries(d.charts)) for (const id of new Set(Object.values(slots).flat())) elsewhere.set(id, [...(elsewhere.get(id) ?? []), [d.year, t]]);
  }
  return (id, team) => {
    // The first season he can have been here in, by each record.
    let from = -Infinity;
    const j = joined.get(id);
    if (j) from = j.team === team ? j.year : j.year + 1;
    if (src.franchise) for (const m of playerCareer(src.franchise, id).m) if (m.k === 'traded' && m.y <= src.season) from = Math.max(from, m.to === team ? m.y : m.y + 1);
    for (const [y, t] of elsewhere.get(id) ?? []) if (t !== team) from = Math.max(from, y + 1);
    if (from > -Infinity) return { years: Math.max(1, src.season - from + 1), atLeast: false };
    // Seasons he only kicked in don't count here: they weren't on record when these odds were settled.
    const all = src.careers?.[id], c = all?.field ? (all.field.seasons ? all.field : undefined) : all, one = !!c && c.teams.every((t) => t === team);
    // His career takes in a season only once it is over: one still being played is a season here too.
    const seen = c ? c.seasons + (c.last >= src.season ? 0 : 1) : 0, exp = src.franchise?.players[id]?.experience;
    // More seasons as a pro, this one included, than the league has seen of him: he was here (or somewhere) before its records began.
    return one ? { years: Math.max(kept.size, seen), atLeast: exp !== undefined && exp + 1 > seen } : { years: kept.size, atLeast: true };
  };
}

/** The facts for any man of a team; `year` is the season his new deal would start. */
export function stayFacts(src: StaySource, year: number): (p: Player, team: TeamId, market: Market) => StayFacts {
  const years = yearsHere(src), starting = startersOf(src.franchise), f = src.franchise;
  // Each team's last starter at each position, as the season stood, by the market's own worth.
  let priced: Market | null = null, bars = new Map<string, number[]>();
  const barsFor = (market: Market): Map<string, number[]> => {
    if (market === priced) return bars;
    const worth = market.worth ?? overall, out = new Map<string, number[]>();
    for (const r of Object.values(f.rosters)) {
      const by = new Map<string, number[]>();
      for (const id of [...r.active, ...r.reserve]) { const p = f.players[id]; if (p) by.set(p.position, [...(by.get(p.position) ?? []), worth(p)]); }
      for (const [pos, n] of Object.entries(src.starters)) { const v = (by.get(pos) ?? []).sort((a, b) => b - a)[n - 1] ?? -Infinity; out.set(pos, [...(out.get(pos) ?? []), v]); }
    }
    priced = market; bars = out;
    return out;
  };
  const better = (p: Player, market: Market): boolean => {
    const at = barsFor(market).get(p.position) ?? [], mine = (market.worth ?? overall)(p);
    // As good as the last starter there: on his own team that can be him, and it counts.
    return at.filter((v) => mine >= v).length > at.length / 2;
  };
  return (p, team, market) => {
    const r = src.records[team] ?? { w: 0, l: 0, t: 0 }, pct = percentileOf(market, p);
    return {
      ...years(p.id, team), won: r.w, lost: r.l, tied: r.t, age: ageOf(p, year), pct, starts: starting.any.has(p.id),
      wouldStart: (starting.any.has(p.id) && !starting.full.has(p.id)) || better(f.players[p.id] ?? p, market),
      ...(src.word ? { word: src.word(p.id, team) } : {}),
    };
  };
}

// ---- after: what he did, and why ----

/** `signed`: he stayed at his price; `left`: he would not stay; `noRoom`: he would have, but there was no room for his price; `letGo`: he would have, his staff wanted him, and the person let him go. Stored by place: new ones go on the end. */
export const STAY_OUTCOMES = ['signed', 'left', 'noRoom', 'letGo'] as const;
export type StayOutcome = (typeof STAY_OUTCOMES)[number];

export interface StayAnswer { player: PlayerId; team: TeamId; outcome: StayOutcome; market: number; asked: number; /** Seasons here, 0 when the league's memory can't say. */ years: number; points: StayPoints }
/** Stored: player, team, outcome, market and asked price (thousands), seasons here, then each reason's points in tenths (`STAY_REASONS`' order). */
export type StayRow = [string, string, number, number, number, number, ...number[]];
/** The newest summer's answers (`extra.stay`): written only with the switch on. */
export interface StayBook { year: number; rows: StayRow[] }

export function packAnswer(a: StayAnswer): StayRow {
  const points = ALL_REASONS.map((r) => Math.round((a.points[r] ?? 0) * 10) + 0);
  // The reasons a team's word gives are on the end, and only on a row that has one.
  while (points.length > STAY_REASONS.length && !points.at(-1)) points.pop();
  return [a.player, a.team, STAY_OUTCOMES.indexOf(a.outcome), a.market, a.asked, a.years, ...points];
}

export const unpackAnswer = (r: StayRow): StayAnswer => ({
  player: r[0], team: r[1], outcome: STAY_OUTCOMES[r[2]] ?? 'signed', market: r[3], asked: r[4], years: r[5],
  points: Object.fromEntries(ALL_REASONS.slice(0, Math.max(STAY_REASONS.length, r.length - 6)).map((k, i) => [k, Number(r[6 + i] ?? 0) / 10])) as StayPoints,
});

export function stayBookOf(state: FranchiseState): StayBook | null {
  const b = state.extra?.['stay'] as StayBook | undefined;
  return b && typeof b === 'object' && typeof b.year === 'number' && Array.isArray(b.rows) ? b : null;
}

export const withStayBook = (state: FranchiseState, year: number, answers: readonly StayAnswer[]): FranchiseState =>
  ({ ...state, extra: { ...state.extra, stay: { year, rows: answers.map(packAnswer) } satisfies StayBook } });

/** What the last summer's answers were for a team, in the order its staff made them (its best man first). */
export const answersOf = (state: FranchiseState, team: TeamId): StayAnswer[] => (stayBookOf(state)?.rows ?? []).filter((r) => r[1] === team).map(unpackAnswer);

/** Handed to `expireContracts` when the switch is on. */
export interface StayRules { cfg: StayConfig; facts: (p: Player, team: TeamId, market: Market) => StayFacts }

/** His price on the open market and what he would ask to stay. */
export function answerFor(p: Player, team: TeamId, year: number, market: Market, rules: StayRules, contracts: ContractConfig, min: number): { ask: StayAsk; market: number; asked: number; years: number } {
  const f = rules.facts(p, team, market), ask = stayAsk(f, p.personality, rules.cfg), open = marketValue(p, year, market, contracts);
  return { ask, market: open, asked: askedPrice(open, ask.total, min), years: f.atLeast ? 0 : f.years };
}
