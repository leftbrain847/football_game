/**
 * Passing it down (J, 2026-12-29: who a man is "impacts decisions - not on field play. And the user should be able to
 * understand the impacts."). In the offseason a good older man speeds the growth of the men at his position who are
 * still growing: how much comes from his leadership and from the Mentor label, both of which did nothing. A man is
 * taught by one teacher, the best on his team who has the years and is better than he is; the lesson is a share of his
 * own yearly growth (`AgingConfig.growth`), so it never takes him past his ceiling and never touches a man who is done
 * growing. What each teacher has given is counted as it happens (`Taught`). The same rules for every team.
 *
 * When he retires after teaching enough he may stay with his last team as its coach at the position, and goes on
 * teaching for a few years at part of his pace.
 *
 * Pure. Nothing here touches a snap. Off nothing calls it: every offseason is as it was. On by default (docs/decisions/passing_it_down.md).
 */
import type { PersonalityKey } from '../../franchise/config';
import { ageOf, careerAges, fullName, overall } from '../../franchise/player';
import type { Position } from '../../franchise/positions';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';

export interface MentorConfig {
  /** The one switch. Off: every offseason and save is what it was before this existed. */
  enabled: boolean;
  /**
   * What a teacher adds to the share of a year's growth a pupil gets (`growth.base` + `growth.workEthic` × his work
   * ethic, 0.85 for the usual man): `leadership` for a leadership of 100, falling to nothing at `from`, and `label` more
   * for the Mentor label.
   */
  leadership: number;
  from: number;
  label: number;
  /**
   * What makes a leader teach more or less, as shares of what his leadership adds (0 and 0: leadership alone, as it
   * began): `workEthic` for a work ethic of 100, taken off for one of 0, nothing at 50; `years` once he has finished
   * `fullYears` seasons, growing from nothing at `minSeasons`. Absent (a season kept from before it): leadership alone. A man who is no leader has nothing to make more of.
   */
  also?: { workEthic: number; years: number; fullYears: number };
  /** Finished seasons a man needs before he teaches. */
  minSeasons: number;
  /** A man who has given this many overall points to at least this many men gets the Mentor label for it. */
  earn: { points: number; pupils: number };
  /** Coaching after he retires: needs this many points given; how much of his pace he keeps, and for how many offseasons. */
  coach: { points: number; pace: number; years: number };
}

export const DEFAULT_MENTOR_CONFIG: MentorConfig = {
  enabled: true,
  leadership: 0.24, from: 50, label: 0.12, minSeasons: 5,
  also: { workEthic: 0, years: 0, fullYears: 12 },
  earn: { points: 4, pupils: 3 },
  coach: { points: 3, pace: 0.75, years: 4 },
};

/** What else a teacher brings (`MentorConfig.also`): his work ethic (0 to 100), and the seasons he has finished. */
export interface Also { workEthic: number; seasons: number }
/** How much more, or less, of his leadership a man passes on for the rest of what he is (1: as it is). */
export const alsoShare = (a: Also, cfg: MentorConfig = DEFAULT_MENTOR_CONFIG): number =>
  (cfg.also ? Math.max(0, 1 + cfg.also.workEthic * ((a.workEthic - 50) / 50) + cfg.also.years * Math.min(1, Math.max(0, (a.seasons - cfg.minSeasons) / Math.max(1, cfg.also.fullYears - cfg.minSeasons)))) : 1);

/** What a man of this leadership (0 to 100) adds to a pupil's share of growth; `also`: his work ethic and years (absent: a man of 50 in his first season of teaching). */
export const teachingShare = (leadership: number, label: boolean, cfg: MentorConfig = DEFAULT_MENTOR_CONFIG, also?: Also): number =>
  cfg.leadership * Math.max(0, (leadership - cfg.from) / (100 - cfg.from)) * (also ? alsoShare(also, cfg) : 1) + (label ? cfg.label : 0);

/** The scores that decide how much a man passes on. */
export type TeachingScore = Extract<PersonalityKey, 'leadership' | 'workEthic'>;
/** A man's score as a page may know it; the offseason reads the true one. */
export type ScoreRead = (p: Player, score: TeachingScore) => number;
const TRUE_SCORE: ScoreRead = (p, k) => p.personality[k];
const shareOf = (p: Player, cfg: MentorConfig, read: ScoreRead = TRUE_SCORE): number => teachingShare(read(p, 'leadership'), p.traits.includes('mentor'), cfg, { workEthic: read(p, 'workEthic'), seasons: p.experience + 1 });

/** A retired man on a team's staff: `share` is what he adds, `until` the last season whose offseason he teaches in. */
export interface PositionCoach { id: PlayerId; name: string; pos: Position; share: number; since: number; until: number }
export type Coaches = Readonly<Record<TeamId, readonly PositionCoach[]>>;

/** Who teaches a man this offseason and what he adds to his share of growth. */
export interface Lesson { teacher: PlayerId; name: string; team: TeamId; share: number; coach?: true }

/** Still growing in `year` and short of his ceiling. */
export const growing = (p: Player, year: number): boolean => ageOf(p, year) < careerAges(p).peakAge && overall(p) < p.potential;

/** Has the years to teach once this season is done. */
export const canTeach = (p: Pick<Player, 'experience'>, cfg: MentorConfig = DEFAULT_MENTOR_CONFIG): boolean => p.experience + 1 >= cfg.minSeasons;

