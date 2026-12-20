// Faces: a deterministic, plausible, unique face per seed, as a character spec (character_controls.js), so the same
// sliders a designer uses can tweak it. Pure: no three.js, no DOM, no clock, no Math.random; only + - * / and
// comparisons in the draws (no Math.sin/log/pow), so a seed gives the same face in every JavaScript engine.
//
//   const face = faceSpec(seed, { age: 27, build: 'lineman' });   // { kind: 'character', id, version, seed, values, colors, choices }
//   faceKey(face)                 // a short stable hash: cache key for portraits (with FACES.version)
//   faceDistance(a, b)            // how different two faces look (0 = same), for the uniqueness test
//
// How a face is drawn (FACES holds every number):
//   1. an ancestry profile from the league's mix (sometimes a blend of two): the head's blend of MakeHuman's three
//      ethnic face targets, a melanin and undertone range, hair texture, hair and eye colour odds, freckle odds;
//   2. skin from melanin and undertone on a measured-looking ramp (very fair to very deep, cool pink to warm olive);
//   3. shape: a few shared factors (robust, long, full, delicate) drive groups of sliders together, then every face
//      slider gets its own noise; build (a lineman's fuller face) and age (deeper lines, bags) move them too;
//   4. hair and facial hair styles from odds that follow hair texture and age (a receding hairline at 30+ means a
//      short cut or a shaved head more often), brows from hair colour, eyes from the profile's odds;
//   5. marks: freckles (fair skin, red hair), blemishes, moles, now and then a scar; the shader places them from the seed.
import { CHARACTER_CONTROLS } from './character_controls.js';

