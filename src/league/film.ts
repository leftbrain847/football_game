/**
 * How long the league keeps each season's full film (`SeasonSummary.tape`). The newest seasons keep all of it; older
 * ones keep what the League screens read from them: each play's season line (snaps, yards, successes, touchdowns,
 * turnovers, points added: the Plays charts, play of the year, the lore) and how many teams ran each play
 * (`runBy`), and its snaps by the sky they were played under (`skies`, about ten short lines). Per-team, matchup,
 * situation, carrier and expected-points tables go: the staffs learn only from the season just played (its
 * `LeagueSeason.tape`, never the history), and nothing else reads an old season's. In a 32-team league that takes a
 * season's summary from about 42 KB to about 10 KB. Pure, no imports at run time (the
 * franchise save's migration uses it too).
 */
import type { Tape, TapeLine } from './match';

/** Seasons that keep their full film, newest first (at least the last one: the Styles tab reads it). */
export const DEFAULT_TAPE_SEASONS = 3;

/**
 * What a slimmed season may weigh in a save (held by a test): a base for the league-wide parts (leaders, playoffs,
 * play lines) plus a share per team (records, who ran what). Measured: about 10 KB a season for 32 teams (42 KB with
 * the full film), 6 KB for 4 (7.2 KB once the season leaders and notes counted every carrier move, 2026-12-05).
 * An alarm for bloat, not a cap: nothing in the game stops at it. Ordinary 4-team seasons run 6.7 to 8.4 KB (more than half
 * of it the season leaders), so the base leaves a fifth of room over the largest seen (J, 2027-01-01: "10k go", for 4 teams).
 */
export const SLIM_BUDGET = { baseBytes: 8800, bytesPerTeam: 300 };

/** A season summary as far as its film goes (history.ts `SeasonSummary`). */
export interface FilmOf { tape: Tape; runBy?: Record<string, number> }

/** Teams that ran each play (a snap or more), from the per-team film. */
export function runByOf(t: Pick<Tape, 'teams'>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const plays of Object.values(t.teams ?? {})) for (const [id, l] of Object.entries(plays)) if ((l[0] ?? 0) > 0) out[id] = (out[id] ?? 0) + 1;
  return out;
}

/** An old season's film: the play lines, who ran them and the weather's lines. Already slim: unchanged. */
export function slimFilm<T extends FilmOf>(h: T): T {
  if (h.runBy) return h;
  const plays: Record<string, TapeLine> = h.tape.plays ?? {};
  return { ...h, runBy: runByOf(h.tape), tape: { plays, defense: {}, carriers: {}, teams: {}, matchups: {}, sits: {}, defSits: {}, ep: {}, ...(h.tape.skies ? { skies: h.tape.skies } : {}) } };
}

/** The history with every season but the newest `keep` slimmed. */
export function trimFilm<T extends FilmOf>(history: readonly T[], keep: number = DEFAULT_TAPE_SEASONS): T[] {
  const full = Math.max(1, Math.floor(keep));
  return history.map((h, i) => (i < history.length - full ? slimFilm(h) : h));
}

/** Teams that ran a play in a season: from its film, full or slim. */
export const teamsRan = (h: FilmOf, id: string): number =>
  h.runBy ? (h.runBy[id] ?? 0) : Object.values(h.tape.teams ?? {}).filter((m) => (m[id]?.[0] ?? 0) > 0).length;
