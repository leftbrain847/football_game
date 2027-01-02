/** The full-play test (docs/decisions/learned_matchups.md), opened from the Learned tile in the test build. Its dials stay on this device. `minds`: instead of the trained ones that ship. */
import type { Library } from '../game/learned/full/minds';
import { allTeams } from './game/pick';

export const FULL_STORE = 'football-game.learned.full.v1';

const read = (): unknown => { try { return JSON.parse(window.localStorage.getItem(FULL_STORE) ?? 'null'); } catch { return null; } };
const write = (v: unknown): void => { try { window.localStorage.setItem(FULL_STORE, JSON.stringify(v)); } catch { /* not kept: fine */ } };

export async function startFullPlay(onExit: () => void, minds: Library | null = null): Promise<void> {
  const { league } = allTeams();
  const home = league[0], away = league[1] ?? league[0];
  if (!home || !away) return onExit();
  const [{ runGame }, { fullRun }, library] = await Promise.all([import('./game/screen'), import('./game/full_run'), minds ?? import('../game/learned/full/minds').then((m) => m.loadLibrary())]);
  runGame(home, away, onExit, { learned: fullRun({ stored: read(), keep: write, library, start: crypto.getRandomValues(new Uint32Array(1))[0] ?? 1 }) });
}
