/** The learned Oklahoma drill from the title screen (docs/decisions/learned_matchups.md). What they learn stays on this device. */
import { allTeams } from './game/pick';

export const LEARNED_STORE = { settings: 'football-game.learned.settings.v2', minds: 'football-game.learned.minds.v2' };

const read = (key: string): unknown => { try { return JSON.parse(window.localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const write = (key: string, v: unknown): void => { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* not kept: fine */ } };

export async function startLearned(onExit: () => void): Promise<void> {
  const { league } = allTeams();
  const home = league[0], away = league[1] ?? league[0];
  if (!home || !away) return onExit();
  const [{ runGame }, { learnedRun }, { PracticeRunner }, { freshNets, LearnedSession, readKept, readLearned }, { laneBase }] = await Promise.all([
    import('./game/screen'), import('./game/learned_run'), import('./game/learned_practice'), import('../game/learned/session'), import('../game/learned/matchup'),
  ]);
  const kept = readKept(read(LEARNED_STORE.minds)), settings = readLearned(read(LEARNED_STORE.settings));
  // The minds remember what they were asked to do; with none kept, both start empty and unasked.
  settings.asks = kept ? { ...kept.asks } : { back: 'none', tackler: 'none' };
  const session = new LearnedSession(settings, crypto.getRandomValues(new Uint32Array(1))[0] ?? 1, freshNets(kept?.seed ?? 1));
  const practice = new PracticeRunner(session, kept?.seed ?? 1, kept);
  const keep = (): void => { write(LEARNED_STORE.settings, session.settings); if (practice.kept) write(LEARNED_STORE.minds, practice.kept); };
  runGame(home, away, onExit, { base: laneBase(), learned: learnedRun(session, practice, keep) });
}
