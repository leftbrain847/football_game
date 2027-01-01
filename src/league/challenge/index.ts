/**
 * The Monthly Challenge: one bent league a month, the same for everyone (as the Daily Drive is one drive a day). The
 * month (`YYYY-MM`, the player's local month) seeds the bends (rule and body changes from `DEFAULT_CHALLENGE.bends`,
 * never two of one group), the question, the league and the team you run. You call the answer, start the league as a
 * new franchise (the bends applied from season 1 through the League setup's `applySetup`), sim, and the answer is
 * counted from the league's own history (`SeasonSummary`: the almanac's averages, starters, champions and leaders),
 * never estimated. Pure: the month comes in as text, the client stores the history.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { deriveSeed } from '../../franchise/seeds';
import { startFranchise } from '../../franchise/draft/start';
import type { FranchiseState } from '../../franchise/types';
import { generateLeague, type LeagueSpec } from '../../teams';
import { leadersIn, type SeasonSummary } from '../history';
import { rulesKey } from '../lab';
import { applySetup, setupRules } from '../lab/setup';
import type { RuleValue } from '../rulebook';
import { SANDBOX_PRESETS, tidySandbox, type SandboxSettings } from '../sandbox';
import { leagueOf } from '../saved';
import { DEFAULT_CHALLENGE, type ChallengeBend, type ChallengeConfig, type ChallengeMeasure, type ChallengeQuestion } from './config';

export * from './config';

const MONTH = /^(\d{4})-(\d{2})$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Whether the text is a month (`YYYY-MM`). */
export const isMonth = (m: string): boolean => { const x = MONTH.exec(m); return !!x && Number(x[2]) >= 1 && Number(x[2]) <= 12; };

/** A month for people: "Dec 2026". */
export function monthName(m: string): string {
  const x = MONTH.exec(m);
  return x ? `${MONTHS[Number(x[2]) - 1]} ${x[1]}` : m;
}

/** One answer you can call. */
export interface ChallengeChoice { id: string; label: string }

export interface Challenge {
  month: string;
  seed: number;
  bends: ChallengeBend[];
  question: ChallengeQuestion;
  /** The question's text with its season filled in. */
  text: string;
  choices: ChallengeChoice[];
  /** The franchise's seed and the league it plays in (the same for everyone this month). */
  franchiseSeed: number;
  /** The team you run: an index into the league's teams. */
  teamIndex: number;
}

/** A small seeded stream (mulberry32). */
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

/** The answers a measure can give, in order. */
export function choicesOf(m: ChallengeMeasure): ChallengeChoice[] {
  switch (m.kind) {
    case 'reaches': return [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }];
    case 'change': return [{ id: 'up', label: 'Up' }, { id: 'same', label: 'About the same' }, { id: 'down', label: 'Down' }];
    case 'starterWeight': return [{ id: 'heavier', label: 'Heavier' }, { id: 'same', label: 'About the same' }, { id: 'lighter', label: 'Lighter' }];
    case 'champions': {
      const out: ChallengeChoice[] = [];
      let lo = 1;
      for (const e of m.edges) { out.push({ id: `upTo${e}`, label: lo === 1 ? `${e} or fewer` : `${lo}–${e}` }); lo = e + 1; }
      out.push({ id: `atLeast${lo}`, label: `${lo} or more` });
      return out;
    }
    case 'leaderGroup': return [...m.groups.map((g) => ({ id: g.id, label: g.label })), { id: 'other', label: m.other }];
  }
}

