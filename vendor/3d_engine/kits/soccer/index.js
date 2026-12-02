// The soccer kit: association football's markings as a field style, and a pitch preset. Shows that a second sport is
// data on the same field module (no fork). Register with useKit(soccerKit). Imports nothing from src/.
import { association } from './field.js';

export const soccerKit = {
  name: 'soccer',
  fields: { styles: { association } },
  presets: { url: new URL('./presets/', import.meta.url).href },
};
export default soccerKit;
