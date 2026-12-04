// Third-party notices, built from what each bundle actually contains (plain Node, no dependencies).
//
// The Vite plugin at the bottom reads Rollup's module graph after the build: every module that rendered code into a
// chunk names the package it came from. For each npm package it reads the `license` field and the licence/NOTICE files
// from node_modules, checks them against licences/policy.json (the allowlist gate), writes THIRD_PARTY_NOTICES.txt
// next to the build, and puts the same text into the client bundle for the in-app Licences screen. Any package with a
// licence outside the allowlist, no licence, or a licence text that doesn't match its declared id fails the build.
//
// TODO: the Android app that CI builds adds native code (Capacitor, AndroidX) outside this bundle; it needs its own notices
// step before a Play release (see README, Licences).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const POLICY = JSON.parse(readFileSync(join(ROOT, 'licences', 'policy.json'), 'utf8'));

const NM = `${sep}node_modules${sep}`;
const STYLE = /\.(css|scss|sass|less|styl)(\?|$)/;
const posix = (p) => p.split(sep).join('/');
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
/** Lower case, every run of non-letters/digits one space: licence files differ in wrapping, quotes and bullets. */
export const normalise = (t) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Where one bundled module id comes from: an npm package dir, first-party code, or nothing we can account for. */
export function originOf(id, { root = ROOT, policy = POLICY } = {}) {
  const clean = id.split('?')[0];
  if (clean.startsWith('\0')) {
    const v = policy.virtual.find((x) => clean.startsWith(x.prefix));
    return v ? { kind: 'npm', dir: join(root, 'node_modules', v.package), virtual: v } : { kind: 'unknown', id: clean.slice(1) };
  }
  const at = clean.lastIndexOf(NM);
  if (at >= 0) {
    const parts = clean.slice(at + NM.length).split(sep);
    const n = parts[0]?.startsWith('@') ? 2 : 1;
    return { kind: 'npm', dir: clean.slice(0, at + NM.length) + parts.slice(0, n).join(sep) };
  }
  const rel = relative(root, clean);
  if (rel.startsWith('..') || rel === clean) return { kind: 'unknown', id: clean };
  return { kind: 'first', entry: policy.firstParty.find((f) => posix(rel).startsWith(f.path)) };
}

/** A package as shipped: name, version, declared licence, and its licence and NOTICE files' text. */
export function readPackage(dir, { policy = POLICY, virtual } = {}) {
  const pkg = existsSync(join(dir, 'package.json')) ? readJson(join(dir, 'package.json')) : {};
  const lic = new RegExp(policy.licenceFile, 'i');
  const notice = new RegExp(policy.noticeFile, 'i');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).sort() : [];
  const read = (f) => {
    let text = readFileSync(join(dir, f), 'utf8').replace(/\r\n?/g, '\n').trim();
    const cut = virtual?.licenceEndsAt ? text.indexOf(virtual.licenceEndsAt) : -1;
    if (cut > 0) text = text.slice(0, cut).trim();   // vite's LICENSE.md: its own MIT, not its build-time deps'
    return { file: f, text };
  };
  return {
    dir,
    name: pkg.name ?? dir.split(sep).slice(-2).join('/'),
    version: pkg.version ?? '?',
    declared: declaredLicence(pkg),
    licences: files.filter((f) => lic.test(f)).map(read),
    notices: files.filter((f) => notice.test(f)).map(read),
  };
}

/** package.json's licence as one SPDX-ish string: `license`, or the old `{type}` / `licenses: [...]` shapes. */
export function declaredLicence(pkg) {
  if (typeof pkg.license === 'string') return pkg.license.trim();
  if (pkg.license && typeof pkg.license.type === 'string') return pkg.license.type.trim();
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => (typeof l === 'string' ? l : l?.type)).filter(Boolean).join(' OR ');
  return '';
}

/** Which known licences a text matches (by the policy's signature phrases). */
export function identify(text, policy = POLICY) {
  const n = normalise(text);
  const has = (p) => n.includes(normalise(p));
  return Object.entries(policy.signatures).filter(([, s]) => s.all.every(has) && !(s.none ?? []).some(has)).map(([id]) => id);
}

/**
 * The gate for one package. Returns `{ licence, problems }`: the licence id it ships under (one allowed id, or
 * `A AND B` when the expression demands both), and every reason it may not ship (empty when it passes).
 */
