/**
 * Body preferences: which bodies win, as the film shows it. Every carry is taped by who carried it (position and
 * weight bin) with its EPA; each staff keeps that as beliefs (`TeamStaff.bodies`) and turns them into how much more
 * (or less) it values a player of that body in the draft and free agency. Heavy backs who truck their way to EPA get
 * drafted higher by staffs that trust the film; nobody is told to like them. Pure.
 */
import type { TeamId } from '../../franchise/types';
import type { Tape } from '../match';
import type { Belief, TeamStaff } from './staff';

export interface PrefsConfig {
  /** Snaps of prior (at the position's mean EPA) a body's belief starts with. */
  priorSnaps: number;
  /** Draft value multiplier per EPA per snap above the position mean, times the staff's trust. */
  perEpa: number;
  /** The most a preference moves a value, either way. */
  max: number;
  /** Free agency: overall points per unit of preference (a 0.1 preference = this × 0.1 points). */
  faPoints: number;
}

export const DEFAULT_PREFS_CONFIG: PrefsConfig = { priorSnaps: 80, perEpa: 1.5, max: 0.25, faPoints: 30 };

const posOf = (key: string): string => key.slice(0, key.indexOf(':'));

/** A staff's beliefs about bodies plus this season's film (not yet studied): `[snaps, EPA]` per body. `rate`: how fast the league's offenses learn (./speed.ts; ball carriers are theirs). */
export function bodiesSeen(staff: TeamStaff, tape: Tape | null, rate = 1): Record<string, Belief> {
  const out: Record<string, Belief> = {};
  for (const [k, b] of Object.entries(staff.bodies ?? {})) out[k] = [b[0], b[1]];
  if (tape && rate > 0) for (const [k, l] of Object.entries(tape.carriers)) { const o = out[k] ?? [0, 0]; out[k] = [o[0] + rate * l[0], o[1] + (rate * l[5]) / 100]; }
  return out;
}

/** A staff's preferences: per body, the value multiplier on top of 1 (its EPA per carry against its position's). */
export function prefsOf(staff: TeamStaff, tape: Tape | null, cfg: PrefsConfig = DEFAULT_PREFS_CONFIG, rate = 1): Record<string, number> {
  const seen = bodiesSeen(staff, tape, rate), byPos: Record<string, Belief> = {};
  for (const [k, b] of Object.entries(seen)) { const p = posOf(k), o = byPos[p] ?? [0, 0]; byPos[p] = [o[0] + b[0], o[1] + b[1]]; }
  const out: Record<string, number> = {};
  for (const [k, b] of Object.entries(seen)) {
    const pos = byPos[posOf(k)]!, mean = pos[0] ? pos[1] / pos[0] : 0;
    const shrunk = (b[1] + cfg.priorSnaps * mean) / (b[0] + cfg.priorSnaps);
    const v = Math.max(-cfg.max, Math.min(cfg.max, cfg.perEpa * staff.style.trust * (shrunk - mean)));
    if (Math.abs(v) >= 0.005) out[k] = Math.round(v * 1000) / 1000;
  }
  return out;
}

/**
 * Carrier preferences widened by the field film (src/league/usage: every position's bodies, by EPA on the field past
 * what ratings expect, so blockers, receivers and defenders too): summed per body, held to ±`max`.
 */
export function withFieldPrefs(carriers: Record<TeamId, Record<string, number>>, field: Record<TeamId, Record<string, number>>, cfg: PrefsConfig = DEFAULT_PREFS_CONFIG): Record<TeamId, Record<string, number>> {
  const out: Record<TeamId, Record<string, number>> = {};
  for (const t of [...new Set([...Object.keys(carriers), ...Object.keys(field)])].sort()) {
    const m: Record<string, number> = { ...(carriers[t] ?? {}) };
    for (const [k, v] of Object.entries(field[t] ?? {})) m[k] = Math.round(Math.max(-cfg.max, Math.min(cfg.max, (m[k] ?? 0) + v)) * 1000) / 1000;
    out[t] = m;
  }
  return out;
}

/** Every staff's preferences, for the draft and free agency. `tape`: the season's film, or each team's own (../learning/film.ts). */
export function leaguePrefs(staffs: Record<TeamId, TeamStaff>, tape: Tape | null | ((team: TeamId) => Tape), cfg: PrefsConfig = DEFAULT_PREFS_CONFIG, rate = 1): Record<TeamId, Record<string, number>> {
  const out: Record<TeamId, Record<string, number>> = {};
  for (const [t, st] of Object.entries(staffs)) out[t] = prefsOf(st, typeof tape === 'function' ? tape(t) : tape, cfg, rate);
  return out;
}
