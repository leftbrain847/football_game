import { describe, expect, it } from 'vitest';
import { packGz } from '../../tools/gz_inline.mjs';
import { read, unpack } from '../../src/client/faces/assets';
import { readFigureAssets } from '3d_engine/figures.js';
import { readMotionLibrary } from '3d_engine/motion.js';
import { footballMotionTable } from '3d_engine/kits/football/motions.js';
import motionsMeta from '3d_engine/kits/football/assets/players/motions.json?raw';
// The same files the way the bundle carried them before `?gz` (text as ?raw, binaries as ?inline data URLs).
import body from '3d_engine/kits/football/assets/players/body.gltf?raw';
import bodyBin from '3d_engine/kits/football/assets/players/body.bin?inline';
import morphs from '3d_engine/kits/football/assets/players/body.morphs.json?raw';
import morphsBin from '3d_engine/kits/football/assets/players/body.morphs.bin?inline';
import motions from '3d_engine/kits/football/assets/players/motions.gltf?raw';
import motionsBin from '3d_engine/kits/football/assets/players/motions.bin?inline';

// The player files ride in the bundle gzipped (`?gz`, tools/gz_inline.mjs) and are unpacked when first read: they
// must come back byte for byte as the files the bundle used to carry, and 3d_engine's loaders must still build from them.
const text = (s: string): Uint8Array => new TextEncoder().encode(s);
const dataUrl = (u: string): Uint8Array => Uint8Array.from(atob(u.slice(u.indexOf(',') + 1)), (c) => c.charCodeAt(0));
const BEFORE: Record<string, Uint8Array> = {
  'body.gltf': text(body), 'body.bin': dataUrl(bodyBin), 'body.morphs.json': text(morphs), 'body.morphs.bin': dataUrl(morphsBin),
  'motions.gltf': text(motions), 'motions.bin': dataUrl(motionsBin),
};
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

describe('bundled player files', () => {
  it('packs deterministically and round-trips', async () => {
    const bytes = BEFORE['body.gltf']!;
    expect(packGz(bytes)).toBe(packGz(bytes));
    expect(same(new Uint8Array(await unpack(packGz(bytes))), bytes)).toBe(true);
  });

  it('reads every file as the bytes the bundle used to carry', async () => {
    for (const [name, want] of Object.entries(BEFORE)) {
      expect(want.length, name).toBeGreaterThan(1000);
      expect(same(new Uint8Array(await read(`players/${name}`)), want), name).toBe(true);
    }
    await expect(read('players/nope.bin')).rejects.toThrow(/no bundled player file/);
  });

  it("builds 3d_engine's figure assets and motion library from them", async () => {
    const table = footballMotionTable(JSON.parse(motionsMeta));
    const lib = await readMotionLibrary('players/motions.gltf', table, { read }) as { clips: Record<string, unknown> };
    expect(Object.keys(lib.clips).length).toBe(Object.keys(table.clips).length);
    const assets = await readFigureAssets({ body: 'players/body.gltf', read }) as { meshes: Record<string, unknown> };
    expect(Object.keys(assets.meshes).length).toBeGreaterThan(0);
  });
});
