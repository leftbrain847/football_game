// vendor/nfl_data is a generated copy of NFL Data's package (leftbrain847/nfl_roster_grader src/package/): a hand edit
// there fails here. Change the grader and run `node tools/vendor-nfl-data.mjs <checkout>`.
import { describe, expect, it } from 'vitest';
import manifest from '../../vendor/nfl_data/VERSION.json';

// The files on disk (listed, not loaded: a stylesheet imported through vite would come back empty).
const listed = Object.keys(import.meta.glob('../../vendor/nfl_data/**/*')).map((k) => k.replace('../../vendor/nfl_data/', '')).filter((k) => k !== 'VERSION.json');
const dir = new URL('../../vendor/nfl_data/', import.meta.url);
type Fs = { readFileSync(p: URL, e: 'utf8'): string };
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs;
const read = (f: string): string => fs.readFileSync(new URL(f, dir), 'utf8');

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Source without its comments (the package's own docs name what it never does). */
const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');

describe('vendor/nfl_data', () => {
  it('matches its VERSION.json manifest (no hand edits, nothing added or missing)', async () => {
    const files = manifest.files as Record<string, string>;
    expect([...listed].sort()).toEqual(Object.keys(files).sort());
    for (const f of listed) expect(await sha256(read(f)), f).toBe(files[f]);
    expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it('brings nothing outside itself: no node, no network, no clock or Math.random', () => {
    for (const f of listed.filter((x) => x.endsWith('.ts'))) {
      const src = code(read(f));
      for (const m of src.matchAll(/from\s+'([^']+)'/g)) expect(m[1]!.startsWith('.'), `${f} imports ${m[1]}`).toBe(true);
      expect(/\bfetch\(|XMLHttpRequest|WebSocket|Math\.random|Date\.now\(/.exec(src)?.[0] ?? null, f).toBeNull();
    }
  });
});