/**
 * Every lesson of the offseason that ages the league into `year`, by pupil, from the rosters the season ended with (a
 * man who retires that summer still taught his last season). A practice squad man can learn but not teach. The teacher
 * is whoever adds most (a tie: the lower id). `read`: what each teacher is taken to have; a preview for a person
 * hands in what he knows of it (mind/passing.ts), the offseason itself reads the true one.
 */
export function lessonsOf(state: FranchiseState, year: number, coaches: Coaches = {}, cfg: MentorConfig = DEFAULT_MENTOR_CONFIG, read: ScoreRead = TRUE_SCORE): Map<PlayerId, Lesson> {
  const out = new Map<PlayerId, Lesson>();
  for (const { id: team } of state.league.teams) {
    const r = state.rosters[team];
    if (!r) continue;
    const at = (ids: readonly PlayerId[]): Player[] => ids.flatMap((id) => state.players[id] ?? []);
    const teachers = at([...r.active, ...r.reserve]).filter((p) => canTeach(p, cfg)).map((p) => ({ p, share: shareOf(p, cfg, read), ovr: overall(p) })).filter((t) => t.share > 0);
    for (const q of at([...r.active, ...r.reserve, ...r.practice])) {
      if (!growing(q, year)) continue;
      const mine = overall(q);
      let best: Lesson | null = null;
      const offer = (l: Lesson): void => { if (!best || l.share > best.share || (l.share === best.share && l.teacher < best.teacher)) best = l; };
      for (const t of teachers) if (t.p.birthYear < q.birthYear && t.p.position === q.position && t.ovr > mine) offer({ teacher: t.p.id, name: fullName(t.p), team, share: t.share });
      for (const c of coaches[team] ?? []) if (c.pos === q.position && c.until >= year - 1) offer({ teacher: c.id, name: c.name, team, share: c.share, coach: true });
      if (best) out.set(q.id, best);
    }
  }
  return out;
}

// ---- what he has given ----

/** One pupil: his id and name, offseasons taught, overall points it made (tenths), the last season he entered on it, and
 * the same points in thousandths, each summer's rounded down: what a page may claim (`sureGiven`), since rounded tenths of many summers add up to too much. */
export type TaughtRow = [id: PlayerId, name: string, times: number, tenths: number, last: number, sure?: number];
/** By teacher: men in the league, coaches, and the retired the league remembers. */
export type Taught = Readonly<Record<PlayerId, readonly TaughtRow[]>>;

export const pointsGiven = (rows: readonly TaughtRow[] | undefined): number => (rows ?? []).reduce((a, r) => a + r[3], 0) / 10;
/** What a row may claim, in thousandths of a point; one kept before the finer count (teaching was off as shipped then) has only its tenths. */
export const sureOf = (r: TaughtRow): number => r[5] ?? r[3] * 100;
/** At least this much, in overall points, was given: each summer rounded down, so many together never claim too much. */
export const sureGiven = (rows: readonly TaughtRow[]): number => rows.reduce((a, r) => a + sureOf(r), 0) / 1000;

/** The book with an offseason's lessons in it. `gains`: overall points each pupil has because he was taught. */
export function withLessons(taught: Taught, players: FranchiseState['players'], lessons: ReadonlyMap<PlayerId, Lesson>, gains: ReadonlyMap<PlayerId, number>, year: number): Taught {
  const out: Record<PlayerId, readonly TaughtRow[]> = { ...taught };
  for (const [id, l] of lessons) {
    const gain = gains.get(id) ?? 0, tenths = Math.round(gain * 10), p = players[id];
    // His year's luck, or his ceiling, left nothing of the lesson to see: nothing is claimed.
    if (tenths <= 0 || !p) continue;
    const rows = out[l.teacher] ?? [], had = rows.find((r) => r[0] === id);
    const row: TaughtRow = [id, fullName(p), (had?.[2] ?? 0) + 1, (had?.[3] ?? 0) + tenths, year, (had ? had[5] ?? had[3] * 100 : 0) + Math.floor(gain * 1000 + 1e-6)];
    out[l.teacher] = had ? rows.map((r) => (r === had ? row : r)) : [...rows, row];
  }
  return out;
}

/** Men who have earned the Mentor label by what they gave, and don't have it yet. */
export const earnedLabel = (taught: Taught, players: FranchiseState['players'], cfg: MentorConfig = DEFAULT_MENTOR_CONFIG): PlayerId[] =>
  Object.keys(taught).filter((id) => { const p = players[id], rows = taught[id]!; return !!p && !p.traits.includes('mentor') && rows.length >= cfg.earn.pupils && pointsGiven(rows) >= cfg.earn.points; }).sort();

// ---- the job after ----

/** The coaches after this summer's retirements: time is up for some, and a man who gave enough takes the job at his position if he teaches better than whoever has it. */
export function withCoaches(coaches: Coaches, retired: readonly { player: Player; team: TeamId | null }[], taught: Taught, year: number, cfg: MentorConfig = DEFAULT_MENTOR_CONFIG): Coaches {
  const out: Record<TeamId, PositionCoach[]> = {};
  for (const [t, cs] of Object.entries(coaches)) { const left = cs.filter((c) => c.until >= year); if (left.length) out[t] = left; }
  for (const { player: p, team } of retired) {
    if (!team || pointsGiven(taught[p.id]) < cfg.coach.points) continue;
    const share = shareOf(p, cfg) * cfg.coach.pace, now = out[team] ?? [], has = now.find((c) => c.pos === p.position);
    if (has && has.share >= share) continue;
    out[team] = [...now.filter((c) => c !== has), { id: p.id, name: fullName(p), pos: p.position, share, since: year, until: year + cfg.coach.years - 1 }];
  }
  return out;
}
