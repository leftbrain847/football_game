#!/usr/bin/env node
/**
 * Vendor NFL Data (leftbrain847/nfl_roster_grader's `src/package/`) into `vendor/nfl_data/`.
 *
 *   node tools/vendor-nfl-data.mjs <path to an nfl_roster_grader checkout> [--commit <sha>] [--branch <name>]
 *
 * Copies every file of `src/package/` (the model, the input contract, the views and styles.css), removes files the
 * package no longer has, and writes `vendor/nfl_data/VERSION.json` (source commit, the package's version, and a
 * sha256 per file). `test/league/nfldata_vendor.test.ts` fails if a vendored file was edited by hand: change the
 * grader and run this again. The commit is read from the checkout's git (or `--commit`, for a copy without .git).
 * Nothing from the grader's nflverse adapter (`src/sources/`, the pick chart) is copied: the game supplies its own
 * data, league and draft value.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, '..', 'vendor', 'nfl_data');

function args(argv) {
  const o = { src: null, commit: null, branch: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--commit') o.commit = argv[++i] ?? null;
    else if (a === '--branch') o.branch = argv[++i] ?? null;
    else if (!o.src) o.src = a;
  }
  return o;
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    // A symlink could point anywhere on the machine (a secret, /proc); the package is plain files only.
    if (lstatSync(p).isSymbolicLink()) throw new Error(`refusing to vendor a symlink: ${p}`);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const git = (cwd, ...a) => { try { return execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const posix = (p) => p.split(sep).join('/');

const o = args(process.argv.slice(2));
if (!o.src) { console.error('usage: node tools/vendor-nfl-data.mjs <nfl_roster_grader checkout> [--commit <sha>] [--branch <name>]'); process.exit(2); }
const root = resolve(o.src), pkg = join(root, 'src', 'package');
if (!existsSync(join(pkg, 'index.ts')) || !existsSync(join(pkg, 'contract.ts'))) { console.error(`no package at ${pkg} (src/package/index.ts and contract.ts)`); process.exit(1); }
const commit = o.commit ?? git(root, 'rev-parse', 'HEAD');
if (!commit) { console.error('no git commit for the source: pass --commit <sha>'); process.exit(1); }
const branch = o.branch ?? git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
const dirty = o.commit ? false : (git(root, 'status', '--porcelain', '--', 'src/package') ?? '') !== '';
const version = /PACKAGE_VERSION\s*=\s*'([^']+)'/.exec(readFileSync(join(pkg, 'index.ts'), 'utf8'))?.[1] ?? null;

for (const d of [join(root, 'src'), pkg]) if (lstatSync(d).isSymbolicLink()) { console.error(`refusing to vendor through a symlink: ${d}`); process.exit(1); }
const sources = walk(pkg); // before deleting anything, so a refused symlink leaves vendor/nfl_data as it was
rmSync(OUT, { recursive: true, force: true });
const files = {};
for (const f of sources) {
  const rel = posix(relative(pkg, f)), dest = join(OUT, rel), buf = readFileSync(f);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, buf);
  files[rel] = sha(buf);
}
writeFileSync(join(OUT, 'README.md'), `# vendor/nfl_data\n\nA generated copy of NFL Data's package (leftbrain847/nfl_roster_grader \`src/package/\`) at the commit in VERSION.json.\nNever edit these files: change the grader and run \`node tools/vendor-nfl-data.mjs <checkout>\`.\n`);
files['README.md'] = sha(readFileSync(join(OUT, 'README.md')));
const manifest = { package: 'nfl_data', source: 'leftbrain847/nfl_roster_grader', path: 'src/package', version, commit, branch, dirty, files };
writeFileSync(join(OUT, 'VERSION.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`vendored nfl_data ${version ?? '?'} at ${commit.slice(0, 12)}${dirty ? ' (dirty)' : ''}: ${Object.keys(files).length} files`);
