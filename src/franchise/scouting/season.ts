/**
 * The scouting year as a state machine: weeks in windows (fall games, all-star week, testing week, spring), staff
 * with one assignment a week, a budget that salaries and trips draw on, and `advanceWeek` turning assignments into
 * reports while news breaks and the media board moves. Pure: every move returns a new state.
 *
 * The season sim (other work) can call `advanceWeek` once per game week; until then the scouting screen runs the
 * year on its own.
 */
import { deriveSeed } from '../seeds';
import { consensusBoard } from './consensus';
import { DEFAULT_SCOUTING_CONFIG, GROUP_OF, POSITION_GROUPS, type MethodId, type PositionGroup, type ScoutingConfig } from './config';
import { knowledgeOf, overallEstimate, valueEstimate } from './estimate';
import { drawNews } from './news';
import { totalWeeks, windowOf, WINDOW_LABELS } from './calendar';
export { totalWeeks, windowOf, WINDOW_LABELS } from './calendar';
import { observe } from './observe';
import { generateClass } from './prospects';
import { generateSchools, schoolById } from './schools';
import { generateScouts } from './scouts';
import type { NewsKind, Prospect, Report, School, Scout } from './types';

export interface Assignment {
  scoutId: string;
  method: MethodId;
  /** One prospect, or (all-star week) a position group. */
  prospectId?: string;
  group?: PositionGroup;
  /** Budget points charged when assigned (refunded if taken back before the week is played). */
  cost: number;
}

export interface NewsItem { week: number; prospectId: string; kind: NewsKind; text: string }

/** The media's top N on one week. */
export interface BoardSnapshot { week: number; ids: string[] }

/** What a scout's own reports said of a prospect at draft time: the basis of his report card. */
export interface GradeEntry { year: number; scoutId: string; prospectId: string; overall: number; potential: number; value: number }

export interface ScoutingState {
  kind: 'scouting';
  version: number;
  seed: number;
  /** The draft year this class enters. */
  year: number;
  /** 1…totalWeeks; totalWeeks + 1 = draft time (no more scouting). */
  week: number;
  schools: School[];
  prospects: Prospect[];
  staff: Scout[];
  /** Scouts you could hire this year. */
  pool: Scout[];
  /** Budget points this year; `spent` includes salaries. */
  budget: { total: number; spent: number };
  assignments: Assignment[];
  reports: Report[];
  news: NewsItem[];
  boards: BoardSnapshot[];
  ledger: GradeEntry[];
}

export const SCOUTING_VERSION = 1;

const salaries = (staff: readonly Scout[]): number => staff.reduce((a, s) => a + s.salary, 0);
export const budgetLeft = (s: ScoutingState): number => s.budget.total - s.budget.spent;

/** A new scouting year from scratch: schools, the class, a starting staff and a hiring pool. */
export function newScouting(seed: number, year: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): ScoutingState {
  const schools = generateSchools(seed, cfg);
  const staff = generateScouts(seed, 'staff', cfg.season.staffStart, cfg);
  const s: ScoutingState = {
    kind: 'scouting', version: SCOUTING_VERSION, seed: seed >>> 0, year, week: 1, schools,
    prospects: generateClass(seed, year, schools, cfg), staff, pool: generateScouts(seed, `pool${year}`, cfg.season.poolSize, cfg),
    budget: { total: cfg.season.budget, spent: salaries(staff) }, assignments: [], reports: [], news: [], boards: [], ledger: [],
  };
  return { ...s, boards: [{ week: 0, ids: consensusBoard(s, cfg) }] };
}

