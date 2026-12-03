/**
 * The player body files from the vendored football kit, built into the bundle: the glTF and morph JSON as text, the
 * two binaries inline (base64), the skin pictures as bundled URLs (loaded as images). Nothing is requested from a
 * server, so the Play build works offline. This chunk loads only when the first portrait is drawn.
 */
import body from '3d_engine/kits/football/assets/players/body.gltf?raw';
import bodyBin from '3d_engine/kits/football/assets/players/body.bin?inline';
import morphs from '3d_engine/kits/football/assets/players/body.morphs.json?raw';
import morphsBin from '3d_engine/kits/football/assets/players/body.morphs.bin?inline';
import light from '3d_engine/kits/football/assets/players/skin_light.webp?url';
import medium from '3d_engine/kits/football/assets/players/skin_medium.webp?url';
import dark from '3d_engine/kits/football/assets/players/skin_dark.webp?url';
import normal from '3d_engine/kits/football/assets/players/skin_normal.webp?url';

export const SKINS = { light, medium, dark };
export const NORMAL = normal;

const text = (s: string): ArrayBuffer => new TextEncoder().encode(s).buffer as ArrayBuffer;
/** A data: URL's base64 payload as bytes. */
function bytes(dataUrl: string): ArrayBuffer {
  const b = atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
}
const FILES: Record<string, () => ArrayBuffer> = {
  'body.gltf': () => text(body), 'body.bin': () => bytes(bodyBin), 'body.morphs.json': () => text(morphs), 'body.morphs.bin': () => bytes(morphsBin),
};

/** The figure loader's `read`: a file by name, from the bundle. */
export async function read(path: string): Promise<ArrayBuffer> {
  const name = path.slice(path.lastIndexOf('/') + 1), f = FILES[name];
  if (!f) throw new Error(`no bundled player file ${name}`);
  return f();
}
