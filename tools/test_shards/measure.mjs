#!/usr/bin/env node
/**
 * Rewrites seconds.json from saved CI logs: node tools/test_shards/measure.mjs <run folder> <run folder> ...
 * A run folder holds the 12 `test-shards` job logs of one green run
 * (`gh api repos/<owner>/<repo>/actions/jobs/<id>/logs > <folder>/<n>.log`).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const KEEP_FROM_SECONDS = 5;
const out = new URL('./seconds.json', import.meta.url);
const seen = new Map();
for (const dir of process.argv.slice(2)) {
  for (const log of readdirSync(dir)) {
    const text = readFileSync(join(dir, log), 'utf8').replace(/\x1b\[[0-9;]*m/g, '');
    for (const m of text.matchAll(/✓ (\S+\.test\.\w+) \(\d+ tests?[^)]*\)\s*(\d+)ms/g)) seen.set(m[1], [...(seen.get(m[1]) ?? []), +m[2] / 1000]);
  }
}
if (!seen.size) throw new Error('no test files found in those logs');
const middle = (xs) => { const s = [...xs].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
const seconds = [...seen].map(([f, xs]) => [f, Math.round(middle(xs))]).filter(([, s]) => s >= KEEP_FROM_SECONDS).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
writeFileSync(out, `${JSON.stringify({ ...JSON.parse(readFileSync(out, 'utf8')), seconds: Object.fromEntries(seconds) }, null, 1)}\n`);
console.log(`${seconds.length} files of ${KEEP_FROM_SECONDS} s and up`);
