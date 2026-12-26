/**
 * Reading the game in front of you (docs/decisions/in_game_reads.md): what each unit of a league game makes of what the
 * other has called in THIS game. Found, not told: the game's own counted film (which plays this offense has run, which
 * calls this defense has made, by situation) moves the staff's estimate of what the opponent will do now, and the
 * staff's OWN film of what beats what (`TeamStaff.defense`, `<call>|<play>`, the league's real snaps) decides what to do
 * about it, through the one adaptive chooser (./choose.ts). No engine table says what a read is worth, and no written
 * rule calls a play. The same mechanism on both sides of the ball:
 *
 * - Defense: the opponent mix `callCounter` already weighs (season film) becomes that mix blended with today's counts.
 * - Offense: each play's value in the chooser gains what its film says it makes against the calls this defense is
 *   making today, beyond what it makes against the calls the league usually makes.
 *
 * With no film of this game, a staff with no film of its own, or the switch off, the call is the one it would have made.
 * Pure: same film and snap, same answer, which is why a peek and its step agree.
 *
 * The second half of this file is glue the GAME SCREEN's Smarter offense uses (src/game/next/ao_calls.ts: the engine's
 * caller over a staff's book, on snaps a person plays); the league's own read above uses none of it.
 */
import {
  aoBite, aoMen, createPlay, secondsLeftInGame, secondsLeftInHalf,
  type AoMan, type AoPlay, type AoSnap, type AoView, type DeepPartial, type GameClock,
  type GameConfig, type LayeredConfig, type PlaySetup, type ResolvedConfig, type SeriesState,
} from '../../../engine/src';
import type { NextAoConfig } from '../../../engine/src/config/next/ao';
import { DEFAULT_ADAPTIVE_CONFIG, shrink, type Belief } from './choose';
import type { PlayProgram } from './program';
import { DEFAULT_CALLER_CONFIG, playWeights, type CallerConfig, type Situation, type TeamStaff } from './staff';

/**
 * One scrimmage snap of this game, as both sidelines have it once it is over: the situation it was called in
 * (`situationOf`: early or late downs × the distance band, the key a staff's own film uses), the play the offense ran,
 * and the call the defense made (`callKey`: coverage and rushers).
 */
export type SeenSnap = readonly [sit: string, play: string, call: string];
/** A game's film so far, by the team with the ball (home, away): its snaps, in order. */
export type InGameFilm = [SeenSnap[], SeenSnap[]];
export const emptyFilm = (): InGameFilm => [[], []];

/**
 * What the reads did in a game (`GameView.reads`), by team (home, away): calls made with film of this game to read, and
 * those the read changed (the staff's own draw landed on another play, or another call).
 */
export interface ReadCounts { offense: [calls: number, changed: number]; defense: [calls: number, changed: number] }
export const emptyReads = (): [ReadCounts, ReadCounts] => [{ offense: [0, 0], defense: [0, 0] }, { offense: [0, 0], defense: [0, 0] }];

export interface InGameConfig {
  /**
   * The league's own switch over the whole read, on top of one switch a side (`next.ad.enabled`: the defense reads;
   * `next.ao.enabled`: the offense reads). Off (as shipped): a league game keeps no film and reads nothing: the league
   * before, bit for bit. Turning it on changes game results, so it is a golden re-pin and its own PR
   * (docs/decisions/goldens.md).
   */
  enabled: boolean;
  /**
   * Snaps of today's game the opponent's season mix is worth: today's counts over every situation are shrunk toward the
   * season's shares by this many snaps. The chooser's own `priorSnaps` (./choose.ts): the shrinkage a staff's film gets
   * everywhere else, not a number tuned for this.
   */
  seasonSnaps: number;
  /**
   * Today's counts in the situation at hand are shrunk toward today's mix over every situation by this many snaps (the
   * chooser's own `sitPriorSnaps`).
   */
  sitSnaps: number;
}
export const DEFAULT_INGAME_CONFIG: InGameConfig = { enabled: false, seasonSnaps: DEFAULT_ADAPTIVE_CONFIG.priorSnaps, sitSnaps: DEFAULT_ADAPTIVE_CONFIG.sitPriorSnaps };

/** Which column of a `SeenSnap` a unit reads: the defense the plays (1), the offense the calls (2). */
export const SEEN_PLAY = 1, SEEN_CALL = 2;

/**
 * The opponent's tendencies as of now, as shares summing to 1: the season's film and today's counts, weighted by counts.
 *
 *   overall[x] = (`seasonSnaps` × season share of x + times x was called today) / (`seasonSnaps` + snaps today)
 *   now[x]     = (`sitSnaps` × overall[x] + times x was called today in this situation) / (`sitSnaps` + snaps today in it)
 *
 * So one snap of today moves the estimate a little and a half of them moves it a lot, more in a situation that keeps
 * coming up. `season`: counts of any scale (the staff's season film; empty: today's counts alone are the overall).
 * Null with no film of this game: nothing to read, and the caller's own estimate stands exactly.
 */
