// The football motion set: motion capture where a CMU take does it best (tools/football/capture.py retargets it to the
// rig and stages it in tools/football/capture/), and what no take covers written in this repo: gaits generated from
// speed (gait.js), keyed actions (keys.js) and paired contact (contact.js). tools/football/motions.mjs bakes them all (src/motion_author.js) to
// assets/players/motions.gltf. Pure data and code.
import { gaitCycle } from './gait.js';
import { KEYED } from './keys.js';
import { CONTACT_KEYED } from './contact.js';

export * from './gait.js';
export { KEYED, BASE_POSE, OVERLAP, HOLD, THROW_RELEASE_AT } from './keys.js';
export { CONTACT_KEYED, CONTACT_PAIRS } from './contact.js';

/** Clips that come from motion capture (tools/football/capture.py CLIPS; sources in kits/football/CREDITS.md). */
export const CAPTURED = ['walk', 'jog', 'run', 'shuffle_left', 'shuffle_right', 'cut', 'juke', 'fall', 'getup', 'getup_back', 'stumble'];

/** Looping gaits: [name, style, ground speed (m/s)]. The sprint tops the captured walk, jog and run (phase 0: left foot down). */
export const GAIT_CLIPS = [
  gaitCycle('sprint', 'run', 8), gaitCycle('burst', 'burst', 6.5),
  gaitCycle('backpedal', 'pedal', 2.5), gaitCycle('qb_drop', 'drop', 3),
  gaitCycle('block', 'block', 0.5), gaitCycle('drive', 'drive', 1.5), gaitCycle('pass_set', 'set', 1.2),
];

/**
 * The run blend's loops step in phase: the bake starts walk, jog and run the whole frames later that put the left
 * foot's mid-stance where the sprint's is (src/motion_author.js alignLoops), so a blend never mixes a planted foot with
 * a swinging one. (The captures are cut at the ankle's way down to a strike; the sprint's phase 0 is its foot down.)
 */
export const ALIGN = { to: 'sprint', clips: ['walk', 'jog', 'run'] };

/** Clips whose feet leave the ground for the body (lying, diving, sliding, leaping): the bake gives them no contact windows. */
export const NO_CONTACT = ['fall', 'getup', 'getup_back', 'dive', 'slide', 'hurdle'];

/** Keyed clips the set bakes (those a capture replaces are left out). */
export const KEYED_CLIPS = [...KEYED.filter((k) => !CAPTURED.includes(k.name)), ...CONTACT_KEYED];

/**
 * Clips baked as another clip reflected left for right: { name: source }. The captured juke plants the right foot and
 * breaks to his left; juke_r plants the left and breaks right, so a game plays the cut the way its runner really goes.
 */
export const MIRRORED_CLIPS = { juke_r: 'juke' };

/** Every clip name the set holds. */
export const FOOTBALL_CLIP_NAMES = [...GAIT_CLIPS.map((c) => c.name), ...KEYED_CLIPS.map((k) => k.name), ...CAPTURED, ...Object.keys(MIRRORED_CLIPS)];
