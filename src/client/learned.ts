/** The learned Oklahoma drill from the title screen (docs/decisions/learned_matchups.md). What they learn from you stays on this device. */
import { allTeams } from './game/pick';
import type { Kept } from '../game/learned/session';

export const LEARNED_STORE = { settings: 'football-game.learned.settings.v1', brains: 'football-game.learned.brains.v1' };

const read = (key: string): unknown => { try { return JSON.parse(window.localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const write = (key: string, v: unknown): void => { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* not kept: fine */ } };

export async function startLearned(onExit: () => void): Promise<void> {
  const { league } = allTeams();
  const home = league[0], away = league[1] ?? league[0];
  if (!home || !away) return onExit();
  const [{ runGame }, { learnedRun }, { PracticeRunner }, { LearnedSession, readLearned }, { learnedConfig }, { laneBase }, trained] = await Promise.all([
    import('./game/screen'), import('./game/learned_run'), import('./game/learned_practice'), import('../game/learned/session'), import('../game/learned/mode'), import('../game/learned/matchup'), import('../game/learned/trained.json'),
  ]);
  // What they learned here on an older training, or anything broken, is dropped (`netsFrom`).
  const T = trained.default, kept = read(LEARNED_STORE.brains) as Kept | null, seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
  const session = new LearnedSession(learnedConfig(), T, readLearned(read(LEARNED_STORE.settings)), seed, kept);
  const practice = new PracticeRunner(session, kept, seed);
  const keep = (): void => { write(LEARNED_STORE.settings, session.settings); write(LEARNED_STORE.brains, session.save()); };
  runGame(home, away, onExit, { base: laneBase(), learned: learnedRun(session, practice, keep) });
}