export function tendencyNow(season: Readonly<Record<string, number>>, film: readonly SeenSnap[], col: typeof SEEN_PLAY | typeof SEEN_CALL, sit: string, cfg: Pick<InGameConfig, 'seasonSnaps' | 'sitSnaps'> = DEFAULT_INGAME_CONFIG): Record<string, number> | null {
  if (!film.length) return null;
  const all: Record<string, number> = {}, here: Record<string, number> = {};
  let nHere = 0;
  for (const s of film) {
    const x = s[col];
    all[x] = (all[x] ?? 0) + 1;
    if (s[0] === sit) { here[x] = (here[x] ?? 0) + 1; nHere++; }
  }
  let total = 0;
  for (const v of Object.values(season)) total += Math.max(0, v);
  const k1 = total > 0 ? Math.max(0, cfg.seasonSnaps) : 0, k2 = Math.max(0, cfg.sitSnaps), out: Record<string, number> = {};
  const put = (x: string): void => {
    if (x in out) return;
    const overall = (k1 * (total > 0 ? Math.max(0, season[x] ?? 0) / total : 0) + (all[x] ?? 0)) / (k1 + film.length);
    out[x] = (k2 * overall + (here[x] ?? 0)) / (k2 + nHere);
  };
  for (const x of Object.keys(season)) put(x);
  for (const x of Object.keys(all)) put(x);
  return out;
}

/**
 * What a staff's film (`TeamStaff.defense`, the league's real snaps by `<call>|<play>`) says in a form a game can keep:
 * how often the league runs each play and makes each call, each play's EPA over every call, and each cell. A staff's
 * film does not change during a game, so a game works this out once per staff.
 */
export interface FilmMemo { plays: Record<string, number>; calls: Record<string, number>; byPlay: Map<string, Belief>; pooled: number }
export function filmMemo(staff: Pick<TeamStaff, 'defense'>, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): FilmMemo {
  const plays: Record<string, number> = {}, calls: Record<string, number> = {}, byPlay = new Map<string, Belief>(), all: Belief = [0, 0];
  for (const [k, v] of Object.entries(staff.defense)) {
    const bar = k.indexOf('|');
    if (bar < 0) continue;
    const call = k.slice(0, bar), play = k.slice(bar + 1);
    plays[play] = (plays[play] ?? 0) + v[0];
    calls[call] = (calls[call] ?? 0) + v[0];
    const p = byPlay.get(play);
    if (p) { p[0] += v[0]; p[1] += v[1]; } else byPlay.set(play, [0 + v[0], 0 + v[1]]);
    all[0] += v[0]; all[1] += v[1];
  }
  return { plays, calls, byPlay, pooled: shrink(all, 0, cfg.adaptive.priorSnaps) };
}

/**
 * What each play in the book is worth more (or less) today, in EPA a snap, for the calls this defense is making:
 *
 *   Σ over calls of (share now − share the league usually makes) × (the play's EPA against that call − its EPA over every call)
 *
 * all of it the staff's own film: the play against the call (`<call>|<play>`) shrunk toward the play's own mean by the
 * chooser's `sitPriorSnaps`, that mean toward every snap's by `priorSnaps` (the hierarchy `callCounter` uses from the
 * other side). A play with no film against a call gains nothing from it, so a staff with no film is not moved. In book
 * order; goes into the chooser as an addition to each play's value (`playWeights`' `plus`).
 */
