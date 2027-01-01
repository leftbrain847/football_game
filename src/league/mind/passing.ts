/**
 * Passing it down, as a person sees it (the rule is mentor.ts). Before: who would teach whom if the offseason came
 * today and what it is worth, by what you know of each man's leadership (never the true score), and who would step in
 * if a teacher left. After: who a man has taught, counted. Pure.
 */
import { DEFAULT_CHARACTER_CONFIG, readOf } from '../../franchise/mind/character';
import { fullName, overall } from '../../franchise/player';
import { whereIs } from '../../franchise/roster';
import { countOf } from '../../franchise/words';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { growthRate, growthShown } from '../develop';
import { leagueOf } from '../saved';
import { characterIn } from './know';
import { jobNow } from './coaching';
import { canTeach, DEFAULT_MENTOR_CONFIG, lessonsOf, sureGiven, sureOf, teachingShare, type Lesson, type MentorConfig, type PositionCoach, type TaughtRow, type TeachingScore } from './mentor';

/** Overall points a year, from the least to the most it can be by what you know. */
export interface Worth { lo: number; hi: number }
/** What a coach adds is told as the band it falls in: his exact share would give the leadership he had away. */
const COACH_BAND = 0.06;
export interface Pupil { id: PlayerId; worth: Worth; /** Who would teach him if this one left; null = nobody. */ instead: string | null }
export interface TeacherView { id: PlayerId; name: string; coach: boolean; pupils: Pupil[] }

/** Who would teach whom on `team` this offseason, the teacher with the most pupils first. Empty while the switch is off. */
export function passingDown(state: FranchiseState, team: TeamId, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): TeacherView[] {
  const M = cfg.mentor ?? DEFAULT_MENTOR_CONFIG, r = state.rosters[team], home = state.league.teams.find((t) => t.id === team);
  if (!M.enabled || !r || !home) return [];
  const year = state.clock.year + 1, coaches = { [team]: leagueOf(state)?.coaches?.[team] ?? [] };
  const seen = new Map<PlayerId, Record<TeachingScore, { mean: number; sd: number }>>();
  const known = (id: PlayerId): Record<TeachingScore, { mean: number; sd: number }> => { let e = seen.get(id); if (!e) { e = characterIn(state, id)?.character ?? { leadership: DEFAULT_CHARACTER_CONFIG.prior, workEthic: DEFAULT_CHARACTER_CONFIG.prior }; seen.set(id, e); } return e; };
  const lead = (p: Player, score: TeachingScore): number => known(p.id)[score].mean;
  const only: FranchiseState = { ...state, league: { ...state.league, teams: [home] } };
  const without = (gone: PlayerId | null): Map<PlayerId, Lesson> => {
    const keep = (ids: readonly PlayerId[]): PlayerId[] => ids.filter((id) => id !== gone);
    return lessonsOf({ ...only, rosters: { [team]: { ...r, active: keep(r.active), practice: r.practice, reserve: keep(r.reserve) } } }, year, { [team]: coaches[team]!.filter((c) => c.id !== gone) }, M, lead);
  };
  const by = new Map<PlayerId, TeacherView>();
  for (const [id, l] of without(null)) {
    const q = state.players[id]!, t = state.players[l.teacher], worthOf = (share: number): number => Math.max(0, Math.min(growthShown(q, cfg.aging) * (growthRate(q, 0, cfg.aging, share) - growthRate(q, 0, cfg.aging)), q.potential - overall(q)));
    const k = l.coach ? null : known(l.teacher), e = k?.leadership, at = (x: number): number => worthOf(teachingShare(Math.min(100, Math.max(0, x)), !!t?.traits.includes('mentor'), M, k && t ? { workEthic: k.workEthic.mean, seasons: t.experience + 1 } : undefined));
    const band = Math.floor(l.share / COACH_BAND) * COACH_BAND;
    const view = by.get(l.teacher) ?? { id: l.teacher, name: l.name, coach: !!l.coach, pupils: [] };
    view.pupils.push({ id, worth: e ? { lo: at(e.mean - e.sd), hi: at(e.mean + e.sd) } : { lo: worthOf(band), hi: worthOf(band + COACH_BAND) }, instead: null });
    by.set(l.teacher, view);
  }
  for (const v of by.values()) {
    const next = without(v.id);
    v.pupils = v.pupils.map((p) => ({ ...p, instead: next.get(p.id)?.name ?? null })).sort((a, b) => b.worth.hi - a.worth.hi || (a.id < b.id ? -1 : 1));
  }
  return [...by.values()].sort((a, b) => b.pupils.length - a.pupils.length || (a.id < b.id ? -1 : 1));
}

