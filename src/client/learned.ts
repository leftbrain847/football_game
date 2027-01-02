/** The learned drills from the title screen (docs/decisions/learned_matchups.md). What they learn stays on this device. */
import { allTeams } from './game/pick';
import { el, render } from './ui';
import type { Drill } from '../game/learned/drill';
import { LEARNED } from '../game/learned/lab';

/** The drills still in the lab: off in the game, on in a page built with VITE_LEARNED_LAB=1. */
export const labOn = (): boolean => LEARNED.lab || (import.meta as { env?: Record<string, unknown> }).env?.['VITE_LEARNED_LAB'] === '1';

export const LAB_WORDS = { title: 'Learned drills', sub: 'Pick a matchup. Both men start empty, or as trained as you like.', back: 'Back', full: 'Full play', fullSub: 'The core plays · set how much each man has learned' };

/** Where a drill's minds and settings are kept: Oklahoma's as they always were, the lab's apart from it. */
export const learnedStore = (id: string, lab: boolean): { settings: string; minds: string } => {
  const at = lab ? `football-game.learned.lab.${id}` : 'football-game.learned';
  return { settings: `${at}.settings.v2`, minds: `${at}.minds.v2` };
};

const read = (key: string): unknown => { try { return JSON.parse(window.localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const write = (key: string, v: unknown): void => { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* not kept: fine */ } };

/** The tile: Learned Oklahoma, or with the lab on the list of matchups. */
export async function startLearned(onExit: () => void): Promise<void> {
  if (labOn()) return showLab(onExit);
  const { OKLAHOMA } = await import('../game/learned/drills/oklahoma');
  return startDrill(OKLAHOMA, onExit);
}

async function showLab(onExit: () => void): Promise<void> {
  const { DRILLS } = await import('../game/learned/drills');
  const again = (): void => void showLab(onExit);
  const tile = (title: string, sub: string, go: () => void): HTMLElement => el('button', { className: 'title-tile', onClick: go }, [el('b', { text: title }), el('span', { text: sub })]);
  render(el('main', { className: 'menu title' }, [
    el('header', { className: 'title-head' }, [el('h1', { className: 'title-name', text: LAB_WORDS.title }), el('p', { className: 'title-tag', text: LAB_WORDS.sub })]),
    el('nav', { className: 'menu-actions' }, [el('div', { className: 'title-tiles' }, [...DRILLS.map((d) => tile(d.words.tile, `${d.words.job.back} · ${d.words.job.tackler.charAt(0).toLowerCase()}${d.words.job.tackler.slice(1)}`, () => void startDrill(d, again))), tile(LAB_WORDS.full, LAB_WORDS.fullSub, () => void import('./full_play').then((m) => m.startFullPlay(again)))])]),
    el('footer', { className: 'title-foot' }, [el('button', { className: 'title-licences', text: LAB_WORDS.back, onClick: onExit })]),
  ]));
  window.scrollTo(0, 0);
}

async function startDrill(drill: Drill, onExit: () => void): Promise<void> {
  const { league } = allTeams();
  const home = league[0], away = league[1] ?? league[0];
  if (!home || !away) return onExit();
  const [{ runGame }, { learnedRun }, { PracticeRunner }, { COACH, freshNets, LearnedSession, readKept, readLearned, readStages }, { laneBase }, { packNet }, file] = await Promise.all([
    import('./game/screen'), import('./game/learned_run'), import('./game/learned_practice'), import('../game/learned/session'), import('../game/learned/matchup'), import('../game/learned/net'),
    drill.strength && drill.trained ? drill.trained().catch(() => null) : null,
  ]);
  const at = learnedStore(drill.id, drill.strength), kept = readKept(read(at.minds), drill), settings = readLearned(read(at.settings), drill);
  // The minds remember what they were asked to do; with none kept, both start empty and unasked.
  settings.asks = kept ? { ...kept.asks } : { back: 'none', tackler: 'none' };
  const made = readStages((file as { default?: unknown } | null)?.default ?? file, drill), none = freshNets(1, COACH.hidden, drill);
  // An empty mind is made, never loaded.
  const trained = made.length && made[0]!.reps > 0 ? [{ reps: 0, back: packNet(none.back), tackler: packNet(none.tackler) }, ...made] : made;
  const session = new LearnedSession(settings, crypto.getRandomValues(new Uint32Array(1))[0] ?? 1, freshNets(kept?.seed ?? 1, COACH.hidden, drill), drill);
  const practice = new PracticeRunner(session, kept?.seed ?? 1, kept);
  const keep = (): void => { write(at.settings, session.settings); if (practice.kept) write(at.minds, practice.kept); };
  runGame(home, away, onExit, { base: drill.base?.() ?? laneBase(), learned: learnedRun(session, practice, keep, trained) });
}
