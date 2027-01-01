/**
 * A coaching life after playing (J, 2026-12-30: teaching "should also lead to players becoming good coaches"). A man who
 * stayed on as coach of his position (./mentor.ts) is judged every season on what he did: the points he taught, how good
 * his group was and how his side of the ball did, each against the other teams. The best go on to run a side of the ball,
 * and the best of those a team. A job opens when that side, or that team, has done badly for some seasons, or when the
 * man in it moves up, stops, or is let go for the same reason. Nobody good enough: the staff goes on as it is, so a job
 * held by nobody named here is held by a coach who never played in this league.
 *
 * What he takes with him is the football of the teams he taught and coached on: each season adds that staff's leanings
 * (`Style`, ../adapt/staff.ts) for his side of the ball to his own average, and when he takes a job the staff moves part
 * of the way to it (`carry`). A side of the ball that doesn't adapt (adaptation speed Off) keeps its football whoever
 * coaches it, and so does anything the league's coach dials set.
 *
 * The same rules for every team but one: the person's own (`held`) neither hires nor loses anyone.
 *
 * Pure. No snap reads any of it but through the style. Off (as shipped) nothing calls it.
 */
import { COVERAGE_TYPES, type CoverageType } from '../../../engine/src';
import { overall } from '../../franchise/player';
import type { Position } from '../../franchise/positions';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { schemeLabel, schemeOf } from '../adapt/scheme';
import { DEFAULT_CALLER_CONFIG, type CallerConfig, type Style, type TeamStaff } from '../adapt/staff';
import type { HallEntry } from '../history';
import { pointsGiven, type Coaches, type Taught } from './mentor';

/** The jobs above a position coach's: a side of the ball, or the team. */
export type StaffJob = 'offense' | 'defense' | 'head';
export type CoachJob = 'position' | StaffJob;
export type CoachSide = 'offense' | 'defense';

export interface CoachingConfig {
  /** The one switch (it needs teaching, `MentorConfig.enabled`, on too). Off: every offseason and save is what it was. */
  enabled: boolean;
  /** Seasons in a row a side, a team or a coach is judged on; fewer than this many and nobody is let go. */
  window: number;
  /** The job opens when they stood, on average, above no more than this share of the other teams. */
  poor: number;
  /** Seasons a man needs as position coach before he can run a side, and running a side before he can run a team. */
  seasons: { side: number; head: number };
  /** What makes a position coach's mark (0 to 1): the points he taught (`full` a season is all of it), his group and his side against the other teams'. */
  mark: { taught: number; full: number; group: number; side: number };
  /** The mark a man needs to be hired to run a side; and the standing his sides need for him to run a team. */
  bar: { side: number; head: number };
  /** How far a staff moves toward the new man's football (0 none, 1 all the way): running a side, and running the team. */
  carry: { side: number; head: number };
  /** He stops after the season he turns this age. */
  lastAge: number;
  /** How old a coach from before this was kept is taken to have been in his first year at it, where nobody remembers his birth year. */
  startAge: number;
}

export const DEFAULT_COACHING_CONFIG: CoachingConfig = {
  enabled: false,
  window: 3, poor: 0.25,
  seasons: { side: 3, head: 3 },
  mark: { taught: 0.4, full: 0.5, group: 0.3, side: 0.3 },
  bar: { side: 0.6, head: 0.65 },
  carry: { side: 0.5, head: 0.35 },
  lastAge: 68, startAge: 35,
};

/** One job he has held, with what the league's record says of it. */
export interface Stint {
  job: CoachJob;
  team: TeamId;
  /** The first season in the job, and the last (absent: he has it now). */
  from: number;
  to?: number;
  /** How it ended: he took another job, stopped at his age, was let go for how it went, or his years as position coach were up. */
  end?: 'moved' | 'age' | 'let go' | 'up';
  /** Seasons counted so far. */
  n: number;
  /** Of the other teams, the share his group, his side (offense: points scored; defense: points allowed) and his team (wins) stood above, summed over the seasons. */
  group: number;
  side: number;
  won: number;
  /** His team's wins, losses and ties. */
  wlt: [number, number, number];
  /** Overall points he taught in it, in tenths. */
  gave: number;
  /** What the staff changed when he came: runs in 100 calls, and the defense it leans to. */
  brought?: { runs?: number; defense?: [string, string] };
}