export function playEdges(staff: Pick<TeamStaff, 'book' | 'defense'>, now: Readonly<Record<string, number>>, memo: FilmMemo, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number[] {
  const a = cfg.adaptive;
  let usual = 0;
  for (const v of Object.values(memo.calls)) usual += v;
  return staff.book.map((e) => {
    const pid = e.program.id, mean = shrink(memo.byPlay.get(pid), memo.pooled, a.priorSnaps);
    let edge = 0;
    for (const [call, share] of Object.entries(now)) {
      const cell = staff.defense[`${call}|${pid}`];
      if (cell) edge += (share - (usual > 0 ? (memo.calls[call] ?? 0) / usual : 0)) * (shrink(cell, mean, a.sitPriorSnaps) - mean);
    }
    return edge;
  });
}

/**
 * The offense's weights over its book with this game read: the chooser's own (`playWeights`), each play's value plus
 * what today's calls add to it (`playEdges`). Null with no film of this game: its own call stands.
 */
export function playWeightsNow(staff: TeamStaff, sit: Situation, sk: string, base: GameConfig, film: readonly SeenSnap[], memo: FilmMemo, ig: Pick<InGameConfig, 'seasonSnaps' | 'sitSnaps'> = DEFAULT_INGAME_CONFIG, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number[] | null {
  const now = tendencyNow(memo.calls, film, SEEN_CALL, sk, ig);
  return now ? playWeights(staff, sit, base, cfg, sk, playEdges(staff, now, memo, cfg)) : null;
}

/**
 * The offense's play mix as the defense reads it now: its season mix (what `callCounter` already weighs; with none, the
 * plays on the staff's own film, what the league runs) blended with today's counts. Null with no film of this game.
 */
export function mixNow(seasonMix: Readonly<Record<string, number>>, film: readonly SeenSnap[], sk: string, memo: () => FilmMemo, ig: Pick<InGameConfig, 'seasonSnaps' | 'sitSnaps'> = DEFAULT_INGAME_CONFIG): Record<string, number> | null {
  if (!film.length) return null;
  let total = 0;
  for (const v of Object.values(seasonMix)) total += v;
  return tendencyNow(total > 0 ? seasonMix : memo().plays, film, SEEN_PLAY, sk, ig);
}

// --- the game screen's Smarter offense over a staff's book (src/game/next/ao_calls.ts); not the league's read ----------

type Shape = Pick<AoPlay, 'id' | 'key' | 'kind' | 'depth' | 'reads'>;

/** A book program as the caller knows it: the standard play it is, else the nearest one by its run, or its fake. */
export function shapeOfProgram(p: PlayProgram): Shape {
  const own = p.id.startsWith('base.') ? p.id.slice('base.'.length) : null;
  if (p.kind === 'run') return { id: p.id, key: own ?? p.run?.runId ?? '', kind: 'run' };
  return { id: p.id, key: own ?? (p.pass?.fakeRunId ? 'paBoot' : ''), kind: 'pass', depth: p.pass?.depth ?? 'medium', ...(p.pass ? { reads: p.pass.reads } : {}) };
}

/** An engine play as the caller knows it (null: not in the book). */
export function shapeOfEngine(id: string, base: Pick<GameConfig, 'plays'>): Shape | null {
  const e = base.plays.entries.find((x) => x.id === id);
  return e ? { id: e.id, key: e.id, kind: e.type, ...(e.type === 'pass' ? { depth: e.depth ?? 'medium' } : {}) } : null;
}

/** The staff's book at the odds its own film gives each play here (benched and illegal plays stay at zero). */
export function staffBook(staff: TeamStaff, sit: Situation, base: GameConfig): AoPlay[] {
  const w = playWeights(staff, sit, base);
  return staff.book.map((e, i) => ({ ...shapeOfProgram(e.program), prior: w[i]! }));
}

/** The game before a snap, as the offense's caller reads it. `cfg`: the game's resolved config (its clock). */
export function aoViewOf(g: { seed: number; snapSeed: number; series: Readonly<SeriesState>; clock: Readonly<GameClock> | null; kicks: boolean }, history: readonly AoSnap[], cfg: ResolvedConfig, men: readonly AoMan[] = []): AoView {
  const d = g.series.drive, k = g.clock, out = g.series.last?.outcome;
  return {
    seed: g.snapSeed, gameSeed: g.seed, down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal,
    lead: g.series.score[d.offense] - g.series.score[d.offense === 0 ? 1 : 0],
    clock: k ? { half: secondsLeftInHalf(k, cfg), game: secondsLeftInGame(k, cfg), secondHalf: k.quarter > Math.ceil(cfg.clock.quarters / 2), timeouts: k.timeouts[d.offense] } : null,
    kicks: g.kicks, drivePlays: d.plays,
    suddenChange: d.plays === 0 && (out === 'interception' || out === 'fumbleLost' || out === 'turnoverOnDowns'),
    men, history,
  };
}

/** The receivers and their matchups for a snap lined up as `config` and `setup` (`onField`: who they are). */
export const menOf = (config: ResolvedConfig, setup: PlaySetup, onField: Readonly<Record<string, { id: string }>>, c: NextAoConfig): AoMan[] =>
  aoMen(createPlay(config, setup), config, (spot) => onField[spot]?.id ?? spot, c);

/**
 * The layer a play-action snap carries: the bite its runs today have earned (`aoBite`). None on any other play.
 * `config`: the snap's own, whose playbook holds the play called.
 */
export function biteLayerOf(playId: string, config: Pick<GameConfig, 'plays'>, history: readonly AoSnap[], c: NextAoConfig): DeepPartial<LayeredConfig>[] {
  const p = config.plays.entries.find((e) => e.id === playId);
  if (p?.type !== 'pass' || !p.fake) return [];
  return [{ plays: { biteMs: Math.round(config.plays.biteMs * aoBite(history, c)) } }];
}
