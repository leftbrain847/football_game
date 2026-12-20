// The face layers' settings (FACE_RENDER), split out of face_render.js.

export const FACE_RENDER = {
  /** Landmarks of the base body at rest (metres, model space, x left of the figure, y up, z forward). */
  at: {
    eye: [0.0309, 1.7463, 0.163], mouth: [0, 1.6715, 0.163], noseBase: [0, 1.692], chin: [0, 1.632], brow: 1.768,
    hairFront: 1.818, aboveEar: 1.778, nape: 1.668, crown: [0, 1.86, 0.01], centre: [0, 1.75, 0.035], earX: 0.07,
  },
  /** The skin texture whose light and shade the face keeps (its colour comes from the face's tone). */
  detail: 'medium', detailMix: 0.85,
  /** Fur shells: layers per hair shell and beard shell, by device. */
  shells: { hair: 7, beard: 8 },
  /** Locs and long hair: tube count, sides, segments. */
  locs: { count: 64, sides: 6, segments: 9, radius: 0.0052, length: [0.16, 0.3] },
  long: { count: 46, sides: 5, segments: 10, radius: 0.009, length: [0.14, 0.24] },
  /**
   * Eyes. Texture (size px): iris radius (share of the half texture = the eyeball's radius: 0.4 is a real ~5.8 mm
   * iris on the ~14.5 mm ball), pupil (share of the natural iris), ring (the light ring by the pupil, × the iris
   * colour), limbal ring strength, fibres and crypts (counts), sclera centre and edge, the corners' redness and its
   * vessel colour, vessels [count, strength], catchlight [x, y (canvas: down), r in iris radii, strength]; the
   * iris_size range and step (the texture cache's key) and the largest iris. `aged` (× the face's sag amount): the
   * whites' yellow tone and how far toward it, more redness and vessels, the iris duller (toward grey) and darker
   * (× factor), the pupil smaller (× factor), an arcus and pinguecula, a flatter iris (less of its light ring). Surface: roughness under a wet clearcoat.
   * `socket` (shader, by the lids' opening, eye_socket.js): shade under the upper lid (strength, band m), at the
   * lower lid, in the corners, overall (base); age adds to the lid's shade, its band, the corners and lowers the base;
   * the caruncle's colour and mix at the inner corner (and the outer corner's share), the tear line's brightness.
   */
  eye: {
    size: 512, iris: 0.4, pupil: 0.3, ring: 1.9, limbal: 0.55, fibres: 420, crypts: 26, sclera: ['#ebe4da', '#c2b6a9'],
    red: 0.1, vessel: '#b0453a', vessels: [34, 0.1], catchlight: [0.32, -0.42, 0.13, 0.75], irisRange: [0.5, 2.2, 0.02], irisMax: 0.9,
    aged: { sclera: '#d2bc98', yellow: 0.65, red: 0.22, vessels: 0.28, irisDull: 0.55, irisDark: 0.45, pupil: 0.8, arcus: 0.3, pinguecula: 0.35, ring: 0.5 },
    roughness: 0.3, clearcoatRoughness: 0.06,
    /** The lower lid's rim (skin shader): y over the eye's centre (m) + bend × dx², reach across (m), width, a tint (×) mixed by `mix`, its roughness. */
    waterline: { y: -0.0058, bend: 9, reach: 0.013, width: 0.0012, tint: [0.85, 0.5, 0.48], mix: 0.7, rough: 0.75 },
    /** Aged socket on the skin (× sag): an ellipse over the upper lid and hood (y over the eye's centre, radii, strength) and a deeper spot by the nose [x in, y, radius, strength] (m). */
    socketSkin: { y: 0.005, rx: 0.018, ry: 0.0085, k: 0.45, med: [0.011, 0.005, 0.008, 0.35] },
    socket: { up: 0.65, band: 0.0028, lo: 0.25, corner: 0.35, base: 0.95, agedUp: 0.25, agedBand: 1.6, agedCorner: 0.3, agedBase: 0.85, caruncle: ['#c06a5e', 0.85], temporal: 0.3, tear: 0.05 },
  },
  /**
   * Female skin and aging (× the face's femininity: the masculine-to-feminine control, 0..1). Sources: men's skin is
   * thicker (Shuster et al. 1975, Br J Dermatol); women lose about 30% of skin collagen in the first 5 years after
   * menopause (Brincat 2000, Maturitas); women's perioral wrinkles are more and deeper (Paes et al. 2009, Aesthet Surg J,
   * PMID 19944990); men's wrinkles, the forehead's most, are more severe and start earlier (Tsukahara et al. 2013, PMID
   * 24267416; Hamer et al. 2017, the Rotterdam Study, PMID 28392345). `fine`: a young woman's finer skin (pore strength ×, pore cells × (smaller pores), grain ×),
   * fading to the shared skin as the skin loosens (sag). `lines` (aged lines, × on the male tuning): women's thinner skin
   * after menopause crinkles finer (`fine`, `coarse`), lines round the mouth are more marked (`perioral`, also the
   * lips' vertical furrows) and forehead lines lighter (`forehead`). `browGroomed`: groomed brows (FACES.sexes) keep
   * hairs only to this share of the band's half height (plucked strays) and their edge noise × `edgeNoise`.
   */
  female: { fine: { pores: 0.7, cells: 1.25, grain: 0.8 }, lines: { fine: 1.2, coarse: 0.75, perioral: 1.6, forehead: 0.7 }, browGroomed: { edge: [0.05, 0.85], edgeNoise: 0.4 } },
  /** Body macros capped above the neck (blended in from `from` to `to`, rest y in metres): a heavy build keeps a strong, not swollen, face. */
  headMacro: { cap: { weight: 0.1, muscle: 0.5 }, from: 1.56, to: 1.63 },
  /** A bun: radius (m), its rest place on the scalp (the back of the crown, followed onto the shaped head), how much of it sinks into the hair. */
  bun: { r: 0.034, at: [0, 1.835, -0.075], sink: 0.35 },
  /** Hairline: the shell starts `shellIn` above the painted edge and rises over `ramp`; painted single hairs reach `fringe` below it; the painted cover softens over `soft` (m);
   * `under`: under a shell or strand cut the paint is the roots in the hair's shade (× this), not the mass's own colour.
   * `fringeFall`: the painted single hairs' cover under a pixel falls as (share of the fringe)^this, × `fringeCover`.
   * `floor`: the shell's density right above the edge (it rises to full over the band): low, so the mass thins into the
   * skin over several millimetres. A real hairline's transition zone of sparse fine single hairs is about 5-10 mm wide
   * (hair-restoration literature, recalled; a guess here). */
  hairline: { shellIn: 0.003, ramp: 0.03, fringe: 0.012, soft: 0.01, under: 0.45, floor: 0.15, fringeFall: 1.5, fringeCover: 0.75 },
  /** Hair layers' roughness by style kind. */
  roughness: { skin: 0.6, hair: 0.78, slick: 0.45, beard: 0.82 },
  /** How much of the skin's specular a full cover of short hair takes away (hairs shade each other). */
  hairSpecCut: 0.75,
  /** Skin light: wrap per channel everywhere (a floor under `sss`'s curvature-scaled wrap; red wraps furthest). */
  wrap: [0.05, 0.025, 0.012],
  /**
   * Light under the skin, as a pre-integrated wrap (Penner 2011, "Pre-Integrated Skin Shading", GPU Pro 2): light that
   * enters the skin spreads a few millimetres, so on a surface of curvature k (1/m) the terminator moves by about the
   * spread × k (in N.L). `dist`: each channel's spread (m), from the widest Gaussians of d'Eon & Luebke's skin profile
   * (GPU Gems 3 ch. 14, variances 7.41 / 0.567 / 0.187 mm², so σ about 2.7 / 0.75 / 0.43 mm; red ×1.6 for the tail,
   * green and blue × the weights those Gaussians carry: a guess). A flat cheek (k about 15/m) barely wraps; the nose's
   * wings and the lids (k 100/m and more) glow red at the terminator. `curvMax`: k clamped (1/m; silhouettes and seams).
   * `shadow`: the cast shadow's penumbra lifted per channel (× s(1-s)·4: none in full light or full shade), the red
   * light bleeding a few millimetres into the shade (Jimenez et al. 2009, "Screen-Space Perceptual Rendering of Human
   * Skin": the shadow edge goes red; the shares are guesses).
   */
  sss: { dist: [0.0045, 0.0012, 0.0005], curvMax: 140, shadow: [0.5, 0.12, 0.05] },
  /**
   * Skin: the detail texture's light and shade kept within [min, max] of the tone; T-zone sheen and cheek roughness;
   * `cheekSpec`: the cheeks' specular × (1 - this). Weyrich et al. 2006 (ACM TOG 25(3), "Analysis of human faces using
   * a measurement-based skin reflectance model") fit the most specular reflectance on the forehead and nose and the
   * least, and broadest, on the cheeks and chin (recalled, the shares here are guesses).
   */
  shade: [0.5, 1.25], meanL: 0.38, sheen: 0.3, cheekRough: 0.14, cheekSpec: 0.35,
  /**
   * Skin gloss by region as measured, so the face reads as a soft sheen, not oily. Weyrich et al. 2006 fit skin's
   * specular with a Torrance-Sparrow (Beckmann) lobe; the face's average roughness m is about 0.3 (d'Eon & Luebke, "Advanced
   * Techniques for Realistic Real-Time Skin Rendering", GPU Gems 3 ch. 14 and their GDC 2007 "Advanced Skin" talk, citing
   * Weyrich 2006: "0.3 is a good average value"). The T-zone's sharper and the cheeks' broader m are guesses around that
   * average (the paper's per-region table was not reachable here); the T-zone stays sharper as its sebum is higher:
   * forehead / cheek casual sebum 127.8 / 84.2 µg/cm² in men, 105.5 / 48.7 in women (Luebberding et al. 2013, Int J Cosmet
   * Sci 35:477-483, n = 300), a 1.5-2.2× ratio that `lobes.tzone` keeps the oily coat within. three.js's GGX alpha is
   * roughness², and a GGX alpha about equals a Beckmann m (Walter et al. 2007, EGSR), so the face's roughness floor is
   * sqrt(m). `shine`: the skin_shine control (0..1, 0.5 neutral) scales the T-zone's m by 1 - shine × (value - 0.5):
   * 1.4 lets the slider reach the old oily look at 1 (m about 0.075; J liked how it showed wrinkles and pores) and a matte face at 0.
   * `body`: the floor off the face (unchanged). Was a floor of 0.34 (m about 0.12) everywhere, with a base of 0.27 (m
   * about 0.07) the T-zone sheen pulled down to it: a highlight 2.5-4× too sharp, which read as oil.
   */
  // J (2026-12-09): shine on by default. The old sheen (m about 0.1) shows wrinkles and pores and reads less like clay than
  // the measured average (m 0.3, Weyrich 2006); skin_shine 0 gives a soft, near-measured face.
  gloss: { m: 0.116, tzone: 0.1, cheek: 0.13, shine: 1.0, body: 0.34 },
  /**
   * The skin-appearance sliders (character_controls.js, Design → Skin; read in face_skin.js). Each slider's default
   * reproduces the render as it was; `range` is the slider's span, `cited` the published span it must stay within.
   * Papers that could not be opened in the session that built this (hosts blocked) are cited for the model, and their
   * numbers are marked recalled: check them against the paper before trusting them.
   *
   * Order they combine in (so no slider is overridden by another):
   * - colour: melanin, blood and oxygenation (skin_layers.js layerTint) tint the look's own colour first (its base);
   *   skin_hue / skin_sat / skin_light then turn that (OKLCh, shiftTone); then the measured sites' and regions' tints
   *   (skinSites) and the blood's blotchiness (skinBlotch: fRed / fMel) are re-derived from the tinted tone. A look's
   *   pinned skin colour is the base the layers scale (the layers are relative to it: × the fractions fitted to it).
   * - scattering: skin_scatter × the profile's widths and skin_red_reach's red share scale the curvature wrap
   *   (FACE_RENDER.sss.dist), the shadow's red bleed (sss.shadow) and the thin-tissue glow's mean free path
   *   (translucency.mfp). The lab's Skin tab wrap floor (FACE_RENDER.wrap, fWrap) adds on top, unscaled.
   * - surface: skin_rough_* set each region's Beckmann m; skin_shine then scales the T-zone's m as before (gloss.shine);
   *   the whole face's roughness (oil patches, the lab's sheen and cheek roughness included) scales by sqrt(m / m at
   *   the defaults), then floors at sqrt(m). skin_spec_* scale each region's specular (after cheekSpec and the oil
   *   patches); skin_oil scales the oily coat (after skin_shine's (0.5 + shine) and the T-zone / oil-patch masks).
   */
  phys: {
    /**
     * d'Eon & Luebke 2007 (GPU Gems 3 ch. 14) six-Gaussian skin profile, variances (mm²) and per-channel weights
     * (recalled). `scatter`: × every width (their own range is the profile as fitted, ×1; 0.5-2 is our span to try).
     * `redReach`: the red channel's share of the two widest Gaussians (1.99, 7.41 mm²): 0.358 + 0.078 = 0.436 (green
     * 0.004, blue 0); the slider spans that share from blue's 0 to twice red's (a span to try, not a measurement).
     */
    profile: {
      variance: [0.0064, 0.0484, 0.187, 0.567, 1.99, 7.41],
      weights: [[0.233, 0.1, 0.118, 0.113, 0.358, 0.078], [0.455, 0.336, 0.198, 0.007, 0.004, 0], [0.649, 0.344, 0, 0.007, 0, 0]],
    },
    scatter: { def: 1, range: [0.5, 2], cited: [0.5, 2] },
    redReach: { def: 0.436, range: [0, 0.872], cited: [0, 0.872] },
    /**
     * Donner & Jensen 2006 (EGSR, "A Spectral BSSRDF for Shading Human Skin"): two layers, melanin in the epidermis,
     * haemoglobin in the dermis. Fractions (volume): melanin 0.1-50%, blood 0.2-7% (J's recollection of the paper; the
     * paper was not reachable here); oxygenation fixed at 0.75 in models built on it (arXiv 2501.01980); 0.6-1 venous
     * to arterial (a guess). The sliders are × the fractions fitted to the look's own colour (so 1 is the look), the
     * fractions clamped to `cited`. The optics (skin_layers.js): absorption at one wavelength per channel (`nm`):
     * melanin 519 (λ/500)^-3 /cm per unit fraction, skin's baseline 0.244 + 85.3 exp(-(λ-154)/66.2) /cm, reduced
     * scattering 46 (λ/500)^-1.421 /cm (Jacques 2013, Phys Med Biol 58:R37, recalled); blood 150 g/L from Prahl's
     * haemoglobin extinction table (cm⁻¹/M, recalled); epidermis `epi` cm (a guess); the dermis's diffuse reflectance
     * from Jensen et al. 2001 (η 1.4).
     */
    melanin: { def: 1, range: [0.1, 10], cited: [0.001, 0.5] },
    blood: { def: 1, range: [0.2, 5], cited: [0.002, 0.07] },
    oxy: { def: 0.75, range: [0.6, 1], cited: [0.6, 1] },
    optics: { nm: [600, 550, 450], hbo2: [3200, 43016, 62816], hb: [14677, 53236, 103292], gPerL: 150, molarMass: 64500, epi: 0.01, eta: 1.4,
      fit: { melanin: [0.001, 0.5, 60], blood: [0.002, 0.07, 40] } },
    /**
     * Weyrich et al. 2006 (ACM TOG 25(3)) Torrance-Sparrow fits per face region: ρs (specular scale) and m (Beckmann
     * roughness). Their per-region table was not reachable; recalled: m about 0.25-0.5 across regions and people, ρs
     * varying about 2× either way (guesses). Ghosh et al. 2008 (SIGGRAPH Asia, "Practical Modeling and Acquisition of
     * Layered Facial Reflectance") separate a sharper oil-layer lobe from the skin's broader one (recalled: m down to
     * about 0.1-0.15 for the oil layer). So `rough` spans 0.05 (J's oily default lies below Weyrich's span, by choice)
     * to 0.55; `spec` × 0.5-2; `oil` × the oily coat (FACE_RENDER.lobes.coat), 0 (no oil layer) to 2.
     */
    rough: { range: [0.05, 0.55], cited: [0.05, 0.55] },
    spec: { def: 1, range: [0.5, 2], cited: [0.5, 2] },
    oil: { def: 1, range: [0, 2], cited: [0, 2] },
  },
  /**
   * Skin colour zones: how much deep skin hides them (`dark`), the blood zones' tint (cheeks, nose, ears), the ears'
   * share of it (`ear`: the face's `base`, as their redness is unmeasured; the glow through them adds the rest) and their own extra pink (`earTint`: none, a guess: with the glow they read +5 a* or more over the cheek), the eye sockets' darkening (rgb), round the mouth (fair,
   * deep), and a melanin `mottle` (× noise, ±0.5; a guess; the blood's mottle is `blotch`, measured). `earFront`: the ears' zone ends over this rest z (m; the baked head's ears lie at z
   * 0.03-0.065, the jaw in front at 0.07 and more), so the jaw by the ear isn't pink.
   */
  /**
   * Skin's two specular lobes and its peach fuzz (MeshPhysicalMaterial; on for `devices`, or makeFigure's skinLobes).
   * The base specular (roughness above) is the broad lobe; `coat` adds a sharper oily one (clearcoat: strength,
   * roughness; its normal takes `coatBump` of the pores' bump so the oily highlight breaks into crisp specks), × [off,
   * on] the T-zone, × [low, high] the oil patches, `coatBody` of it off the head, `cheekRough` rougher on the cheeks.
   * `fuzz`: vellus hair as a velvet sheen (sheen strength, roughness, colour), seen only at grazing angles; `fuzzNose`
   * of it on the nose and `fuzzBody` off the head. Both lose a hair cover's and the mouth's share. `speck`: the oily
   * lobe breaks into glints (oil beads, pore rims) [cells per m, from, full, share, the pattern's mean]; under a pixel they blend to their mean.
   * `coat` 0.32 and `coatRough` 0.4: the oily sheen kept on by default (J, 2026-12-09).
   * `lips`: the oily coat's share on the lips' red (× the lip mask): the vermilion has no sebaceous glands (histology
   * texts, recalled; Fordyce spots aside), so no sebum film; its moist sheen is the base lobe's (lips.rough). At 1 the
   * T-zone's oil lay over the lips too: a lacquered highlight along both lips.
   */
  lobes: { devices: ['desktop'], coat: 0.32, coatRough: 0.4, coatBump: 0.5, tzone: [0.65, 1.0], oil: [0.35, 1.3], coatBody: 0.4, cheekRough: 0.08, lips: 0,
    fuzz: 0.3, fuzzRough: 0.5, fuzzColor: '#e2c8b8', fuzzNose: 0.4, fuzzBody: 0.35, speck: [2000, 0.5, 0.8, 0.2, 0.24] },
  /**
   * No face is a mirror: one side (picked by the seed) has its creases and folds × (1 + k) and the other × (1 - k), and
   * its skin a little redder (`tone`: share, the sun-facing side of a life spent driving or walking one way).
   */
  asym: { creases: 0.15, folds: 0.1, tone: 0.025 },
  /**
   * Freckles (the freckles control, × its value): pigment only, soft brown spots in two sizes over the cheeks and nose
   * (`zone`: full within r[0] of `at` [x mirrored, y], none past r[1], m): `cells` per m, spot radius `r` (share of a
   * cell), `odds` a cell has one, `weight` of each size, the edge wavering by `wav`, darkening `dark` × `tint` (rgb:
   * blue most, so brown). Ephelides are about 1-2 mm across, some up to ~5 (dermatology texts, recalled): spots of ~2
   * and ~1 mm here. Was one size of 0.9 mm hard dots at 720 per m, which read as pits beside the pores.
   */
  freckles: { zone: { at: [0.03, 1.718], r: [0.02, 0.05] }, cells: [300, 560], r: [0.3, 0.26], odds: [0.4, 0.35], weight: [1, 0.7], wav: 0.35, dark: 0.3, tint: [0.55, 0.85, 1.15] },
  /** Oil and pore patches breaking up the sheen: noise scales (per m), roughness swing, specular × [low, high], reached
   * on the face at the noise's [edge0, edge1] (a narrower edge: crisper patches; real sheen breaks into patches, not a
   * sheet). */
  oil: { scale: [220, 700], rough: 0.2, spec: [0.4, 1.35], edge: [0.25, 0.75], deep: 0.35 }, // deep: share of the breakup kept on the deepest skin (guess: at full it read ashy on deep skin)
  /**
   * Creases as a bump (m): forehead lines, crow's feet, under-eye, the nose-to-mouth fold. depth and width (m), age
   * [no lines, full] (years) and the share a young face keeps, each crease's weight (the fold's line `foldWidth` × the
   * width: soft, the broad fold itself is FACE_RENDER.folds), and the shade a crease adds.
   */
  creases: { smile: 0.8, depth: 0.00035, width: 0.0007, age: [20, 65], young: 0.35, forehead: 0.6, crow: 0.7, under: 0.35, fold: 0.5, foldWidth: 3.0, shade: 0.12 },
  /**
   * Expression lines by age: the drawn lines and fold shades a smile or frown adds (auCreases, the folds' and fineFolds'
   * `smile` terms) are × `young` up to age `age[0]`, rising to × 1 by `age[1]` (years). Young skin's elastic dermis
   * springs back, so its dynamic lines are shallow and fade; they deepen as elasticity falls with age (Luebberding et al.
   * 2014, Dermatol Surg 40:22-32, wrinkle depth rising with age in both sexes). The shares and ages are guesses.
   */
  exprAge: { young: 0.35, age: [25, 60] },
  /**
   * Expression wrinkles: fine lines the muscles' pulls make, too small for the mesh, drawn as creases weighted by the AUs
   * (src/face_muscles.js) and lying across each muscle's fibres (Kraissl's lines): `aus` sets the uniform fAU's order.
   * Gains (× the crease's depth, on top of the age's own lines): forehead lines by the frontalis (AU1 inner, AU2 outer),
   * crow's feet and lower-lid lines by the orbital orbicularis (AU6) and the lid tightener (AU7), vertical glabellar lines by
   * the corrugator and a line across the nose's root by the procerus (AU4), bunny lines on the nose's sides (AU9), the
   * chin's dimpling over the mentalis (AU17: pits `chin` [cell size m, share]), radial lip lines (AU23). Places [guesses]
   * on the engine's head (FACE_RENDER.at).
   */
  /**
   * The forehead's lines, irregular as real ones: gaps above the first (m, uneven), the shared wave (m), each line's own
   * wander [m, cycles per m], breaks [share of each line missing, cycles per m] and the width's spread (share).
   */
  foreheadLines: { gaps: [0, 0.0083, 0.0181, 0.0262], wave: 0.0012, wobble: [0.0009, 170], breaks: [0.3, 150], width: 0.3 },
  auCreases: { aus: ['AU1', 'AU2', 'AU4', 'AU6', 'AU7', 'AU9', 'AU17', 'AU23'], forehead: 1.1, crow: 1.5, lid: 0.8, glabella: 1.4, radix: 0.8, bunny: 1.1, chin: [0.0024, 0.9], lips: 0.7 },
  /**
   * Folds of loose skin (with skin_sag.js's volume, which carries the broad roll): a line a → b (front plane, x
   * mirrored, m; + is the hanging side, away from the middle, or up with `up`). Across it a soft rolling `bulge` (m)
   * peaking `at` (m) out on the hanging side (spread `in` toward the line, `out` away), a shallow `groove` (m, spread
   * `gw`) where the skin folds under, and a broad soft shadow (`shade`, centred `so` m off the line, spread `sw` on the
   * side it is cast onto and `swOut` up the hanging side). Strength: `base` (a young face's share) + the sag amount +
   * `smile` × the smile. `taper`: how much of the shade is gone by the line's end. `bend` (m): the line's middle sags this far off the
   * hanging side, a crescent (the bag under the eye: a straight bar drew a diamond). `light`: how much the bulge's crest lightens (the roll catching the light).
   */
  folds: [
    { a: [0.017, 1.702], b: [0.035, 1.661], bulge: 0.0008, at: 0.004, in: 0.0025, out: 0.006, groove: 0.0012, gw: 0.0018, shade: 0.6, taper: 0.55, sw: 0.0036, swOut: 0.0014, so: -0.0010, light: 0.07, base: 0.2, smile: 0.3 },  // nose to mouth (a smile's fold is in the shape now: face_muscles.js)
    { a: [0.027, 1.666], b: [0.031, 1.622], bulge: 0.0006, at: 0.004, in: 0.0025, out: 0.005, groove: 0.0008, gw: 0.0018, shade: 0.30, sw: 0.0035, swOut: 0.0015, so: -0.0008, light: 0.05, base: 0.0 },   // the mouth's corner down (marionette)
    // the bag under the eye sits on the lid-cheek junction (+ up: the bag)
    { a: [0.019, 1.7315], b: [0.046, 1.7285], bend: 0.003, bulge: 0.0006, at: 0.0018, in: 0.0012, out: 0.003, groove: 0.0004, gw: 0.0010, shade: 0.22, sw: 0.0025, swOut: 0.0010, so: -0.0008, base: 0.1, up: true },
    // the upper lid's hood: the skin under the brow hangs over the lid's crease
    { a: [0.0205, 1.7535], b: [0.034, 1.7545], bulge: 0.0006, at: 0.0015, in: 0.001, out: 0.003, groove: 0.0004, gw: 0.0008, shade: 0.22, sw: 0.0014, swOut: 0.0008, so: -0.0006, base: 0.2, up: true },
    { a: [0.034, 1.7545], b: [0.0505, 1.7495], bulge: 0.0008, at: 0.0015, in: 0.001, out: 0.0035, groove: 0.0005, gw: 0.0009, shade: 0.45, sw: 0.0024, swOut: 0.0010, so: -0.0007, base: 0.2, up: true },
  ],
  /**
   * On the near body's fine face (face_subdiv.js, attribute `ffine`) the folds are in the shape (skin_sag.js SAG.folds):
   * the drawn folds above are left out, the nose-to-mouth crease line is scaled by `crease`, and each SAG fold gets a
   * soft shade in its groove (× `shade`, × the sag, + `smile` × a smile), centred `at` × its `over` under the rim and
   * `width` × its `groove` wide. With the anatomy model (skin_age.js) the shade is `anatomy` × the creases the aged shape
   * gained (attribute `ffold`) instead.
   */
  fineFolds: { crease: 0.2, shade: 0.7, at: 0.5, width: 1.3, smile: 0.15, anatomy: 0.35 },
  /**
   * The measured skin sites (FACES.skin.sites, ISSA) in rest space (m), for the shader's site tints and skinSites:
   * cheek and nose are the blood zones' own patches, forehead a band (rises over `y`, ends across `x`), chin a patch
   * round the chin point (patches fall off over distance `r`, x and y × `scale`, in front of rest z `z`); the neck a
   * band under the jaw (rises over y[0..1], ends over y[2..3] and across x; the bounds are guesses); the hands by the
   * skin regions' weights (figures.js SKIN_REGIONS: the hands' share).
   * `siteShade`: the detail texture's own light and shade (the shader's shadeK) over each site's patch, measured from
   * skin_medium.webp by tools/skin_site_shade.py; a site's rendered albedo is tone × this × its zones × its tint.
   */
  sites: {
    cheek: { at: [0.042, 1.712], scale: [1, 0.9], r: [0.008, 0.034], z: 0.1 },
    nose: { at: [0, 1.708], scale: [1, 0.8], r: [0.006, 0.026], z: 0.14 },
    forehead: { y: [1.765, 1.795], x: [0.03, 0.06], z: 0.1 },
    chin: { at: [0, 1.632], scale: [1, 1.1], r: [0.006, 0.02], z: 0.12 },
    neck: { y: [1.5, 1.53, 1.58, 1.61], x: [0.05, 0.065] }, hand: { share: [0.4, 0.8] },
  },
  /**
   * Where tools/colour_check.mjs reads the nose tip and the ears off a render (the lab's probe): rest-space boxes
   * [[x0, x1], [y0, y1], [z0, z1]] (m), of which only the vertices facing the camera are read. Bounds by eye on the
   * stock head (a guess); the ears' boxes keep to the helix and lobe in front of the hair line.
   */
  probeSites: {
    nose: [[-0.008, 0.008], [1.688, 1.72], [0.128, 1]],
    earL: [[0.068, 0.12], [1.68, 1.76], [-0.03, 0.05]],
    earR: [[-0.12, -0.068], [1.68, 1.76], [-0.03, 0.05]],
    // the cheeks' outer sides, toward the ears: the side away from the key is the face's shadow (fill and ambient light)
    sideL: [[0.048, 0.068], [1.685, 1.72], [0.03, 0.11]],
    sideR: [[-0.068, -0.048], [1.685, 1.72], [0.03, 0.11]],
  },
  siteShade: { cheek: 1.033, nose: 0.835, chin: 1.071, forehead: 0.988, neck: 1.162, hand: 0.989, under_eye: 0.862, upper_lip: 0.962, nasolabial: 0.894, jaw: 1.128 },
  /**
   * The specular the archive's readings include (ISSA: spectrophotometer readings, specular included), as a neutral
   * reflectance added to the diffuse albedo before comparing with it: the skin's own F0 (0.04 × FIGURES.skin.spec,
   * about 0.028), what a d/8 instrument with the specular included reads from a surface of index ~1.4 (the archive's
   * instrument geometry is assumed here, a guess). Without it the diffuse albedo carries the specular twice: deep skin
   * renders grey.
   */
  measuredSpecular: 0.028,
  /**
   * blood: the blood zones' tint at full strength (cheeks × 0.85, nose × 0.8, the ears × `ear`); `base`: its share over
   * the rest of the face (temples, the nose's bridge, the sides, the jaw), so that skin is within about 1 a* of the
   * cheek, as ISSA's forehead is (data/skin_measured.json site_offsets, forehead − cheek a* p50: +0.4 light groups, +0.2
   * african). At 0 the unmeasured skin was the bare tone, 2.5 a* less red and 4-5° yellower than the cheek: the olive
   * of the medium looks (h_ab 65-67 on f_bun_47 and m_textured_29). The share is fitted to that, not measured.
   */
  zones: { dark: 0.2, blood: [1.08, 0.97, 0.96], base: 0.5, ear: 0.5, earTint: [1.0, 1.0, 1.0], orb: [0.18, 0.22, 0.16], peri: [0.05, 0.16], mottle: 0.14, earFront: [0.064, 0.074] },
  /**
   * The blood's blotchiness (FACES.skin.regions.blotch, measured on the cheek: MCD-rPPG, data/face_colour_regions.json):
   * one octave of value noise (face_shared.js NOISE_EVEN) `cell` per metre (5 mm cells), redder and a little yellower
   * (`dir`, × linear rgb; scaled per face so one unit is one a*), its weight per face (face_skin.js skinBlotch) so that
   * the a* map, measured as the analysis did (tools/skin_blotch.mjs), has the face's drawn SD at 6-12 and 12-24 mm.
   * `var`: the noise's band variances (3-6, 6-12, 12-24 mm) per unit weight², and `texture`: the band SDs of the detail
   * texture's own shade (relative; it scales the colour, so moves a* too), both from tools/skin_blotch.mjs. The
   * melanin mottle (zones.mottle, `mottleCell` per m) moves L* and b* only. `z`: the map's depth (the cheek's rest z).
   * Value noise can't make the 12-24 band as small against the 6-12 as measured (0.48: about white noise), and the
   * texture alone gives 12-24 mm about the measured p35: the weight balances the two bands (6-12 about 15% under and
   * 12-24 about 20% over at the median face; the least blotchy third sit at the texture's floor at 12-24 mm).
   */
  blotch: {
    cell: 200, mottleCell: 90, dir: [1, -0.5, -0.5], z: 0.146,
    var: [0.004512, 0.004627, 0.00146], texture: [0.0043, 0.0074, 0.0135],
  },
  /**
   * The regions the webcam study measured against the cheek (FACES.skin.regions: under the eyes, the upper lip, the
   * nasolabial area, the jaw), as soft patches in rest space like `sites` (the analysis's rectangles placed on our head
   * by anatomy, between the landmarks in `at`: a guess). Each patch is 1 at its middle and falls to 0 before the cheek's
   * middle and the other regions' (tested), so each middle's colour against the cheek is the face's draw.
   */
  regions: {
    under_eye: { at: [0.031, 1.732], scale: [0.55, 1.4], r: [0.003, 0.011], z: 0.1 },
    upper_lip: { at: [0, 1.6862], scale: [0.9, 1.5], r: [0.002, 0.013], z: 0.12 },
    nasolabial: { at: [0.022, 1.682], scale: [1.2, 0.9], r: [0.003, 0.011], z: 0.1 },
    jaw: { at: [0.046, 1.652], scale: [0.9, 0.9], r: [0.005, 0.016], z: 0.06 },
  },
  /**
   * Light through thin tissue (ears, the nose's wings, the lids): skin_thickness.js gives each head vertex its tissue's
   * thickness (attribute `fthin`, up to its maxT). What gets through: exp(-thickness / `mfp`) per channel (mean free
   * path, m: red goes furthest), × `tint` (the blood it passed). Two terms per light: `back` × the light on the far side
   * (N.L behind) and `fwd` × the light seen straight through (V against L bent `distort` toward the normal, ^`power`).
   * `ambient`: thin tissue's share of the ambient light, glowing the same tint; `wrap`: its diffuse wraps further (× its
   * thinness, per channel: light through it softens its shading). Deep skin hides it all by its own colour.
   * Physical bounds (the glow had gains of 3-4 with 2-5× the measured path lengths: ears +22-26 a* over the cheek):
   * `mfp` is skin's diffusion length 1/σtr = 1/sqrt(3 σa σt') from Jensen et al. 2001 ("A Practical Model for
   * Subsurface Light Transport", SIGGRAPH, measured skin1: σs' 0.74, 0.88, 1.01 /mm, σa 0.032, 0.17, 0.48 /mm), whose
   * σa already holds the blood, so `tint` is 1; `back`, `fwd` and `ambient` are at most 1 (tissue passes on no more light
   * than reaches it: energy conservation). Ears and the nose's wings then sit within about +4 a* of the cheek
   * (tools/colour_check.mjs; ISSA's nose tip − cheek a* p90 is +4.3, data/skin_measured.json; the ears' cap is a guess).
   */
  translucency: { mfp: [0.0037, 0.0014, 0.0007], tint: [1.0, 1.0, 1.0], back: 1.0, fwd: 1.0, distort: 0.35, power: 2.0, ambient: 1.0, wrap: [0.6, 0.3, 0.2] },
  /**
   * The key light read as an area light in the skin's specular: the first directional light's lobes (base and oily coat)
   * widen by `keySoft` (added to GGX alpha: about the light's angular half size); 0 keeps a point light. The lab's
   * light rigs set their own (tools/lab_state.js LAB.lights[].keySoft); games keep this default.
   */
  keySoft: 0,
  /**
   * Aged skin, all × the skin's looseness (fSag, skin_sag.js: 0 on a young face, so it keeps its look). `lines`: crepey
   * fine wrinkles following the face's tension lines (horizontal forehead and neck, radial crow's feet, round the lids,
   * slanting down the cheeks, vertical on the upper lip, a crosshatch elsewhere): two octaves, spacing (m) fine and
   * coarse, each `stretch`× longer than wide, line `width` (share of a noise cell), depth [fine, coarse] (m), `cross`: the
   * crossing set's share; once a line is under a pixel (`fade`, × spacing in px) it adds `far` roughness instead; a line's
   * floor darkens by `cavity` and loses `specOcc` of its sheen. `pores`: the cheeks' and nose's coarser pores, stretched
   * down `stretch`× (cells per metre, pit threshold [from, full], depth m). `colour`: `desat` (toward grey), `yellow`
   * (blue cut), `blotch` [scale per m, red, light], lentigines [cells per m, radius share, odds, darkening], telangiectasia
   * [cells per m, line width, redness: 0.45 with 0.06-wide lines added to a rash-like patch beside the nose on f_bun_61 (most of that patch is the lit glow, not this); halved, a guess]. `soft`: the share of the smooth (unbumped) normal the diffuse light uses per
   * channel, r g b (light scattered under the skin blurs its relief, red the most); `curv`: folds of high curvature
   * (1/m, [from, full]) wrap the light further by this much (a fold's shade goes soft and warm, not black).
   */
  /**
   * The skin's microrelief from published measurements (src/skin_micro.js draws each face's values; the numbers are
   * copied from data/skin_microrelief.json, which credits every source, and tests/skin_micro.test.mjs checks the copy).
   * Phone cost: each layer fades out once it is under a pixel or two (`fade`), so a small face pays nothing.
   * pores: visible cheek pores by group and age class (`ages`: mid-points of 18-29 .. 70+): [mean, sd] density per cm²
   * (`d`) and mean area mm² (`a`) (Flament et al. 2015, Clin Cosmet Investig Dermatol 8:85, SP+ subgroup, women);
   * `typical`: a typical face's mean area against that subgroup's (guess: the cohort's top of range over the subgroup's,
   * 0.22 / 0.37); `population`: the whole cohort's ranges, clamping the draws. `ancestry`: FACES profile -> groups (a
   * profile not listed pools all groups: a guess). `follicles` per cm²: nose 1220 (Pagnoni et al. 1994, Br J Dermatol
   * 131:862), forehead the mean of 292 (Otberg et al. 2004, J Invest Dermatol 122:14) and 455 (Pagnoni); cheek and chin
   * guesses set by Pagnoni's centre-to-side gradient. `site`: each site's pore size and visible share against the cheek
   * (guesses: nose largest after Jung et al. 2018, Skin Res Technol 24:367; forehead finer). `male`: × pore area for men
   * (Zhou et al. 2024, Skin Res Technol 30:e70025: men worse by 26% on the nose, 4% on the cheek; forehead and chin
   * guesses between). `siteJitter`: a site's spread round the face's own draw (guess); `maxShare`: visible pores at
   * most this share of the follicles (guess); `ostium`: the follicle openings' diameter range µm (Plewig & Kligman, via
   * Flament); `cv`: one pore's area round its site's mean (guess); `minArea` mm² (the cohort's smallest mean); `slab`,
   * `maxR`: the lattice (skin_micro.js poreAt); `depth`: a pit's depth × its diameter (guess); `shade`: its floor's
   * darkening (guess); `stretch`: pores lengthen down by this × the sag (guess); `fade`: [gone, full] at the pore's diameter in pixels.
   * The size and count are the measured median face's (Flament's SP+ means × `typical`: pooled at 40-49, 0.21 × 0.6 =
   * 0.125 mm², the middle of the whole cohort's 0.03-0.22 range, about 0.4 mm across; Korean cheeks by 3D imaging
   * average 0.156 mm² at 37: 101 women by 3D imaging, PMC9292708, Table 2). No reachable source gives a pore's depth or its darkness
   * against the skin round it, so those stay guesses, set low: a pore is the same skin, darker only by the light it
   * traps (the bump and the cavity draw that); 0.45 and 0.2 × the diameter (a 32° wall) read as dark dots up close.
   * A pore must span `fade` px to show at all: a median one (0.4 mm) spans about 1.7 px at the `face` framing (not drawn), 3.4 at `mouth`
   * (faint), a large one (0.6 mm) 2.6 and 5 (skin_micro.js poreShade: the darkening a pixel sees).
   * creases: polygons per mm² by age (Vörös et al. 1990, via Bachy et al. 2022 Materials 15:8258: children 11.1, young
   * adults 5.8, older adults 3.7, their ages placed by guess; 82 y: 2.41, Bachy's elderly women) set the line spacing
   * (1/√density) ± `spacingCv` (guess); `angle`: degrees between the two line families by age (Diosa et al. 2021, PLoS
   * One 16:e0241533, forearm: 93.2 at 30-40, 57.6 at 50-60, 19 at 70-80) ± `angleSd` (guess), never under `angleMin`;
   * `ra` [age, mean, sd] µm (Li et al. 2006, via Bachy), of which the lines carry `raShare` (guess: the rest is the
   * pores and coarser relief). The lines are the edges of a jittered Voronoi tiling (the plateaus its cells), each a soft
   * groove `width` × spacing half wide, its strength varying edge to edge by up to `edgeVar`; the cells are 1/tan(angle/2)
   * longer along the tension lines than across (two families crossing at that angle cut such rhombi), at most `maxAspect`
   * (Bachy: elderly polygons' aspect 3.12 ± 1.28, up to 7.1); width, edgeVar and maxAspect are guesses; `maleShift`: men's lines this many years ahead (Luebberding et
   * al. 2014, Dermatol Surg 40:22: earlier and more severe in men; the years a guess); `shade` a line's darkening
   * (guess); `fade` [full, gone] at the spacing in pixels⁻¹ (as aged.lines).
   * crow: crow's-feet depth µm by age (Corcuff et al. 1987, J Soc Cosmet Chem 38:145: ~25 µm young, ~200 µm in the
   * sixties; Akazaki et al. 2002, Br J Dermatol 147:689: fast from 40, plateau at 60), men `maleShift` years ahead, ± cv
   * (guesses).
   */
  micro: {
    pores: {
      ages: [24, 35, 45, 55, 65, 75],
      groups: {
        brazilian: { d: [[91.26, 14.37], [81.75, 16.79], [68.7, 12.04], [61.73, 7.95], null, null], a: [[0.23, 0.06], [0.29, 0.08], [0.33, 0.07], [0.37, 0], null, null] },
        caucasian: { d: [[63.96, 11.72], [62.22, 11.8], [64.49, 8.53], [59.93, 7.76], [61.13, 8.04], null], a: [[0.16, 0.02], [0.2, 0.03], [0.21, 0.03], [0.22, 0.06], [0.21, 0.03], null] },
        chinese: { d: [[21.13, 9.49], [23.24, 7.48], [20.77, 6.55], [24.51, 6.67], [20.2, 6.82], [21.66, 8.59]], a: [[0.06, 0.01], [0.06, 0.01], [0.06, 0.01], [0.06, 0.01], [0.06, 0.01], [0.06, 0.01]] },
        indian: { d: [[82.68, 15.42], [79.91, 12.24], [77.12, 9.89], [77.53, 10.88], [73.56, 7.51], [71.19, 9.88]], a: [[0.17, 0.02], [0.21, 0.02], [0.25, 0.02], [0.25, 0.03], [0.28, 0.03], [0.29, 0.03]] },
        japanese: { d: [[67.41, 13.95], [69.64, 12.1], [69.78, 12.71], [72.44, 12.89], [69.75, 10.22], [68.83, 9.01]], a: [[0.14, 0.01], [0.16, 0.02], [0.19, 0.03], [0.18, 0.02], [0.18, 0.02], [0.17, 0.02]] },
      },
      typical: 0.6, population: { density: [10, 80], area: [0.03, 0.22] },
      ancestry: { european: { caucasian: 1 }, mediterranean: { caucasian: 1 }, east_asian: { chinese: 0.5, japanese: 0.5 }, south_asian: { indian: 1 }, latino: { brazilian: 1 } },
      follicles: { nose: 1220, cheek: 420, forehead: 373.5, chin: 520 },
      site: { area: { nose: 1.3, cheek: 1, forehead: 0.75, chin: 0.95 }, share: { nose: 1, cheek: 1, forehead: 0.7, chin: 0.85 } },
      male: { nose: 1.26, cheek: 1.04, forehead: 1.15, chin: 1.15 },
      siteJitter: 0.08, maxShare: 0.6, ostium: [40, 80], cv: 0.45, minArea: 0.03, slab: 0.3, maxR: 0.4,
      depth: 0.1, shade: 0.1, stretch: 0.25, fade: [2.0, 5.0],
    },
    creases: {
      polygons: [[10, 11.1], [25, 5.8], [65, 3.7], [82, 2.41]], spacingCv: 0.12,
      angle: [[35, 93.2], [55, 57.6], [75, 19]], angleSd: 6, angleMin: 10,
      ra: [[25, 16.9, 3.4], [67, 28.5, 6.8]], raShare: 0.3,
      width: 0.07, edgeVar: 0.7, maxAspect: 5,
      maleShift: 5, shade: 0.03, fade: [0.25, 0.6],
    },
    crow: { depth: [[30, 25], [40, 50], [60, 200]], maleShift: 5, cv: 0.15 },
  },
  aged: {
    lines: { fine: 0.00055, coarse: 0.0017, stretch: 7, width: 0.11, depth: [0.00006, 0.00002], cross: 0.45, fade: [0.35, 0.8], far: 0.1, cavity: 0.22, specOcc: 0.75 },
    pores: { cells: 950, stretch: 1.8, pit: [0.8, 0.9], depth: 0.00008, fade: [0.2, 0.5] },
    colour: { desat: 0.28, yellow: 0.03, speckle: [260, 620, 1500, 0.18], pores: 0.35, blotch: [45, 0.12, 0.06], lentigo: [210, 0.38, 0.2, 0.3], telang: [330, 0.04, 0.22] },
    soft: [0.7, 0.4, 0.1], curv: [60, 300, 0.3],
    /**
     * The skin's texture between the pores and the blotches (a portrait sees it at ~0.5 mm a pixel): `dapple`, uneven
     * pigment in patches a few mm across (octaves of noise, cells per m, weights; `gain` sharpens the patches' edges;
     * `amount`: how much darker and browner (× `tint` r g b) a patch is, the gaps paler; `blood`: an independent field of
     * redder patches at the same scales; `far` [pixel from, full (m), gain]: the dapple grows by gain once the pores
     * and fine lines are under a pixel, their shade gathered into the patches). `zone`: × on the taut forehead, + on the cheeks and nose (sun-worn, their blood
     * showing). `relief`: the surface's lumps (cells per m, height m per octave). Every octave
     * fades once its cell nears a pixel (`fade`, × cells in px): the colour's to its mean, the relief's into `far` roughness.
     */
    texture: {
      dapple: { cells: [140, 300, 600, 1150], weight: [0.1, 0.25, 0.35, 0.3], gain: 1.2, amount: 0.35, far: [0.00025, 0.00055, 1.8], tint: [0.9, 1.0, 1.15], blood: 0.08 },
      relief: { cells: [300, 650, 1300], height: [0.00005, 0.00004, 0.00003], far: 0.06 },
      fade: [0.4, 0.8], zone: [0.6, 0.5],
    },
  },
  /**
   * Upper lashes: cards along the lid's edge, found as the skin that touches the eyeball (within `gap` of its sphere,
   * eyeball [x, y, z, radius], rest space) and turns in toward it (normal · radial under `turn`), `front` of its centre and
   * no lower than `below` under it. `count` per eye, `length` (m, longest mid-lid), `width`, `lift` and `splay` (how
   * far up and out they point), `curl` (upward curve, × length), `shade` (× the hair colour), roots moved `forward` and down by `drop` (m) to clear the lid.
   * `aged` (× the face's sag amount): fewer (count × 1 − count), shorter, less curled, and pointing less up (lift −), so
   * they stay under a hooded lid.
   * `lower`: the lower lid's lashes, rooted on its margin as the bake measured it (eye_socket.js eyeFits: the lower lid's
   * edge seen from the front, kept on the body as userData.lids) and following that skin (expressions, openLids). Along
   * the opening from `span` [0] (the inner corner's share left bare: no lashes over the tear duct) to [1]; each root on
   * the edge, riding the skin vertex nearest it (within `find`, m) that lies no more than `lining` (m) behind the eyeball's
   * surface there (the margin, not the lid's lining), moved `forward` (m) along +z (they grow from the margin's front
   * edge); pointing down by `down` (per unit forward) and out by `splay`, each turned by up to ± `jitter` (they cross
   * and clump, not a comb), curling down by `curl` (× length). Count and length against the upper lashes': the textbook
   * figures (recalled, not opened here: lower lid ~75-80 lashes of 6-8 mm, upper ~90-160 of 8-12 mm, in ophthalmology
   * anatomy texts) give about × 0.6 and × 0.7; set lower (× 0.45, × 0.6, finer) as many lower lashes are fine and pale
   * and at 0.6 they read as a dark fringe (by eye). `aged`: as the upper's (× sag).
   */
  lashes: { eyeball: [0.0308, 1.7465, 0.1329, 0.0166], gap: 0.0012, turn: 0.45, front: 0.004, below: -0.001, count: 100, length: 0.0065, width: 0.0003, lift: 0.05, splay: 0.35, curl: 0.3, shade: 0.5, forward: 0.0015, drop: 0.0009,
    aged: { count: 0.45, length: 0.45, curl: 0.7, lift: 0.12 },
    lower: { count: 0.45, length: 0.6, width: 0.00016, span: [0.15, 0.97], find: 0.0015, lining: 0.0002, forward: 0.0002, down: 0.45, splay: 0.35, jitter: 0.25, curl: -0.2, aged: { count: 0.5, length: 0.35 } } },
  /**
   * Aged lips and the skin round them, all × the sag (fSag: 0 on a young face, which keeps its lips). `colour`: the lip
   * colour goes `toward` the skin's own (× `tint`: a little darker and rosier) and loses saturation (`desat`);
   * `upper`, `lower`: the share of each lip's coloured height lost as it thins (the upper rolls in), `edge`: how much wider the
   * vermilion's border blurs (share of the lips' ellipse), `flatten`: how much of the detail texture's painted (full,
   * young) lips is dropped (× fSag, so the geometry's thinner lips read). `seam`: the line where closed lips meet darkens by [0] on a
   * young face, [1] on an old one, its sheen cut by [2]. `furrows`: vertical lines across the lips (spacing m,
   * half width m, depth m, shade). `perioral`: fine radial lines rising from the upper lip's border (spacing m, half width m,
   * longest reach m, fan: how far they lean out from the middle, depth m, shade); each line its own place, length and strength;
   * `perioralLower`: the same running down from the lower lip's border, × this share (fainter than above; a guess).
   * Fine lines, not furrows: a half width of 0.3 mm. `shadow`: under the lower lip [y below
   * the mouth m, spread m, half width m, strength] and at the corners [x m, y m, radius m, strength]. `rough`: the lips'
   * roughness swing between moist and dry patches [mean, swing, noise per m].
   */
  lipsAged: {
    colour: { toward: 1.4, tint: [0.87, 0.69, 0.74], desat: 0.3 },
    upper: 0.55, lower: 0.2, edge: 0.5, flatten: 1.2,
    seam: [0.35, 0.5, 0.85],
    furrows: [0.0011, 0.00016, 0.00006, 0.3],
    perioral: [0.003, 0.0003, 0.005, 0.9, 0.0001, 0.2], perioralLower: 0.5,
    shadow: { under: [0.0125, 0.0045, 0.017, 0.05], corner: [0.0255, -0.0012, 0.0028, 0.22] },
    rough: [0.5, 0.18, 900],
  },
  /**
   * The lips at any age (src/face_lips.js; the shader's lip mask, relief and colour). Rest m, y from FACE_RENDER.at.mouth.
   * Outline: measured on the base mesh's rest shape (the ridge where the profile turns from lip to skin): the corner
   * `corner` m out at `cornerY`; the upper lip's border `upper` high at the middle, falling to the corner as
   * (1 - t²)^`upperPow` (t = X / corner), with the cupid's bow (two peaks `bow.h` high, `bow.x` out, `bow.w` wide, and a
   * dip `bow.dip` at the middle, `bow.dw` wide; × (1 + `bow.k` × the cupids_bow slider)); the lower lip's border `lower`
   * low as (1 - t²)^`lowerPow` (taller than the upper, as on real lips: Farkas 1994 gives the lower vermilion as the
   * taller of the two in young adults). `edge`: soft width of the border [upper: a sharp line, lower: soft] (m).
   * `roll`: the white roll, a pale ridge of skin just above the upper border (centre `at` m above it, half width `w`,
   * lightening `light`, ridge `height` m). `philtrum`: two columns from the bow's peaks up to `top` [X, y] (ridge `ridge` m
   * high, half width `rw`) with a groove `groove` m deep, `gw` wide between them, shading it by `shade`. `tubercle`:
   * the upper lip's central bulge (centre, radii, height m); `lowerFull`: the lower lip's round (centre, radii, height).
   * `sulcus`: the mentolabial fold under the lower lip, `gap` m under its border (half width `w`, `x` its half length,
   * groove `depth` m, shade). `corners`: the commissures tuck in and shade (radius m, shade, depth m). `seam`: where the
   * lips meet, a dark line (half width m, strength) that varies along its length (`vary`: its share that wavers over
   * `cells` per m; darker at the middle and corners). `colour`: the lips darker and redder than the skin, × `light` on
   * fair skin and `dark` on deep skin (linear rgb multipliers, raised to mix[0]..mix[1] by lips_mix); `designed`: the
   * face's own lip colour's share. Target from the brief: about 10-20% darker and redder on light skin, less on dark skin
   * (lips' lower L* and higher a* than the cheek's: Porcheron et al. 2013, PLoS ONE 8:e57985; the multipliers are tuned
   * guesses). `lines`: fine vertical lines across the lips at any age (spacing, half width, depth m, shade). `rough`: the
   * young lips' roughness (moist: glossier than skin) [guess].
   */
  lips: {
    corner: 0.0255, cornerY: -0.0002, upper: 0.0099, upperPow: 0.45, lower: 0.0125, lowerPow: 0.4,
    bow: { x: 0.0052, w: 0.0026, h: 0.0009, dip: 0.0005, dw: 0.0018, k: 0.5 },
    edge: [0.0003, 0.0011],
    roll: { at: 0.0006, w: 0.0006, light: 0.05, height: 0.00012 },
    philtrum: { top: [0.0036, 0.0185], ridge: 0.0003, rw: 0.0011, groove: 0.0002, gw: 0.0016, shade: 0.08 },
    tubercle: { c: [0, 0.0028], r: [0.0065, 0.003], h: 0.0004 },
    lowerFull: { c: [0, -0.0065], r: [0.014, 0.0045], h: 0.0005 },
    sulcus: { gap: 0.0050, w: 0.0032, x: 0.017, depth: 0.0004, shade: 0.12 },
    corners: { r: 0.0024, shade: 0.3, depth: 0.0003 },
    seam: { w: 0.00035, k: 0.35, vary: 0.5, cells: 260 },
    colour: { light: [0.83, 0.6, 0.64], dark: [0.95, 0.86, 0.9], mix: [0.7, 1.2], designed: 0.2 },
    lines: { spacing: 0.0009, w: 0.00012, depth: 0.00003, shade: 0.05 },
    rough: 0.42,
    /**
     * The lips' volume, baked into the shape (face_lips.js swellLips): inside the outline the skin moves forward (+z,
     * rest m) by a bell across each lip's height. Upper lip: t = dy / its border's height (0 where the lips meet, 1 at
     * the border), forward `upper` m × exp(-((t - upPeak) / upW)²), eased in from the lips' meeting over `inner` (the
     * lip rolls in to the line) and out above the border by t = 1 + `above` (the white roll comes forward with the
     * vermilion, the philtrum's skin above stays). Lower lip: s = dy / its border's depth, `lower` m at loPeak, out
     * below the border by s = 1 + `below` (its lower half turns down: the shadow under it). Across: `centre`[0] of it
     * at the middle, full by `centre`[1] m out (the middle already meets the norms below; the fitted heads are fitted
     * there), full to `fade`[0] × the corner's X, none by `fade`[1] (the corners stay where the smile's knot pulls them). Only skin facing
     * forward (the shaped normal's z from `facing`[0] to [1]), not the slit or the mouth's lining. `aged` [upper,
     * lower]: the share lost at full sag (the upper lip thins and flattens most with age: Iblher et al. 2008, JPRAS
     * 61:1170). Targets: the profile norms of Legan & Burstone 1980 (J Oral Surg 38:744): the upper lip's most forward
     * point 3 ± 1 mm and the lower's 2 ± 1 mm ahead of the subnasale to soft-chin line; the base head already meets
     * them at the middle (3.0, 1.9 mm, measured) but its outer thirds are flat (0.4 mm of upper-lip projection 18 mm
     * out) and its upper vermilion slopes back 45° to the line. Sizes and the bells' shapes are guesses, by eye.
     */
    /**
     * The aged lips' shape (face_lips.js ageLips, × the face's sag): the upper lip lengthens by `lengthen` (m) at its
     * front, full up to `reach`[0] over the line and none by [1] (the nose stays), none by `fade` × the corner's X;
     * below its front the drop falls to nothing where the lips meet (rest z, so the line stays and the overhang
     * between the lips steepens: the red rolls in). The corners turn down by `droop`[0] (m) over a gaussian of
     * `droop`[2] (m) about each corner, `droop`[1] × narrower across X. `curve`: the line's rise to the corners (× X²,
     * as EXPRESSIONS.jaw.lip); `seam`: rest dy under which the upper lip counts as meeting the lower; `minZ`: rest z of
     * the face (not the mouth's lining); `bin`: the strips (m). With age the upper lip lengthens (subnasale to stomion)
     * and its vermilion shows less (Iblher et al. 2008, JPRAS 61:1170, photogrammetry and MRI); the orbicularis thins
     * (Penna et al. 2009, PRS 124:624, histology). Both recalled, not opened here; the sizes are guesses by eye.
     * `retrude`: both lips sit back by `depth` (m) at the line, a bell of `up` / `down` (m) over and under it, less from
     * `fade`[0] × the corner's X to none by [1] (a guess: the thinned lips project less; by eye, the fitted heads' lips
     * stood out pursed at 61).
     * `drape`: closed lips press on each other (thinner, they meet over their faces, not in a V open at the front):
     * the upper lip's underside within `reach` (rest m) over the line, full to `full` × it, comes down onto the lower
     * lip's top (`gap` m over it; shaped z from `z`[0] to [1] in `bins`), or `over` m under its front edge's height where
     * it stands ahead of the lower lip, by at most `most` (m), × min(1, `k` × sag), smoothed `smooth` passes over the skin; none by `fade` × the corner's X. A
     * guess, by eye: the fitted heads' closed lips met only at the slit, a V ~3 mm open at the front.
     */
    aged: { lengthen: 0.0024, reach: [0.006, 0.016], fade: [0.6, 1.0], droop: [0.0008, 1.0, 0.005], curve: 0.9, seam: 0.0008, minZ: 0.14, bin: 0.001,
      far: false, // a far, low-detail bake (bakeFace o.detail false) keeps the base lips: their few pixels show none of it
      retrude: { depth: 0.003, up: 0.009, down: 0.011, fade: [0.55, 1.1] },
      drape: { k: 2.5, reach: 0.0045, full: 0.4, gap: 0.0001, over: 0.001, most: 0.004, z: [0.14, 0.18], bins: 80, fade: [0.75, 1.0], smooth: 12 } },
    /**
     * Where closed aged lips meet sits behind both their fronts (face_lips.js tuckLips, x min(1, `k` x sag), as the
     * drape: the young looks' lips already do, and moving them back kinked the upper lip): the upper lip's skin within `reach`
     * (rest m) over the line, full to `full` x it, goes back to `ahead` (m) behind the lower lip's front (its most
     * forward point within `below` m under the line), at most `most` (m), smoothed `smooth` passes; none by `fade` x the
     * corner's X; `minZ`, `bin` as aged. In a relaxed closed mouth's profile the stomion lies behind labrale inferius as
     * well as superius. Without it the aged looks' drape left the upper lip's edge 0.6-0.9 mm ahead of the lower lip's
     * front (a beak at the line; pursed lips at 55-70), where the young looks' lower lips stand 1.9-4 mm ahead of it.
     * `ahead` is a guess, by eye; the smoothing leaves the aged looks ~0.3-0.5 mm short of it.
     */
    tuck: { k: 2.5, ahead: 0.0015, reach: 0.005, full: 0.3, below: 0.012, most: 0.004, smooth: 8, fade: [0.75, 1.0], minZ: 0.14, bin: 0.001 },
    volume: { upper: 0.0011, upPeak: 0.6, upW: 0.5, lower: 0.0013, loPeak: 0.5, loW: 0.5, inner: 0.3, above: 0.6, below: 0.5, centre: [0.3, 0.012], fade: [0.6, 0.95], facing: [0.15, 0.45], aged: [0.9, 0.5] },
  },
  /** Inside the mouth: the lining is fully dark behind z [1] and fades out by [0] (rest, m; the lips' front is ~0.165), its colour (linear), the lip line's y. */
  mouth: [0.1608, 0.1595, 0.035, 0.007, 0.006, 1.6707],
  /**
   * Closed lips (the jaw shut): where they meet reads as one thin dark line, not a dark band with a lit shelf in it
   * (which reads as parted lips and teeth). By rest distance from the lip line (m; the line curves up to the corners
   * by `curve` × X², as EXPRESSIONS.jaw.lip): the slit's darkening and the dark of the lips' inner faces stay within
   * `line` [full, gone]; the lips' skin facing up, down or back from `shelf`[0] to [1] out from the line is lip, not the
   * mouth's lining (a fitted head's lower lip can stand a little ahead of the upper, its top in view). Opening the jaw
   * brings the lining back. That skin is in the other lip's shadow: up to `contact` (m) from the line, its up- or
   * down-facing part takes `shade` of the seam's darkening and gloss cut (a lit, glossy ledge there reads as teeth).
   * Past shelf[3], closed, skin whose rest facet normal faces forward (z from `face`[0] to [1]) is face too: the lower
   * lip's underside and the mentolabial fold face down, and were painted the lining's near black, a jagged band under the
   * lower lip (face_lips.js mouthLining). Widths are guesses, by eye in the lab.
   */
  mouthClosed: { curve: 0.9, line: [0.0004, 0.0009], shelf: [0.0005, 0.001, 0.0045, 0.006], face: [-0.2, 0.0], contact: 0.003, shade: 0.6 },
  /** Brows: opacity on the fairest and the deepest skin (the contrast a brow makes), how much fair skin lightens it, half height at full thickness (m), strands [cells/m, length, radius (m), share of the dense-hair gap fill]. */
  brow: { opacity: [0.85, 0.92], lighten: 0.05, shift: -0.0035, height: 0.0048, strands: [1600, 0.007, 0.00004, 1],
    /**
     * The band's shape (rest m): the head starts `x0` from the middle and the brow runs `len` × brow_length out; at rest it
     * rises `rise` from the head to its apex (`apex`: share of the length, over the lateral limbus) and only past the apex
     * does the tail droop (`droop` at its end), so the head never sits above the apex and the two ends sit near one level,
     * as a relaxed brow does (Westmore 1974; Freund & Nolan 1996, Plast Reconstr Surg 97:1343: apex over the lateral
     * limbus to canthus, medial and lateral ends about level). A droop from the head on reads as a worried brow. `rise`
     * 1.5 mm is a guess by eye. The arch adds `arch` × brow_arch; half height = `height` × brow_thick^`thickPow`, the cover
     * fading from the line out to `soft` [from, to] × the half height (a gradient, not a cut). `edge`: how much a noise breaks the band's top and
     * bottom (× its half height) and the noise's cells per metre; `lowerAged`: the band sits lower with age (m at sag 1).
     */
    shape: { x0: 0.011, len: 0.042, arch: 0.0045, rise: 0.0015, apex: 0.6, droop: 0.004, edge: [0.5, 500], lowerAged: 0.003, thickPow: 0.8, soft: [0.0, 1.15] },
    /**
     * Drawn in the skin under the hair cards (the hairs' undercoat and the shade they cast): opacity × the band's, how
     * dark (× brow colour), and the contact shadow on the skin round the hairs (share of the skin's light taken).
     */
    under: { opacity: 0.5, dark: 0.45, shadow: 0.12 },
    /**
     * Brow hairs as geometry: thin ribbons rooted in the band, lying on the skin and lifted `lift` (m) off it (more toward
     * the tip: `rise`), hairs per m² of band (`density`, × brow_thick^`densityPow`), kept with a chance that fades across the band from `edge`[0]
     * to `edge`[1] × its half height and thins by `tail` toward the tail (skin shows between the hairs), `length` (m, [min, max]; × `headLen` at the head: short hairs there, not a tuft), half `width` (m),
     * `segments`; never drawn thinner than `minPx` pixels (their opacity cut to match). Growth: angle up from outward
     * (radians) at the head and at the tail, `herring` (lower hairs point up, upper ones down: radians across the band),
     * `jitter` (radians). Colour: each hair's lightness varies by ± `vary`, a patchy noise (`mottle` [cells/m, ±]) and the head darker by `headDark`. Colour as hair shows it: hairTone (`saturate`, `dark`). Shading: `ao` (indirect light kept, hairs
     * shade each other), `spec` [primary, sharpness, secondary (tinted), sharpness] (Kajiya-Kay along the hair; the skin plane's own specular is
     * dropped and the environment's kept × `envSpec`).
     * `aged` (× the face's sag amount): shares of grey and white hairs (`grey`, `white`, colours sRGB), wiry ones
     * (`wiry` share, length ×`wiryLen`, rising off the skin by `wiryLift` m at the tip, `wiryJitter` radians), and more
     * hairs (`density` ×(1 + k)).
     */
    cards: {
      density: 2.3e6, densityPow: 0.8, edge: [0.1, 1.2], tail: 0.55, length: [0.004, 0.0075], headLen: 0.55, width: 0.000045, lift: 0.00012, rise: 0.0004, segments: 4, minPx: 0.75,
      angle: [0.85, -0.12], herring: 0.55, jitter: 0.2, vary: 0.22, mottle: [180, 0.45], headDark: 0.5, ao: 0.5, spec: [0.01, 120, 0.035, 40], saturate: 1.25, dark: 0.45, envSpec: 0.3,
      aged: { grey: 0.3, white: 0.04, greyColor: '#6e6a65', whiteColor: '#b8b3ab', wiry: 0.1, wiryLen: 2.1, wiryLift: 0.0022, wiryJitter: 0.45, density: 0.3 },
    },
  },
  /** Strand cards over a hair shell: count by style kind, segments, width (m), length (× the style's top length, min m). */
  cards: { count: { short: 700, curly: 500, long: 150 }, rise: { straight: [0.85, 0.1], curly: [0.75, 0.45] }, curlLength: [0.006, 0.35], segments: 3, width: 0.008, lengthK: 1.7, minLength: 0.016, longLength: [0.14, 0.24], longSegments: 6, longWidth: 0.018 },
  /** Beard strands: cells per metre (one strand per cell, two grids), strand radius in a cell, lean down per layer;
   * `coil` by hair_curl: [helix radius (cells), turns over the strand, lean lost (coily beard hair springs out, it doesn't lie down)]. */
  beard: { cells: 1300, radius: 0.5, lean: 3.2, painted: 0.6, coil: [0.2, 1.6, 0.7] },
  /**
   * The beard's cheek line (rest m): from the moustache's outer end `inner` [x, y] it slopes up and out to `outer`, then
   * follows the cheek to the sideburn, as a groomed or natural beard does (it never climbs beside the nose). `fade`: how far
   * the edge thins out (m), `ragged`: the edge's wander (m), `ear`: rest depth z where the beard starts in front of the ear and where it is full (m).
   */
  beardLine: { inner: [0.028, 1.686], outer: [0.07, 1.714], fade: 0.012, ragged: 0.004, ear: [0.028, 0.05] },
  /**
   * Hair from follicles, drawn in the skin (as the pores are): one strand per cell of two offset grids, rooted at a
   * jittered point and lying along the growth direction, `cells` per metre (scalp 1000: ~200 hairs/cm^2; beard 700:
   * ~100/cm^2), strand radius (m), how much of its length shows lying down (`lie`), a soft tint for the hair under the
   * skin and the roots (`shadow`), bump height (× radius). Up close each hair is drawn (never thinner than a pixel, its
   * opacity cut to match); far off, the strands blend to their average cover. Paint styles (shaved, buzz) use it on the
   * scalp, and every face uses it for stubble: beard length runs over `beardLen` (m) with the stubble slider. Curl
   * (hair_curl) winds a hair into a coil: `coil` [width ×(1 + k·curl²), length ×(1 - k·curl)]. Curly hair over ~2 mm long
   * clumps: `clump` [cells per metre, lump height (× length), darkest shade between lumps].
   */
  follicles: {
    scalp: { cells: 1000, radius: 0.000035, lie: 0.8, shadow: 0.22, bump: 1.5, clump: [330, 0.5, 0.45] },
    beard: { cells: 700, radius: 0.00005, lie: 0.75, shadow: 0.16, bump: 1.5, beardLen: [0.0003, 0.003], styleStubble: 0.55 },
    steps: 8, crown: [0, 1.875, -0.01], coil: [10, 0.6],
    /** Dense hair fills the gaps between the strands a pixel searches: (mean cover - [0]) × [1], at most [2]. */
    fill: [0.2, 1.2, 0.9],
    /** Cell size in pixels over which a pixel's strands give way to their mean cover (a cell under [0] px: drawn; over [1]: mean). */
    far: [0.45, 0.9],
  },
  /**
   * Scalp hair's light: `ao` the least ambient a fibre deep in the hair keeps (hairShade.ao sets how fast it falls),
   * `locks` [cells across per m, along, darkening]: broad bands a few mm across, light and dark (as pigment);
   * `low`: darkening where the shell thins at its edge;
   * `shadow`: the share of a shadow map's shade kept on hair (the shadow pass sees every layer and card as solid);
   * `graze` [from, full, cut eased]: seen edge on (1 - |N·V|), the shells' inner layers fill in so the outline's gaps
   * read as hair, not backdrop; `cardEdge`: where a card strand's soft edge starts (share of its width); `tipFade`:
   * card tips' opacity lost (a halo, not strips). Grey hair is a share of white strands (hairShade), not a colour.
   */
  hairLight: { ao: [0.3, 0.45], locks: [140, 14, 0.1], low: 0.25, shadow: 0.35, graze: [0.55, 0.92, 0.6], cardEdge: 0.15, tipFade: 0.6 },
  /**
   * Scalp hair, beard and locs shading: a fibre model (Marschner's three paths, in Karis's real-time form, "Physically
   * Based Hair Shading in Unreal", SIGGRAPH 2016 course) lit along each strand's tangent, plus dual scattering
   * (Zinke et al. 2008) cut to a closed form for the light that goes through many fibres, and self-shadow from the
   * number of fibres between a point and the light.
   * - `eta`: the fibre's refractive index; `shift`: the cuticle scales' tilt (radians; R shifts -2×, TT +1×, TRT +4×);
   * - `rough`: longitudinal roughness by kind (the R lobe's width in radians is rough², TT rough²/2, TRT 2·rough²);
   *   `bn`: azimuthal roughness (pbrt's melanin-to-colour fit is taken at it); `fitW`: channel weights fitting melanin to a colour;
   * - `white`: a white strand's trace pigment [eumelanin, pheomelanin] (its keratin's faint ivory);
   * - `lobes`: [R, TT, TRT] strength (1: as the model has it; TT scaled as Karis's Backlit does: light from behind
   *   reaches a fibre through others); `backlit`: the R lobe kept lit from behind (Karis's
   *   Backlit: its grazing Fresnel flashes on single strands);
   * - `hits`: fibres a ray crosses per metre of full hair (× the shell's density, × (1 - `thinHits` × thin));
   *   `minCos`: the slant past which a path into the hair stops growing; `ao`: how fast ambient falls with the same
   *   fibre count, `aoTop` the share a fibre at the surface keeps (its neighbours hide half its sky); `gap`: the extra
   *   depth (m) in the gaps between locks (hairLight.locks), so locks shade each other rather than change colour;
   * - `ms`: dual scattering: `fresnel` a fibre's mean reflectance, `df`, `db` (Zinke's forward and back density
   *   factors), `back` the back-scatter lobe's shift (radians);
   * - `tilt`: how far each lock's tangent tips toward the scalp normal and back (breaks the highlight into locks);
   * - `lite`: devices that drop the TRT lobe and the many-fibre (global) scattering.
   */
  hairShade: {
    eta: 1.55, shift: 0.035, rough: { hair: 0.4, slick: 0.34, beard: 0.5, solid: 0.45 }, bn: 0.3, white: [0.002, 0.002],
    lobes: [1, 0.4, 0.6], hits: 600, thinHits: 0.6, minCos: 0.2, ao: 0.2, aoTop: 0.85, gap: 0.003,
    ms: { fresnel: 0.07, df: 0.7, db: 0.7, back: -0.07 }, tilt: 0.22, lite: ['phone'], fitW: [0.3, 0.6, 0.1], backlit: 0.25,
    /** Grey hair's strands in company (face_shared.js hairMixColors): on, and the brightest mass colour taken back to an albedo (1: a white mass would scatter everything). */
    mix: { on: true, maxC: 0.995 },
  },
  /** Skin tone shifts (skin_hue, skin_sat, skin_light) turn the tone in OKLCh (perceptual): lightness never passes `maxL`. */
  tone: { maxL: 0.95 },
  /** Blush: the cheek apple's centre [x, y] (m, rest), its radii [across, up], a lift toward the temple, strength at 1, and a powder's matte (+roughness). */
  blush: { at: [0.043, 1.709], r: [0.027, 0.019], tilt: 0.35, strength: 0.5, matte: 0.06 },
  /** Eye makeup: shadow over the upper lid (reach above the lash line, m; strength), a liner at the lash line (width m, strength) with a wing past the outer corner, and a satin sheen (−roughness). */
  makeup: { reach: 0.011, shadow: 0.75, liner: [0.0011, 0.85], wing: 0.006, sheen: 0.12 },
  /**
   * Nails: found on the body once per asset (prepareNails): finger tips are the far ends of the finger bones' skin
   * (geodesic distance from the hand), the nail is the back of each tip: `len` (m from the tip; the thumb's own). The
   * back of each hand is found from its skin (`hand` bones): the palm's plane, on the side away from the ball of the
   * thumb (`thumb` bones; it bulges into the palm); a thumb's nail faces away from the other finger tips, turned
   * `thumbBack` of the way to the hand's back; then each settles on its tip's flattest patch (`settle`: mean-shift
   * steps and sharpness over the tip's normals). `back`: how squarely the skin must face the back to be nail; the
   * cuticle's softness; polish roughness. `apart`: once a tip is found, finger skin this far (m, over the skin) from it
   * can't be another tip (a curled finger's pad lies ~3 cm from its tip, and once took a second nail from the next finger).
   */
  nails: { apart: 0.05, bones: '(HandFinger|Thumb)', hand: '(Hand|FingerBase)$', thumb: 'Thumb', len: 0.0145, thumbLen: 0.016, thumbBack: 0.3, settle: [8, 10, 0.3], tipsPerHand: 5, back: 0.3, soft: 0.12, polishRough: 0.16 },
  /**
   * Shaping the shell and card hair styles: volume adds to the shell's thickness (never below `minShare` of the style's
   * own), lift raises the crown (from `crown` y, m), wave ripples the strands (amplitude × the hair's length, `length`
   * a wavelength in m, long hair's own, the shell's thickness ripple `shell` and its streaks' bend `streak` m), the
   * fringe scales the front cards (front: rest z, y and x limits) and past 1 lets them fall over the forehead (`fall`:
   * how far out they drift per metre; `fallDir`: down and a little forward, x following the root's side). Shell layers keep the style's spacing as the hair thickens, up to `maxLayers`.
   */
  hairShape: { minShare: 0.3, crown: [1.79, 1.86], wave: { amp: 0.25, maxAmp: 0.008, length: 0.03, longAmp: 0.012, longLength: 0.06, shell: 0.25, streak: 0.003 }, front: { z: 0.05, y: 1.845, x: 0.06 }, fall: 0.12, fallDir: [0.3, -1, 0.45], maxLayers: 22 },
  /** Hair tips: where along a strand (0 root .. 1 tip) the tip colour starts and is full. */
  tips: [0.35, 1.0],
  /**
   * Thinning hair (hairThin: 0 full .. 1 sparse): age thins it from `age` [0] to [1] years by up to [2], grey hair by
   * `grey` × hair_grey (grey strands are finer), and hair_thin adds on. Thin hair lets the scalp show: the painted
   * cover keeps 1 - `paint` × thin of itself; the shells' strands fall away (`shell`: the cut, `fine`: strands that
   * much finer) and go see-through (`alpha` [full hair, fully thin], × coverage, as the cards); the cards thin out by
   * `cards` (count) and their strands narrow by `narrow`. The hairline fades in over `band` m (× thin, + `temple`× more
   * at the temples, where it recedes) instead of on a line. `scalp`: the skin under thin hair (shade from the hair,
   * a sheen kept); `strands`: the painted thin hair's strands (cells per m across, length m, sideways warp m). `flyaway`: loose single strands standing off the hair (count [any head, + × thin], length m [min,
   * max], width m, how far they lift away per metre [min, max], `arc` curl [sideways, down] (1/m), opacity), from roots above `above` m over the hairline.
   */
  thin: {
    age: [35, 85, 0.5], grey: 0.25, paint: 0.7, shell: 0.45, fine: 0.6, alpha: [1, 0.5], cards: 0.35, narrow: 0.45,
    band: 0.03, temple: 0.8, scalp: { shade: 0.12, spec: 0.5 }, strands: { cells: 1500, len: 0.007, warp: 0.0015 },
    flyaway: { count: [12, 110], length: [0.008, 0.028], width: 0.0008, out: [0.2, 0.7], arc: [90, 40], opacity: 0.7, above: 0.02 },
  },
};
