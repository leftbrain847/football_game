import { describe, expect, it } from 'vitest';

// Node's fs, typed here (the project carries no Node types).
const fsName = 'node:fs';
const { readdirSync, readFileSync } = (await import(/* @vite-ignore */ fsName)) as {
  readdirSync(p: string, o: { recursive: true }): string[]; readFileSync(p: string, enc: 'utf8'): string;
};

// The one-page build (the homepage's copy and the day snapshots) has no worker files: demo/vite.config.ts swaps each
// `./<name>_worker_url` for its stand-in by that exact path. An import by any other path slips past it and the page
// can't be built (2026-12-22, Roster).
describe('worker modules in the one-page build', () => {
  const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts'));
  const found = files.flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/from '([^']*_worker_url)'/g)].map((m) => ({ file: f, path: m[1]! })));

  it('are imported only from beside them, by a path the build swaps', () => {
    const config = readFileSync('demo/vite.config.ts', 'utf8');
    expect(found.length).toBeGreaterThan(3);
    for (const { file, path } of found) {
      expect(path, file).toMatch(/^\.\/\w+_worker_url$/);
      expect(config, `${file}: ${path}`).toContain(path.slice(2));
    }
  });
});