export interface CoachMan { id: PlayerId; name: string; pos: Position; born: number; /** Who he was as a player (absent: he retired before this was kept). */ entry?: HallEntry; jobs: Stint[] }

/** `[win, offense, defense]`: the share of the other teams a team stood above in a season. */
export type Standing = [number, number, number];

export interface CoachingLife {
  /** Every man coaching now, and the men who ran a side or a team before. */
  men: Record<PlayerId, CoachMan>;
  /** Who runs each side and each team, where it is a man who played in this league. */
  staff: Record<TeamId, Partial<Record<StaffJob, PlayerId>>>;
  /** Each team's last seasons, newest last (`window` of them). */
  form: Record<TeamId, Standing[]>;
  /** The football of the men who teach or coach: seasons, then the average of the leanings of their side (`habitsOf`). */
  football: Record<PlayerId, number[]>;
}

export const emptyCoaching = (): CoachingLife => ({ men: {}, staff: {}, form: {}, football: {} });

const DEFENSE: readonly Position[] = ['DE', 'DT', 'LB', 'CB', 'S'], KICKERS: readonly Position[] = ['K', 'P'];
/** The side of the ball a man played on; a kicker's is neither. */
export const sideOf = (pos: Position): CoachSide | null => (KICKERS.includes(pos) ? null : DEFENSE.includes(pos) ? 'defense' : 'offense');
export const jobNow = (m: CoachMan): Stint | null => { const j = m.jobs.at(-1); return j && j.to === undefined ? j : null; };

// ---- the football a man knows ----

type Lean = 'runLean' | 'trust' | 'curiosity' | 'copycat' | 'mutation' | 'risk' | 'drift' | 'explore';
/** The leanings that are one side's own, and those both sides share. */
const OWN: Readonly<Record<CoachSide, readonly Lean[]>> = { offense: ['runLean', 'curiosity', 'mutation', 'risk'], defense: ['drift'] };
const SHARED: readonly Lean[] = ['trust', 'copycat', 'explore'];
const leansOf = (side: CoachSide): readonly Lean[] => [...OWN[side], ...SHARED];
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** The scheme's multipliers with a mean of 1, every call said (as ../adapt/scheme.ts keeps them). */
function mixOf(style: Style, caller: CallerConfig): number[] {
  const s = schemeOf(style, caller), raw = COVERAGE_TYPES.map((c) => Math.max(0, s[c] ?? 1)), mean = raw.reduce((a, b) => a + b, 0) / raw.length || 1;
  return raw.map((v) => Math.round((100 * v) / mean) / 100);
}

/** A staff's leanings on one side of the ball as a row of numbers: the side's own, the shared ones, and on defense the scheme. */
export const habitsOf = (style: Style, side: CoachSide, caller: CallerConfig = DEFAULT_CALLER_CONFIG): number[] =>
  [...leansOf(side).map((k) => style[k] ?? (k === 'runLean' ? 0 : 1)), ...(side === 'defense' ? mixOf(style, caller) : [])];

/** A season under `style` added to the football a man knows. A man moved to the other side of the ball starts over there: the rows of the two sides hold different leanings (and are of different lengths). */
export function schooled(known: readonly number[] | undefined, style: Style, side: CoachSide, caller: CallerConfig = DEFAULT_CALLER_CONFIG): number[] {
  const now = habitsOf(style, side, caller), had = known?.length === now.length + 1 ? known : undefined, n = had?.[0] ?? 0;
  return [n + 1, ...now.map((v, i) => r3(((had?.[i + 1] ?? 0) * n + v) / (n + 1)))];
}

/** What a new coach may not move: a side that doesn't adapt, and the leanings the league's coach dials set. */
export interface Fixed { still: Readonly<Record<CoachSide, boolean>>; dials: ReadonlySet<string> }
export const NOTHING_FIXED: Fixed = { still: { offense: false, defense: false }, dials: new Set() };