/** The next year: a new class, staff kept (a year wiser), a new pool, the budget reset; the ledger carries on. */
export function nextScoutingYear(s: ScoutingState, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): ScoutingState {
  const year = s.year + 1, staff = s.staff.map((x) => ({ ...x, experience: x.experience + 1 }));
  const n: ScoutingState = {
    ...s, year, week: 1, prospects: generateClass(s.seed, year, s.schools, cfg), staff, pool: generateScouts(s.seed, `pool${year}`, cfg.season.poolSize, cfg),
    budget: { total: cfg.season.budget, spent: salaries(staff) }, assignments: [], reports: [], news: [], boards: [],
    ledger: s.week > totalWeeks(cfg) ? s.ledger : [...s.ledger, ...gradeLedger(s, cfg)],
  };
  return { ...n, boards: [{ week: 0, ids: consensusBoard(n, cfg) }] };
}

export const prospectById = (s: ScoutingState, id: string): Prospect | undefined => s.prospects.find((p) => p.id === id);
const schoolOf = (s: ScoutingState, p: Prospect): School => schoolById(s.schools, p.schoolId);

/** Weekly tasks a scout can take this week. */
export const tasksThisWeek = (week: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number =>
  windowOf(week, cfg) === 'testing' ? cfg.season.testingTasks : cfg.season.tasksPerWeek;

/** Budget points an assignment costs: the method, plus travel from his home region (none at the testing event). */
export function assignmentCost(s: ScoutingState, a: Omit<Assignment, 'cost'>, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number {
  const m = cfg.methods[a.method], scout = s.staff.find((x) => x.id === a.scoutId);
  const atEvent = windowOf(s.week, cfg) === 'testing' && (a.method === 'interview' || a.method === 'medical');
  if (atEvent) return cfg.season.eventCost;
  if (!scout || !m.travels) return m.cost;
  const p = a.prospectId ? prospectById(s, a.prospectId) : undefined;
  const region = a.method === 'allstar' ? cfg.allstarRegion : p ? schoolOf(s, p).region : scout.homeRegion;
  return m.cost + cfg.travel[scout.homeRegion][region];
}

export type Check = { ok: true; cost: number } | { ok: false; reason: string };

/** Whether an assignment can be made this week, and what it costs. */
export function canAssign(s: ScoutingState, a: Omit<Assignment, 'cost'>, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Check {
  const m = cfg.methods[a.method], win = windowOf(s.week, cfg);
  if (win === 'draft') return { ok: false, reason: 'Scouting is over: it is draft time.' };
  if (!s.staff.some((x) => x.id === a.scoutId)) return { ok: false, reason: 'Not on your staff.' };
  if (!m.byScout) return { ok: false, reason: `${m.label} happens on its own.` };
  if (!m.windows.includes(win)) return { ok: false, reason: `${m.label} is not possible during ${WINDOW_LABELS[win].toLowerCase()}.` };
  if (s.assignments.filter((x) => x.scoutId === a.scoutId).length >= tasksThisWeek(s.week, cfg)) return { ok: false, reason: 'He is busy this week.' };
  if (a.method === 'allstar') {
    if (!a.group || !POSITION_GROUPS.includes(a.group)) return { ok: false, reason: 'Pick a position group to watch.' };
    if (!s.prospects.some((p) => p.allstarInvite && GROUP_OF[p.position] === a.group)) return { ok: false, reason: 'No invited players in that group.' };
  } else {
    const p = a.prospectId ? prospectById(s, a.prospectId) : undefined;
    if (!p) return { ok: false, reason: 'Pick a prospect.' };
    if (p.withdrawn) return { ok: false, reason: 'He has left the class.' };
    if (win === 'testing' && (a.method === 'interview' || a.method === 'medical') && !p.testingInvite) return { ok: false, reason: 'He was not invited to the Proving Grounds.' };
    if (s.assignments.some((x) => x.prospectId === p.id && x.method === a.method)) return { ok: false, reason: 'Someone is already on it this week.' };
  }
  const cost = assignmentCost(s, a, cfg);
  if (cost > budgetLeft(s)) return { ok: false, reason: `Costs ${cost}; ${budgetLeft(s)} left in the budget.` };
  return { ok: true, cost };
}

/** Make an assignment (throws with the reason if it can't be made). */
export function assign(s: ScoutingState, a: Omit<Assignment, 'cost'>, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): ScoutingState {
  const c = canAssign(s, a, cfg);
  if (!c.ok) throw new Error(c.reason);
  return { ...s, assignments: [...s.assignments, { ...a, cost: c.cost }], budget: { ...s.budget, spent: s.budget.spent + c.cost } };
}

/** Take back the i-th assignment this week (refunded). */
export function unassign(s: ScoutingState, i: number): ScoutingState {
  const a = s.assignments[i];
  if (!a) return s;
  return { ...s, assignments: s.assignments.filter((_, j) => j !== i), budget: { ...s.budget, spent: s.budget.spent - a.cost } };
}

/** Hire from the pool: his salary comes out of this year's budget at once. */
export function hire(s: ScoutingState, scoutId: string, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): ScoutingState {
  const x = s.pool.find((p) => p.id === scoutId);
  if (!x) throw new Error('Not in the hiring pool.');
  if (s.staff.length >= cfg.season.staffMax) throw new Error(`Staff is full (${cfg.season.staffMax}).`);
  if (x.salary > budgetLeft(s)) throw new Error(`His salary is ${x.salary}; ${budgetLeft(s)} left.`);
  return { ...s, staff: [...s.staff, x], pool: s.pool.filter((p) => p.id !== scoutId), budget: { ...s.budget, spent: s.budget.spent + x.salary } };
}

/** Let a scout go: his salary is not refunded and his assignments this week are dropped (those refunded). */
export function release(s: ScoutingState, scoutId: string, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): ScoutingState {
  if (!s.staff.some((x) => x.id === scoutId)) return s;
  if (s.staff.length <= cfg.season.staffMin) throw new Error('You need at least one scout.');
  const refund = s.assignments.filter((a) => a.scoutId === scoutId).reduce((a, x) => a + x.cost, 0);
  return { ...s, staff: s.staff.filter((x) => x.id !== scoutId), assignments: s.assignments.filter((a) => a.scoutId !== scoutId), budget: { ...s.budget, spent: s.budget.spent - refund } };
}

/** Times this prospect has been looked at by your staff (testing excluded). */
export const looksAt = (s: ScoutingState, id: string): number => s.reports.filter((r) => r.prospectId === id && r.scoutId !== null).length;

/** The all-star players an all-star assignment sees: invited, in the group, least-seen first, then by media rank. */
export function allstarTargets(s: ScoutingState, group: PositionGroup, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Prospect[] {
  const board = s.boards[s.boards.length - 1]?.ids ?? [];
  const rank = (id: string): number => { const i = board.indexOf(id); return i < 0 ? 1e6 : i; };
  return s.prospects.filter((p) => p.allstarInvite && !p.withdrawn && GROUP_OF[p.position] === group)
    .sort((a, b) => looksAt(s, a.id) - looksAt(s, b.id) || rank(a.id) - rank(b.id) || a.id.localeCompare(b.id))
    .slice(0, cfg.allstarGroupSize);
}

/** Play the week: assignments become reports, the testing event reports, news breaks, the media board moves. */
export function advanceWeek(s: ScoutingState, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): ScoutingState {
  const win = windowOf(s.week, cfg);
  if (win === 'draft') return s;
  const ctx = { seed: s.seed, year: s.year, week: s.week }, reports: Report[] = [];
  for (const a of s.assignments) {
    const scout = s.staff.find((x) => x.id === a.scoutId);
    if (!scout) continue;
    const targets = a.method === 'allstar' ? allstarTargets(s, a.group!, cfg) : [prospectById(s, a.prospectId!)!];
    for (const p of targets) if (p && !p.withdrawn) reports.push(observe(ctx, p, schoolOf(s, p), scout, a.method, cfg));
  }
  if (win === 'testing') for (const p of s.prospects) if (p.testingInvite && !p.withdrawn) reports.push(observe(ctx, p, schoolOf(s, p), null, 'testing', cfg));
  const withReports = { ...s, reports: [...s.reports, ...reports] };
  const { prospects, news } = drawNews(withReports, cfg);
  const next: ScoutingState = { ...withReports, prospects, news: [...s.news, ...news], assignments: [], week: s.week + 1 };
  const out = { ...next, boards: [...next.boards, { week: s.week, ids: consensusBoard(next, cfg) }] };
  return windowOf(out.week, cfg) === 'draft' ? { ...out, ledger: [...out.ledger, ...gradeLedger(out, cfg)] } : out;
}

/** Each scout's own read of every prospect he reported on (his reports alone, with the public record). */
export function gradeLedger(s: ScoutingState, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): GradeEntry[] {
  const out: GradeEntry[] = [];
  for (const scout of s.staff) {
    const ids = [...new Set(s.reports.filter((r) => r.scoutId === scout.id).map((r) => r.prospectId))].sort();
    for (const id of ids) {
      const p = prospectById(s, id)!;
      const k = knowledgeOf(p, s.reports.filter((r) => r.scoutId === scout.id), schoolOf(s, p), cfg);
      out.push({ year: s.year, scoutId: scout.id, prospectId: id, overall: Math.round(overallEstimate(p.position, k, cfg).mean), potential: Math.round(k.facets.potential.mean), value: Math.round(valueEstimate(p, k, cfg).mean * 10) / 10 });
    }
  }
  return out;
}

/** Your knowledge of a prospect: the public record, the testing event and every report your staff filed. */
export const knowledgeIn = (s: ScoutingState, p: Prospect, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG) => knowledgeOf(p, s.reports.filter((r) => r.prospectId === p.id), schoolOf(s, p), cfg);

/**
 * Fill idle scouts with sensible work: the media's best prospects in his strongest groups that you know least
 * about, with the method the week allows, cheapest-first when money is short.
 */
export function autoAssign(s: ScoutingState, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): ScoutingState {
  let out = s;
  const win = windowOf(s.week, cfg);
  if (win === 'draft') return s;
  const board = s.boards[s.boards.length - 1]?.ids ?? s.prospects.map((p) => p.id);
  // Pace the budget over the weeks left: no task dearer than an even share per scout per week (film always allowed).
  const weeksLeft = Math.max(1, totalWeeks(cfg) - s.week + 1);
  const cap = Math.max(cfg.methods.film.cost, Math.ceil(budgetLeft(s) / (weeksLeft * Math.max(1, s.staff.length))));
  const methods: MethodId[] = win === 'fall' ? ['game', 'film', 'background'] : win === 'allstar' ? ['allstar', 'film'] : win === 'testing' ? ['interview', 'medical', 'background'] : ['workout', 'interview', 'medical', 'film'];
  for (const scout of s.staff) {
    const groups = [...POSITION_GROUPS].sort((a, b) => scout.groupSkill[b] - scout.groupSkill[a]);
    for (let t = 0; t < tasksThisWeek(s.week, cfg); t++) {
      let done = false;
      for (const method of methods) {
        if (done) break;
        if (method === 'allstar') {
          for (const group of groups) { const c = canAssign(out, { scoutId: scout.id, method, group }, cfg); if (c.ok && c.cost <= cap) { out = assign(out, { scoutId: scout.id, method, group }, cfg); done = true; break; } }
          continue;
        }
        const seen = (id: string) => out.reports.filter((r) => r.prospectId === id && r.method === method).length;
        const cands = board.map((id) => prospectById(out, id)!).filter((p) => p && !p.withdrawn && scout.groupSkill[GROUP_OF[p.position]] >= 3 && seen(p.id) === 0);
        for (const p of cands) {
          const a = { scoutId: scout.id, method, prospectId: p.id };
          const c = canAssign(out, a, cfg);
          if (c.ok && c.cost <= cap) { out = assign(out, a, cfg); done = true; break; }
        }
      }
    }
  }
  return out;
}

/** A seed for anything drawn about this state's week (news, media drift). */
export const weekSeed = (s: ScoutingState, ...labels: (string | number)[]): number => deriveSeed(s.seed, 'scouting', s.year, s.week, ...labels);
