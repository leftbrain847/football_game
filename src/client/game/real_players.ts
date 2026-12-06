/**
 * 3d_engine's real players, loaded once a page (their own chunk) and kept: every game (and every 3D replay) after the
 * first reuses the parsed bodies, clips and the gear already sewn for each body (cached on the kit's assets).
 */
import type { PlayerKit } from './players';

let realPlayers: Promise<PlayerKit> | null = null;
export function loadRealPlayers(): Promise<PlayerKit> {
  realPlayers ??= import('./engine_kit').then((m) => m.loadEngineKit()).catch((e: unknown) => {
    realPlayers = null;
    throw e;
  });
  return realPlayers;
}
