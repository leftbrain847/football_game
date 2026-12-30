// Every number that shapes the skyline kit. Metres, hours, degrees. The view looks along -z, roughly west: the sun is behind it in
// the morning, on its left at noon and sets ahead. Street level is y = 0 in the city's own frame.
export const SKYLINE = {
  eye: 185,                 // m: how high the window you look from is above the street
  seed: 11,
  city: {
    turn: 24,               // degrees the street grid is turned from the view
    block: [104, 78], street: 19, avenue: 5, // block pitch along x and z, street width, every nth street is wider lit
    reach: 3600, spread: 68, clear: 85,      // how far it goes, half angle of the wedge that gets built, empty round our own tower
    low: [9, 26], floor: 3.9,
    // where it rises: x, z, how much (m), how wide (m)
    rises: [[430, -760, 205, 250], [820, -1180, 170, 330], [-760, -1900, 120, 380], [90, -2300, 90, 420]],
    tall: 70,               // m: over this a lot is a tower with a podium, setbacks and a crown
    parks: 0.05,
    // towers set by hand, so the skyline has an outline: x, z, w, d, h, style, crown
    heroes: [[262, -560, 46, 44, 276, 'glass', 'spire'], [196, -735, 42, 42, 214, 'pier', 'step'], [352, -640, 48, 40, 222, 'glass', 'slant'], [128, -900, 50, 38, 196, 'ribbon', 'flat'],
      [415, -820, 44, 44, 300, 'pier', 'spire'], [300, -1010, 54, 46, 240, 'glass', 'step'], [30, -1180, 44, 44, 206, 'glass', 'flat'], [-420, -1500, 52, 44, 214, 'pier', 'step'], [-250, -1620, 46, 46, 232, 'glass', 'spire']],
  },
  // facades: bay and storey (m), the window's share of each, how mirror-like the glass is, wall colours
  facades: {
    glass: { bay: 1.6, floor: 3.9, win: [0.93, 0.8], shine: 0.62, walls: ['#5d6872', '#6b7278', '#4d5a66', '#77807f'], glass: ['#4e6a7c', '#5b7484', '#45596b', '#6f8587'] },
    pier: { bay: 3.1, floor: 3.8, win: [0.6, 0.74], shine: 0.4, walls: ['#a39c90', '#8d8478', '#b7b1a5', '#77716a'], glass: ['#3f4b55', '#46525a', '#3a444d', '#4b5559'] },
    ribbon: { bay: 6.2, floor: 3.9, win: [0.985, 0.46], shine: 0.42, walls: ['#b4afa4', '#9c9a94', '#87827a', '#c2bdb1'], glass: ['#414f59', '#3b474f', '#48545b', '#3f4a50'] },
    punched: { bay: 3.4, floor: 3.4, win: [0.42, 0.5], shine: 0.28, walls: ['#8a5f4c', '#a08a72', '#94725c', '#b3a690', '#75655a', '#9b9488'], glass: ['#363f46', '#3c444a', '#343b41', '#40474b'] },
    plant: { bay: 2.2, floor: 1.1, win: [0, 0], shine: 0, walls: ['#80827f', '#6c6f6e', '#93938d', '#5c5f60'], glass: ['#333333'] },
  },
  lamps: { street: '#ffbd78', window: ['#ffc98a', '#ffdcae', '#fff0d8', '#e8f0ff'], beacon: '#ff3526', beaconS: 2.6 },
  haze: { far: 8200, low: 240 }, // m: where the air has taken 63 % of the light, and how fast it thins upward
  // the stadium: a seat colour nobody owns, floodlight towers, where it stands and how it is turned
  stadium: { at: [-160, -640], turn: 30, clear: 215, glow: '#eef3ff',
    spec: { kind: 'stadium', version: 1, seed: 4, id: 'skyline_bowl', field: 'pro_field', bowl: { shape: 'u_shape', tiers: 2, rows: 25, row_depth: 0.9, rake: 21, rake_step: 6, setback: 4, corner: 24, tier_gap: -3, suite_height: 4, seat_width: 0.5, color: '#a5a39d', seats: '#4a5663', ribbon: '#caa23a' },
      crowd: { fill: 0.9, home: 0.5, home_color: '#59626c', away_color: '#8a8276', colors: 0.2, motion: 0 }, lights: { kind: 'towers', towers: 6, height: 62 }, roof: { on: false, depth: 18, color: '#d8dadd' }, board: { ends: 'a', width: 34, height: 11 }, benches: { on: false, length: 20 }, light: { time: 'night' } } },
  // the picture of all that, drawn once per change of light and shown behind the glass (see view.js)
  view: { px: { phone: 1024, desktop: 2048 }, passes: { phone: 12, desktop: 24 }, down: 0.8, up: 0.62, margin: 1.1, twinkle: 0.35, shadow: { phone: 1536, desktop: 3072 } },
};

