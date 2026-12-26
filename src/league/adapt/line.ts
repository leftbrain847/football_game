/**
 * The check at the line (docs/decisions/league_checks.md): once the defense is lined up, an AI staff's offense looks at
 * what it SHOWS (where its men stand: how many in the box, how many deep) and may change to another play it holds.
 *
 * Found, not told. Nothing here says what a look means or what beats it:
 *
 * - What the look could be: the staff knows how each call on its film lines up against the formation it is in (the
 *   engine's own alignment, with no disguise), so the calls behind a look are the ones that line up the same way, at the
 *   odds the league makes them: its season film's counts, with this game's calls counted in only when its offense reads
 *   the game (the in-game read's switches, ./ingame.ts; off, the season film alone and no film of the game is kept). A
 *   look no call on its film lines up as is not read.
 * - What beats it: the staff's own film of each play against each call (`TeamStaff.defense`, `<call>|<play>`), shrunk
 *   as the chooser shrinks it everywhere else (./ingame.ts `playEdges`).
 * - Whether to check: the chooser's own weights with that value in them (`playWeights`' `plus`), over the plays it can
 *   get to from where it stands, drawn with the draw its first call used. So with nothing learned from the look the
 *   call stands exactly; weight the look takes off the called play makes leaving it likelier, though how often it leaves
 *   also depends on where the other plays' weights moved (it is a re-draw, not a rate). It never checks
 *   to a play its film rates worse against the look than the one called.
 *
 * It reads the shown alignment only, never the call: under a disguise it is fooled, as it should be. The defense does
 * not answer (the quick game's defense does not either; only a person there may). Pure and seeded.
 */
import type { PlayState } from '../../../engine/src';
import type { NextAoConfig } from '../../../engine/src/config/next/ao';
import { pickIndex, shrink } from './choose';
import type { FilmMemo } from './ingame';
import { DEFAULT_CALLER_CONFIG, type CallerConfig, type TeamStaff } from './staff';

export interface LineCheckConfig {
  /**
   * The league's switch, on top of the engine's (`next.ao.enabled`: Smarter offense, which every league game has on
   * through `NEXT_ALL_ON`). Off (as shipped): no staff looks, the league before bit for bit. Turning it on changes adaptive
   * games, so it is a golden re-pin and its own PR (docs/decisions/goldens.md). A league with no staffs has no film to
   * value a look with: on is off there.
   */
  enabled: boolean;
  /** The share of snaps a staff looks at all (a draw on the snap's seed with `salt`). 1: every snap. */
  chance: number;
  salt: number;
  /** Only to a play that lines up exactly as the one called (nobody changes personnel or formation at the line). */
  sameFormation: boolean;
  /** The kinds of play it may check out of, and into. */
  from: ('run' | 'pass')[];
  to: ('run' | 'pass')[];
  /** Its film must rate the new play more than this much better (EPA a snap) against the look than the one called. */
  minGainEpa: number;
}

/**
 * Defaults: off; looks on every snap; same formation only; out of and into runs and passes alike; any gain its film
 * shows. No number here sets how strongly a look moves a call: that is the chooser's own (`AdaptiveConfig`).
 */
export const DEFAULT_LINE_CHECK_CONFIG: LineCheckConfig = { enabled: false, chance: 1, salt: 0x51c3, sameFormation: true, from: ['run', 'pass'], to: ['run', 'pass'], minGainEpa: 0 };

/** The decision's name on film (`Tape.decisions`): `check@<look>|stay` and `check@<look>|check`, by the snap's EPA. */
export const CHECK_DECISION = 'check';
export const CHECK_OPTIONS = ['stay', 'check'] as const;

/** What the box is (the engine's own measure of a loaded one, `next.ao.check`). */
export type LookBox = Pick<NextAoConfig['check'], 'boxWideYds' | 'boxDeepYds' | 'deepYds'>;

/**
 * What a defense shows before the snap, from where its men stand and nothing else: `<men in the box>-<men deep>`.
 * The same box the quick game's check reads (`aoLook`), counted instead of compared with a threshold.
 */
