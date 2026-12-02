// The football motion set, written in this repo: gaits generated from speed (gait.js) and keyed actions (keys.js).
// tools/football/motions.mjs bakes them (src/motion_author.js) to assets/players/motions.gltf. Pure data and code.
import { gaitCycle, shuffleCycle } from './gait.js';
import { KEYED } from './keys.js';

export * from './gait.js';
export { KEYED, BASE_POSE, OVERLAP, HOLD, THROW_RELEASE_AT } from './keys.js';

/** Looping gaits: [name, style, ground speed (m/s)]. walk, jog, run and sprint are one style shaped by speed. */
export const GAIT_CLIPS = [
  gaitCycle('walk', 'run', 1.4), gaitCycle('jog', 'run', 3.2), gaitCycle('run', 'run', 5.5), gaitCycle('sprint', 'run', 8), gaitCycle('burst', 'burst', 6.5),
  gaitCycle('backpedal', 'pedal', 2.5), gaitCycle('qb_drop', 'drop', 3),
  shuffleCycle('shuffle_left', 1, 2), shuffleCycle('shuffle_right', -1, 2),
  gaitCycle('block', 'block', 0.5), gaitCycle('drive', 'drive', 1.5), gaitCycle('pass_set', 'set', 1.2),
];

/** Every clip name the set holds. */
export const FOOTBALL_CLIP_NAMES = [...GAIT_CLIPS.map((c) => c.name), ...KEYED.map((k) => k.name)];
