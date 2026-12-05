/**
 * A player's production as the Roster Grader sees it (pure): read straight out of the grader's built model
 * (`ModelOutput`, src/league/nfldata), so the player page and the grader never disagree. The role is the one he
 * played (role.ts), with his listed position alongside; the grade is the grader's production percentile within that
 * role's position group; the totals are his game log's columns summed (the log of his most-played role).
 */
import { config as PKG, type ModelOutput } from '../../../vendor/nfl_data/index.ts';
import { roleLabel } from './role';

/** How much of the grade the page shows. */
export const GRADE_VIEW = { stats: 3 };

export interface PlayerGrade {
  season: number;
  throughWeek: number;
  /** Role played (the grader's position) and "RB (DE)" with his listed position. */
  pos: string;
  label: string;
  /** Graded: his group, production percentile (0–100), rank and how many qualified. Null: not enough volume to grade. */
  grade: { group: string; groupLabel: string; production: number; rank: number; of: number; volume: string; stats: { label: string; value: string; pct: number }[] } | null;
  /** His game log summed: [column label, total], the columns with a value. */
  totals: [string, number][];
  games: number;
}

const fmt = (v: number, decimals: number, suffix = ''): string => `${v.toFixed(decimals)}${suffix}`;

/** His production in this model, or null when the season has nothing for him. `listed` is his listed position. */
export function gradeOf(out: ModelOutput, id: string, listed: string): PlayerGrade | null {
  const prof = out.profiles.find((p) => p.id === id), res = out.players.find((p) => p.id === id);
  if (!prof && !res) return null;
  const pos = prof?.pos ?? res?.depth ?? listed;
  const cols = prof ? PKG.GAME_LOG.columns[prof.kind] : [];
  const totals = cols.map((c, i) => [c.label, Math.round(prof!.log.reduce((a, r) => a + (r.v[i] ?? 0), 0) * 10 ** c.decimals) / 10 ** c.decimals] as [string, number]).filter(([, v]) => v !== 0);
  const grade = res ? {
    group: res.group, groupLabel: PKG.POSITIONS[res.group].label, production: res.scores.production, rank: res.rank, of: res.qualifiedAtPosition, volume: res.volume,
    stats: [...res.stats].sort((a, b) => b.pct - a.pct).slice(0, GRADE_VIEW.stats).map((s) => { const d = PKG.STATS[s.key]; return { label: d.label, value: fmt(s.value, d.decimals, d.suffix ?? ''), pct: s.pct }; }),
  } : null;
  return { season: out.season, throughWeek: out.throughWeek, pos, label: roleLabel(pos, listed), grade, totals, games: prof?.log.length ?? 0 };
}

/** One line in words: "2027 · RB (DE) · 78th percentile at running back (#4 of 22, 212 carries)". */
export function gradeWords(g: PlayerGrade): string {
  const nth = (n: number): string => { const r = Math.round(n), m = r % 100; return `${r}${m >= 11 && m <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][r % 10] ?? 'th'}`; };
  const head = `${g.season} · ${g.label}`;
  return g.grade ? `${head} · ${nth(g.grade.production)} percentile at ${g.grade.groupLabel.toLowerCase()} (#${g.grade.rank} of ${g.grade.of}, ${g.grade.volume})` : `${head} · not enough snaps to grade yet`;
}
