// The football kit: American football's content for the engine as plain data plus small layout and builder functions:
// the gridiron marking style for fields, field and stadium presets (kits/football/presets/), the broadcast framing
// rule (camera.js: playFraming), and the players: uniforms, body types, gear and the helmet (src/figures.js builds
// them, passing THREE and the engine's gear helpers in). Imports nothing from src/.
// Register with useKit(footballKit), on top of the default kit or on a clean core (core.js).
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
};
export default footballKit;