export const FACES = {
  /** Bump when a draw changes: every cached portrait keys on it. */
  version: 2,
  /** Ages a face spans when none is given (a pro roster): 21 + a skewed draw. */
  age: { min: 21, max: 38 },
  /**
   * Broad ancestry profiles. face: weights on the face blends (macro/face-*); melanin/undertone: [mean, spread] (0..1
   * and -1 cool .. 1 warm); hair: texture odds; hairColor / eyes: odds by name (FACES.hairColors, FACES.irises);
   * freckles: the odds of any; beard: how full facial hair grows (0..1).
   */
  profiles: {
    west_african: { face: { african: 0.85 }, melanin: [0.76, 0.121], undertone: [0.15, 0.073], hair: { coily: 0.96, curly: 0.04 }, hairColor: { black: 0.82, dark_brown: 0.18 }, eyes: { dark_brown: 0.86, brown: 0.14 }, freckles: 0.02, beard: 0.75 },
    east_african: { face: { african: 0.55, european: 0.15 }, melanin: [0.72, 0.1], undertone: [0.25, 0.3], hair: { coily: 0.8, curly: 0.2 }, hairColor: { black: 0.85, dark_brown: 0.15 }, eyes: { dark_brown: 0.85, brown: 0.15 }, freckles: 0.01, beard: 0.6 },
    european: { face: { european: 0.8 }, melanin: [0.16, 0.179], undertone: [0, 0.259], hair: { straight: 0.45, wavy: 0.4, curly: 0.15 }, hairColor: { black: 0.06, dark_brown: 0.36, brown: 0.27, light_brown: 0.13, blond: 0.12, red: 0.06 }, eyes: { brown: 0.28, hazel: 0.18, green: 0.1, blue: 0.34, grey: 0.1 }, freckles: 0.3, beard: 0.95 },
    mediterranean: { face: { european: 0.65, african: 0.05 }, melanin: [0.33, 0.295], undertone: [0.45, 0.353], hair: { straight: 0.3, wavy: 0.5, curly: 0.2 }, hairColor: { black: 0.4, dark_brown: 0.5, brown: 0.1 }, eyes: { dark_brown: 0.35, brown: 0.35, hazel: 0.2, green: 0.07, blue: 0.03 }, freckles: 0.08, beard: 1 },
    latino: { face: { european: 0.4, asian: 0.2, african: 0.1 }, melanin: [0.42, 0.13], undertone: [0.4, 0.3], hair: { straight: 0.45, wavy: 0.4, curly: 0.15 }, hairColor: { black: 0.55, dark_brown: 0.42, brown: 0.03 }, eyes: { dark_brown: 0.6, brown: 0.3, hazel: 0.1 }, freckles: 0.05, beard: 0.7 },
    pacific: { face: { asian: 0.35, african: 0.25, european: 0.05 }, melanin: [0.55, 0.1], undertone: [0.45, 0.25], hair: { wavy: 0.35, curly: 0.55, straight: 0.1 }, hairColor: { black: 0.8, dark_brown: 0.2 }, eyes: { dark_brown: 0.85, brown: 0.15 }, freckles: 0.02, beard: 0.6 },
    east_asian: { face: { asian: 0.85 }, melanin: [0.28, 0.331], undertone: [0.35, 0.003], hair: { straight: 0.85, wavy: 0.15 }, hairColor: { black: 0.85, dark_brown: 0.15 }, eyes: { dark_brown: 0.9, brown: 0.1 }, freckles: 0.03, beard: 0.35 },
    south_asian: { face: { european: 0.45, asian: 0.1, african: 0.1 }, melanin: [0.55, 0.17], undertone: [0.45, 0.377], hair: { straight: 0.35, wavy: 0.5, curly: 0.15 }, hairColor: { black: 0.75, dark_brown: 0.25 }, eyes: { dark_brown: 0.75, brown: 0.2, hazel: 0.05 }, freckles: 0.02, beard: 0.95 },
  },
  /** A pro league's mix of profiles (weights), and how often a face blends two of them. */
  mix: { west_african: 0.5, east_african: 0.03, european: 0.26, mediterranean: 0.05, latino: 0.06, pacific: 0.05, east_asian: 0.02, south_asian: 0.03 },
  blendOdds: 0.16,
  /**
   * Skin ramp: melanin 0..1 (sRGB anchors, evenly spaced), then the undertone moves it toward pink (cool) or olive gold
   * (warm). The anchors are the face shader's tone (src/face_skin.js fTone), fitted by tools/fit_skin_ramp.mjs so that
   * the rendered cheek (skinSites in face_skin.js: tone x the texture's shade x the cheek's blood, read as the archive
   * reads it, with the specular FACE_RENDER.measuredSpecular) follows
   * `target`: CIELAB D65 knots [melanin, L*, a*, b*] at undertone 0, set at each profile's mean melanin to the ISSA cheek
   * p50 of its nearest measured group (data/skin_measured.json: International Skin Spectra Archive, Xiao et al.,
   * Scientific Data 2025): european 0.16 caucasian; east_asian 0.28 chinese and japanese; mediterranean 0.33 arabian and
   * iraqi; south_asian 0.55 south asian; west_african 0.76 african (its p10-p90 L* 33-49 is the melanin spread's).
   * The ends are guesses: melanin 0 a fair skin lighter than the caucasian p50 (inside its p90, L* 66), and melanin 1
   * L* 27, deeper than ISSA's deepest p10 (L* 33), as real skin goes darker than the archive's sample.
   */
  skin: {
    ramp: ['#b29385', '#ab8b7b', '#a78574', '#a48270', '#9e7c67', '#977860', '#896b54', '#75553f', '#61422d', '#503320', '#3e220e'],
    target: [[0, 66.5, 11.5, 12.5], [0.16, 61.8, 12.6, 14.2], [0.28, 61.5, 12.0, 14.2], [0.33, 59.5, 12.6, 16.0], [0.55, 55.6, 9.8, 17.2], [0.76, 39.5, 10.5, 14.9], [1, 27, 8, 9]],
    cool: [0.03, -0.01, 0.01], warm: [0.012, 0.008, -0.025],
    /** How much of a step either way the undertone makes at its ends, per melanin (less on deep skin). */
    undertone: 1.0,
    /**
     * People differ in redness (blood) and yellowness (carotenoids, pheomelanin) apart from melanin, so a population's
     * a* and b* spread more than one melanin and undertone axis gives. `red` and `yellow`: each sRGB channel × (1 +
     * draw × this), the draw [mean, sd] by profile in `vary` (a face's own stream, faceSpec). The melanin and undertone
     * spreads in `profiles` and these are fitted by tools/fit_skin_spread.mjs so 500 drawn faces per profile give the
     * matching ISSA groups' cheek p25, p50 and p75 in L*, a* and b* (data/skin_measured.json). latino, pacific and
     * east_african have no measured group: `default` (a guess between the others).
     */
    red: [0.05, -0.02, -0.02], yellow: [0.02, 0.01, -0.07],
    vary: {
      default: { red: [0, 0.45], yellow: [0, 0.4] }, // a guess
      european: { red: [0.133, 0.536], yellow: [-0.025, 0.432] }, east_asian: { red: [0.104, 0.527], yellow: [-0.209, 0.023] },
      mediterranean: { red: [0.281, 0.49], yellow: [-0.049, 0.25] }, south_asian: { red: [-0.26, 0.4], yellow: [0.292, 0.393] },
      west_african: { red: [0.123, 0.525], yellow: [0.117, 1.775] },
    },
    /**
     * How much each measured site differs from the cheek on the same face (ISSA's within-person differences, site minus
     * cheek, CIELAB dL*, da*, db*; data/skin_measured.json site_offsets): percentiles `q` (p5 .. p95) per channel, at
     * the two cheek L* in `at`: `deep` the african group's (cheek L* 39.5), `light` pooled over every group (n-weighted
     * by the archive; L* 59.9 is the non-african groups' mean cheek), blended by the face's own cheek L* (held at the
     * ends). Each face draws its own quantile per site and channel (skinSiteDraws, its own stream), so faces vary from
     * site to site as people do, with the measured IQR; channels and sites are drawn independently (their correlation
     * isn't in the data: an assumption). The face shader tints each site's patch to it (face_skin.js skinSites).
     */
    sites: {
      at: [39.5, 59.9], q: [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95],
      /** The nose's drawn a* over the cheek is held to this: ISSA's nose tip − cheek a* p90 (caucasian +4.28, african +4.62; site_offsets), so the top tenth of draws don't read as a red nose. */
      noseRedMax: 4.3,
      forehead: { deep: [[-5.36, -4.31, -2.38, -0.06, 1.25, 2.99, 3.52], [-2.28, -1.87, -0.65, 0.19, 0.97, 1.67, 2.19], [-3.75, -3.56, -1.99, -0.79, 0.61, 1.64, 2.09]], light: [[-8.47, -7.16, -4.79, -2.47, 0.04, 1.94, 3.12], [-3.73, -2.71, -1.12, 0.4, 1.74, 3.15, 4.01], [-2.8, -1.95, -0.83, 0.54, 1.9, 3.26, 4.05]] },
      nose: { deep: [[-1.34, 0.58, 1.95, 3.52, 5.65, 6.72, 9.29], [1.7, 1.85, 2.17, 3.32, 4.1, 4.62, 5.39], [-1.11, -0.43, 0.18, 3.17, 4.42, 4.76, 6.48]], light: [[-7.48, -5.49, -2.61, -0.56, 1.58, 4.1, 5.68], [-3.4, -2.25, -0.58, 1.37, 3.25, 4.88, 6.1], [-2.83, -1.88, -0.64, 0.96, 2.62, 4.27, 5.12]] },
      chin: { deep: [[-7.28, -5.18, -3.15, -1.09, 0.42, 2.32, 3.29], [-1.83, -1.37, -0.6, 0.39, 1.15, 1.91, 2.85], [-4.68, -4.11, -3.08, -1.78, -0.47, 0.93, 1.52]], light: [[-7.63, -5.89, -3.67, -1.55, 0.31, 2.01, 3.11], [-3.56, -2.17, -0.45, 1.33, 3, 4.51, 5.47], [-4.25, -3.37, -1.76, -0.31, 1.3, 2.8, 3.62]] },
      neck: { deep: [[-9.56, -8.59, -5.04, -2.79, -0.86, 1.4, 2.78], [-2.66, -2.24, -1.36, -0.59, 0.21, 1.13, 1.73], [-4.04, -3.65, -2.17, -0.75, 1.01, 3.26, 4.37]], light: [[-8.44, -6.26, -3.54, -1.02, 2.01, 4.49, 5.58], [-7.9, -6.86, -5.01, -2.66, -0.67, 0.71, 1.72], [-2.13, -0.9, 0.67, 2.37, 4.14, 5.57, 6.69]] },
      hand: { deep: [[-8.15, -6.8, -4.5, -2.11, 0.88, 3.26, 5.27], [-2.39, -1.76, -0.92, 0.08, 0.89, 2.21, 2.53], [-4.93, -4.52, -2.47, -0.48, 1.55, 3.59, 4.85]], light: [[-9.55, -7.72, -5.19, -2.44, 0.14, 2.46, 4.46], [-6.95, -5.79, -3.36, -1.36, 0.27, 1.65, 2.44], [-2.9, -1.96, -0.33, 1.4, 2.97, 4.51, 5.38]] },
    },
    /**
     * Regions measured on webcam video against the same person's cheek (MCD-rPPG: Egorov et al., ACM MM 2025,
     * doi:10.1145/3746027.3758255, CC BY 4.0; 596 people, mostly young; data/face_colour_regions.json `used`): da*, db*
     * percentiles at `q` for under the eyes (less red and yellow), the upper lip (redder), the nasolabial area (near
     * the cheek) and the jaw (less red), the two image sides pooled. Only a* and b*: the webcam's L* is shading. Where
     * it overlaps ISSA (forehead, nose, chin) ISSA's calibrated `sites` stay. Each face draws its own quantile per
     * region and channel (skinRegionDraws: after the sites' draws in their stream), independently (an assumption, as
     * for the sites). `blotch`: the cheek's a* blotchiness, SD per difference-of-Gaussian band (6-12 and 12-24 mm),
     * the camera's noise floor taken off; one quantile per face for both bands (a blotchier skin is blotchier at
     * both: an assumption). The face shader tints each region's patch (face_skin.js skinSites) and mottles by it (skinBlotch).
     * The people were light-skinned (mostly Russian): their offsets are taken as reflectance ratios, the same on any
     * skin, so in CIELAB they scale with the cheek's L* + 16 (a* and b* of a colour × a ratio do) against `ref`: ISSA's
     * caucasian cheek p50 L* (data/skin_measured.json; the webcam's own L* is uncalibrated). A guess on deep skin, where
     * the light-skin offsets in full would turn a jaw ashy.
     */
    regions: {
      q: [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95], ref: 61.8,
      under_eye: { da: [-4.773, -4.123, -2.836, -1.395, -0.076, 1.122, 1.693], db: [-4.57, -3.807, -2.614, -1.529, -0.427, 0.538, 1.276] },
      upper_lip: { da: [-4.123, -2.874, -0.652, 1.421, 3.405, 5.181, 6.064], db: [-6.113, -5.208, -3.384, -1.636, -0.194, 1.076, 2.099] },
      nasolabial: { da: [-4.312, -3.489, -2.183, -0.766, 0.368, 1.506, 1.978], db: [-3.603, -2.616, -1.368, -0.367, 0.572, 1.575, 2.118] },
      jaw: { da: [-7.427, -6.367, -4.673, -3.07, -1.388, 0.071, 0.855], db: [-7.027, -5.329, -3.245, -1.605, 0.025, 1.479, 2.303] },
      blotch: { '6-12mm': [0.066, 0.093, 0.137, 0.189, 0.256, 0.325, 0.381], '12-24mm': [0.026, 0.038, 0.061, 0.09, 0.131, 0.18, 0.216] },
    },
  },
  hairColors: {
    black: '#1b1512', dark_brown: '#2b1e16', brown: '#4a3222', light_brown: '#76553a', blond: '#b08f5e', red: '#8a3e1f',
  },
  /**
   * Grey: the share of grey hairs rises from the profile's onset age (`start` by profile, else `start`) by `perYear`,
   * with a personal spread. Onset: mid-30s for white, late 30s for Asian, mid-40s for African origin, and only about
   * 6-23% of 50-year-olds half grey (Panhard, Lozano & Loussouarn, Br J Dermatol 2012, as summarised in secondary
   * sources; the per-profile years between those are guesses). perYear 0.02: a white 50-year-old about a third grey.
   */
  grey: { start: 34, perYear: 0.02, spread: 0.12, color: '#b9b4ad', starts: { european: 34, mediterranean: 35, latino: 37, east_asian: 38, south_asian: 37, pacific: 40, west_african: 44, east_african: 44 } },
  irises: {
    dark_brown: '#2c1a0e', brown: '#4d2f17', hazel: '#6b5a2c', green: '#4f6a3b', blue: '#4f6f8f', grey: '#6f7a80',
  },
  /** Hair styles by texture (odds), what each is: `len` top length (m), `side` (sides as a share of the top), `fade`,
   * `paint` (painted on the scalp, no shell), `locs`. faces' renderer (src/face_render.js) reads the same table. */
  hairStyles: {
    shaved: { paint: true, len: 0.0008 }, buzz: { paint: true, len: 0.003 }, waves: { paint: true, len: 0.005, waves: true },
    crew: { len: 0.012, side: 0.45, fade: 0.4 }, fade: { len: 0.014, side: 0.15, fade: 1 }, caesar: { len: 0.008, side: 0.6, fade: 0.5 },
    textured: { len: 0.03, side: 0.35, fade: 0.6, fringe: 0.5 }, side_part: { len: 0.035, side: 0.4, fade: 0.3, part: 1 },
    slick: { len: 0.025, side: 0.5, fade: 0.2, back: 1 }, curly_top: { len: 0.04, side: 0.25, fade: 0.8, curl: 1 },
    afro_short: { len: 0.03, side: 0.8, curl: 1 }, afro: { len: 0.06, side: 0.85, curl: 1 }, high_top: { len: 0.07, side: 0.1, fade: 1, flat: 1, curl: 1 },
    twists: { len: 0.045, side: 0.6, fade: 0.6, twists: 1 }, cornrows: { paint: true, len: 0.004, rows: true },
    locs: { len: 0.012, side: 0.9, locs: 1 }, long: { len: 0.03, side: 0.9, long: 1 }, bun: { len: 0.02, side: 0.9, bun: 1, back: 1 },
  },
  hairOdds: {
    coily: { shaved: 0.1, buzz: 0.12, waves: 0.12, fade: 0.14, caesar: 0.06, afro_short: 0.08, afro: 0.03, high_top: 0.03, twists: 0.1, cornrows: 0.05, locs: 0.17 },
    curly: { shaved: 0.06, buzz: 0.12, crew: 0.12, fade: 0.14, curly_top: 0.2, afro_short: 0.1, locs: 0.08, long: 0.08, bun: 0.1 },
    wavy: { shaved: 0.05, buzz: 0.12, crew: 0.2, fade: 0.12, textured: 0.17, side_part: 0.1, slick: 0.08, long: 0.1, bun: 0.06 },
    straight: { shaved: 0.05, buzz: 0.12, crew: 0.22, fade: 0.12, textured: 0.2, side_part: 0.14, slick: 0.08, long: 0.04, bun: 0.03 },
  },
  /** Facial hair styles, and how often each is worn (fuller styles need a fuller-growing profile: `beard`). */
  beardStyles: {
    clean: { area: 0 }, stubble: { area: 1, stubble: 1 }, mustache: { area: 0.2, lip: 1 }, goatee: { area: 0.35, chin: 1, lip: 1 },
    chin_strap: { area: 0.6, jaw: 1 }, circle: { area: 0.45, chin: 1, lip: 1, cheek: 0.3 }, short: { area: 1, len: 0.006 }, full: { area: 1, len: 0.016 },
  },
  /**
   * Horns (never drawn for a seed's face; a designer picks them): each the left horn, mirrored for the right. len (m)
   * and r (base radius, m) at horn_size 1; at: the root on the scalp (rest space, x left); dir: the way it leaves the
   * head; it curls by `turn` radians about `axis` (gathering toward the tip by `tighten`), drifting `drift` m along the
   * axis (a ram's spiral); `ridges` rings round it, cut `ridge` deep (share of the radius); `flat`: the cross-section's
   * depth over its width. src/creature_parts.js draws them.
   */
  hornsStyles: {
    none: {},
    nubs: { len: 0.032, r: 0.012, at: [0.03, 1.838, 0.072], dir: [0.3, 0.9, 0.35], axis: [1, 0, 0], turn: -0.5, ridges: 3, ridge: 0.06, flat: 0.9 },
    goat: { len: 0.17, r: 0.016, at: [0.03, 1.838, 0.068], dir: [0.22, 0.95, 0.2], axis: [1, 0, 0.15], turn: -1.5, tighten: 0.3, ridges: 14, ridge: 0.09, flat: 0.72 },
    antelope: { len: 0.3, r: 0.013, at: [0.028, 1.84, 0.062], dir: [0.14, 0.85, -0.2], axis: [1, 0, 0], turn: -0.55, ridges: 24, ridge: 0.12, flat: 0.85 },
    bull: { len: 0.2, r: 0.024, at: [0.056, 1.826, 0.045], dir: [1, 0.12, 0.3], axis: [0, -0.3, 1], turn: 1.5, tighten: 0.4, ridges: 6, ridge: 0.03, flat: 0.92 },
    ram: { len: 0.36, r: 0.028, at: [0.05, 1.832, 0.035], dir: [0.12, 0.15, -1], axis: [1, 0, 0.1], turn: -5.2, tighten: 0.35, drift: 0.07, ridges: 30, ridge: 0.12, flat: 0.75 },
  },
  beardOdds: { clean: 0.28, stubble: 0.26, mustache: 0.04, goatee: 0.1, chin_strap: 0.05, circle: 0.08, short: 0.12, full: 0.07 },
  /** Shape: shared factors (sd 1) and the sliders each moves (loading per unit), then each slider's own spread. */
  factors: {
    robust: { jaw_width: 0.35, chin_width: 0.3, brow_ridge: 0.35, cheekbones: 0.2, nose_width: 0.2, chin_prominence: 0.2, head_square: 0.25, neck_girth: 0.25, head_width: 0.15 },
    long: { head_height: 0.3, head_rect: 0.3, jaw_drop: 0.25, chin_length: 0.25, nose_length: 0.25, forehead_height: 0.2, head_width: -0.15 },
    full: { head_fat: 0.25, cheek_fullness: 0.25, double_chin: 0.12, cheek_hollow: 0.2, cheekbones: -0.15 },
    fine: { nose_width: -0.25, nose_bridge: -0.2, lower_lip: -0.15, upper_lip: -0.15, eye_size: 0.15, jaw_width: -0.2 },
  },
  /** Each slider's own spread (slider units, a soft normal) and a shift; sliders not listed stay at 0. */
  spread: {
    head_width: 0.35, head_height: 0.3, head_depth: 0.3, head_back: 0.35, head_fat: 0.3, head_round: [0.2, 0.15], head_square: [0.25, 0.25], head_oval: [0.2, 0.15],
    head_triangle: [0.12, 0.05], head_inv_triangle: [0.12, 0.05], head_diamond: [0.15, 0.08], head_rect: [0.2, 0.1],
    forehead_height: 0.35, forehead_slope: 0.35, forehead_bulge: 0.3, temples: 0.3,
    brow_ridge: [0.35, 0.25], brow_height: 0.3, brow_angle: [0.25, -0.15], cheekbones: 0.4, cheek_fullness: 0.35, cheek_hollow: 0.3, cheek_height: 0.3,
    jaw_width: [0.4, 0.2], jaw_drop: 0.3, chin_width: 0.35, chin_length: 0.35, chin_prominence: [0.35, 0.15], underbite: 0.2, chin_cleft: [0.25, 0.1], chin_pointed: [0.12, 0.03],
    asym_jaw: 0.25, asym_cheek: 0.25,
    eye_size: 0.3, eye_spacing: 0.35, eye_height: 0.3, eye_tilt: 0.35, eye_depth: 0.3, eye_open: [0.25, -0.3], eye_open_lower: 0.25, eyelid_fold: 0.35, eyelid_curve: 0.3,
    eye_corner_out: 0.3, eye_corner_in: 0.25, epicanthus: 0.2, eye_bags: [0.2, 0.05], asym_eyes: 0.2,
    nose_length: 0.35, nose_width: 0.4, nose_depth: 0.35, nose_height: 0.25, nose_forward: 0.3, nose_bridge: 0.4, nose_mid: 0.3, nose_base: 0.35,
    nose_hump: [0.35, 0.05], nose_greek: 0.3, nose_curve: 0.3, nose_tip: 0.35, nose_tip_width: 0.35, nostrils: 0.35, nostril_angle: 0.3, nose_flare: 0.35,
    septum: 0.25, nose_volume: 0.35, nose_base_height: 0.25, asym_nose: 0.35,
    mouth_width: 0.35, mouth_height: 0.25, mouth_depth: 0.25, mouth_up: 0.25, mouth_forward: 0.25, upper_lip: 0.4, lower_lip: 0.4, upper_lip_height: 0.3, lower_lip_height: 0.3,
    upper_lip_width: 0.3, lower_lip_width: 0.3, mouth_corners: [0.3, -0.1], cupids_bow: 0.35, philtrum: 0.3, dimples: [0.2, 0.05], laugh_lines: [0.2, 0.05], lip_middle: 0.25, asym_mouth: 0.2,
    ear_size: 0.3, ear_height_scale: 0.25, ear_depth: 0.25, ear_out: [0.4, 0.1], ear_angle: 0.3, ear_lobe: 0.35, ear_wing: 0.3, ear_up: 0.2, ear_back: 0.2, asym_ears: 0.2,
    double_chin: [0.15, 0], neck_girth: 0,
  },
  /** How a profile's face blend pulls the sliders on top of the morph blend (what MakeHuman's targets leave out). */
  traits: {
    african: { nose_width: 0.35, nostrils: 0.3, nose_flare: 0.25, upper_lip: 0.4, lower_lip: 0.45, nose_bridge: -0.2, nose_depth: -0.15, eye_size: 0.05 },
    asian: { epicanthus: 0.4, eyelid_fold: -0.35, nose_bridge: -0.3, cheekbones: 0.25, head_width: 0.15, eye_open: -0.2 },
    european: { nose_bridge: 0.25, nose_depth: 0.2, upper_lip: -0.15, lower_lip: -0.1, brow_ridge: 0.15, eye_depth: 0.15 },
  },
  /** Build: how a body type fills the face out (full factor shift) and thickens the neck. */
  builds: { lineman: { full: 0.3, robust: 0.85 }, big: { full: 0.15, robust: 0.6 }, back: { full: 0.1, robust: 0.3 }, skill: { full: -0.45, robust: -0.1 }, qb: { full: -0.15, robust: 0.1 }, kicker: { full: -0.25, robust: -0.3 }, official: { full: 0.6, robust: 0 } },
  /**
   * Ranges [min, max] (slider units) after build and noise: heavy players look strong, not swollen or boxy, no brow ridge forms a shelf, no cheek caves in.
   * brow_angle: MakeHuman's eyebrows-angle-up raises the brow's inner end and lowers its tail; a relaxed brow's head sits at
   * or under its apex (Freund & Nolan 1996, Plast Reconstr Surg 97:1343), so the draw leans the other way (its shift in
   * `spread`) and stops just past level (above it the inner end lifts: a worried brow at rest, measured on the stock looks).
   */
  shapeCap: { brow_angle: [-0.7, 0.1], head_fat: [-0.5, 0.45], cheek_fullness: [-0.45, 0.5], double_chin: [-0.4, 0.22], brow_ridge: [-1, 0.55], head_square: [-1, 0.5], chin_length: [-0.4, 1], cheek_hollow: [-1, 0.5] },
  /** Age (per year past 25, then clamped): sliders it moves. */
  aging: { per: { head_age: 0.04, eye_bags: 0.035, laugh_lines: 0.03, cheek_hollow: 0.015, under_eye: 0.02 }, max: 13 },
  /** No shape slider goes past this (MakeHuman's human range is about ±1). */
  shapeLimit: 1.5,
  /** Marks: odds and sizes. */
  marks: { blemishOdds: 0.55, blemishMax: 0.45, scarOdds: 0.18, scarMax: 0.9, freckleMax: 0.8 },
  /**
   * Sex: faceSpec(seed, { sex: 'female' }) draws the same seed's face (the same draws, so the male faces are unchanged)
   * and then moves it by this profile. `values`: set outright (the masculine-to-feminine macro, and the body's female
   * proportions on top of any build: narrower shoulders and a softer, less muscular frame, a bust, a fuller hip);
   * `face`: added to the drawn face sliders (a softer brow ridge, a smaller jaw and chin, fuller lips, a narrower nose,
   * a rounder forehead, a slimmer neck, and the nose's root set back as the brow is: `nose_greek` -0.7, else the softer
   * brow sinks to the nasion's plane and the forehead runs straight into the nose, measured glabella − soft nasion -1.2 to
   * +1.5 mm on the stock women against 4.8-6.7 on the men; with it 3.2-4.1. Rhinoplasty texts put the nasion about 4-6 mm
   * behind the glabella (recalled), a woman's at the low end (a guess); tests/brow_profile.test.mjs); `hairOdds`: styles by texture, as FACES.hairOdds; `hairline`: [base, × the
   * drawn recession] (below 0 a fuller, rounder hairline, women's hairlines recede little and late); `hairLen`: × the
   * drawn length; brows thinner and more arched (`brow`: thick ×, arch +), and groomed; no facial hair. `aging` per year
   * past 45 (clamped at `aging.max` years): after menopause the body's fat moves from the hips to the waist (gynoid to
   * android: Toth et al. 2000, Int J Obes; Lovejoy et al. 2008, Int J Obes) and the bust softens; the mouth's corners turn
   * down a little (`mouth_corners`: the rate is a guess). Shape
   * shifts follow the female columns of the face norms in tools/head_measure.js (narrower jaw, shorter lower face).
   */
  sexes: {
    female: {
      values: { gender: 1, muscle: -0.35, bust: 0.15, bust_firm: 0.1, hips: 0.15, waist: -0.15, neck_girth: -0.45, upperarm_girth: -0.3, shoulders: -0.15 },
      face: { brow_ridge: -0.45, jaw_width: -0.35, chin_width: -0.2, chin_prominence: -0.1, chin_length: -0.1, upper_lip: 0.25, lower_lip: 0.2, nose_width: -0.2,
        nose_volume: -0.2, nose_bridge: -0.1, nose_greek: -0.7, forehead_bulge: 0.2, forehead_slope: -0.1, head_square: -0.2, eye_size: 0.1, cheek_fullness: 0.1, double_chin: -0.05, temples: 0.1 },
      hairOdds: {
        coily: { afro: 0.14, afro_short: 0.12, twists: 0.14, locs: 0.14, cornrows: 0.1, bun: 0.2, long: 0.16 },
        curly: { long: 0.42, bun: 0.24, curly_top: 0.06, afro_short: 0.06, locs: 0.06, textured: 0.08, side_part: 0.08 },
        wavy: { long: 0.52, bun: 0.2, side_part: 0.12, textured: 0.1, slick: 0.06 },
        straight: { long: 0.55, bun: 0.18, side_part: 0.12, textured: 0.1, slick: 0.05 },
      },
      hairline: [-0.22, 0.25], hairLen: 1.25, brow: { thick: 0.75, arch: 0.45 }, brows: 'groomed',
      aging: { from: 45, max: 25, per: { waist: 0.015, belly: 0.01, hips: -0.006, bust_firm: -0.035, upperarm_fat: 0.012, mouth_corners: -0.01 } },
    },
  },
  /** Uniqueness: faceDistance weights per part (each part is scaled to about 1 for a typical pair). */
  distance: { shape: 1, skin: 1.2, hair: 1, beard: 0.6, eyes: 0.3, marks: 0.2 },
};

