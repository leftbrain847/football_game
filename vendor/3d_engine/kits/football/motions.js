// The football motion set: actions a game asks for (setAction(player, action, params)) over the clips in
// assets/players/motions.gltf, which tools/football/motions.mjs bakes: CMU motion capture retargeted to the rig
// (locomotion, shuffles, cut, juke, fall, get-ups) and motion/ (poses keyed by hand and gaits generated from speed). Plain data: src/motion_state.js reads it, src/motion.js applies
// it. Body space: +z forward, +y up, +x the body's left; metres; feet at y = 0.
//
// params every action takes: speed (m/s, locomotion), heading (radians, the way to face), target ([x, y, z] in body
// space: where a hand should reach: the ball for a catch, the runner for a handoff), rate (playback multiplier).
import { HOLD, THROW_RELEASE_AT, CONTACT_PAIRS } from './motion/index.js';

export { CONTACT_PAIRS };

/** Hand targets the actions use when the game gives none (body space, metres). */
export const MOTION_POINTS = {
  tuck: HOLD.tuckL,                  // the ball tucked high and tight: left hand at its front point, forearm along it
  tuckPole: HOLD.tuckPoleL,          // the left elbow in against the ribs
  tuckR: [-HOLD.tuckL[0], HOLD.tuckL[1], HOLD.tuckL[2]],             // the same tucked in the right arm (a mirrored move: the left arm works)
  tuckPoleR: [-HOLD.tuckPoleL[0], HOLD.tuckPoleL[1], HOLD.tuckPoleL[2]],
  chest: [0, 1.31, 0.27],            // the ball at the chest in both hands (a QB's drop)
  handoff: [-0.42, 1.04, 0.2],       // the QB's right hand meets the runner's belly
  catchHigh: [0, 2.15, 0.33], catchChest: [0, 1.37, 0.46], catchLow: [0, 0.6, 0.55],
  ground3: [-0.22, 0.09, 0.47],      // three-point stance: the right hand on the turf (knuckles down)
  punch: [0, 1.28, 0.6],              // pass block: both hands up at the chest, punching out
  drive: [0, 1.15, 0.52],            // run block: hands on the defender's chest, lower
  set: [0, 1.22, 0.36],              // pass set: hands up, ready to punch
};

