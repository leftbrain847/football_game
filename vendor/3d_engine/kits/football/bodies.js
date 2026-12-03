// Football body types as character specs: values for the engine's own character controls (src/character_controls.js).
// The player body ships a morph set for these controls (weight, muscle, height, belly, shoulders, neck, upper arms,
// thighs, waist); bone controls (b_*) work on any body. Pure data: no three.js.
//
//   bodySpec('lineman')                     -> { values: {...} }   (applyCharacter takes it as a character spec)
//   bodySpec('skill', { height: 0.4 })     -> the same with a player's own changes on top
//
// Heights are approximate (the base body is about 1.86 m; one unit of `height` is about 0.25 m): lineman ~1.97 m
// and thick, quarterback ~1.92 m, receiver ~1.87 m and lean, back ~1.80 m and compact. Weight and belly stay low:
// a player's mass is muscle under a tight jersey, not a soft stomach.

/** Controls the shipped morph set carries (players.py PAIRS); other morph controls do nothing on this body. */
export const BODY_MORPH_CONTROLS = ['weight', 'muscle', 'height', 'belly', 'shoulders', 'neck_girth', 'upperarm_girth', 'thighs', 'waist'];

export const BODY_TYPES = {
  // offensive and defensive linemen (6'4"-6'6", ~310 lb): tall, thick everywhere, a solid trunk (not a soft belly),
  // a thick neck and heavy legs
  lineman: { label: 'Lineman', values: { weight: 0.9, muscle: 0.75, height: 0.45, belly: -0.15, waist: 0.3, shoulders: 0.75, neck_girth: 1.2, upperarm_girth: 0.55, thighs: 0.15, b_torso_girth: 1.06, b_leg_girth: 1.04, b_arm_girth: 1.04 } },
  // tight ends, linebackers, edge rushers, long snappers (6'3", ~245 lb): big and muscular, a hard midsection
  big: { label: 'Big skill', values: { weight: 0.3, muscle: 1.0, height: 0.25, belly: -0.25, waist: -0.15, shoulders: 0.6, neck_girth: 0.9, upperarm_girth: 0.55, thighs: 0.35, b_torso_girth: 1.02 } },
  // running backs and fullbacks (5'11", ~215 lb): compact, powerful legs
  back: { label: 'Back', values: { weight: 0.1, muscle: 1.0, height: -0.25, belly: -0.35, waist: -0.35, shoulders: 0.35, neck_girth: 0.6, upperarm_girth: 0.35, thighs: 0.55 } },
  // receivers and defensive backs (6'1", ~195 lb): long and lean
  skill: { label: 'Receiver', values: { weight: -0.45, muscle: 0.8, height: 0.05, belly: -0.4, waist: -0.5, shoulders: 0.15, thighs: 0.05, b_shin: 1.03 } },
  // quarterbacks (6'3", ~220 lb): tall, athletic, not bulky
  qb: { label: 'Quarterback', values: { weight: -0.15, muscle: 0.65, height: 0.25, belly: -0.35, waist: -0.35, shoulders: 0.2 } },
  // kickers and punters (6'0", ~190 lb)
  kicker: { label: 'Kicker', values: { weight: -0.35, muscle: 0.35, height: -0.05, belly: -0.25, waist: -0.3 } },
  official: { label: 'Official', values: { weight: 0.35, muscle: -0.4, height: -0.3, belly: 0.5, waist: 0.3 } },
};

/** Which body type a position plays at (the team editor can override per player). */
export const POSITION_BODY = {
  C: 'lineman', G: 'lineman', T: 'lineman', OL: 'lineman', DT: 'lineman', NT: 'lineman', DE: 'big', DL: 'lineman',
  TE: 'big', LB: 'big', OLB: 'big', MLB: 'big', ILB: 'big', EDGE: 'big', FB: 'back', RB: 'back', HB: 'back',
  WR: 'skill', CB: 'skill', S: 'skill', FS: 'skill', SS: 'skill', DB: 'skill', QB: 'qb', K: 'kicker', P: 'kicker', LS: 'big',
  REF: 'official', UMP: 'official', OFF: 'official',
};

/** Skin tones the kit ships (assets/players/skin_<tone>.webp). */
export const SKIN_TONES = ['light', 'medium', 'dark'];

/** A character spec for a body type, with a player's own value changes on top. Unknown types fall back to 'big'. */
export function bodySpec(type, values = {}) {
  const t = BODY_TYPES[type] || BODY_TYPES.big;
  return { kind: 'character', values: { ...t.values, ...values } };
}