/** The `Style` fields the sandbox's coach dials set (../sandbox/coaches.ts), by dial. */
const DIALS: Readonly<Record<string, Lean>> = { invent: 'curiosity', mutation: 'mutation', copycat: 'copycat', film: 'trust', risk: 'risk', drift: 'drift', explore: 'explore' };
/** What this league holds fixed, read off its own rules (`extra.sandbox`: `coaches`, and `speed`, the adaptation speed of each side). */
export function fixedOf(state: Pick<FranchiseState, 'extra'>): Fixed {
  const s = state.extra?.['sandbox'] as { coaches?: Record<string, unknown>; speed?: Partial<Record<CoachSide, unknown>> } | undefined;
  return { still: { offense: s?.speed?.offense === 'off', defense: s?.speed?.defense === 'off' }, dials: new Set(Object.keys(s?.coaches ?? {}).flatMap((k) => DIALS[k] ?? [])) };
}

/** A staff's style once a man with this football has taken `job`: `carry` of the way to it, on what he knows. */
export function carriedStyle(style: Style, football: readonly number[], side: CoachSide, job: StaffJob, cfg: CoachingConfig = DEFAULT_COACHING_CONFIG, fixed: Fixed = NOTHING_FIXED, caller: CallerConfig = DEFAULT_CALLER_CONFIG): Style {
  const k = job === 'head' ? cfg.carry.head : cfg.carry.side, out: Style = { ...style }, leans = leansOf(side), knows = football.slice(1);
  leans.forEach((f, i) => {
    // What both sides share is a head coach's to change, and moves neither side when one of them doesn't adapt.
    const shared = SHARED.includes(f);
    if (fixed.dials.has(f) || (shared ? job !== 'head' || fixed.still.offense || fixed.still.defense : fixed.still[side])) return;
    const usual = f === 'runLean' ? 0 : 1, was = style[f] ?? usual, now = r3(was + k * (knows[i]! - was));
    if (style[f] !== undefined || Math.abs(now - usual) > 1e-9) out[f] = now;
  });
  if (side === 'defense' && !fixed.still.defense) {
    const was = mixOf(style, caller), mix = Object.fromEntries(COVERAGE_TYPES.map((c, i) => [c, Math.round(100 * (was[i]! + k * (knows[leans.length + i]! - was[i]!))) / 100])) as Partial<Record<CoverageType, number>>;
    const label = schemeLabel(mix, caller);
    out.schemeMix = mix;
    if (label !== undefined) out.scheme = label;
  }
  return out;
}

// ---- a year of it ----

export interface CoachingYear {
  /** The season just played, and the one to come. */
  season: number;
  year: number;
  /** The league as that season ended, before anyone aged. */
  before: Pick<FranchiseState, 'players' | 'rosters' | 'league'>;
  records: Readonly<Record<TeamId, { w: number; l: number; t: number; pf: number; pa: number }>>;
  /** What had been taught before this summer, and after it. */
  taughtBefore: Taught;
  taught: Taught;
  /** The position coaches after this summer's retirements. */
  coaches: Coaches;
  /** Men who retired, as they are remembered: this summer's, and a coach's who retired before this was kept. */
  retired: ReadonlyMap<PlayerId, HallEntry>;
  /** The staffs' styles in the season just played; absent in a league whose teams don't adapt. */
  styles?: Readonly<Record<TeamId, Style>>;
  /** Men who count as a team's starters at each position. */
  starters: Readonly<Partial<Record<Position, number>>>;
  /** The person's team: left alone. */
  held?: TeamId | null;
}

/** The share of the other teams each team stands above (a tie counts half). */
function standings(teams: readonly TeamId[], of: (t: TeamId) => number): Record<TeamId, number> {
  const v = teams.map(of);
  return Object.fromEntries(teams.map((t, i) => [t, teams.length < 2 ? 0.5 : (v.filter((x) => x < v[i]!).length + (v.filter((x) => x === v[i]!).length - 1) / 2) / (teams.length - 1)]));
}

