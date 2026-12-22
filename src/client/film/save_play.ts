/**
 * "Save to reel" from a game being played (the pause menu's play-by-play, and after the whistle): the snap's row in
 * the game's play log, with a caption and the two teams' looks, onto the device's shelf. Loaded on the tap, so the
 * game screen's bundle stays as it was; no franchise or insight code.
 */
import { playByPlay, DEFAULT_PAUSE_MENU } from '../../game/pause_menu';
import type { Warehouse } from '../../league/playlog';
import { entryOf } from '../../league/store/reels';
import type { TeamSpec } from '../../teams';
import { openSaveSheet } from './save_sheet';
import { deviceShelf } from './shelves';

/** The `from.world` of a snap saved on the game screen (no league page to link back to). */
export const GAME_WORLD = 'game';

/** "OTT v HWK · 3rd & 4 · what happened", from the game's own play-by-play. */
export function playCaption(wh: Warehouse, row: number, sides: readonly [TeamSpec, TeamSpec]): string {
  const abbr: [string, string] = [sides[0].abbreviation, sides[1].abbreviation];
  const line = playByPlay(wh, abbr, () => false, { ...DEFAULT_PAUSE_MENU, listMax: Infinity }).find((l) => l.row === row);
  return [`${abbr[0]} v ${abbr[1]}`, line?.situation, line?.text].filter(Boolean).join(' · ');
}

export const gameEntry = (wh: Warehouse, row: number, sides: readonly [TeamSpec, TeamSpec]) =>
  entryOf(wh, row, { world: GAME_WORLD, season: 0, row }, playCaption(wh, row, sides), { home: sides[0], away: sides[1] });

export function openSavePlay(wh: Warehouse, row: number, sides: readonly [TeamSpec, TeamSpec], onClose: () => void): () => void {
  return openSaveSheet(async () => [deviceShelf()], () => gameEntry(wh, row, sides), onClose);
}