// ---- seeded draws (FNV-1a + mulberry32; integer ops only) ----------------------------------------------------------
/** A 32-bit seed from a number or a string. */
export function faceSeed(x) {
  if (typeof x === 'number' && Number.isFinite(x)) return x >>> 0;
  let h = 0x811c9dc5; const s = String(x);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function faceRng(seed) {
  let a = faceSeed(seed) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A soft normal (sum of four uniforms, sd 1), clamped to ±3 by construction (about ±3.46). */
const normal = (r) => (r() + r() + r() + r() - 2) * 1.7320508;
const pick = (r, odds) => {
  const e = Object.entries(odds).filter(([, w]) => w > 0); let t = r() * e.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of e) { t -= w; if (t < 0) return k; }
  return e[e.length - 1][0];
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const round = (v, s = 0.01) => Math.round(v / s) * s;

// ---- colours --------------------------------------------------------------------------------------------------------
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const rgbHex = (c) => `#${c.map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
const mixRgb = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/**
 * Skin colour (#hex) for melanin 0..1 and undertone -1 (cool, pink) .. 1 (warm, olive gold); v: { red, yellow } the
 * skin's own redness and yellowness (FACES.skin.vary draws, in sd units), each channel × (1 + v × FACES.skin.red/yellow).
 */
export function skinTone(melanin, undertone = 0, S = FACES.skin, v = {}) {
  const m = clamp(melanin, 0, 1) * (S.ramp.length - 1), i = Math.min(S.ramp.length - 2, Math.floor(m));
  const c = mixRgb(hexRgb(S.ramp[i]), hexRgb(S.ramp[i + 1]), m - i);
  const u = clamp(undertone, -1, 1) * S.undertone * (1 - 0.6 * clamp(melanin, 0, 1)), d = u < 0 ? S.cool : S.warm, k = u < 0 ? -u : u;
  const red = v.red || 0, yellow = v.yellow || 0;
  return rgbHex(c.map((x, j) => (x + d[j] * k * (0.5 + x)) * (1 + red * S.red[j] + yellow * S.yellow[j])));
}

// CIELAB D65 from linear sRGB and back (IEC 61966-2-1 primaries, CIE 1976 L*a*b*; white Xn, Yn, Zn of D65).
const D65 = [0.95047, 1, 1.08883];
const labF = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const labFi = (f) => (f ** 3 > 216 / 24389 ? f ** 3 : (116 * f - 16) / (24389 / 27));
/** CIELAB (D65) of a linear-sRGB colour [r, g, b]. */
export function linToLab([r, g, b]) {
  const X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b, Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b, Z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b;
  const fx = labF(X / D65[0]), fy = labF(Y / D65[1]), fz = labF(Z / D65[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
/** Linear sRGB [r, g, b] of a CIELAB (D65) colour (unclamped). */
export function labToLin([L, a, b]) {
  const fy = (L + 16) / 116, X = D65[0] * labFi(fy + a / 500), Y = D65[1] * labFi(fy), Z = D65[2] * labFi(fy - b / 200);
  return [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.969266 * X + 1.8760108 * Y + 0.041556 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z];
}
/** Linear sRGB of an sRGB #hex. */
export const hexLin = (h) => hexRgb(h).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
/** sRGB #hex of a linear-sRGB colour (clamped). */
export const linHex = (c) => rgbHex(c.map((x) => { x = clamp(x, 0, 1); return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055; }));
/** The value at quantile u of a distribution given by its percentiles v at q (linear between, held past the ends). */
const quantile = (q, v, u) => { if (u <= q[0]) return v[0]; for (let i = 1; i < q.length; i++) if (u <= q[i]) return v[i - 1] + (v[i] - v[i - 1]) * (u - q[i - 1]) / (q[i] - q[i - 1]); return v[v.length - 1]; };
/**
 * How a site's colour differs from the cheek's on one face (FACES.skin.sites): [dL*, da*, db*] for a cheek at L*, at
 * quantiles u [uL, ua, ub] of the measured within-person spread (0.5 each: the median face).
 */
export function skinSiteOffset(site, cheekL, u = [0.5, 0.5, 0.5], S = FACES.skin.sites) {
  const [lo, hi] = S.at, t = clamp((cheekL - lo) / (hi - lo), 0, 1), { deep, light } = S[site];
  return [0, 1, 2].map((i) => { const d = quantile(S.q, deep[i], u[i]), l = quantile(S.q, light[i], u[i]); return d + (l - d) * t; });
}
/** A face's own quantiles for each site's offset ({ site: [uL, ua, ub] }), from a stream of its own; no seed: the median. */
export function skinSiteDraws(seed, sites = ['forehead', 'nose', 'chin', 'neck', 'hand']) {
  if (seed == null) return Object.fromEntries(sites.map((s) => [s, [0.5, 0.5, 0.5]]));
  const r = faceRng(`${seed}|sites`); return Object.fromEntries(sites.map((s) => [s, [r(), r(), r()]]));
}

/** The webcam-measured regions (FACES.skin.regions), in the order their draws come. */
export const REGION_NAMES = ['under_eye', 'upper_lip', 'nasolabial', 'jaw'];
/**
 * How a region's colour differs from the cheek's on one face (FACES.skin.regions): [da*, db*] at quantiles u [ua, ub]
 * (0.5 each: the median face), for a cheek at L* cheekL (the measured offsets at the population's `ref`, scaled by L* + 16).
 */
export function skinRegionOffset(region, u = [0.5, 0.5], cheekL = FACES.skin.regions.ref, S = FACES.skin.regions) {
  const k = (cheekL + 16) / (S.ref + 16); return [quantile(S.q, S[region].da, u[0]) * k, quantile(S.q, S[region].db, u[1]) * k];
}
/** A face's cheek a* blotchiness at quantile u: SD [6-12 mm, 12-24 mm] (FACES.skin.regions.blotch). */
export function skinBlotchSD(u = 0.5, S = FACES.skin.regions) { return [quantile(S.q, S.blotch['6-12mm'], u), quantile(S.q, S.blotch['12-24mm'], u)]; }
/**
 * A face's own quantiles for the regions ({ region: [ua, ub], blotch: u }): the same stream as its sites
 * (skinSiteDraws), drawn after the sites' 15, so every face keeps its site draws; no seed: the median.
 */
export function skinRegionDraws(seed, regions = REGION_NAMES) {
  if (seed == null) return { ...Object.fromEntries(regions.map((k) => [k, [0.5, 0.5]])), blotch: 0.5 };
  const r = faceRng(`${seed}|sites`); for (let i = 0; i < 15; i++) r();
  const o = Object.fromEntries(regions.map((k) => [k, [r(), r()]])); o.blotch = r(); return o;
}

function jitter(hex, r, amount) {
  const c = hexRgb(hex), l = (r() - 0.5) * amount, w = (r() - 0.5) * amount * 0.5;
  return rgbHex([c[0] * (1 + l + w), c[1] * (1 + l), c[2] * (1 + l - w)]);
}

// ---- the face -------------------------------------------------------------------------------------------------------
const CONTROL = new Map(CHARACTER_CONTROLS.map((c) => [c.id, c]));
const BLEND = { african: 'face_african', asian: 'face_asian', european: 'face_european' };

/** The profile mix a face is drawn from: one profile, or two blended. -> { weights: { profile: share } }. */
function drawAncestry(r, F) {
  const a = pick(r, F.mix);
  if (r() >= F.blendOdds) return { [a]: 1 };
  let b = pick(r, F.mix); if (b === a) b = pick(r, F.mix);
  if (b === a) return { [a]: 1 };
  const t = 0.3 + 0.4 * r(); return { [a]: 1 - t, [b]: t };
}
/** Weighted mean of a profile field over an ancestry ({ profile: share }). */
const mean = (anc, F, get) => Object.entries(anc).reduce((s, [p, w]) => s + w * get(F.profiles[p], p), 0);
/** Odds merged over an ancestry. */
const odds = (anc, F, key) => {
  const o = {}; for (const [p, w] of Object.entries(anc)) for (const [k, v] of Object.entries(F.profiles[p][key] || {})) o[k] = (o[k] || 0) + w * v;
  return o;
};

/**
 * A face for a seed, as a character spec. o: { age (years; default drawn), build (a body type: lineman, big, back,
 * skill, qb, kicker, official), profile (force one ancestry profile), sex ('male' default, or 'female':
 * FACES.sexes), config (FACES by default), skin ({ red, yellow }: the skin's own redness and yellowness, sd units,
 * in place of the drawn ones: FACES.skin.vary) }.
 */
export function faceSpec(seed, o = {}) {
  const F = o.config || FACES, r = faceRng(seed), values = {}, colors = {}, choices = {};
  const set = (id, v) => { const c = CONTROL.get(id); values[id] = round(c ? clamp(v, c.min, c.max) : v, c?.step || 0.01); };
  // draw order is fixed: never insert a draw before an existing one without bumping FACES.version
  const anc = o.profile ? { [o.profile]: 1 } : drawAncestry(r, F);
  const ageDraw = F.age.min + (F.age.max - F.age.min) * r() * r(); // skewed young: mean about min + a quarter of the span
  const age = o.age ?? clamp(round(ageDraw, 1), F.age.min, F.age.max);
  // skin
  const melanin = clamp(mean(anc, F, (p) => p.melanin[0]) + normal(r) * mean(anc, F, (p) => p.melanin[1]) * 0.8, 0, 1);
  const undertone = clamp(mean(anc, F, (p) => p.undertone[0]) + normal(r) * mean(anc, F, (p) => p.undertone[1]) * 0.8, -1, 1);
  // the skin's own redness and yellowness (FACES.skin.vary), drawn from a stream of their own so every other draw keeps its order
  const rs = faceRng(`${faceSeed(seed)}|skin`), vary = (k) => mean(anc, F, (p, n) => (F.skin.vary[n] || F.skin.vary.default)[k][0]) + normal(rs) * mean(anc, F, (p, n) => (F.skin.vary[n] || F.skin.vary.default)[k][1]);
  const drawnRed = vary('red'), drawnYellow = vary('yellow'), red = o.skin?.red ?? drawnRed, yellow = o.skin?.yellow ?? drawnYellow; // o.skin pins them (a stock look)
  colors.skin = skinTone(melanin, undertone, F.skin, { red, yellow });
  // shape: face blends, factors, own noise, traits
  const blend = { african: 0, asian: 0, european: 0 };
  for (const [p, w] of Object.entries(anc)) for (const [k, v] of Object.entries(F.profiles[p].face)) blend[k] += w * v;
  const fac = {}; for (const k of Object.keys(F.factors)) fac[k] = normal(r) * 0.8;
  const b = F.builds[o.build] || {}; for (const [k, v] of Object.entries(b)) fac[k] = (fac[k] || 0) + v;
  const shape = {};
  for (const [id, sp] of Object.entries(F.spread)) {
    const [sd, shift] = Array.isArray(sp) ? sp : [sp, 0], c = CONTROL.get(id);
    let v = shift + normal(r) * sd;
    if (c && c.min >= 0) v = Math.abs(v); // one-sided shapes: a little or none
    shape[id] = v;
  }
  for (const [f, load] of Object.entries(F.factors)) for (const [id, k] of Object.entries(load)) shape[id] = (shape[id] || 0) + fac[f] * k;
  for (const [k, w] of Object.entries(blend)) for (const [id, t] of Object.entries(F.traits[k] || {})) shape[id] = (shape[id] || 0) + w * t;
  for (const [k, w] of Object.entries(blend)) shape[BLEND[k]] = (shape[BLEND[k]] || 0) + w * (0.85 + 0.3 * r());
  const yrs = clamp(age - 25, 0, F.aging.max);
  for (const [id, k] of Object.entries(F.aging.per)) shape[id] = (shape[id] || 0) + yrs * k;
  for (const [id, [lo, hi]] of Object.entries(F.shapeCap || {})) if (shape[id] != null) shape[id] = clamp(shape[id], lo, hi);
  for (const [id, v] of Object.entries(shape)) if (CONTROL.get(id)?.kind === 'morph') set(id, clamp(v, -F.shapeLimit, F.shapeLimit));
  // hair: texture, colour, grey, style, hairline
  const texture = pick(r, odds(anc, F, 'hair'));
  const hairName = pick(r, odds(anc, F, 'hairColor'));
  const hair = jitter(F.hairColors[hairName], r, 0.18);
  const grey = clamp((age - mean(anc, F, (p, k) => F.grey.starts?.[k] ?? F.grey.start)) * F.grey.perYear + (r() - 0.5) * F.grey.spread, 0, 1);
  const recede = clamp((age - 24) * 0.03 * r() + (r() < 0.12 ? 0.25 * r() : 0), 0, 0.8);
  const hodds = { ...F.hairOdds[texture] };
  if (recede > 0.3) { hodds.shaved = (hodds.shaved || 0) + recede; hodds.buzz = (hodds.buzz || 0) + recede * 0.5; }
  const style = pick(r, hodds);
  choices.hair = style;
  colors.hair_color = hair;
  set('hair_grey', grey);
  set('hairline', recede);
  set('hair_curl', { straight: 0, wavy: 0.35, curly: 0.7, coily: 1 }[texture]);
  set('hair_wave', { straight: 0.1, wavy: 0.7, curly: 0.4, coily: 0 }[texture] * (0.6 + 0.4 * r()));
  set('hair_length', 0.75 + 0.5 * r());
  set('hair_volume', 0.02 * normal(r) * 0.5);
  set('hair_part', (r() < 0.5 ? -1 : 1) * (0.4 + 0.5 * r()));
  set('hair_fade', clamp((F.hairStyles[style]?.fade ?? 0) * (0.6 + 0.5 * r()), 0, 1));
  // brows follow the hair (a touch darker; fair hair gives lighter brows), shape from the seed
  colors.brow_color = jitter(hairName === 'blond' ? F.hairColors.light_brown : hair, r, 0.12);
  choices.brows = 'natural';
  set('brow_thick', 0.6 + 0.45 * r() + blend.african * 0.08 + blend.european * 0.02 - blend.asian * 0.1);
  set('brow_arch', normal(r) * 0.4 + 0.15);
  set('brow_length', 0.9 + 0.25 * r());
  // facial hair
  const grow = mean(anc, F, (p) => p.beard) * (0.7 + 0.3 * r()) * (age < 23 ? 0.8 : 1);
  const bodds = { ...F.beardOdds }; for (const k of ['short', 'full', 'circle', 'chin_strap']) bodds[k] *= grow;
  choices.beard = pick(r, bodds);
  set('beard_density', clamp(grow * (0.75 + 0.35 * r()), 0.15, 1));
  set('beard_length', 0.2 + 0.8 * r());
  set('stubble', clamp(choices.beard === 'clean' ? r() * 0.25 : 0.25 + 0.5 * r(), 0, 1) * clamp(grow + 0.2, 0, 1));
  // eyes and lips
  colors.iris = jitter(F.irises[pick(r, odds(anc, F, 'eyes'))], r, 0.2);
  set('iris_size', 1 + normal(r) * 0.04);
  set('lips_mix', 0.35 + 0.3 * r());
  colors.lips = skinTone(clamp(melanin + 0.12, 0, 1), -0.6, F.skin);
  // marks
  const fr = mean(anc, F, (p) => p.freckles) * (hairName === 'red' ? 2.5 : 1) * (melanin < 0.3 ? 1 : 0.3);
  set('freckles', r() < fr ? F.marks.freckleMax * (0.2 + 0.8 * r()) : 0);
  set('blemishes', r() < F.marks.blemishOdds ? F.marks.blemishMax * r() : 0);
  set('scars', r() < F.marks.scarOdds ? F.marks.scarMax * (0.3 + 0.7 * r()) : 0);
  set('under_eye', clamp(0.15 + 0.25 * r() + yrs * F.aging.per.under_eye + melanin * 0.15, 0, 1));
  set('age_spots', clamp((age - 30) * 0.03 * r(), 0, 0.4));
  set('skin_shine', 0.35 + 0.35 * r());
  const X = F.sexes?.[o.sex];
  if (X) feminise(X, { values, choices, set, shape, texture, style, recede, age, F, r });
  const id = `face-${faceSeed(seed).toString(36)}${X ? `-${o.sex[0]}` : ''}`;
  return { kind: 'character', id, version: F.version, seed: faceSeed(seed), age, ...(X ? { sex: o.sex } : {}), ancestry: anc, values, colors, choices };
}

/** A seed's face moved by a sex profile (FACES.sexes); draws only after every male draw, so male faces don't change. */
function feminise(X, { values, choices, set, shape, texture, style, recede, age, F, r }) {
  for (const [id, k] of Object.entries(X.face || {})) if (shape[id] != null || CONTROL.get(id)) {
    const v = clamp((shape[id] || 0) + k, -F.shapeLimit, F.shapeLimit), cap = F.shapeCap?.[id]; set(id, cap ? clamp(v, cap[0] - Math.max(0, -k), cap[1]) : v);
  }
  for (const [id, v] of Object.entries(X.values || {})) set(id, v);
  const yrs = clamp(age - (X.aging?.from ?? 45), 0, X.aging?.max ?? 0);
  for (const [id, k] of Object.entries(X.aging?.per || {})) set(id, (values[id] || 0) + yrs * k);
  // hair: a style from the female odds (the same texture); the drawn one stays if it is in them
  const odds = X.hairOdds?.[texture]; if (odds && !(style in odds)) choices.hair = pick(r, odds);
  set('hairline', X.hairline[0] + X.hairline[1] * recede);
  set('hair_length', (values.hair_length || 1) * X.hairLen);
  set('hair_fade', 0);
  // no facial hair; brows thinner, more arched, groomed
  choices.beard = 'clean'; set('stubble', 0); set('beard_density', 0);
  choices.brows = X.brows || 'natural';
  set('brow_thick', (values.brow_thick || 1) * X.brow.thick); set('brow_arch', (values.brow_arch || 0) + X.brow.arch);
}

/** A short stable hash of a face (its values, colours and choices) for cache keys. */
export function faceKey(spec) {
  const parts = [];
  for (const bag of ['values', 'colors', 'choices']) for (const k of Object.keys(spec?.[bag] || {}).sort()) parts.push(`${k}=${spec[bag][k]}`);
  return `v${spec?.version ?? FACES.version}-${faceSeed(`${spec?.seed ?? ''}|${parts.join(';')}`).toString(36)}`;
}

// ---- difference between faces ---------------------------------------------------------------------------------------
const lin = (hex) => hexRgb(hex);
/** A face's features for comparison: { shape: number[], skin: [r,g,b], hair: [...], beard: [...], eyes, marks }. */
export function faceFeatures(spec, F = FACES) {
  const v = spec.values || {}, shape = Object.keys(F.spread).concat(['face_african', 'face_asian', 'face_european']).map((id) => {
    const sp = F.spread[id], sd = Array.isArray(sp) ? sp[0] : sp ?? 0.4; return (v[id] || 0) / Math.max(0.15, sd);
  });
  const styles = Object.keys(F.hairStyles), beards = Object.keys(F.beardStyles);
  const hair = [...lin(spec.colors?.hair_color || '#000000').map((x) => x * 4), ...styles.map((s) => (spec.choices?.hair === s ? 1.2 : 0)), (v.hairline || 0) * 2, (v.hair_grey || 0) * 2];
  const beard = [...beards.map((s) => (spec.choices?.beard === s ? 1 : 0)), (v.stubble || 0), (v.beard_density || 0)];
  return { shape, skin: lin(spec.colors?.skin || '#000000').map((x) => x * 8), hair, beard, eyes: lin(spec.colors?.iris || '#000000').map((x) => x * 3), marks: [v.freckles || 0, v.scars || 0, v.blemishes || 0] };
}
/** How different two faces look: a weighted distance over their features (0 = identical). */
export function faceDistance(a, b, F = FACES) {
  const fa = a.shape ? a : faceFeatures(a, F), fb = b.shape ? b : faceFeatures(b, F);
  let t = 0;
  for (const [k, w] of Object.entries(F.distance)) {
    let s = 0; const x = fa[k], y = fb[k];
    for (let i = 0; i < x.length; i++) { const d = x[i] - y[i]; s += d * d; }
    t += w * s / (k === 'shape' ? x.length / 4 : 1);
  }
  return Math.sqrt(t);
}