// The light through a day: colours as seen (the sky's own radiance), strengths for three's lights. `lit`: share of windows on.
export const DAYLIGHT = {
  night: { zenith: '#0b1424', mid: '#142036', horizon: '#33384a', glow: '#5a4a48', glowS: 0.25, sun: '#8ea6d8', sunS: 0.12, up: '#5a6f9c', upS: 0.35, cloudLit: '#3c4050', cloudDark: '#141a28', cloud: 0.8, stars: 1, lit: 0.15, lamps: 1, flood: 1, room: 1 },
  dawn: { zenith: '#27406e', mid: '#5f7da8', horizon: '#c3a9ae', glow: '#ffc3a0', glowS: 0.35, sun: '#ffd0b0', sunS: 0.3, up: '#9fb4d8', upS: 1.3, cloudLit: '#e6b9b4', cloudDark: '#596a8c', cloud: 0.9, stars: 0.05, lit: 0.16, lamps: 0.8, flood: 0, room: 0.75 },
  morning: { zenith: '#2f69b0', mid: '#79a5d2', horizon: '#cfdce4', glow: '#fff0d8', glowS: 0.2, sun: '#ffe2bd', sunS: 5.2, up: '#a6c4ec', upS: 1.7, cloudLit: '#ffffff', cloudDark: '#a3b2c4', cloud: 1, stars: 0, lit: 0.05, lamps: 0, flood: 0, room: 0.35 },
  day: { zenith: '#2a63ad', mid: '#6fa0d2', horizon: '#c9dbe6', glow: '#fff6e4', glowS: 0.25, sun: '#fff1dc', sunS: 6.2, up: '#a9c8f0', upS: 1.9, cloudLit: '#ffffff', cloudDark: '#9fb0c2', cloud: 1, stars: 0, lit: 0.03, lamps: 0, flood: 0, room: 0.25 },
  golden: { zenith: '#33609c', mid: '#86a3bf', horizon: '#f0cfa0', glow: '#ffc572', glowS: 0.7, sun: '#ffc07a', sunS: 5.2, up: '#9fb4d8', upS: 1.4, cloudLit: '#ffe0b2', cloudDark: '#8c93a6', cloud: 1, stars: 0, lit: 0.07, lamps: 0.15, flood: 0.35, room: 0.5 },
  dusk: { zenith: '#0e2350', mid: '#285296', horizon: '#83899f', glow: '#ff9440', glowS: 0.46, sun: '#ff9a60', sunS: 0, up: '#6f95d2', upS: 1.0, cloudLit: '#7384ab', cloudDark: '#25406f', cloud: 0.8, stars: 0.1, lit: 0.19, lamps: 1, flood: 1, room: 0.85 },
};
export const CLOCK = {
  // hour of the day -> which light; between two entries it blends
  keys: [[0, 'night'], [5.2, 'night'], [6.2, 'dawn'], [7.6, 'morning'], [10, 'day'], [15.5, 'day'], [17.7, 'golden'], [18.7, 'dusk'], [19.3, 'dusk'], [20.6, 'night'], [24, 'night']],
  sun: { rise: 6.4, set: 18.5, top: 52, noonAt: -90, perHour: 11.5 }, // height in degrees at noon; bearing from straight ahead, + to the right
  step: 4 / 60,           // hours: redraw the view when the light has moved on by this much
};
