/**
 * The tips a loading screen shows (J, 2026-12-30; docs/decisions/loading_tips.md): things to do in the game that work
 * today and are easy to miss, mostly from docs/hidden_parts.json. Each is true in the code as it stands, says where to
 * find the thing, and has its own check in test/client/tips.test.ts that reads the feature's real switch, numbers and
 * labels: a feature switched off, renamed or cut fails that test until its tip goes too. Words only: no DOM.
 */
import { DEFAULT_THROW_CONTROL, type ThrowControl } from '../../game/flick_throw';
import { DEFAULT_NEXT_SETTINGS, nextHas, type NextSettings } from '../../game/next';

export interface Tip {
  id: string;
  /** What to do, or what it does, in a line or two. */
  text: string;
  /** Where it is: the way there, as the screens name it. */
  where: string;
  /** Part of Next gameplay: this feature must be on (a person can switch it off). */
  next?: string;
  /** Done with a finger: only on a touch screen. */
  touch?: true;
  /** Only with tap to throw. */
  tapThrow?: true;
}

export const TIPS: readonly Tip[] = [
  // In a game, with the ball
  { id: 'hot_route', next: 'ps', touch: true, text: 'Flick a receiver the way you want him to go, and he runs a route that way instead.', where: 'Before you snap a pass' },
  { id: 'keep_back', next: 'ps', touch: true, text: 'Expecting a blitz? Flick your running back straight back and he stays in to block.', where: 'Before you snap a pass' },
  { id: 'name_mike', next: 'ps', touch: true, text: 'Tap the linebacker you think is coming. If you’re right your line holds up better. If you’re wrong it holds up worse.', where: 'Before you snap a pass' },
  { id: 'pump_fake', next: 'qb', touch: true, text: 'Swipe the d-pad to fake a throw that way. A defender playing zone may jump at it.', where: 'With the ball, before you throw' },
  { id: 'look_off', next: 'cv', text: 'Zone defenders follow your passer’s shoulders. Move one way to pull them over, then throw the other way.', where: 'With the ball, before you throw' },
  { id: 'set_feet', next: 'qb', text: 'Set your feet to throw your best ball. Backing up makes it sail, and throwing back across your run drops it short.', where: 'With the ball, before you throw' },
  { id: 'place_ball', next: 'qb', touch: true, tapThrow: true, text: 'Press a receiver’s glowing dot, drag a little and let go. The ball goes ahead of him, or behind him, the way you dragged.', where: 'When you throw' },
  { id: 'throw_away', touch: true, tapThrow: true, text: 'Nobody open? Quickly tap the open grass behind your quarterback to throw the ball away before you are sacked.', where: 'With the ball, before you throw' },
  { id: 'catch_call', next: 'ct', touch: true, text: 'Swipe the d-pad to say how he catches it: up to go get it, down to hold on, sideways to keep running.', where: 'While your pass is in the air' },
  { id: 'move_energy', text: 'Every juke, spin and truck costs your runner energy. When he runs low, his moves work less well.', where: 'Running with the ball' },
  { id: 'protect_ball', touch: true, text: 'Flick down to cover up the ball. He runs a little slower, and he is much less likely to fumble.', where: 'Running with the ball' },
  { id: 'mix_calls', next: 'ad', text: 'Defenses can learn what you keep calling. Run until they expect a run, then throw deep.', where: 'Over a whole game' },
  { id: 'tired_bar', next: 'wx', text: 'A small bar over a man means he is tired: yellow, then red. The redder he is, the slower he is.', where: 'As the teams line up' },
  { id: 'hurry_rest', next: 'wx', text: 'In a hurry-up, everyone gets back about half the energy a huddle gives. A timeout gives back more than either.', where: 'In a timed game: ❚❚ when you call your play' },
  { id: 'after_whistle', touch: true, text: 'Swipe the d-pad up twice to line up your last play again at once, or down twice to spike the ball.', where: 'In a timed game, after your play ends' },
  { id: 'star_tag', next: 'st', text: 'A ★ tag marks a star and how he plays. On the other team’s stars, it also says how to beat him.', where: 'As the teams line up' },
  { id: 'corner_punt', next: 'ki', text: 'Aim a punt to land near a sideline. It is only run back about half as far.', where: 'When you punt' },
  // In a game, on defense
  { id: 'give_job', next: 'ps', touch: true, text: 'Flick one of your defenders toward the line and he blitzes. Flick him away from it and he drops into coverage.', where: 'On defense, before the snap' },
  { id: 'ring', next: 'du', touch: true, text: 'Being blocked? Swipe the d-pad just as the ring closes. That is when your move works best.', where: 'On defense, after the snap' },
  { id: 'behind_defense', text: 'You can put the camera behind your own defense, looking at their quarterback.', where: 'In a game: ❚❚ › Settings › Behind the defense' },
  // Your team and league
  { id: 'follow', text: 'Follow a player, and the game calls out his milestones whenever you play a game he is in.', where: 'In a franchise: his card › Follow' },
  { id: 'pin', text: 'Pin a player and your coach keeps him at that spot. He won’t be cut to fit the salary cap either.', where: 'In a franchise: Team › Depth chart › tap him' },
  { id: 'true_ratings', text: 'Other teams only estimate a player’s ratings. The ones on his card are exact, so look for men they rate too low.', where: 'His card › Trade for him' },
  { id: 'coach_style', text: 'No two coaching staffs are alike. After your first week, see how yours leans and how ready it is to copy other teams’ plays.', where: 'In a franchise: Roster › Teams › a team › The staff' },
  { id: 'what_pays', text: 'Find out which skills win the most in your league, position by position.', where: 'In a franchise: Roster › What pays' },
  { id: 'go_back', text: 'Start a new file from a season you’ve played and see how it goes this time. This file stays as it is.', where: 'In a franchise: League › Go back in time' },
  { id: 'play_rep', text: 'Once a season is played, you can practice any of its plays as often as you like: run it, or line up against it.', where: 'In a franchise: League › Plays › a play › Play rep' },
  { id: 'family_tree', text: 'Once a season is played, every play has a family tree: who drew it up, what it grew from and which teams copied it.', where: 'In a franchise: League › Plays › a play' },
  { id: 'your_play', text: 'Draw a play and add it to your team’s playbook. Other teams can copy it once it’s in the league.', where: 'In a franchise: Design › Plays' },
  { id: 'house_rule', text: 'Make up a rule of your own, like 2 extra points for a hurdle. Try it on practice snaps first and see what it does.', where: 'Design › Rules › House rules' },
  { id: 'anyone_catches', text: 'You can change the rules so that anyone may catch a pass, the linemen too.', where: 'In a franchise: Design › Rules › Rulebook' },
  { id: 'big_backs', text: 'Want 300-pound running backs? Change what a position looks like, and future draft classes come in that way.', where: 'In a franchise: Design › Rules › Players' },
  { id: 'office_tv', text: 'Make five reels and a TV goes up in the office on the title screen, playing your clips.', where: 'In a game: ❚❚ › Save to reel' },
  { id: 'save_video', text: 'You can save a whole reel as one video, to keep or send to a friend.', where: 'Film › a reel › Save video of the reel' },
];

