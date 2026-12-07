/**
 * Playing a gauntlet: the draft as you tap it, a snap stage's game for the game screen (one snap from the stage's
 * spot under its layer, your five against average men), and its result read off the game log. Pure: the client
 * runs the screen and keeps the run.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, type GameConfig } from '../../../engine/src';
import { averageLineup } from '../../game/rep';
import type { Lineups, PlayRecord } from '../../game/session';
import { PICK_ORDER, SNAP_FLOW, gauntletLineup, snapCleared, stageLayer, type Gauntlet, type Spend, type Stage } from './index';

/** Picks as you make them: one entry per `PICK_ORDER` place, '' while open. */
export type DraftSlots = string[];
export const emptyDraft = (): DraftSlots => PICK_ORDER.map(() => '');

/**
 * Tap a pool player: off if he's in; else into the first open place for his position, else in place of the
 * earliest pick at it (so with two receivers in, a third replaces the first).
 */
export function toggleDraft(g: Pick<Gauntlet, 'pool'>, draft: DraftSlots, id: string): DraftSlots {
  const p = g.pool.find((x) => x.id === id);
  if (!p) return draft;
  const out = [...draft];
  const at = out.indexOf(id);
  if (at >= 0) { out[at] = ''; return out; }
  const places = PICK_ORDER.map((pos, i) => (pos === p.pos ? i : -1)).filter((i) => i >= 0);
  const open = places.find((i) => !out[i]);
  if (open !== undefined) { out[open] = id; return out; }
  // Full: the earliest place moves up, he takes the last.
  for (let k = 0; k < places.length - 1; k++) out[places[k]!] = out[places[k + 1]!]!;
  out[places[places.length - 1]!] = id;
  return out;
}

export const draftDone = (draft: DraftSlots): boolean => draft.every(Boolean);

/**
 * A snap stage's game: its base config, the two lineups (yours, average men), the one-snap flow, and `noWatch`: the
 * game screen offers no Watch or Sim on it, so the AI never plays your snap.
 */
export function snapGame(g: Gauntlet, stage: Stage, picks: readonly string[], spends: readonly Spend[] = []): { base: GameConfig; lineups: Lineups; flow: typeof SNAP_FLOW; noWatch: true } {
  if (stage.kind !== 'snap') throw new Error('not a snap stage');
  const base = deepMerge(DEFAULT_GAME_CONFIG, stageLayer(stage) as GameConfig);
  return { base, lineups: [gauntletLineup(g.pool, picks, spends), averageLineup('gauntlet-defense')], flow: SNAP_FLOW, noWatch: true };
}

/** Your snap's result from the game log (your first play); none played reads as a miss. */
export function snapResult(log: readonly Pick<PlayRecord, 'offense' | 'outcome' | 'yards'>[]): { cleared: boolean; outcome: string; yards: number } {
  const mine = log.find((p) => p.offense === 0);
  if (!mine) return { cleared: false, outcome: 'none', yards: 0 };
  return { cleared: snapCleared(mine.outcome), outcome: mine.outcome, yards: Math.round(mine.yards) };
}