export function checkPackage(p, policy = POLICY) {
  const problems = [];
  const where = `${p.name}@${p.version}`;
  const expr = p.declared.replace(/^\((.*)\)$/, '$1').trim();
  if (!expr) problems.push(`${where}: package.json declares no licence`);
  else if (/^(UNLICENSED|SEE LICEN[CS]E IN\b)/i.test(expr)) problems.push(`${where}: licence "${expr}" is not an open-source licence id`);
  if (!p.licences.length) problems.push(`${where}: no LICENSE/COPYING file in the package, so its notice can't be reproduced`);
  if (problems.length) return { licence: expr, problems };

  const text = p.licences.map((l) => l.text).join('\n\n');
  const found = identify(text, policy);
  const flat = normalise(text);
  for (const flag of policy.redFlags) if (flat.includes(normalise(flag))) problems.push(`${where}: its licence text mentions "${flag}"`);
  const ids = (s) => s.split(/\s+/).filter((t) => t && t !== '(' && t !== ')');
  let licence = expr;
  if (/\sWITH\s/i.test(expr) || (/\sAND\s/i.test(expr) && /\sOR\s/i.test(expr))) {
    problems.push(`${where}: licence expression "${expr}" is too complex for the gate; review it by hand`);
  } else if (/\sAND\s/i.test(expr)) {
    const need = ids(expr.replace(/\sAND\s/gi, ' '));
    for (const id of need) {
      if (!policy.allow.includes(id)) problems.push(`${where}: licence ${id} is not on the allowlist (${policy.allow.join(', ')})`);
      else if (!found.includes(id)) problems.push(`${where}: declares ${id} but no licence file's text matches ${id}`);
    }
  } else {
    const alts = ids(expr.replace(/\sOR\s/gi, ' '));
    const allowed = alts.filter((id) => policy.allow.includes(id));
    const ok = allowed.find((id) => found.includes(id));
    if (!allowed.length) problems.push(`${where}: licence "${expr}" is not on the allowlist (${policy.allow.join(', ')})`);
    else if (!ok) problems.push(`${where}: declares ${expr} but its licence text ${found.length ? `reads as ${found.join(' / ')}` : 'matches no known licence'}`);
    else licence = ok;
  }
  const needsCopyright = licence.split(/\s+AND\s+/i).some((id) => policy.requireCopyrightLine.includes(id));
  if (!problems.length && needsCopyright && !/^\s*(copyright|\(c\)|©)\s+\S/im.test(text)) problems.push(`${where}: ${licence} needs a copyright line, but its licence file has none`);
  return { licence, problems };
}

const metadataOf = (entry, root) => {
  if (!entry?.metadata || !existsSync(join(root, entry.metadata))) return '';
  const m = readJson(join(root, entry.metadata));
  return [m.version && `version ${m.version}`, m.commit && `commit ${String(m.commit).slice(0, 12)}`].filter(Boolean).join(', ');
};

/**
 * Everything the notices need from one bundle's module ids: `{ text, packages, firstParty, problems }`.
 * `packages` is [{ name, version, licence }] in name order.
 */
