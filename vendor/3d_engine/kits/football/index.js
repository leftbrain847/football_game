// The football kit: American football's content for the engine as plain data plus small layout and builder functions:
// the gridiron marking style for fields, field and stadium presets (kits/football/presets/), the broadcast framing
// rule (camera.js: playFraming), and the players: uniforms, body types, gear and the helmet (src/figures.js builds
// them, passing THREE and the engine's gear helpers in). Imports nothing from src/.
// Register with useKit(footballKit), alone or on top of other kits.
//
//   const assets = await loadFigureAssets(footballKit.figures);                         // src/figures.js
//   const fig = makeFigure(assets, { spec: bodySpec('lineman'), skin: 'dark', outfit: footballOutfit(uniform, { number: 72, name: 'Okafor' }), team, names });
import { gridiron } from './field.js';
import { schema } from './schema.js';
export { playFraming, FOOTBALL_CAMERA } from './camera.js';
export * from './uniform.js';
export * from './bodies.js';
export * from './outfit.js';
export * from './helmet.js';
export * from './motions.js';
export * from './contact.js';

const here = new URL('./assets/players/', import.meta.url).href;
export const footballKit = {
  name: 'football',
  fields: { styles: { gridiron } },
  schema,
  presets: { url: new URL('./presets/', import.meta.url).href },
  figures: {
    body: `${here}body.gltf`,
    skins: { light: `${here}skin_light.webp`, medium: `${here}skin_medium.webp`, dark: `${here}skin_dark.webp` },
    normal: `${here}skin_normal.webp`,
  },
  motions: { gltf: `${here}motions.gltf`, meta: `${here}motions.json` },
  /** Optional morph sets packed against the same body. `full`: every other target the character controls name (age,
   * the torso, arms, hands, legs and feet shapes, the animal heads and ears), for designers such as the close-up lab:
   * loadFigureAssets({ ...footballKit.figures, morphs: { extra: [footballKit.morphSets.full] } }). Games leave it out
   * (it is about twice the size of the game's own set). */
  morphSets: { full: { json: `${here}body.morphs_full.json`, bin: `${here}body.morphs_full.bin` } },
};
export default footballKit;
export { withFootballWork, WORK_CLIP_NAMES } from './motion/work.js';
export { createGaze, GAZE } from './gaze.js';
export { createQuickSteps, QUICK_STEPS } from './steps.js';
export { createTurfFx, TURF_FX, TURF_QUAD, TURF_SHADERS } from './turf_fx.js';