/** Who a man in the league, coaching in it or remembered by it has taught, most first. */
export const taughtBy = (state: FranchiseState, id: PlayerId): TaughtRow[] => [...(leagueOf(state)?.taught?.[id] ?? [])].sort((a, b) => sureOf(b) - sureOf(a) || (a[0] < b[0] ? -1 : 1));

/** The coach's job of a retired man, if he has one now. */
export function coachingNow(state: FranchiseState, id: PlayerId): (PositionCoach & { team: TeamId }) | null {
  for (const [team, cs] of Object.entries(leagueOf(state)?.coaches ?? {})) { const c = cs.find((x) => x.id === id && x.until >= state.clock.year); if (c) return { ...c, team }; }
  return null;
}

// ---- in words ----

/** "0.3 to 0.6 overall points a year", "up to 0.4 overall points a year"; null when it comes to nothing you would notice. */
export function worthWords(w: Worth): string | null {
  const lo = w.lo.toFixed(1), hi = w.hi.toFixed(1);
  if (hi === '0.0') return null;
  const unit = `overall point${hi === '1.0' && (lo === hi || lo === '0.0') ? '' : 's'} a year`;
  return lo === hi ? `${hi} ${unit}` : lo === '0.0' ? `up to ${hi} ${unit}` : `${lo} to ${hi} ${unit}`;
}

const HALVES = ['less than half an overall point', 'at least half an overall point', 'at least one overall point'];
/**
 * What was given, as the half point it has reached: exact numbers would give his hidden leadership away. Never rounded
 * up, so what a man gave each pupil never says more than what he gave them all.
 */
export function gaveWords(points: number): string {
  const h = Math.floor(points * 2 + 1e-9);
  return HALVES[h] ?? `at least ${h / 2} overall points`;
}

/** The most a page lists before it says how many more. */
export const TAUGHT_SHOWN = 6;
const offseasons = (n: number): string => (n === 1 ? 'one offseason' : countOf(n, 'offseason'));
export const taughtLine = (r: TaughtRow): string => `${r[1]}: ${gaveWords(sureGiven([r]))}, from ${offseasons(r[2])}`;

/** His pupils in lines, the ones he gave most first, the rest counted; none for a single one, whom `taughtSummary` names. */
export function taughtMost(rows: readonly TaughtRow[], shown = TAUGHT_SHOWN): string[] {
  if (rows.length < 2) return [];
  const all = [...rows].sort((a, b) => sureOf(b) - sureOf(a) || (a[0] < b[0] ? -1 : 1));
  return [...all.slice(0, shown).map(taughtLine), ...(all.length > shown ? [`and ${all.length - shown} more`] : [])];
}

/** One line for all he has given; null for a man who has taught nobody. */
export function taughtSummary(rows: readonly TaughtRow[]): string | null {
  if (rows.length < 2) return rows[0] ? `Taught ${taughtLine(rows[0])}.` : null;
  return `Taught ${rows.length} men at his position: ${gaveWords(sureGiven(rows))} in all.`;
}

/** Who has taught a man so far, most first: teachers still in the league, or coaching in it. */
export function teachersOf(state: FranchiseState, id: PlayerId): { name: string; times: number; points: number; sure: number }[] {
  const l = leagueOf(state), coach = new Map([...Object.values(l?.coaches ?? {}).flat(), ...Object.values(l?.coaching?.men ?? {}).filter(jobNow)].map((c) => [c.id, c.name] as const));
  return Object.entries(l?.taught ?? {}).flatMap(([t, rows]) => {
    const r = rows.find((x) => x[0] === id), p = state.players[t], name = p ? fullName(p) : coach.get(t);
    return r && name ? [{ name, times: r[2], points: r[3] / 10, sure: sureGiven([r]) }] : [];
  }).sort((a, b) => b.sure - a.sure || (a.name < b.name ? -1 : 1));
}

