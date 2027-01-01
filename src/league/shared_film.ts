/**
 * What the league has learned, shared (J, 2026-12-25: a house rule paying for hurdles changed nobody's play, because a
 * back learns only from his own tries and almost nobody tries one). Every player's own record of his decisions (engine
 * `Tendencies`) stays his own; what he plays with starts from the league's: for each option of each decision, what it
 * has earned a try for every player at his position, as if he had tried it `tries` times himself. So a choice that
 * starts paying (a rule change, a new kind of body) spreads from the few who try it to everyone who could, the way a
 * coach teaches what the film shows, and one that stops paying fades the same way. With no film, or switched off,
 * every record is the player's own, as before. Pure.
 */
import { DECISION_IDS, DECISIONS, DEFAULT_GAME_CONFIG, type DecisionId, type Tendencies } from '../../engine/src';
import type { PlayerId } from '../franchise/types';

export interface SharedFilmConfig {
  enabled: boolean;
  /** The tries of league knowledge a player's record is given for each option the league has tried. */
  tries: number;
  /**
   * The league's own doubt: an option's EPA a try is shrunk toward the decision's league average as if the league had
   * tried it this many more times at that average, so a handful of tries says little.
   */
  priorTries: number;
  /** An option the league has tried fewer times than this is not shared yet. */
  minTries: number;
  /**
   * For `moveWon` (wins beyond the odds given, not EPA): the doubt a player has about himself, in tries (engine
   * `moves.ai.ev.record.priorTries`, the default). The league's average is what he starts from: see `lesson`.
   */
  oddsTries?: number;
  /**
   * How much of the `moveWon` lesson he is given, as `tries` is for the rest (the Players slider, ./learning/players.ts;
   * absent: 1, all of it and no more). Under 1 he starts that share of the way from "as expected" to the league's
   * average; over 1 he starts at the average and is surer of it, by as many of his doubt's tries again.
   */
  oddsWeight?: number;
}

/**
 * On since its fingerprint re-pin, 2026-12-25 (it changes every league's results from the second week on): `tries` 24 is two of a
 * player's own priors (`moves.ai.learn.priorTries` 12), so the league's film outweighs his doubt and his own tries
 * outweigh the league's once he has a few dozen.
 */
export const DEFAULT_SHARED_FILM: SharedFilmConfig = { enabled: true, tries: 24, priorTries: 20, minTries: 3 };

/** The league's records by group (a position): every player's record in the group, summed. */
export type LeagueFilm = Record<string, Tendencies>;

const add = (a: readonly number[] | undefined, b: readonly number[]): number[] => {
  const out = [...(a ?? [])];
  while (out.length < b.length) out.push(0);
  for (let i = 0; i < b.length; i++) out[i] = (out[i] ?? 0) + (b[i] ?? 0);
  return out;
};

/** Every player's record summed by his group (`groupOf`: his position; a player without one is left out). */
export function leagueFilm(records: Readonly<Record<PlayerId, Tendencies>>, groupOf: (id: PlayerId) => string | undefined): LeagueFilm {
  const out: Record<string, Partial<Record<DecisionId, number[]>>> = {};
  for (const id of Object.keys(records).sort()) {
    const g = groupOf(id);
    if (g === undefined) continue;
    const o = (out[g] ??= {});
    for (const d of DECISION_IDS) { const r = records[id]![d]; if (r && r.length) o[d] = add(o[d], r); }
  }
  return out;
}

/**
 * What a group's film teaches: per decision, `[tries, EPA]` per option to add to a player's own record. Each option
 * the league has tried at least `minTries` times gets `tries` tries at its league EPA a try (shrunk toward the
 * decision's league average by `priorTries`); the rest get nothing. Hundredths, whole numbers, like every record.
 * `moveWon` is taught differently: its zero already means "as expected", so what the league finds is where a man starts
 * from (his doubt pulls him to the league's average, not to none), itself doubted by the same number of tries. It adds
 * wins and no tries, since the tries are his doubt, which the engine already counts (past `oddsWeight` 1 it adds tries too).
 */
export function lesson(film: Tendencies | undefined, cfg: SharedFilmConfig = DEFAULT_SHARED_FILM): Tendencies {
  const out: Partial<Record<DecisionId, number[]>> = {};
  if (!film || !cfg.enabled || cfg.tries <= 0) return out;
  for (const d of DECISION_IDS) {
    const rec = film[d], n = DECISIONS[d].length;
    if (!rec || !rec.length) continue;
    if (d === 'moveWon') {
      const doubt = Math.max(0, cfg.oddsTries ?? DEFAULT_GAME_CONFIG.moves.ai.ev.record.priorTries);
      const row = new Array<number>(2 * n).fill(0), weight = cfg.oddsWeight ?? 1, surer = Math.round(doubt * Math.max(0, weight - 1));
      for (let i = 0; i < n; i++) {
        const k = Math.max(0, rec[2 * i] ?? 0);
        if (k < cfg.minTries) continue;
        row[2 * i] = surer; row[2 * i + 1] = Math.round((weight * doubt * (rec[2 * i + 1] ?? 0)) / (doubt + k)) || 0;
      }
      if (row.some((x) => x !== 0)) out[d] = row;
      continue;
    }
    let tries = 0, epa = 0;
    for (let i = 0; i < n; i++) { tries += Math.max(0, rec[2 * i] ?? 0); epa += rec[2 * i + 1] ?? 0; }
    if (tries <= 0) continue;
    const mean = epa / tries, row = new Array<number>(2 * n).fill(0);
    let any = false;
    for (let i = 0; i < n; i++) {
      const k = Math.max(0, rec[2 * i] ?? 0);
      if (k < cfg.minTries) continue;
      const per = (cfg.priorTries * mean + (rec[2 * i + 1] ?? 0)) / (cfg.priorTries + k);
      row[2 * i] = cfg.tries; row[2 * i + 1] = Math.round(cfg.tries * per) || 0;
      any = true;
    }
    if (any) out[d] = row;
  }
  return out;
}

/**
 * The records the next games are played with: each player in `players` (id → his group) gets his own record plus his
 * group's lesson. Players with neither are left out. `records` is not changed. Switched off: `records` itself.
 */
export function withLeagueFilm(records: Readonly<Record<PlayerId, Tendencies>>, players: Readonly<Record<PlayerId, string | undefined>>, cfg: SharedFilmConfig = DEFAULT_SHARED_FILM): Readonly<Record<PlayerId, Tendencies>> {
  if (!cfg.enabled || cfg.tries <= 0) return records;
  const film = leagueFilm(records, (id) => players[id]);
  const lessons: Record<string, Tendencies> = {};
  for (const g of Object.keys(film)) lessons[g] = lesson(film[g], cfg);
  const out: Record<PlayerId, Tendencies> = {};
  for (const id of Object.keys(players).sort()) {
    const g = players[id], own = records[id], l = g === undefined ? undefined : lessons[g];
    if (!l || !Object.keys(l).length) { if (own) out[id] = own; continue; }
    const t: Partial<Record<DecisionId, readonly number[]>> = { ...(own ?? {}) };
    for (const d of Object.keys(l) as DecisionId[]) t[d] = add(own?.[d], l[d]!);
    out[id] = t;
  }
  // A player no longer in `players` (cut, retired) keeps his own record.
  for (const id of Object.keys(records)) if (!(id in out) && !(id in players)) out[id] = records[id]!;
  return out;
}