export function shownLook(state: Pick<PlayState, 'disks' | 'spotX' | 'losY'>, K: LookBox): string {
  let box = 0, deep = 0;
  for (const d of state.disks) {
    if (d.side !== 'defense') continue;
    const wide = Math.abs(d.pos.x - state.spotX), back = d.pos.y - state.losY;
    if (wide <= K.boxWideYds && back <= K.boxDeepYds) box++;
    if (back >= K.deepYds) deep++;
  }
  return `${box}-${deep}`;
}

/**
 * The calls that could be behind a look, as shares summing to 1: `prior` (how often each call is made, any scale) kept
 * for the calls that line up as the look does (`lookOf`: a call's own look against this formation), nothing for the
 * rest. Null when no call lines up that way: the look is not one its film knows.
 */
export function callsBehind(look: string, prior: Readonly<Record<string, number>>, lookOf: (call: string) => string | null): Record<string, number> | null {
  const out: Record<string, number> = {};
  let total = 0;
  for (const [call, w] of Object.entries(prior)) {
    if (!(w > 0) || lookOf(call) !== look) continue;
    out[call] = w;
    total += w;
  }
  if (!(total > 0)) return null;
  for (const k of Object.keys(out)) out[k] = out[k]! / total;
  return out;
}

/**
 * What the staff's film says each play in its book makes against the calls `q` (shares): each play against each call
 * shrunk toward the play's own mean, that toward every snap's (the hierarchy `playEdges` uses). EPA a snap, book order.
 */
export function lookValues(staff: Pick<TeamStaff, 'book' | 'defense'>, q: Readonly<Record<string, number>>, memo: FilmMemo, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number[] {
  const a = cfg.adaptive;
  return staff.book.map((e) => {
    const pid = e.program.id, mean = shrink(memo.byPlay.get(pid), memo.pooled, a.priorSnaps);
    let v = 0;
    for (const [call, share] of Object.entries(q)) v += share * shrink(staff.defense[`${call}|${pid}`], mean, a.sitPriorSnaps);
    return v;
  });
}

/**
 * The play to check to (its index in the book), or null to stay with the call.
 *
 * `called`: the play called; `w0`: the weights it was drawn from, with the draw `u`; `w1`: the same weights with the
 * look in them; `values`: `lookValues`. The draw is carried over: where `u` fell inside the called play's own share of
 * `w0` is where it falls among the plays it can check to (`can`), so if the look moved no weight the call stands. When
 * the look only moves weight from the plays before the others in the book onto the rest (the tested shape: runs halved,
 * passes up), a call is left exactly as often as weight left it; in general it is a re-draw, and how often a call is
 * left depends on where every play's weight moved.
 */
export function checkTo(book: readonly { program: { kind: 'run' | 'pass' } }[], called: number, w0: readonly number[], w1: readonly number[], u: number, values: readonly number[], can: (i: number) => boolean, cfg: Pick<LineCheckConfig, 'from' | 'to' | 'minGainEpa'> = DEFAULT_LINE_CHECK_CONFIG): number | null {
  const own = book[called];
  if (!own || !cfg.from.includes(own.program.kind) || !(w0[called]! > 0)) return null;
  const open = book.map((e, i) => i === called || (cfg.to.includes(e.program.kind) && w0[i]! > 0 && can(i)));
  let all = 0, before = 0, openAll = 0, openBefore = 0;
  w0.forEach((w, i) => { all += w; if (i < called) before += w; if (open[i]) { openAll += w; if (i < called) openBefore += w; } });
  // Where the draw fell inside the called play's share, 0 to 1.
  const rel = Math.max(0, Math.min(1, (u * all - before) / w0[called]!));
  const to = pickIndex(w1.map((w, i) => (open[i] ? w : 0)), (openBefore + rel * w0[called]!) / openAll);
  return to !== called && open[to] && values[to]! - values[called]! > cfg.minGainEpa ? to : null;
}
