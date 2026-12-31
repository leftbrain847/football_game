/**
 * Where each button of the game screen lives (J, 2026-12-21: "Every button except the camera toggle moves into the
 * pause menu, in every gameplay mode. The tutorial (Learn to play) also keeps the ? button."), and which of the menu's
 * buttons apply now. ❚❚ stays on the screen since it opens the menu. Not buttons of this table: the thumb controls
 * (stick, moves pad, HIKE, the defender's action button, the radar), your saved views 1, 2 and 3 beside the camera button
 * before the snap (J, 2026-12-31) and the prompts the game can't go on
 * without (play, defense, coach and try cards, the Run / Pass tabs, route, motion and carrier chips, Next, the
 * final, lesson and quarter cards, Place controls' Reset and Done). Pure: no DOM.
 */

/** In the order the menu lists them. */
export const HUD_BUTTONS = [
  'pause', 'camera', 'changePlay',
  'takeOver', 'sim', 'watch', 'timeout', 'hurry', 'changeDefense', 'nextDefense', 'changeSide', 'skipTutorial',
  'help', 'sound', 'settings', 'leave',
] as const;
export type HudButton = (typeof HUD_BUTTONS)[number];

export interface ButtonPlace {
  /** On the screen, or in the pause menu. */
  place: 'screen' | 'menu';
  /** Learn to play's place, where it differs. */
  tutorialPlace?: 'screen' | 'menu';
  /** Choosing it closes the menu first (it acts on the field, or opens a sheet of its own). */
  closes: boolean;
  /**
   * Also drawn in the play picker and the defense picker, beside the cards (J, 2026-12-25: "Add watch/ sim back to
   * the playcall menu"). It stays in the pause menu too.
   */
  inPicker?: boolean;
}

/**
 * Setting an entry to 'screen' only takes it out of the menu: something must then draw it. Of the menu's entries only
 * help has that today (`Hud.showHelpButton`, Learn to play); the others on the screen are drawn where they always were.
 */
export const BUTTON_PLACES: Record<HudButton, ButtonPlace> = {
  pause: { place: 'screen', closes: false },
  camera: { place: 'screen', closes: false },
  // The d-pad changes the play at the line (FG7); this opens all the cards again, for any play it doesn't reach.
  changePlay: { place: 'menu', closes: true },
  takeOver: { place: 'menu', closes: true },
  sim: { place: 'menu', closes: true, inPicker: true },
  watch: { place: 'menu', closes: true, inPicker: true },
  timeout: { place: 'menu', closes: true },
  hurry: { place: 'menu', closes: true },
  changeDefense: { place: 'menu', closes: true },
  nextDefense: { place: 'menu', closes: true },
  changeSide: { place: 'menu', closes: true },
  skipTutorial: { place: 'menu', closes: true },
  help: { place: 'menu', tutorialPlace: 'screen', closes: true },
  sound: { place: 'menu', closes: false },
  settings: { place: 'menu', closes: true },
  // Leaving asks its own confirm, over the menu: said no, you're still in it.
  leave: { place: 'menu', closes: false },
};

export const onScreen = (id: HudButton, tutorial: boolean, places: Record<HudButton, ButtonPlace> = BUTTON_PLACES): boolean =>
  ((tutorial ? places[id].tutorialPlace : undefined) ?? places[id].place) === 'screen';

/** Where the game is, as the menu's buttons need it (src/client/game/screen.ts `menuState`). */
export interface MenuState {
  /** Learn to play. */
  tutorial: boolean;
  /** A play rep (Oklahoma Run plays as one too: `drill`). */
  rep: boolean;
  drill: boolean;
  /** A league game on the stepper. */
  league: boolean;
  /** This game offers no Watch. */
  noWatch: boolean;
  clocked: boolean;
  watching: boolean;
  /** Take over is pressed and waits for the whistle. */
  takingOver: boolean;
  /** The stage (src/game/flow.ts), with `tryPick`: your try is being picked. */
  at: 'call' | 'tryPick' | 'presnap' | 'live' | 'result' | 'theirsCall' | 'theirsPresnap' | 'theirsLive' | 'theirsResult' | 'final';
  /** Something holds the controls' row: the beat before a picker, the quarter's card, or Place controls. */
  busy: boolean;
  over: boolean;
  /** Your try is pending. */
  trying: boolean;
  /** You can go to the hurry-up (src/game/your_clock.ts `canHurry`). */
  canHurry: boolean;
  /** A rep on offense with more than one defense to face. */
  defenses: boolean;
}

/** The buttons that apply now, whatever their place. */
function applies(s: MenuState): Record<HudButton, boolean> {
  const theirs = s.at === 'theirsPresnap', picker = !s.busy && !s.watching && (s.at === 'call' || s.at === 'theirsCall');
  const myClock = picker && s.clocked && !s.rep && !s.tutorial && !s.over && !s.trying;
  return {
    pause: true,
    camera: true,
    changePlay: s.at === 'presnap' && !s.busy && !s.watching && !s.rep && !s.drill && !s.tutorial,
    takeOver: s.watching && !s.takingOver && !s.over && s.at !== 'final',
    sim: !s.over && !s.busy && !s.rep && !s.tutorial && (
      // Watching, a league game only (the stepper takes the drive to its end); never while a snap is live.
      s.watching ? s.league && s.at !== 'live' && s.at !== 'theirsLive' && s.at !== 'final'
        : s.at === 'theirsCall' || (theirs && !s.noWatch)),
    watch: picker && !s.rep && !s.tutorial && !s.noWatch && !s.over,
    // Also while it is about to be offered (the whistle's result, the beat before your picker): the screen shows it
    // disabled then, so a timeout pressed for at the whistle is seen rather than missing.
    timeout: s.clocked && !s.rep && !s.tutorial && !s.watching && !s.over && !s.trying &&
      (s.at === 'call' || s.at === 'theirsCall' || s.at === 'result' || s.at === 'theirsResult'),
    hurry: myClock && s.at === 'call' && s.canHurry,
    changeDefense: theirs && !s.watching && !s.busy && !s.drill && !s.tutorial,
    nextDefense: s.rep && !s.drill && s.at === 'presnap' && !s.busy && s.defenses,
    changeSide: s.rep && !s.drill && (s.at === 'theirsCall' || s.at === 'result' || s.at === 'theirsResult'),
    skipTutorial: s.tutorial && s.at !== 'final',
    help: true,
    sound: true,
    settings: true,
    leave: true,
  };
}

/** The pause menu's buttons now, in order. */
export function menuButtons(s: MenuState, places: Record<HudButton, ButtonPlace> = BUTTON_PLACES): HudButton[] {
  const now = applies(s);
  return HUD_BUTTONS.filter((id) => now[id] && !onScreen(id, s.tutorial, places));
}

/** The buttons drawn in a picker now (your play picker or your defense picker), in order. */
export function pickerButtons(s: MenuState, places: Record<HudButton, ButtonPlace> = BUTTON_PLACES): HudButton[] {
  // Never while watching: no picker is drawn then (a watched league game would otherwise offer its Sim here).
  if ((s.at !== 'call' && s.at !== 'theirsCall') || s.watching) return [];
  const now = applies(s);
  return HUD_BUTTONS.filter((id) => now[id] && places[id].inPicker === true);
}
