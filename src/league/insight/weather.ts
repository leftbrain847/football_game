/**
 * What the weather did to a season: its snaps by the sky they were played under, and its games' scores. The snaps come
 * from the league's own film (`Tape.skies`), or are counted again from the season's play log when an old season's film
 * no longer has them (the same but for the odd option play, which the log files by its call and the film by what it
 * became); games and points come from the log alone. The regular season throughout, as the film is. Pure.
 */
import type { Tape, TapeLine } from '../match';
import type { Warehouse } from '../playlog';
import { PLAYOFF_WEEK } from '../season';
import { CLOCK_PLAYS } from '../../../engine/src';
import { PLAY_TYPES, type Dictionary, type SeasonIndex } from '../warehouse';

/** The skies in the order shown (clear, the one to compare with, first). */
export const SKIES = ['clear', 'heat', 'wind', 'rain', 'snow'] as const;
export type Sky = (typeof SKIES)[number];

/** Snaps of one kind under one sky: how many, and points added a play. */
export interface SkyPlays { snaps: number; epa: number }
export interface SkyRow {
  sky: Sky;
  /** Games, and points a team scored in one (null: the season's log isn't on this device, or keeps no scores). */
  games: number | null; points: number | null;
  /** Runs over runs and passes. */
  runShare: number; run: SkyPlays; pass: SkyPlays;
}

/** A tape line's places used here (`TapeLine`): snaps, and EPA in hundredths. */
const SNAPS = 0, EPA = 5;

const plays = (l: Readonly<TapeLine> | undefined): SkyPlays => ({ snaps: l?.[SNAPS] ?? 0, epa: l?.[SNAPS] ? l[EPA] / 100 / l[SNAPS] : 0 });

/** A season's games and points by sky, from its log. Null when no game says what sky it had (weather off, or an older log). */
export function skyGames(wh: Pick<Warehouse, 'games'>): Partial<Record<Sky, { games: number; points: number | null }>> | null {
  const out: Partial<Record<Sky, { games: number; points: number | null }>> = {};
  let any = false;
  for (const g of wh.games) {
    if (!g.sky || (g.week ?? 0) >= PLAYOFF_WEEK) continue;
    any = true;
    const at = (out[g.sky.sky as Sky] ??= { games: 0, points: 0 });
    at.games++;
    at.points = g.final && at.points !== null ? at.points + g.final[0] + g.final[1] : null;
  }
  return any ? out : null;
}

/** The snaps by sky counted from a season's log (its index and its games): what `Tape.skies` holds. Undefined when no game says its sky. */
export function skiesOf(idx: Pick<SeasonIndex, 'rows' | 'cols'>, wh: Pick<Warehouse, 'games'>, dict: Pick<Dictionary, 'programs'>): Tape['skies'] {
  const out: NonNullable<Tape['skies']> = {}, c = idx.cols;
  // A kneel or a spike is nobody's run or pass: the film leaves them out.
  const clock = new Set(CLOCK_PLAYS.map((k) => dict.programs.indexOf(`e:${k}`)));
  for (let i = 0; i < idx.rows; i++) {
    const g = wh.games[c.game[i]!], kind = PLAY_TYPES[c.type[i]!];
    if (!g?.sky || c.down[i] === 0 || (g.week ?? 0) >= PLAYOFF_WEEK || (kind !== 'run' && kind !== 'pass') || clock.has(c.program[i]!)) continue;
    const l: TapeLine = (out[`${g.sky.sky}|${kind}`] ??= [0, 0, 0, 0, 0, 0]);
    l[SNAPS]++; l[1] += c.yards[i]!; l[2] += c.success[i]!; l[EPA] += c.epa[i]!;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The season's weather, a row a sky it had; null when it recorded none. `log`: the season's games, when the device has them, and its index to count it `again` when the film is gone. */
export function weatherRows(film: Tape['skies'], log: { games: Warehouse['games']; again?: { idx: Pick<SeasonIndex, 'rows' | 'cols'>; dict: Pick<Dictionary, 'programs'> } } | null): SkyRow[] | null {
  const skies = film ?? (log?.again ? skiesOf(log.again.idx, log, log.again.dict) : undefined), games = log ? skyGames(log) : null;
  if (!skies) return null;
  const rows = SKIES.flatMap((sky): SkyRow[] => {
    const run = plays(skies[`${sky}|run`]), pass = plays(skies[`${sky}|pass`]), n = run.snaps + pass.snaps;
    if (!n) return [];
    const g = games?.[sky] ?? null;
    return [{ sky, games: g?.games ?? null, points: g && g.games && g.points !== null ? g.points / (2 * g.games) : null, runShare: run.snaps / n, run, pass }];
  });
  return rows.length ? rows : null;
}