/** How good a team's group was: the average overall of its best men at the position, as many as start. */
function groupOf(s: CoachingYear['before'], team: TeamId, pos: Position, n: number): number {
  const r = s.rosters[team], men = [...(r?.active ?? []), ...(r?.reserve ?? [])].flatMap((id) => s.players[id] ?? []).filter((p: Player) => p.position === pos).map((p) => overall(p)).sort((a, b) => b - a).slice(0, n);
  return men.length ? men.reduce((a, b) => a + b, 0) / men.length : 0;
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** A position coach's mark so far (0 to 1). */
export function markOf(s: Stint, cfg: CoachingConfig = DEFAULT_COACHING_CONFIG): number {
  const m = cfg.mark, n = Math.max(1, s.n), all = m.taught + m.group + m.side;
  return (m.taught * Math.min(1, s.gave / 10 / n / m.full) + m.group * (s.group / n) + m.side * (s.side / n)) / all;
}

/** Every season he ran a side, for a team that wants a head coach: how many, and how his sides stood on average. */
export function sideRecord(m: CoachMan): { n: number; stood: number } {
  const js = m.jobs.filter((j) => j.job === 'offense' || j.job === 'defense'), n = js.reduce((a, j) => a + j.n, 0);
  return { n, stood: js.reduce((a, j) => a + j.side, 0) / Math.max(1, n) };
}

const stint = (job: CoachJob, team: TeamId, from: number): Stint => ({ job, team, from, n: 0, group: 0, side: 0, won: 0, wlt: [0, 0, 0], gave: 0 });

/** The year's coaching: the season put on everyone's record, then who stops, who is let go, who moves up. Returns the position coaches without the men who left for a bigger job. */
export function coachingYear(life0: CoachingLife, x: CoachingYear, cfg: CoachingConfig = DEFAULT_COACHING_CONFIG, caller: CallerConfig = DEFAULT_CALLER_CONFIG): { life: CoachingLife; coaches: Coaches } {
  const teams = x.before.league.teams.map((t) => t.id), men: Record<PlayerId, CoachMan> = Object.fromEntries(Object.entries(life0.men).map(([id, m]) => [id, { ...m, jobs: m.jobs.map((j) => ({ ...j })) }]));
  const staff: Record<TeamId, Partial<Record<StaffJob, PlayerId>>> = Object.fromEntries(Object.entries(life0.staff).map(([t, s]) => [t, { ...s }]));
  const rec = (t: TeamId): { w: number; l: number; t: number; pf: number; pa: number } => x.records[t] ?? { w: 0, l: 0, t: 0, pf: 0, pa: 0 };
  const games = (t: TeamId): number => Math.max(1, rec(t).w + rec(t).l + rec(t).t);
  const won = standings(teams, (t) => (rec(t).w + rec(t).t / 2) / games(t)), scored = standings(teams, (t) => rec(t).pf / games(t)), held = standings(teams, (t) => -rec(t).pa / games(t));
  const form: Record<TeamId, Standing[]> = Object.fromEntries(teams.map((t) => [t, [...(life0.form[t] ?? []), [r3(won[t]!), r3(scored[t]!), r3(held[t]!)] as Standing].slice(-cfg.window)]));

  // Men who coached a position before this was kept: their job is on record from the year they took it.
  for (const [t, cs] of Object.entries(x.coaches)) for (const c of cs) men[c.id] ??= { id: c.id, name: c.name, pos: c.pos, born: x.retired.get(c.id)?.born ?? x.before.players[c.id]?.birthYear ?? c.since - cfg.startAge, ...(x.retired.has(c.id) ? { entry: x.retired.get(c.id)! } : {}), jobs: [stint('position', t, c.since)] };

  // The season goes on the record of every man who coached in it.
  const groups = new Map<Position, Record<TeamId, number>>();
  const groupStood = (pos: Position, t: TeamId): number => { let g = groups.get(pos); if (!g) groups.set(pos, g = standings(teams, (z) => groupOf(x.before, z, pos, x.starters[pos] ?? 1))); return g[t] ?? 0.5; };
  for (const m of Object.values(men)) {
    const j = jobNow(m), side = sideOf(m.pos);
    if (!j || j.from > x.season || !teams.includes(j.team)) continue;
    j.n++; j.won = r3(j.won + won[j.team]!);
    j.wlt = [j.wlt[0] + rec(j.team).w, j.wlt[1] + rec(j.team).l, j.wlt[2] + rec(j.team).t];
    if (side) j.side = r3(j.side + (side === 'offense' ? scored : held)[j.team]!);
    if (j.job === 'position') { j.group = r3(j.group + groupStood(m.pos, j.team)); j.gave += Math.max(0, Math.round(10 * (pointsGiven(x.taught[m.id]) - pointsGiven(x.taughtBefore[m.id])))); }
  }

  // The football they know: that of the staffs they taught or coached under this season.
  const football: Record<PlayerId, number[]> = { ...life0.football };
  if (x.styles) {
    const learn = (id: PlayerId, pos: Position, t: TeamId): void => { const s = sideOf(pos), st = x.styles![t]; if (s && st) football[id] = schooled(football[id], st, s, caller); };
    for (const t of teams) for (const id of [...(x.before.rosters[t]?.active ?? []), ...(x.before.rosters[t]?.reserve ?? [])]) if (x.taught[id]?.length) learn(id, x.before.players[id]!.position, t);
    for (const m of Object.values(men)) { const j = jobNow(m); if (j && j.from <= x.season) learn(m.id, m.pos, j.team); }
  }

  const mine = (t: TeamId): boolean => x.held === t;
  const leave = (m: CoachMan, end: NonNullable<Stint['end']>): void => {
    const j = jobNow(m)!;
    j.to = x.season; j.end = end;
    if (j.job !== 'position' && staff[j.team]?.[j.job] === m.id) delete staff[j.team]![j.job];
  };
  const list = Object.values(men).sort((a, b) => (a.id < b.id ? -1 : 1));
  const teaching = new Set(Object.values(x.coaches).flat().map((c) => c.id));
  // Who stops at his last age. (A position coach whose years are up, or who made way for a better one, can still be hired this summer.)
  for (const m of list) { const j = jobNow(m); if (j && j.job !== 'position' && !mine(j.team) && m.born && x.season - m.born >= cfg.lastAge) leave(m, 'age'); }
  // Who is let go: a side or a team that stood low for as long as it is judged on, all of it under him.
  const stood = (t: TeamId, job: StaffJob): number => mean((form[t] ?? []).map((f) => f[job === 'head' ? 0 : job === 'offense' ? 1 : 2]));
  const low = (t: TeamId, job: StaffJob): boolean => (form[t]?.length ?? 0) >= cfg.window && stood(t, job) <= cfg.poor;
  const open = new Map<StaffJob, Set<TeamId>>([['head', new Set()], ['offense', new Set()], ['defense', new Set()]]);
  for (const t of teams) {
    if (mine(t)) continue;
    for (const job of ['head', 'offense', 'defense'] as const) {
      const was = life0.staff[t]?.[job], m = staff[t]?.[job] ? men[staff[t]![job]!] : undefined;
      // Left empty by a man who stopped, or low: open.
      if (was && !m) open.get(job)!.add(t);
      else if (low(t, job)) { if (!m) open.get(job)!.add(t); else if (jobNow(m)!.n >= cfg.window) { leave(m, 'let go'); open.get(job)!.add(t); } }
    }
  }

  // Who is hired, the lowest teams first, each taking the best man there is.
  const gone = new Set<PlayerId>();
  const hire = (job: StaffJob, able: (m: CoachMan, j: Stint) => number | null): void => {
    const pool = list.flatMap((m) => { const j = jobNow(m); if (!j || j.from > x.season || mine(j.team)) return []; const v = able(m, j); return v === null ? [] : [{ m, v }]; }).sort((a, b) => b.v - a.v || (a.m.id < b.m.id ? -1 : 1));
    for (const t of [...open.get(job)!].sort((a, b) => stood(a, job) - stood(b, job) || (a < b ? -1 : 1))) {
      const m = pool.shift()?.m;
      if (!m) break;
      const j = jobNow(m)!;
      if (j.job === 'position') gone.add(m.id); else open.get(j.job)!.add(j.team);
      leave(m, 'moved');
      m.jobs.push(stint(job, t, x.year));
      (staff[t] ??= {})[job] = m.id;
    }
  };
  hire('head', (m, j) => { if (j.job !== 'offense' && j.job !== 'defense') return null; const r = sideRecord(m); return r.n >= cfg.seasons.head && r.stood >= cfg.bar.head ? r.stood : null; });
  for (const side of ['offense', 'defense'] as const) hire(side, (m, j) => { const v = markOf(j, cfg); return j.job === 'position' && sideOf(m.pos) === side && j.n >= cfg.seasons.side && v >= cfg.bar.side ? v : null; });

  for (const m of list) if (jobNow(m)?.job === 'position' && !teaching.has(m.id)) leave(m, 'up');

  const coaches: Record<TeamId, Coaches[TeamId]> = {};
  for (const [t, cs] of Object.entries(x.coaches)) { const left = cs.filter((c) => !gone.has(c.id)); if (left.length) coaches[t] = left; }
  // Kept: everyone coaching, and whoever ran a side or a team. The football only of men who still teach or coach.
  const keptMen = Object.fromEntries(Object.entries(men).filter(([, m]) => jobNow(m) || m.jobs.some((j) => j.job !== 'position')));
  const keptFootball = Object.fromEntries(Object.entries(football).filter(([id]) => (x.taught[id] && x.before.players[id] && !x.retired.has(id)) || (keptMen[id] && jobNow(keptMen[id]!))));
  return { life: { men: keptMen, staff: Object.fromEntries(Object.entries(staff).filter(([, s]) => Object.keys(s).length)), form, football: keptFootball }, coaches };
}

/** The staffs once this year's new men have brought their football (`carriedStyle`), and the record of what each one changed. Coordinators first: a head coach has the last word. */
export function withNewCoaches(staffs: Readonly<Record<TeamId, TeamStaff>>, life: CoachingLife, year: number, cfg: CoachingConfig = DEFAULT_COACHING_CONFIG, fixed: Fixed = NOTHING_FIXED, caller: CallerConfig = DEFAULT_CALLER_CONFIG): { staffs: Record<TeamId, TeamStaff>; life: CoachingLife } {
  const out = { ...staffs }, men = { ...life.men };
  for (const [t, s] of Object.entries(life.staff).sort(([a], [b]) => (a < b ? -1 : 1))) for (const job of ['offense', 'defense', 'head'] as const) {
    const m = s[job] ? men[s[job]!] : undefined, j = m && jobNow(m), side = m && sideOf(m.pos), st = out[t], football = m && life.football[m.id];
    if (!m || !j || j.from !== year || !side || !st || !football) continue;
    const style = carriedStyle(st.style, football, side, job, cfg, fixed, caller), cap = caller.runLeanCap, lean = (y: Style): number => 100 * Math.max(-cap, Math.min(cap, y.runLean));
    const runs = Math.round(lean(style) - lean(st.style)), was = schemeLabel(schemeOf(st.style, caller), caller), now = schemeLabel(schemeOf(style, caller), caller);
    const brought = { ...(runs ? { runs } : {}), ...(was && now && was !== now ? { defense: [was, now] as [string, string] } : {}) };
    out[t] = { ...st, style };
    if (Object.keys(brought).length) men[m.id] = { ...m, jobs: [...m.jobs.slice(0, -1), { ...j, brought }] };
  }
  return { staffs: out, life: { ...life, men } };
}

type Memory = { staffs: Record<TeamId, TeamStaff> };
/**
 * This year's new men at work in a league: their football goes into both learning systems' memories (`adapt`, `adaptNew`:
 * docs/decisions/new_learning.md), so a league that changes systems keeps its coaches. What each one changed is told of
 * the memory making the calls (`onNew`: the new system's).
 */
export function coachesArrive<W extends { franchise: Pick<FranchiseState, 'extra'>; adapt: Memory | null; adaptNew?: Memory; coaching?: CoachingLife }>(w: W, year: number, onNew: boolean, cfg: CoachingConfig = DEFAULT_COACHING_CONFIG, caller: CallerConfig = DEFAULT_CALLER_CONFIG): W {
  const life = w.coaching;
  if (!life || !w.adapt) return w;
  const bring = (m: Memory): ReturnType<typeof withNewCoaches> => withNewCoaches(m.staffs, life, year, cfg, fixedOf(w.franchise), caller), was = bring(w.adapt), now = w.adaptNew && bring(w.adaptNew);
  return { ...w, adapt: { ...w.adapt, staffs: was.staffs }, ...(now ? { adaptNew: { ...w.adaptNew!, staffs: now.staffs } } : {}), coaching: (onNew && now ? now : was).life };
}
