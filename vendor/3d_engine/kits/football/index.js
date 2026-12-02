// The football kit: American football's content for the engine as plain data plus small layout functions: the
// gridiron marking style for fields, field and stadium presets (kits/football/presets/) and the broadcast framing
// rule (camera.js: playFraming). Imports nothing from src/.
// Register with useKit(footballKit), on top of the default kit or on a clean core (core.js).
import { gridiron } from './field.js';
import { schema } from './schema.js';
export { playFraming, FOOTBALL_CAMERA } from './camera.js';

export const footballKit = {
  name: 'football',
  fields: { styles: { gridiron } },
  schema,
  presets: { url: new URL('./presets/', import.meta.url).href },
};
export default footballKit;
