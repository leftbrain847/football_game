// Every number that shapes the corner office. Metres. The room's own frame has the glass corner at the origin, one glass wall along +x and
// the other along +z; in the world the corner is straight ahead of the eye (-z).
export const OFFICE = {
  dpr: { phone: 2, desktop: 2 },   // worth more pixels than BUDGETS gives a game: about 20 draws, no crowd, nothing behind it
  corner: -6.2, size: 9.6, height: 3.5, eye: [0, 1.85, 0],
  // how much is in the picture, as slopes from the eye. tall: a phone held upright (the scene sits in its top part, a menu below)
  lens: { tall: { half: 0.52, horizon: 0.265 }, wide: { height: 0.98, horizon: 0.44 } },
  drift: { x: 0.11, y: 0.03, z: 0.05, seconds: 26, lean: 0.16 },
  glass: { bay: 1.5, frame: [0.055, 0.15], head: 0.09, sill: 0.1, rail: 0.68, off: 0.06, tint: '#e6efec', mirror: 0.8 },
  column: { side: 0.56, in: 0.2, bevel: 0.012, foot: 0.05 },
  floor: { cells: 66, board: 0.19, length: 2.2, oak: ['#7d6a55', '#a8927a'], rough: 0.42, coat: 1.35, grille: [0.16, 0.2] },
  ceiling: { cells: 30, pocket: [0.12, 0.2, 0.16], lamps: { every: 1.75, from: 1.35, r: 0.052, trim: 0.074 }, cove: 0.02 },
  desk: { at: [1.36, -3.32], turn: 0, top: [1.74, 0.92, 0.045], height: 0.75, walnut: ['#38281d', '#6e5038'], metal: '#17181a', bevel: 0.005 },
  sheets: { size: [0.43, 0.28], at: [[-0.42, 0.02, 14], [-0.14, 0.13, -11], [-0.29, 0.1, 4]], px: 512, paper: '#f3f0e8', ink: '#1a2130', rival: '#a5282a' },
  // the television (off until asked for): along the right wall and out from the glass, the pole's place; w is the picture's width (75 inch)
  tv: { at: [1.98, 0.46], turn: 21, y: 2.7, tilt: 7, w: 1.66, bezel: 0.006, chin: 0.012, thick: 0.014, arm: 0.12, pole: 0.022, bright: 1.35, light: 1.0, fps: 30, body: '#101113' },
  paint: { wall: '#d9d5cc', ceiling: '#eeece6', column: '#e2dfd8', frame: '#c9cbcc' },
  // the light: rays per point of the ahead-of-time light, lamp colour and strength, how much brighter the eye takes the inside than a camera set for the view would
  light: { rays: 128, lamp: '#ffe0c0', lampS: 3.4, inside: 2.3, sun: 1.55, shadow: { phone: 2048, desktop: 2048 }, mirror: { phone: 512, desktop: 1024 }, env: 128, sliceMs: 12 },
};
