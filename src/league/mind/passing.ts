/**
 * Passing it down, as a person sees it (the rule is mentor.ts). Before: who would teach whom if the offseason came
 * today and what it is worth, by what you know of each man's leadership (never the true score), and who would step in
 * if a teacher left. After: who a man has taught, counted. Pure.
 */
import { DEFAULT_CHARACTER_CONFIG } from '../../franchise/mind/character';
import { overall } from '../../franchise/player';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { growthRate, growthShown } from '../develop';
import { leagueOf } from '../saved';
import { characterIn } from './know';
import { DEFAULT_MENTOR_CONFIG, lessonsOf, pointsGiven, teachingShare, type Lesson, type PositionCoach, type TaughtRow } from './mentor';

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
  const seen = new Map<PlayerId, { mean: number; sd: number }>();
  const known = (id: PlayerId): { mean: number; sd: number } => { let e = seen.get(id); if (!e) { e = characterIn(state, id)?.character.leadership ?? DEFAULT_CHARACTER_CONFIG.prior; seen.set(id, e); } return e; };
  const lead = (p: Player): number => known(p.id).mean;
  const only: FranchiseState = { ...state, league: { ...state.league, teams: [home] } };
  const without = (gone: PlayerId | null): Map<PlayerId, Lesson> => {
    const keep = (ids: readonly PlayerId[]): PlayerId[] => ids.filter((id) => id !== gone);
    return lessonsOf({ ...only, rosters: { [team]: { ...r, active: keep(r.active), practice: r.practice, reserve: keep(r.reserve) } } }, year, { [team]: coaches[team]!.filter((c) => c.id !== gone) }, M, lead);
  };
  const by = new Map<PlayerId, TeacherView>();
  for (const [id, l] of without(null)) {
    const q = state.players[id]!, t = state.players[l.teacher], worthOf = (share: number): number => Math.max(0, Math.min(growthShown(q, cfg.aging) * (growthRate(q, 0, cfg.aging, share) - growthRate(q, 0, cfg.aging)), q.potential - overall(q)));
    const e = l.coach ? null : known(l.teacher), at = (x: number): number => worthOf(teachingShare(Math.min(100, Math.max(0, x)), !!t?.traits.includes('mentor'), M));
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

/** Who a man in the league (or coaching in it) has taught, most first. */
export const taughtBy = (state: FranchiseState, id: PlayerId): TaughtRow[] => [...(leagueOf(state)?.taught?.[id] ?? [])].sort((a, b) => b[3] - a[3] || (a[0] < b[0] ? -1 : 1));

/** The coach's job of a retired man, if he has one now. */
export function coachingNow(state: FranchiseState, id: PlayerId): (PositionCoach & { team: TeamId }) | null {
  for (const [team, cs] of Object.entries(leagueOf(state)?.coaches ?? {})) { const c = cs.find((x) => x.id === id && x.until >= state.clock.year); if (c) return { ...c, team }; }
  return null;
}

// ---- in words ----

/** "0.3 to 0.6 points a year", "up to 0.4 points a year"; null when it comes to nothing you would notice. */
export function worthWords(w: Worth): string | null {
  const lo = w.lo.toFixed(1), hi = w.hi.toFixed(1);
  if (hi === '0.0') return null;
  const unit = `point${hi === '1.0' && (lo === hi || lo === '0.0') ? '' : 's'} a year`;
  return lo === hi ? `${hi} ${unit}` : lo === '0.0' ? `up to ${hi} ${unit}` : `${lo} to ${hi} ${unit}`;
}

const HALVES = ['a little', 'about half a point', 'about a point'];
/** What was given, to the nearest half point: exact numbers would give his hidden leadership away. */
export function gaveWords(points: number): string {
  const h = Math.round(points * 2);
  return HALVES[h] ?? `about ${h / 2} points`;
}

const offseasons = (n: number): string => (n === 1 ? 'one offseason' : `${n} offseasons`);
export const taughtLine = (r: TaughtRow): string => `${r[1]}: ${gaveWords(r[3] / 10)} over ${offseasons(r[2])}`;

/** One line for all he has given; null for a man who has taught nobody. */
export function taughtSummary(rows: readonly TaughtRow[]): string | null {
  if (!rows.length) return null;
  return `Taught ${rows.length === 1 ? 'one man' : `${rows.length} men`} at his position: ${gaveWords(pointsGiven(rows))} in all.`;
}
