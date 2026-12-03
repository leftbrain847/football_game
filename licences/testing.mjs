// Test helpers for the licence gate (plain Node, so the TypeScript tests need no Node types): fixture packages in a
// temp node_modules, and a source search.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

/** A temp project root; `add` writes node_modules/<name> with package.json, index.js and the given files. */
export function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), 'licences-'));
  return {
    root,
    add(name, pkg = {}, files = {}) {
      const dir = join(root, 'node_modules', ...name.split('/'));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', ...pkg }));
      writeFileSync(join(dir, 'index.js'), 'export default 1;\n');
      for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
      return join(dir, 'index.js');
    },
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** Files under `dir` (relative to `root`, with / separators) whose text contains `needle`. */
export function filesContaining(root, dir, needle) {
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  return walk(join(root, dir)).filter((f) => readFileSync(f, 'utf8').includes(needle)).map((f) => relative(root, f).split('\\').join('/'));
}

export const joinPath = (...parts) => join(...parts);