const RUN = ['walk', 'jog', 'run', 'sprint'];
const tuck = { hand: 'left', at: MOTION_POINTS.tuck, pole: MOTION_POINTS.tuckPole, from: 0, to: 0.05 };
// a mirrored move's ball: in the right arm, so the left arm is free to work (FOOTBALL_BALL_HAND tells a game which hand)
const tuckR = { hand: 'right', at: MOTION_POINTS.tuckR, pole: MOTION_POINTS.tuckPoleR, from: 0, to: 0.05 };
export const FOOTBALL_ACTIONS = {
  idle: { clip: 'idle', fade: 0.3 },
  stance2: { clip: 'stance2', once: true, fade: 0.3, turn: false },
  stance3: { clip: 'stance3', once: true, fade: 0.3, turn: false, ik: { hand: 'right', at: MOTION_POINTS.ground3, from: 0.62, to: 0.8 } },
  stance_qb_center: { clip: 'stance_qb_center', once: true, fade: 0.3, turn: false },
  stance_qb_gun: { clip: 'stance_qb_gun', once: true, fade: 0.3, turn: false },
  // locomotion: one action per style; the clip mix follows params.speed (walk 1.3, jog 3.16, run 4.6, sprint 8 m/s at rate 1; motions.json has the measured speeds)
  run: { blend: RUN, fade: 0.25 },
  jog: { blend: ['walk', 'jog'], fade: 0.25 },
  sprint: { blend: ['run', 'sprint'], fade: 0.2 },
  backpedal: { blend: ['backpedal'], fade: 0.2 },
  qb_drop: { blend: ['qb_drop'], fade: 0.2, ik: { hand: 'both', at: MOTION_POINTS.chest, width: 0.05, pole: [0.6, -0.6, -0.2] } },
  shuffle_left: { blend: ['shuffle_left'], fade: 0.15 },
  shuffle_right: { blend: ['shuffle_right'], fade: 0.15 },
  carry: { blend: RUN, fade: 0.25, ik: tuck },
  burst: { blend: ['burst'], fade: 0.15, ik: tuck },
  cut: { clip: 'cut', once: true, next: 'run', fade: 0.1 },
  // the carrier's moves (the ball stays tucked in the left arm); upper-body ones ride on the run's legs
  juke: { clip: 'juke', once: true, next: 'carry', fade: 0.1, ik: tuck },          // plant the right foot, break left
  juke_r: { clip: 'juke_r', once: true, next: 'carry', fade: 0.1, ik: tuck },      // the same mirrored: plant left, break right
  spin: { clip: 'spin', once: true, next: 'carry', fade: 0.1, turn: false, ik: tuck },          // plant the left foot, round to his right
  spin_l: { clip: 'spin_l', once: true, next: 'carry', fade: 0.1, turn: false, ik: tuckR },     // the same mirrored: plant right, round to his left
  stiff_arm: { blend: RUN, upper: 'stiff_arm_arms', fade: 0.12, ik: tuck },                     // the right arm out, the ball in the left
  stiff_arm_arms: { clip: 'stiff_arm', once: true },
  stiff_arm_l: { blend: RUN, upper: 'stiff_arm_l_arms', fade: 0.12, ik: tuckR },                // the same mirrored: the left arm out, the ball in the right
  stiff_arm_l_arms: { clip: 'stiff_arm_l', once: true },
  protect: { blend: RUN, upper: 'protect_arms', fade: 0.15 },
  protect_arms: { clip: 'protect', once: true },
  truck: { clip: 'truck', once: true, next: 'carry', fade: 0.1, ik: tuck },
  hurdle: { clip: 'hurdle', once: true, next: 'carry', fade: 0.1, ik: tuck },
  slide: { clip: 'slide', once: true, next: 'down_back', fade: 0.12, turn: false },
  throw: { clip: 'throw', once: true, next: 'idle', fade: 0.15, events: { release: THROW_RELEASE_AT } },
  handoff: { clip: 'handoff', once: true, next: 'idle', fade: 0.15, events: { exchange: 0.5 }, ik: { hand: 'right', at: 'target', from: 0.25, to: 0.38, until: 0.62, out: 0.12 } },
  handoff_take: { blend: RUN, upper: 'handoff_take_arms', next: 'carry', fade: 0.12 },
  handoff_take_arms: { clip: 'handoff_take', once: true, events: { secure: 0.55 } },
  catch: { clip: 'catch', once: true, next: 'idle', fade: 0.12, ik: { hand: 'both', at: 'target', from: 0.08, to: 0.22, until: 0.45, out: 0.12 }, events: { secure: 0.5 } },
  catch_high: { clip: 'catch_high', once: true, next: 'idle', fade: 0.12, events: { secure: 0.42 } },
  catch_low: { clip: 'catch_low', once: true, next: 'idle', fade: 0.12, events: { secure: 0.45 } },
  catch_over: { blend: RUN, upper: 'catch_over_arms', next: 'carry', fade: 0.12 },
  catch_over_arms: { clip: 'catch_over', once: true, events: { secure: 0.55 } },
  block: { blend: ['block'], fade: 0.2, idleRate: 0.6, ik: { hand: 'both', at: MOTION_POINTS.punch, width: 0.14, pole: HOLD.punchPoleL } },
  block_engage: { clip: 'engage', once: true, fade: 0.1, ik: { hand: 'both', at: MOTION_POINTS.punch, width: 0.14, pole: HOLD.punchPoleL, from: 0.4, to: 0.5 } },
  block_drive: { blend: ['drive', 'block'], fade: 0.2, ik: { hand: 'both', at: MOTION_POINTS.drive, width: 0.15, pole: HOLD.punchPoleL } },
  pass_set: { blend: ['pass_set'], fade: 0.15, idleRate: 0.5, ik: { hand: 'both', at: MOTION_POINTS.set, width: 0.15, pole: HOLD.punchPoleL } },
  pass_rush: { blend: RUN, upper: 'block_engage', fade: 0.2 },
  rush_swim: { blend: RUN, upper: 'rush_swim_arms', next: 'pass_rush', fade: 0.1 },
  rush_swim_arms: { clip: 'rush_swim', once: true },
  rush_rip: { blend: RUN, upper: 'rush_rip_arms', next: 'pass_rush', fade: 0.1 },
  rush_rip_arms: { clip: 'rush_rip', once: true },
  rush_rip_l: { blend: RUN, upper: 'rush_rip_l_arms', next: 'pass_rush', fade: 0.1 },           // the rip mirrored: through with the left arm
  rush_rip_l_arms: { clip: 'rush_rip_l', once: true },
  bull_rush: { blend: ['drive', 'block'], upper: 'block_engage', fade: 0.15 },
  tackle_wrap: { blend: RUN, upper: 'wrap_arms', fade: 0.1 },
  wrap_arms: { clip: 'wrap', once: true },
  tackle_dive: { clip: 'dive', once: true, next: 'down', fade: 0.1, turn: false },
  fall: { clip: 'fall', once: true, next: 'down', fade: 0.1, turn: false },
  // contact (motion/contact.js CONTACT_PAIRS; src/motion_contact.js picks the pair and places both players): each half
  // plays once and holds its last frame (on the turf) until the game moves on; the roots hold still while it plays
  tk_front: { clip: 'tk_front', once: true, fade: 0.08, turn: false },
  tk_side_l: { clip: 'tk_side_l', once: true, fade: 0.08, turn: false },
  tk_side_r: { clip: 'tk_side_r', once: true, fade: 0.08, turn: false },
  tk_behind: { clip: 'tk_behind', once: true, fade: 0.08, turn: false },
  tk_dive: { clip: 'tk_dive', once: true, fade: 0.08, turn: false },
  tk_miss: { clip: 'tk_miss', once: true, fade: 0.08, turn: false },
  fall_back: { clip: 'fall', once: true, fade: 0.06, turn: false },          // hit from the front: down on the back
  fall_forward: { clip: 'fall_forward', once: true, fade: 0.06, turn: false }, // from behind (or tripped): on the belly
  fall_right: { clip: 'fall_right', once: true, fade: 0.06, turn: false },     // from his left: away to the right
  fall_left: { clip: 'fall_left', once: true, fade: 0.06, turn: false },       // from his right: away to the left
  knocked_back: { clip: 'knocked_back', once: true, fade: 0.06, turn: false }, // trucked: driven back, sits down hard, onto the back
  stumble: { clip: 'stumble', once: true, next: 'carry', fade: 0.08, turn: false, ik: { ...tuck, to: 0.15 } }, // a broken tackle: stumble (off to his right) and run on
  stumble_l: { clip: 'stumble_l', once: true, next: 'carry', fade: 0.08, turn: false, ik: { ...tuckR, to: 0.15 } }, // the same mirrored: off to his left
  // the big hit, the drag (loops) and the men after the first (motion/contact_tackles.js)
  blown_back: { clip: 'blown_back', once: true, fade: 0.06, turn: false },
  tk_hit: { clip: 'tk_hit', once: true, fade: 0.06, turn: false },
  blown_right: { clip: 'blown_right', once: true, fade: 0.06, turn: false },
  blown_left: { clip: 'blown_left', once: true, fade: 0.06, turn: false },
  tk_hit_l: { clip: 'tk_hit_l', once: true, fade: 0.06, turn: false },
  tk_hit_r: { clip: 'tk_hit_r', once: true, fade: 0.06, turn: false },
  jn_front_l: { clip: 'jn_front_l', once: true, fade: 0.06, turn: false },
  jn_front_r: { clip: 'jn_front_r', once: true, fade: 0.06, turn: false },
  jn_behind_l: { clip: 'jn_behind_l', once: true, fade: 0.06, turn: false },
  jn_behind_r: { clip: 'jn_behind_r', once: true, fade: 0.06, turn: false },
  jn_side_l: { clip: 'jn_side_l', once: true, fade: 0.06, turn: false },
  jn_side_r: { clip: 'jn_side_r', once: true, fade: 0.06, turn: false },
  pile_on: { clip: 'pile_on', once: true, fade: 0.06, turn: false },
  tk_drag_b: { clip: 'tk_drag_b', fade: 0.12, turn: false },
  tk_drag_l: { clip: 'tk_drag_l', fade: 0.12, turn: false },
  tk_drag_r: { clip: 'tk_drag_r', fade: 0.12, turn: false },
  tk_drag_f: { clip: 'tk_drag_f', fade: 0.12, turn: false },
  drag_carry: { clip: 'drag_carry', fade: 0.15, turn: false, ik: tuck },
  block_lock: { clip: 'block_lock', fade: 0.15, turn: false },
  block_shove: { clip: 'block_shove', once: true, next: 'block_drive', fade: 0.08, turn: false },
  block_shoved: { clip: 'block_shoved', once: true, next: 'block', fade: 0.08, turn: false },
  bk_drive: { clip: 'bk_drive', fade: 0.08, turn: false },
  bk_driven: { clip: 'bk_driven', fade: 0.08, turn: false },
  bk_shed_l: { clip: 'bk_shed_l', once: true, fade: 0.08, turn: false },
  bk_shed_r: { clip: 'bk_shed_r', once: true, fade: 0.08, turn: false },
  bk_shedder_l: { clip: 'bk_shedder_l', once: true, fade: 0.08, turn: false },
  bk_shedder_r: { clip: 'bk_shedder_r', once: true, fade: 0.08, turn: false },
  bk_pancake: { clip: 'bk_pancake', once: true, fade: 0.08, turn: false },
  bk_pancaked: { clip: 'bk_pancaked', once: true, fade: 0.08, turn: false },
  down: { clip: 'getup', fade: 0.2, rate: 0, turn: false },               // lying face down (the get-up's first frame)
  down_back: { clip: 'getup_back', fade: 0.2, rate: 0, turn: false },     // lying on the back (where a slide ends)
  get_up: { clip: 'getup', once: true, next: 'idle', fade: 0.15, turn: false },
  get_up_back: { clip: 'getup_back', once: true, next: 'idle', fade: 0.15, turn: false },
  celebrate: { clip: 'celebrate', once: true, next: 'idle', fade: 0.2 },
};

