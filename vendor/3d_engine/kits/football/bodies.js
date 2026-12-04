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

// ---- A player's own body from his measures: height (in) and weight (lb), with his position as a hint.
//
//   const b = bodyOf({ heightIn: 78, weightLb: 330, position: 'T' })
//     -> { type: 'lineman', spec, scale, bmi }
//   makeFigure(assets, { spec: b.spec, ... }); outer.scale.setScalar(b.scale)     // the whole figure, gear and helmet
//   motion.setAction('run', { speed: v / b.scale })                               // strides scale with him: feet plant
//   pairedContact(kind, a, b, { scale: { a: sa, b: sb } })                         // reach and offsets by the two bodies
//
// The position picks the body type (its proportions: a lineman's trunk, a back's legs); his measures move it from the
// type's typical player. Height is the figure's overall scale (heightIn / the type's typical height); weight for that
// height (BMI, 703 lb / in^2) against the type's typical BMI moves the build controls (weight, shoulders, neck, arms,
// thighs, waist, trunk and limb girth), and past `softFrom` the extra also goes to the belly. A player at his type's
// typical measures gets exactly bodySpec(type) at scale 1, and so do missing measures. Every value is clamped
// (`limits`, `scale`) so the sandbox's extremes (4'0"-8'0", 120-1,100 lb) stay a human figure, and snapped to `step` so
// close bodies share baked geometry and gear (a field of 22 bakes a handful). Pure: the same measures, the same body.
export const BODY_MEASURES = {
  /** Each body type's typical player (the one its values were drawn for): height in inches, weight in pounds. */
  typical: {
    lineman: { heightIn: 77, weightLb: 310 }, big: { heightIn: 75, weightLb: 245 }, back: { heightIn: 71, weightLb: 215 },
    skill: { heightIn: 73, weightLb: 195 }, qb: { heightIn: 75, weightLb: 220 }, kicker: { heightIn: 72, weightLb: 190 },
    official: { heightIn: 70, weightLb: 210 },
  },
  /** Overall scale limits: 4'0" on a 6'5" type is 0.62, 8'0" on a 5'11" type 1.35; past these the figure stops growing. */
  scale: [0.6, 1.4],
  /** Each BMI point over the type's typical BMI moves these controls by this much (under it, the other way). */
  perBmi: {
    weight: 0.075, muscle: 0.012, shoulders: 0.05, neck_girth: 0.06, upperarm_girth: 0.05, thighs: 0.055, waist: 0.07,
    belly: 0.02, b_torso_girth: 0.007, b_leg_girth: 0.006, b_arm_girth: 0.006,
  },
  /** Past this BMI (or the type's own, if higher) the extra also goes into a softer middle. */
  softFrom: 38,
  perBmiSoft: { belly: 0.09, waist: 0.04 },
  /** Clamps after the shift: morph controls, the ones with their own range, and bone girth factors (1 as built). A
   *  type already past a limit keeps its own value. */
  limits: { morph: [-1.4, 2], own: { belly: [-0.6, 2.2], waist: [-1, 2], muscle: [-0.5, 1.4] }, bone: [0.88, 1.3] },
  /** Morph values snap to `step`, bone factors to `boneStep`, so close bodies share a bake. */
  step: 0.05,
  boneStep: 0.01,
  /** Measures outside these are read as these (nonsense in, a sane body out). */
  heightInRange: [36, 108],
  weightLbRange: [60, 1200],
};

const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const snapTo = (v, s) => +(Math.round(v / s) * s).toFixed(3);

/** Body-mass index from inches and pounds. */
export const bmiOf = (heightIn, weightLb) => (703 * weightLb) / (heightIn * heightIn);

/** The overall figure scale for a height on a body type (clamped to BODY_MEASURES.scale; 1 with no height). */
export function bodyScale(type, heightIn, M = BODY_MEASURES) {
  const t = M.typical[type] || M.typical.big;
  if (!(heightIn > 0)) return 1;
  return clampTo(clampTo(heightIn, ...M.heightInRange) / t.heightIn, ...M.scale);
}

/**
 * A player's body: o = { heightIn, weightLb, position (a POSITION_BODY key), type (a BODY_TYPES key; over the
 * position's) }. Missing measures read as the type's typical ones. -> { type, spec (a character spec), scale, bmi }.
 */
export function bodyOf(o = {}, M = BODY_MEASURES) {
  const type = (o.type && BODY_TYPES[o.type] && o.type) || POSITION_BODY[o.position] || 'big';
  const t = M.typical[type] || M.typical.big;
  const h = o.heightIn > 0 ? clampTo(o.heightIn, ...M.heightInRange) : t.heightIn;
  const w = o.weightLb > 0 ? clampTo(o.weightLb, ...M.weightLbRange) : t.weightLb;
  const bmi = bmiOf(h, w), b0 = bmiOf(t.heightIn, t.weightLb), d = bmi - b0, soft = Math.max(0, bmi - Math.max(M.softFrom, b0));
  const values = { ...BODY_TYPES[type].values };
  if (Math.abs(d) > 1e-9) {
    for (const [k, per] of Object.entries(M.perBmi)) {
      const bone = k.startsWith('b_'), v0 = values[k] ?? (bone ? 1 : 0), [lo, hi] = bone ? M.limits.bone : (M.limits.own[k] || M.limits.morph);
      const v = clampTo(v0 + per * d + (M.perBmiSoft[k] ?? 0) * soft, Math.min(lo, v0), Math.max(hi, v0));
      values[k] = snapTo(v, bone ? M.boneStep : M.step);
    }
  }
  return { type, spec: { kind: 'character', values }, scale: bodyScale(type, h, M), bmi };
}
