/**
 * The player files from the vendored football kit, built into the bundle: the glTF, morph JSON and binaries gzipped
 * and base64-encoded (`?gz`, tools/gz_inline.mjs; unpacked here with DecompressionStream when first read), the skin
 * pictures inline (base64; the skins are about 35 KB together). Nothing is requested from a server, and 3d_engine's
 * readFigureAssets / readMotionLibrary carry no request code, so the Play build works offline. This chunk loads only
 * when the first portrait or real player is drawn.
 */
import { applyEngineLook } from './engine_look';
import body from '3d_engine/kits/football/assets/players/body.gltf?gz';
import bodyBin from '3d_engine/kits/football/assets/players/body.bin?gz';
import morphs from '3d_engine/kits/football/assets/players/body.morphs.json?gz';
import morphsBin from '3d_engine/kits/football/assets/players/body.morphs.bin?gz';
import motions from '3d_engine/kits/football/assets/players/motions.gltf?gz';
import motionsBin from '3d_engine/kits/football/assets/players/motions.bin?gz';
import light from '3d_engine/kits/football/assets/players/skin_light.webp?inline';
import medium from '3d_engine/kits/football/assets/players/skin_medium.webp?inline';
import dark from '3d_engine/kits/football/assets/players/skin_dark.webp?inline';
import normal from '3d_engine/kits/football/assets/players/skin_normal.webp?inline';

applyEngineLook();

export const SKINS = { light, medium, dark };
export const NORMAL = normal;

/** A `?gz` string (base64 of gzip) as the file's bytes. */
export async function unpack(packed: string): Promise<ArrayBuffer> {
  const b = atob(packed), gz = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) gz[i] = b.charCodeAt(i);
  return new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const FILES: Record<string, string> = {
  'body.gltf': body, 'body.bin': bodyBin, 'body.morphs.json': morphs, 'body.morphs.bin': morphsBin,
  'motions.gltf': motions, 'motions.bin': motionsBin,
};

/** The figure loader's `read`: a file by name, from the bundle. */
export async function read(path: string): Promise<ArrayBuffer> {
  const name = path.slice(path.lastIndexOf('/') + 1), f = FILES[name];
  if (f === undefined) throw new Error(`no bundled player file ${name}`);
  return unpack(f);
}
