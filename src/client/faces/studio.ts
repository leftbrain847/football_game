/** The portrait studio over the vendored football kit's player body (bundled files: ./assets). Loaded on first need. */
import { createPortraitStudio, type PortraitStudio } from '3d_engine/portrait.js';
import { readFigureAssets } from '3d_engine/figures.js';
import { footballPortraitOutfit } from '3d_engine/kits/football/outfit.js';
import { bodySpec } from '3d_engine/kits/football/bodies.js';
import { read, SKINS, NORMAL } from './assets';

export async function makeStudio(): Promise<PortraitStudio> {
  const assets = await readFigureAssets({ body: 'players/body.gltf', read, skins: SKINS, normal: NORMAL });
  return createPortraitStudio(assets, { outfit: footballPortraitOutfit, bodySpec });
}
