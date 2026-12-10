#!/usr/bin/env node
// Area checks for PRs (CI). Two rules, both from areas.json:
//  1. Notes travel with code: a PR that changes an area's code also updates docs/areas/<area>.md,
//     or its description says why not with a line starting "Area notes: unchanged".
//  2. Links between areas don't grow silently: an import from one area into another that isn't in
//     areas.links.json fails. To add one on purpose, run `node scripts/check_areas.mjs --write-links`
//     and commit areas.links.json, so the PR shows the new link.
//   node scripts/check_areas.mjs [--base <ref>] [--body-file <path>] [--write-links]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

export function loadConfig(root = '.') {
  return JSON.parse(readFileSync(join(root, 'areas.json'), 'utf8'));
}

// Longest matching prefix wins, so src/client/game/ beats src/client/.
export function areaOf(path, cfg) {
  const p = path.startsWith('test/') ? path.slice('test/'.length) : path;
  const tries = path.startsWith('test/') ? [path, p, 'src/' + p] : [path];
  let best = null, len = -1;
  for (const t of tries)
    for (const [name, prefixes] of Object.entries(cfg.areas))
      for (const pre of prefixes)
        // `t + '/'` so a folder import (`from '../franchise'` -> src/franchise) counts as that folder's area
        if ((t === pre || t.startsWith(pre) || (t + '/').startsWith(pre)) && pre.length > len) { best = name; len = pre.length; }
  return best;
}

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n.startsWith('.') || n === 'vendor' || n === 'platform' || n === 'dist') continue;
    const f = join(dir, n);
    if (statSync(f).isDirectory()) walk(f, out);
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(n)) out.push(f);
  }
  return out;
}

// Cross-area import links as "from -> to" strings, from relative imports in the source.
export function crossLinks(root, cfg) {
  const links = new Set();
  for (const abs of walk(root)) {
    const file = relative(root, abs).split('\\').join('/');
    const from = areaOf(file, cfg);
    if (!from) continue;
    // Comments out first (a "moved from '../x'" comment is not a link), then import/export-from, dynamic and
    // side-effect imports, and new URL('../x', import.meta.url) as used for workers.
    const src = readFileSync(abs, 'utf8').replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/(^|\s)\/\/.*$/gm, '$1'); // only comments that start a line or follow whitespace, so "a//b" strings and regexes stay
    for (const m of src.matchAll(/(?:from|import|new URL)\s*\(?\s*['"`](\.{1,2}(?:\/[^'"`]*)?)['"`]/g)) {
      const target = normalize(join(dirname(file), m[1])).split('\\').join('/');
      const to = areaOf(target, cfg);
      if (to && to !== from) links.add(`${from} -> ${to}`);
    }
  }
  return [...links].sort();
}

export function changedFiles(base) {
  return execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean);
}

export function notesProblems(files, body, cfg) {
  const touched = new Set();
  for (const f of files) {
    if (f.startsWith(cfg.notes_dir + '/') || f.endsWith('.md')) continue;
    const a = areaOf(f, cfg);
    if (a) touched.add(a);
  }
  if (body.split('\n').some((l) => l.trim().startsWith(cfg.unchanged_marker))) return [];
  return [...touched].filter((a) => !files.includes(`${cfg.notes_dir}/${a}.md`)).sort();
}

export function newLinks(current, allowed) {
  const ok = new Set(allowed);
  return current.filter((l) => !ok.has(l));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
  const cfg = loadConfig();
  const links = crossLinks('.', cfg);
  if (args.includes('--write-links')) {
    writeFileSync('areas.links.json', JSON.stringify(links, null, 1) + '\n');
    console.log(`areas.links.json: ${links.length} links`);
    process.exit(0);
  }
  let failed = false;
  const allowed = existsSync('areas.links.json') ? JSON.parse(readFileSync('areas.links.json', 'utf8')) : [];
  const added = newLinks(links, allowed);
  if (added.length) {
    failed = true;
    console.log(`New links between areas (not in areas.links.json):\n  ${added.join('\n  ')}\nIf intended, run \`node scripts/check_areas.mjs --write-links\`, commit areas.links.json and say why in the PR. (This scans the whole tree, so a link that reached main unrecorded fails every PR until it is recorded.)`);
  }
  const base = opt('base');
  if (base) {
    const body = opt('body-file') && existsSync(opt('body-file')) ? readFileSync(opt('body-file'), 'utf8') : '';
    const missing = notesProblems(changedFiles(base), body, cfg);
    if (missing.length) {
      failed = true;
      console.log(`Code changed in ${missing.join(', ')} but ${missing.map((a) => `${cfg.notes_dir}/${a}.md`).join(', ')} did not. Update the notes (current state, next steps, gotchas), or add a line to the PR description starting "${cfg.unchanged_marker}" with the reason (editing the description re-runs this check).`);
    }
  }
  if (!failed) console.log(`areas ok: ${links.length} links between areas, all recorded`);
  process.exit(failed ? 1 : 0);
}