/**
 * The tips on the page before the game's own script has arrived, in order (index.html and demo/index.html hold the
 * words, the test keeps them the same as here). Only what nobody can switch off, and what is true on any device.
 */
export const BOOT_TIPS: readonly string[] = ['house_rule', 'follow', 'go_back', 'your_play', 'pin', 'behind_defense'];

/** What a person plays with, as far as a tip cares. */
export interface TipSetup { next: NextSettings; touch: boolean; throwControl: ThrowControl }
export const DEFAULT_TIP_SETUP: TipSetup = { next: DEFAULT_NEXT_SETTINGS, touch: true, throwControl: DEFAULT_THROW_CONTROL };

/** Does this tip hold for him: its feature is on, and it is done the way he plays? */
export const tipHolds = (t: Tip, s: TipSetup = DEFAULT_TIP_SETUP): boolean =>
  (!t.next || nextHas(s.next, t.next)) && (!t.touch || s.touch) && (!t.tapThrow || s.throwControl === 'tap');

/**
 * Tips in a shuffled order, every one once before any comes again, and never the same one twice in a row (across a
 * reshuffle too). `random`: 0 to 1. `last`: the ones just seen, kept off the first draw.
 */
export function tipDeck(random: () => number = Math.random, tips: readonly Tip[] = TIPS, last: readonly string[] = BOOT_TIPS): (s?: TipSetup) => Tip | null {
  let deck: Tip[] = [], before: readonly string[] = last;
  const shuffled = (): Tip[] => {
    const d = [...tips];
    for (let i = d.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(random() * (i + 1))); [d[i], d[j]] = [d[j]!, d[i]!]; }
    return d;
  };
  return (s = DEFAULT_TIP_SETUP) => {
    const fits = (t: Tip): boolean => !before.includes(t.id) && tipHolds(t, s);
    let at = deck.findIndex(fits);
    if (at < 0) { deck = shuffled(); at = deck.findIndex(fits); }
    // Everything that holds for him was just seen (one tip left on): show what there is.
    if (at < 0) { before = []; at = deck.findIndex(fits); }
    if (at < 0) return null;
    const [t] = deck.splice(at, 1);
    before = [t!.id];
    return t!;
  };
}
