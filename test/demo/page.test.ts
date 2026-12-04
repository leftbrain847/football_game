import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The one-page demo (and the live page built from it) is opened from files and the sprint site: without a charset it
// is read as Latin-1, and a non-ASCII character in the script (a regex's range) stops the whole app (2026-12-04).
describe('the single-file page', () => {
  const src = readFileSync('demo/inline.mjs', 'utf8');
  it('declares UTF-8 first, before the title', () => {
    const page = src.slice(src.indexOf('const page = ['));
    expect(page.indexOf(`'<meta charset="utf-8">'`)).toBeGreaterThan(0);
    expect(page.indexOf(`'<meta charset="utf-8">'`)).toBeLessThan(page.indexOf('<title>'));
  });
  it('the committed live page starts with it', () => {
    expect(readFileSync('live/Football Game.html', 'utf8').startsWith('<meta charset="utf-8">')).toBe(true);
  });
});