export function buildNotices(ids, { root = ROOT, policy = POLICY, title = 'this app', target = '' } = {}) {
  const npm = new Map();
  const first = new Set();
  const problems = [];
  for (const id of ids) {
    const o = originOf(id, { root, policy });
    if (o.kind === 'npm' && !npm.has(o.dir)) npm.set(o.dir, o.virtual);
    else if (o.kind === 'first' && o.entry) first.add(o.entry);
    else if (o.kind === 'unknown') problems.push(`${o.id}: bundled code from outside this repo and node_modules; account for it in licences/policy.json`);
  }
  const packages = [...npm].map(([dir, virtual]) => readPackage(dir, { policy, virtual }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
    .map((p) => { const c = checkPackage(p, policy); problems.push(...c.problems); return { ...p, licence: c.licence }; });
  const owned = policy.firstParty.filter((f) => first.has(f));
  // Bundled assets that aren't npm packages (fonts): the same gate, against their licence file in the repo.
  // An asset counts when its files are in this repo (a fixture root without them bundles none).
  const assets = (policy.assets ?? []).filter((a) => existsSync(join(root, a.files))).map((a) => {
    const file = join(root, a.licenceFile);
    const text = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').trim() : '';
    const c = checkPackage({ name: a.name, version: 'font', declared: a.licence, licences: text ? [{ file: a.licenceFile, text }] : [], notices: [] }, policy);
    problems.push(...c.problems);
    if (!/^\s*(copyright|\(c\)|©)\s+\S/im.test(text)) problems.push(`${a.name}: its licence file (${a.licenceFile}) has no copyright line`);
    return { ...a, text };
  });

  const bar = '='.repeat(40);   // short enough not to wrap on a 360 px screen
  const out = [
    `Third-party notices: ${title}${target ? ` (${target} build)` : ''}`,
    '',
    'Generated at build time from the packages bundled into this build.',
    '',
    packages.length ? `This build contains code from ${packages.length} third-party package${packages.length === 1 ? '' : 's'}, each used under the licence below:` : 'This build contains no third-party packages.',
    ...packages.map((p) => `  - ${p.name} ${p.version}: ${p.licence}`),
    ...(assets.length ? ['', `It also bundles ${assets.length === 1 ? 'this font' : 'these fonts'}:`, ...assets.map((a) => `  - ${a.name}: ${a.licence}`)] : []),
    '',
  ];
  for (const p of packages) {
    out.push(bar, `${p.name} ${p.version}`, `Licence: ${p.licence}`, bar, '');
    for (const l of p.licences) out.push(...(p.licences.length > 1 ? [`[${l.file}]`] : []), l.text, '');
    for (const n of p.notices) out.push(`[${n.file}]`, n.text, '');
  }
  for (const a of assets) out.push(bar, `${a.name} (font)`, `Licence: ${a.licence}`, bar, '', a.text, '');
  if (owned.length) {
    out.push(bar, 'First-party code (not third-party)', bar, '');
    for (const f of owned) { const m = metadataOf(f, root); out.push(`${f.name}${m ? ` (${m})` : ''}`, `  ${f.note}`, ''); }
  }
  return { text: `${out.join('\n').trimEnd()}\n`, packages: packages.map(({ name, version, licence }) => ({ name, version, licence })), firstParty: owned.map((f) => f.name), assets: assets.map((a) => a.name), problems };
}

/**
 * A JS string literal for `text` that is safe inside an inline <script> and carries no URL-shaped substring: the Play
 * bundle check refuses any `http(s)://` in the bundle (a tripwire for network code), and licence texts quote URLs.
 * The escapes change only the source, never the string: the screen shows the text exactly as the file has it.
 */
export const jsLiteral = (text) => JSON.stringify(text).replace(/:\/\//g, ':\\u002f\\u002f').replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** Module ids that put code (or a stylesheet) into the bundle; modules tree-shaken to nothing are left out. */
export function bundledIds(bundle) {
  const ids = new Set();
  for (const c of Object.values(bundle)) {
    if (c.type !== 'chunk') continue;
    for (const [id, m] of Object.entries(c.modules)) if (m.renderedLength > 0 || STYLE.test(id)) ids.add(id);
  }
  return [...ids];
}

/**
 * The Vite plugin: run the gate on the finished bundle, emit THIRD_PARTY_NOTICES.txt, and replace the client's
 * placeholder string (src/client/notices_text.ts) with the notices. Fails the build on any gate problem.
 */
export function thirdPartyNotices({ target = '', title, root = ROOT, policy = POLICY } = {}) {
  const placeholder = new RegExp(`(["'\`])${policy.placeholder.replace(/[^\w]/g, '\\$&')}\\1`, 'g');
  return {
    name: 'third-party-notices',
    apply: 'build',
    generateBundle(_options, bundle) {
      const app = title ?? readJson(join(root, 'app.config.json')).title;
      const n = buildNotices(bundledIds(bundle), { root, policy, title: app, target });
      if (n.problems.length) {
        this.error(`Licence gate failed: ${n.problems.length} problem${n.problems.length === 1 ? '' : 's'} with bundled code.\n  - ${n.problems.join('\n  - ')}\n`
          + `Allowed: ${policy.allow.join(', ')} (licences/policy.json). Drop the package, pick an alternative, or ask J before changing the allowlist.`);
      }
      this.emitFile({ type: 'asset', fileName: policy.output, source: n.text });
      const literal = jsLiteral(n.text);
      let embedded = 0;
      for (const c of Object.values(bundle)) {
        if (c.type !== 'chunk') continue;
        c.code = c.code.replace(placeholder, () => { embedded += 1; return literal; });
      }
      if (!embedded) this.error(`Licence notices: the placeholder ${policy.placeholder} (src/client/notices_text.ts) is not in the bundle, so the Licences screen would be empty`);
      console.log(`licences: ${n.packages.map((p) => `${p.name}@${p.version} ${p.licence}`).join(', ') || 'no third-party packages'}; wrote ${policy.output}`);
    },
  };
}