/**
 * Why he passes down as much as he does: only what the rule reads (`MentorConfig`), each as the impression you have of
 * it, never the score behind it. Null for a man who doesn't teach.
 */
export function whyWords(state: FranchiseState, p: Player, M: MentorConfig = DEFAULT_MENTOR_CONFIG): string | null {
  const c = characterIn(state, p.id)?.character;
  if (!c || !canTeach(p, M)) return null;
  const said = (k: TeachingScore): string | null => { const r = readOf(k, c[k]); return r.words ? `${r.hedge ? `${r.hedge.toLowerCase()} ` : 'is '}${r.words.charAt(0).toLowerCase()}${r.words.slice(1)}` : null; };
  const lead = said('leadership'), work = M.also?.workEthic ? said('workEthic') : null, seasons = p.experience + 1;
  const parts = [...(lead ? [`he ${lead}`] : []), ...(work ? [`he ${work}`] : []), ...(M.also?.years && seasons > M.minSeasons ? [`he has ${seasons} seasons behind him`] : [])];
  const from = ['his leadership', ...(M.also?.workEthic ? ['how hard he works'] : []), ...(M.also?.years ? ['his years in the league'] : []), ...(p.traits.includes('mentor') ? ['being known as a mentor'] : [])];
  const list = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  return `How much he passes down comes from ${list(from)}${parts.length ? `: ${list(parts)}` : ''}.`;
}

export interface PassingWords { /** What decides how much he passes down (`whyWords`). */ why: string | null; teaches: string[]; learns: string | null; gave: string | null; pupils: string[]; had: string[] }

/** Everything passing it down says of one man in the league, before and after; null when it says nothing (or the switch is off). */
export function passingWords(state: FranchiseState, id: PlayerId, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): PassingWords | null {
  if (!(cfg.mentor ?? DEFAULT_MENTOR_CONFIG).enabled) return null;
  const team = whereIs(state, id)?.teamId, views = team ? passingDown(state, team, cfg) : [];
  const who = (x: PlayerId): string => { const p = state.players[x]!; return `${p.position} ${fullName(p)}`; };
  const his = (views.find((v) => v.id === id)?.pupils ?? []).flatMap((p) => { const w = worthWords(p.worth); return w ? [{ ...p, w }] : []; });
  const after = new Map<string | null, PlayerId[]>();
  for (const p of his) after.set(p.instead, [...(after.get(p.instead) ?? []), p.id]);
  const names = (ids: PlayerId[]): string => { const n = ids.map((x) => state.players[x]!.lastName); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
  const one = after.size === 1, whom = (ids: PlayerId[]): string => (!one ? names(ids) : ids.length === 1 ? 'him' : 'them');
  const teaches = [
    ...his.map((p) => `${who(p.id)} would grow ${p.w} faster.`),
    ...[...after].map(([next, ids]) => `If he left, ${next ?? 'nobody'} would teach ${whom(ids)}.`),
  ];
  const mine = views.flatMap((v) => v.pupils.filter((p) => p.id === id).map((p) => ({ v, w: worthWords(p.worth) })))[0];
  const learns = mine?.w ? `${mine.v.coach ? `Coach ${mine.v.name}` : mine.v.name} would teach him: he would grow ${mine.w} faster.` : null;
  const rows = taughtBy(state, id), had = teachersOf(state, id).map((t) => `${t.name}: ${gaveWords(t.sure)}, from ${offseasons(t.times)}`);
  const out = { why: teaches.length || rows.length ? whyWords(state, state.players[id]!, cfg.mentor ?? DEFAULT_MENTOR_CONFIG) : null, teaches, learns, gave: taughtSummary(rows), pupils: taughtMost(rows), had };
  return teaches.length || learns || rows.length || had.length ? out : null;
}