/** The month's challenge for this config. Same month, same challenge. */
export function monthlyChallenge(month: string, cfg: ChallengeConfig = DEFAULT_CHALLENGE): Challenge {
  if (!isMonth(month)) throw new Error(`not a month: ${month}`);
  const seed = deriveSeed(cfg.salt, 'challenge', month);
  const r = stream(seed);
  // The bends: shuffled, then the first of each group until there are enough.
  const order = cfg.bends.map((b) => ({ b, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.b);
  const bends: ChallengeBend[] = [], groups = new Set<string>();
  for (const b of order) {
    if (bends.length >= cfg.bendsPerMonth) break;
    if (groups.has(b.group)) continue;
    groups.add(b.group);
    bends.push(b);
  }
  const ids = new Set(bends.map((b) => b.id));
  const open = cfg.questions.filter((q) => !(q.obviousWith ?? []).some((id) => ids.has(id)));
  const pool = open.length ? open : cfg.questions;
  const question = pool[Math.floor(r() * pool.length)]!;
  const franchiseSeed = deriveSeed(seed, 'franchise');
  const teams = generateLeague(deriveSeed(franchiseSeed, 'league')).teams.length;
  return {
    month, seed, bends, question, text: question.text.replace('{n}', String(question.seasons)), choices: choicesOf(question.measure),
    franchiseSeed, teamIndex: Math.floor(r() * teams),
  };
}

/** The bends as one League setup: the sandbox settings and the commissioner's rules, in the bends' order. */
export function setupOf(bends: readonly ChallengeBend[]): { sandbox: SandboxSettings; rulebook: Record<string, RuleValue> } {
  let sandbox: SandboxSettings = {};
  let rulebook: Record<string, RuleValue> = {};
  for (const b of bends) {
    const preset = b.preset ? SANDBOX_PRESETS.find((p) => p.id === b.preset) : undefined;
    if (b.preset && !preset) throw new Error(`no sandbox preset ${b.preset}`);
    for (const s of [preset?.settings, b.sandbox]) {
      if (!s) continue;
      sandbox = {
        ...sandbox, ...s,
        players: { ...sandbox.players, ...s.players },
        coaches: { ...sandbox.coaches, ...s.coaches },
        physics: { ...sandbox.physics, ...s.physics },
        houseRules: [...(sandbox.houseRules ?? []), ...(s.houseRules ?? [])],
      };
    }
    rulebook = { ...rulebook, ...preset?.rulebook, ...b.rulebook };
  }
  return { sandbox: tidySandbox(sandbox), rulebook };
}

/** The league the month plays in (the same for everyone). */
export const challengeLeague = (ch: Challenge): LeagueSpec => generateLeague(deriveSeed(ch.franchiseSeed, 'league'));

/** What a challenge file keeps (`extra.challenge`, no save version bump). */
export interface ChallengeRecord {
  month: string;
  question: string;
  bends: string[];
  /** Your call (a choice id). */
  guess: string;
  /** The rules season 1 was set to play (`rulesKey`): a season played under others is off the challenge. */
  rulesKey: string;
}

export const challengeOf = (state: FranchiseState): ChallengeRecord | null => (state.extra?.['challenge'] as ChallengeRecord | undefined) ?? null;

/**
 * The month's league as a new franchise, before its draft (`pre_draft`), with the bends applied from season 1 and your
 * call kept. `league` is `challengeLeague(ch)` (passed in when the caller already built it).
 */
export function startChallenge(ch: Challenge, guess: string, league: LeagueSpec = challengeLeague(ch)): FranchiseState {
  if (!ch.choices.some((c) => c.id === guess)) throw new Error(`not an answer: ${guess}`);
  const team = league.teams[ch.teamIndex % league.teams.length]!;
  const { sandbox, rulebook } = setupOf(ch.bends);
  const state = applySetup(startFranchise(ch.franchiseSeed, 'pre_draft', { leagueSpec: league, userTeamId: team.id }), sandbox, rulebook);
  const rec: ChallengeRecord = { month: ch.month, question: ch.question.id, bends: ch.bends.map((b) => b.id), guess, rulesKey: rulesKey(setupRules(state)) };
  return { ...state, extra: { ...state.extra, challenge: rec } };
}

/** A counted answer: the choice it lands on and one line of the numbers behind it. */
export interface ChallengeAnswer { choice: string; label: string; line: string }

const r1 = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);

/** The question's answer from the history, or null until `question.seasons` seasons are played. Counted, never estimated. */
export function measureChallenge(q: ChallengeQuestion, history: readonly Pick<SeasonSummary, 'averages' | 'archetypes' | 'champion' | 'leaders'>[]): ChallengeAnswer | null {
  const n = q.seasons;
  if (history.length < n) return null;
  const seasons = history.slice(0, n), last = seasons[n - 1]!, first = seasons[0]!, m = q.measure;
  const choices = choicesOf(m), pick = (id: string, line: string): ChallengeAnswer => ({ choice: id, label: choices.find((c) => c.id === id)!.label, line });
  switch (m.kind) {
    case 'reaches': {
      const past = (v: number): boolean => (m.dir === 'above' ? v > m.value : v < m.value);
      const at = seasons.findIndex((s) => past(s.averages[m.stat]));
      if (at >= 0) return pick('yes', `Season ${at + 1}: ${r1(seasons[at]!.averages[m.stat])}${m.unit}`);
      const values = seasons.map((s) => s.averages[m.stat]);
      const best = m.dir === 'above' ? Math.max(...values) : Math.min(...values);
      return pick('no', `${m.dir === 'above' ? 'Peak' : 'Low'} ${r1(best)}${m.unit} in season ${values.indexOf(best) + 1}`);
    }
    case 'change': {
      const a = first.averages[m.stat], b = last.averages[m.stat], d = a > 0 ? (b - a) / a : b > 0 ? Infinity : 0;
      const id = d > m.band ? 'up' : d < -m.band ? 'down' : 'same';
      return pick(id, `${m.noun}: ${r1(a)} in season 1, ${r1(b)} in season ${n}`);
    }
    case 'starterWeight': {
      const a = first.archetypes[m.pos]?.weightLb, b = last.archetypes[m.pos]?.weightLb;
      if (a === undefined || b === undefined) return pick('same', `${m.noun}: no starters to weigh`);
      const d = b - a, id = d > m.bandLb ? 'heavier' : d < -m.bandLb ? 'lighter' : 'same';
      return pick(id, `${m.noun}: ${Math.round(a)} lb in season 1, ${Math.round(b)} lb in season ${n}`);
    }
    case 'champions': {
      const k = new Set(seasons.map((s) => s.champion).filter((c): c is string => !!c)).size;
      const i = m.edges.findIndex((e) => k <= e);
      return pick(choices[i >= 0 ? i : m.edges.length]!.id, `${k} different champion${k === 1 ? '' : 's'} in ${n} seasons`);
    }
    case 'leaderGroup': {
      const top = leadersIn(last, m.stat)?.[0];
      if (!top) return pick('other', `${m.noun}: nobody in season ${n}`);
      const g = m.groups.find((x) => x.positions.includes(top.pos));
      return pick(g?.id ?? 'other', `${m.noun} in season ${n}: a ${top.pos} with ${top.value}`);
    }
  }
}

/** Where a challenge file stands. */
export interface ChallengeStatus {
  record: ChallengeRecord;
  question: ChallengeQuestion;
  /** Seasons played, and how many the question needs. */
  played: number;
  of: number;
  answer: ChallengeAnswer | null;
  right: boolean | null;
  /** Every season it reads was played under the rules the challenge set (a commissioner or sandbox change bends it off). */
  onScript: boolean;
}

/** A challenge file's progress and, once its seasons are played, the answer. Null for any other file. */
export function challengeStatus(state: FranchiseState, cfg: ChallengeConfig = DEFAULT_CHALLENGE): ChallengeStatus | null {
  const record = challengeOf(state);
  const question = record && cfg.questions.find((q) => q.id === record.question);
  if (!record || !question) return null;
  const history = leagueOf(state)?.history ?? [];
  const answer = measureChallenge(question, history);
  const read = history.slice(0, question.seasons);
  return {
    record, question, played: history.length, of: question.seasons, answer, right: answer ? answer.choice === record.guess : null,
    onScript: read.every((s) => rulesKey(s.rules as DeepPartial<GameConfig>) === record.rulesKey),
  };
}

/** The text to share: no names, no links. */
export function shareText(month: string, bends: readonly Pick<ChallengeBend, 'title'>[], text: string, guessLabel: string, st: Pick<ChallengeStatus, 'answer' | 'right' | 'onScript'>, cfg: ChallengeConfig = DEFAULT_CHALLENGE): string {
  const a = st.answer;
  const mark = !st.onScript ? cfg.marks.offScript : st.right ? cfg.marks.right : cfg.marks.wrong;
  return [
    `${cfg.title} · ${monthName(month)}`,
    bends.map((b) => b.title).join(' + '),
    text,
    `My call: ${guessLabel} · Answer: ${a ? a.label : '…'} ${a ? mark : ''}`.trim(),
    ...(a ? [a.line] : []),
    ...(st.onScript ? [] : ['Rules bent after the start']),
  ].join('\n');
}

/** The months played: the first answered file of a month counts. Plain JSON, kept by the client. */
export interface ChallengeHistory {
  months: Record<string, { question: string; guess: string; answer: string; right: boolean; onScript: boolean; line: string }>;
}

export const emptyChallengeHistory = (): ChallengeHistory => ({ months: {} });

/** Record an answered challenge. Only the first of a month counts (and only answered ones). */
export function recordChallenge(h: ChallengeHistory, st: ChallengeStatus): { history: ChallengeHistory; counted: boolean } {
  if (!st.answer || h.months[st.record.month]) return { history: h, counted: false };
  const row = { question: st.record.question, guess: st.record.guess, answer: st.answer.choice, right: !!st.right, onScript: st.onScript, line: st.answer.line };
  return { history: { months: { ...h.months, [st.record.month]: row } }, counted: true };
}

export interface ChallengeStats { played: number; right: number }

export function challengeStats(h: ChallengeHistory): ChallengeStats {
  const all = Object.values(h.months);
  return { played: all.length, right: all.filter((x) => x.right && x.onScript).length };
}

/** A saved history read back: anything malformed is dropped, never thrown. */
export function readChallengeHistory(raw: string | null): ChallengeHistory {
  const out = emptyChallengeHistory();
  if (!raw) return out;
  try {
    const j = JSON.parse(raw) as { months?: unknown };
    if (!j || typeof j.months !== 'object' || j.months === null) return out;
    for (const [m, v] of Object.entries(j.months as Record<string, unknown>)) {
      const x = v as Record<string, unknown> | null;
      if (!isMonth(m) || !x || typeof x['question'] !== 'string' || typeof x['guess'] !== 'string' || typeof x['answer'] !== 'string'
        || typeof x['right'] !== 'boolean' || typeof x['onScript'] !== 'boolean' || typeof x['line'] !== 'string') continue;
      out.months[m] = { question: x['question'], guess: x['guess'], answer: x['answer'], right: x['right'], onScript: x['onScript'], line: x['line'] };
    }
    return out;
  } catch {
    return out;
  }
}
