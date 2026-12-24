/**
 * The first-run tutorial ("Your first snap"): four lessons on the game screen (src/game/tutorial.ts holds the rules).
 * The first open goes straight into it; finishing or skipping it marks it done; "Learn to play" on the title screen
 * replays it any time.
 */
import { generateLeague } from '../teams';
import { BUILD_WORDS } from './build_stamp';
import { DEFAULT_TUTORIAL, drillsFor, firstScreen, markTutorialDone, type KeyValueStore, type TutorialConfig } from '../game';
import { runGame } from './game/screen';
import { loadNext } from './game/next/panel';
import { loadPace } from './pace';
import { EDITOR } from './teams/editor';
import { stadiumBackdrop } from './stadium';
import { el, render } from './ui';
import { leagueRosters } from './game/pick';
import { lineupOf, ratingMapOf, type FranchiseState } from '../franchise';
import type { PlayerSource } from './test_setup';

/**
 * A franchise's teams and their active players, for the Test setup's picker (the person's own team first); a team
 * with a depth chart can also be brought in whole (`lineup`: its players by chart slot, rated where they play).
 */
export function sourceOf(label: string, f: FranchiseState): PlayerSource {
  const teams = [...f.league.teams].sort((a, b) => (a.id === f.userTeamId ? -1 : b.id === f.userTeamId ? 1 : 0));
  return {
    label,
    teams: teams.map((t) => ({
      id: t.id, abbr: t.abbreviation, name: t.nickname,
      players: (f.rosters[t.id]?.active ?? []).map((id) => f.players[id]).filter((p) => !!p),
      ...(f.rosters[t.id] && f.depthCharts[t.id] ? { lineup: () => lineupOf(f, t.id, ratingMapOf(f)) } : {}),
    })),
  };
}

/** Who the Test setup can pick: `first` (the franchise on screen, if any), your newest saved franchise's league (if any), and the quick-play league. */
export async function testPlayers(first?: PlayerSource): Promise<PlayerSource[]> {
  const out: PlayerSource[] = first ? [first] : [];
  if (first) { out.push(sourceOf('League', leagueRosters())); return out; }
  try {
    const store = await import('./franchise/store');
    const b = await store.openSaves();
    const slot = (await store.listSlots(b))[0];
    const r = slot ? await store.loadFranchise(b, slot.slot) : null;
    if (r?.ok) out.push(sourceOf(`My franchise (${slot!.meta.name})`, r.state));
  } catch {
    // No saves on this device (or storage blocked): the league is still there.
  }
  out.push(sourceOf('League', leagueRosters()));
  return out;
}

const storage = (): KeyValueStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Run the tutorial; afterwards `onMenu` (Skip) or `onPlay` (the end card's Play). */
export function startTutorial(onMenu: () => void, onPlay: () => void, config: TutorialConfig = DEFAULT_TUTORIAL): void {
  const teams = generateLeague(EDITOR.leagueSeed).teams;
  const [home, away] = [teams[0], teams[1]];
  if (!home || !away) return onMenu();
  runGame(home, away, onMenu, {
    seed: config.setup.seed,
    tutorial: {
      config,
      players: () => testPlayers(),
      onFinish: () => markTutorialDone(storage(), config),
      onDone: (then) => {
        markTutorialDone(storage(), config);
        // Finished or skipped, the tutorial hands over to the main menu (franchise, quick play, teams).
        void then;
        onMenu();
      },
    },
  });
}

/** The drills for the Next features switched on (src/game/next_drills.ts); null with none. */
export const drillsNow = (): TutorialConfig | null => drillsFor(loadNext(storage()), loadPace(storage()).stick);

/** Run the drills: the tutorial's own screen with their lessons. */
export const startDrills = (onMenu: () => void, drills: TutorialConfig): void => startTutorial(onMenu, onMenu, drills);

/** Open the app: the tutorial the first time, otherwise the title screen. */
export function openApp(showMenu: () => void, play: () => void): void {
  if (firstScreen(storage()) === 'tutorial') showIntro(showMenu, play);
  else showMenu();
}

/**
 * The first screen a new player sees: a light card (no 3D yet, so it opens instantly on any device and in
 * automated checks), with Start into the tutorial or Skip to the title screen.
 */
function showIntro(showMenu: () => void, play: () => void): void {
  render(
    el('main', { className: 'intro' }, [
      stadiumBackdrop(),
      el('header', { className: 'title-head' }, [
        el('span', { className: 'title-kicker', text: 'Welcome' }),
        el('h1', { className: 'title-name', text: DEFAULT_TUTORIAL.words.heading }),
        el('p', { className: 'intro-copy', text: DEFAULT_TUTORIAL.words.intro }),
      ]),
      el('ol', { className: 'intro-steps' }, DEFAULT_TUTORIAL.lessons.map((l) => el('li', { text: l.step }))),
      el('button', { className: 'intro-start', text: 'Start', onClick: () => startTutorial(showMenu, play) }),
      el('button', {
        className: 'intro-skip',
        text: 'Skip for now',
        onClick: () => {
          markTutorialDone(storage(), DEFAULT_TUTORIAL);
          showMenu();
        },
      }),
      el('p', { className: 'build-stamp', text: BUILD_WORDS }),
    ]),
  );
}