/** The action list a game or an editor can offer, with plain labels. */
export const FOOTBALL_ACTION_LABELS = {
  idle: 'Idle', stance2: 'Two-point stance', stance3: 'Three-point stance', stance_qb_center: 'QB under center', stance_qb_gun: 'QB in the shotgun',
  run: 'Run (walk to sprint by speed)', jog: 'Jog', sprint: 'Sprint', backpedal: 'Backpedal', qb_drop: 'QB drop', shuffle_left: 'Shuffle left',
  shuffle_right: 'Shuffle right', carry: 'Carry (ball tucked)', burst: 'Burst', cut: 'Cut', juke: 'Juke (break left)', juke_r: 'Juke (break right)', spin: 'Spin move (to his right)', spin_l: 'Spin move (to his left)', stiff_arm: 'Stiff-arm (right arm)',
  stiff_arm_arms: 'Stiff-arm (arms only)', stiff_arm_l: 'Stiff-arm (left arm)', stiff_arm_l_arms: 'Stiff-arm, left arm (arms only)', protect: 'Protect the ball', protect_arms: 'Protect the ball (arms only)', truck: 'Truck', hurdle: 'Hurdle',
  slide: 'Slide (feet first)', throw: 'Throw', handoff: 'Handoff', handoff_take: 'Take the handoff', handoff_take_arms: 'Take the handoff (arms only)',
  catch: 'Catch (at the ball)', catch_high: 'Catch high', catch_low: 'Catch low', catch_over: 'Catch over the shoulder', catch_over_arms: 'Catch over the shoulder (arms only)',
  block: 'Block (hold)', block_engage: 'Block: engage', block_drive: 'Block: drive', pass_set: 'Pass set', pass_rush: 'Pass rush', rush_swim: 'Rush: swim',
  rush_swim_arms: 'Rush: swim (arms only)', rush_rip: 'Rush: rip', rush_rip_arms: 'Rush: rip (arms only)', rush_rip_l: 'Rush: rip (left arm)', rush_rip_l_arms: 'Rush: rip, left arm (arms only)', bull_rush: 'Rush: bull', tackle_wrap: 'Tackle: wrap',
  wrap_arms: 'Tackle: wrap (arms only)', tackle_dive: 'Tackle: dive', fall: 'Fall', down: 'On the ground', down_back: 'On the back', get_up: 'Get up',
  get_up_back: 'Get up (from the back)', celebrate: 'Celebrate',
  tk_front: 'Tackle head-on (paired)', tk_side_l: 'Tackle from his left (paired)', tk_side_r: 'Tackle from his right (paired)', tk_behind: 'Drag down from behind (paired)',
  tk_dive: 'Shoestring dive (paired)', tk_miss: 'Missed tackle (paired)', fall_back: 'Hit: fall on the back', fall_forward: 'Hit: fall forward', fall_right: 'Hit: fall to the right',
  fall_left: 'Hit: fall to the left', knocked_back: 'Trucked onto the back', stumble: 'Stumble and recover', stumble_l: 'Stumble and recover (to his left)', blown_back: 'Big hit: knocked off his feet, onto the back', blown_right: 'Big hit: knocked away to the right', blown_left: 'Big hit: knocked away to the left',
  tk_hit: 'Big hit head-on (paired)', tk_hit_l: 'Big hit from his left (paired)', tk_hit_r: 'Big hit from his right (paired)',
  drag_carry: 'Carry a man who is hanging on', tk_drag_b: 'Hang on from behind (paired)', tk_drag_l: 'Hang on from his left (paired)', tk_drag_r: 'Hang on from his right (paired)', tk_drag_f: 'Hang on in front (paired)',
  jn_front_l: 'Second man: head-on tackle, from his left (paired)', jn_front_r: 'Second man: head-on tackle, from his right (paired)', jn_behind_l: 'Second man: tackle from behind, from his left (paired)',
  jn_behind_r: 'Second man: tackle from behind, from his right (paired)', jn_side_l: 'Second man: tackle from his left, from behind (paired)', jn_side_r: 'Second man: tackle from his right, from behind (paired)', pile_on: 'Land on the pile',
  block_lock: 'Block: locked up', block_shove: 'Block: shove',
  block_shoved: 'Block: shoved back',
  bk_drive: 'Block: drive a man (paired)', bk_driven: 'Block: driven back (paired)', bk_shed_l: 'Block: shed to the right side (paired)', bk_shed_r: 'Block: shed to the left side (paired)',
  bk_shedder_l: 'Shed: throw him left (paired)', bk_shedder_r: 'Shed: throw him right (paired)', bk_pancake: 'Block: pancake (paired)', bk_pancaked: 'Pancaked (paired)',
};

/**
 * The hand an action carries the ball in, for a game that draws the ball itself: 'right' for the mirrored moves (their
 * tuck is the right arm's), else 'left' (the carry's tuck). From each action's own tuck, so it never drifts from them.
 */
export const FOOTBALL_BALL_HAND = Object.fromEntries(Object.entries(FOOTBALL_ACTIONS).filter(([, a]) => a.ik?.at === MOTION_POINTS.tuck || a.ik?.at === MOTION_POINTS.tuckR).map(([n, a]) => [n, a.ik.hand]));

/** The motion table for src/motion_state.js, given the clip facts from motions.json ({ clips: { name: { frames, fps, speed, loop, contact, mirrorOf } } }; contact: the feet's windows, for planting; mirrorOf: the clip the library builds it from). */
export function footballMotionTable(meta) {
  const clips = {};
  for (const [n, c] of Object.entries(meta.clips)) clips[n] = { duration: c.frames / c.fps, speed: c.speed, loop: c.loop !== false, ...(c.contact ? { contact: c.contact } : {}), ...(c.mirrorOf ? { mirrorOf: c.mirrorOf } : {}) };
  return { clips, actions: FOOTBALL_ACTIONS };
}
