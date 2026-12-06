// `import x from 'file?gz'`: the file gzipped and base64-encoded, as a string in the bundle (src/client/faces/assets.ts
// unpacks it with DecompressionStream). The player body and motion files go into the page this way instead of as
// ?inline/?raw: the one-page demo build shrinks by about 1.6 MB with the same bytes after unpacking. Deterministic:
// Node's gzip writes no time or name in its header, so the same file always gives the same string.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

export const GZ_INLINE = {
  /** The import suffix that asks for a packed file. */
  query: '?gz',
  /** zlib's level (9: smallest; packing happens once a build). */
  level: 9,
};

/** A file's bytes as the string a `?gz` import gives. */
export function packGz(bytes, level = GZ_INLINE.level) {
  return gzipSync(bytes, { level }).toString('base64');
}

/** A packed file's module id: its path + this (no other plugin, JSON or assets, takes it, no real file ends in it, and
 *  the licence gate still sees where it came from). */
const SUFFIX = '.gz-inline';

/** The Vite plugin: `<file>?gz` becomes a module whose default export is the packed string. */
export function gzInline() {
  let root = process.cwd();
  return {
    name: 'gz-inline',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
    },
    async resolveId(source, importer, options) {
      if (!source.endsWith(GZ_INLINE.query)) return null;
      const file = await this.resolve(source.slice(0, -GZ_INLINE.query.length), importer, { ...options, skipSelf: true });
      return file ? file.id + SUFFIX : null;
    },
    load(id) {
      if (!id.endsWith(SUFFIX)) return null;
      // Vitest hands back ids under the root as /path from the root.
      const path = id.slice(0, -SUFFIX.length), file = existsSync(path) ? path : join(root, path);
      this.addWatchFile(file);
      return `export default ${JSON.stringify(packGz(readFileSync(file)))};`;
    },
  };
}
