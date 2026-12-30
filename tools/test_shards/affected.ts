/// <reference path="./node.d.ts" />
/**
 * Which test files a pull request can affect, so its checks run those and not the whole suite (J, 2026-12-29). The
 * full suite still runs on main after every merge. What it can't follow always runs.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import ts from 'typescript';

export interface Change { status: string; file: string }
export interface Repo { read(file: string): string; isFile(path: string): boolean }

/** A change to one of these can alter any test: the tools, the settings every file is built with, and this deal itself. */
export const RUN_ALL: readonly RegExp[] = [
  /^(package(-lock)?|tsconfig|app\.config)\.json$/, /^vite\.config\.ts$/, /^\.github\//, /^platform\//, /^vendor\//, /^tools\/(test_shards\/|(gz_inline|build_stamp)\.mjs$)/, /^licences\//, /^test\/setup\//, /\.d\.m?ts$/,
];

/** Reads folders, runs programs or builds a path as it goes: what it depends on can't be listed, so it always runs. */
const READS_ANYTHING = /\breaddirSync\b|\breaddir\b|\bglob\b|\bexecFileSync\b|\bspawnSync\b|\bexecSync\b|\bspawn\(|(?:readFileSync|readFile|existsSync)\(\s*(?!['"])/;

const SOURCE = /\.(m?[jt]s|tsx)$/;

const resolve = (repo: Repo, path: string): string | null => {
  const bare = posix.normalize(path).replace(/[?#].*$/, '').replace(/^\.\//, '');
  if (bare.startsWith('..') || bare === '.') return null;
  const tries = [bare, `${bare}.ts`, `${bare}.mts`, `${bare}.mjs`, `${bare}.js`, `${bare}/index.ts`, bare.replace(/\.js$/, '.ts'), bare.replace(/\.mjs$/, '.mts')];
  return tries.find((t) => repo.isFile(t)) ?? null;
};

/** Every repo file this one names in a string: imports of any kind, workers, and files read by path. */
export function named(repo: Repo, file: string, text: string): string[] {
  const out = new Set<string>();
  const add = (s: string): void => {
    if (!s || s.length > 300 || /[\r\n]/.test(s)) return;
    for (const p of [posix.join(dirname(file), s), s.replace(/^\/+/, ''), s.replace(/^3d_engine\//, 'vendor/3d_engine/')]) {
      const hit = resolve(repo, p);
      if (hit && hit !== file) out.add(hit);
    }
  };
  const visit = (n: ts.Node): void => {
    // `import type` is gone before anything runs; the type check, which always runs whole, covers it.
    if ((ts.isImportDeclaration(n) && n.importClause?.isTypeOnly) || (ts.isExportDeclaration(n) && n.isTypeOnly)) return;
    if (ts.isStringLiteralLike(n)) add(n.text);
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false));
  return [...out];
}

/** The tests a change can reach, or the reason to run them all. */
export function affected(repo: Repo, tests: readonly string[], changes: readonly Change[]): { all: string } | { files: string[] } {
  for (const { status, file } of changes) {
    if (RUN_ALL.some((r) => r.test(file))) return { all: `${file} can change any test` };
    if (status !== 'M' && status !== 'A') return { all: `${file} was removed or moved` };
  }
  const changed = new Set(changes.map((c) => c.file)), deps = new Map<string, { to: string[]; anything: boolean }>();
  const look = (file: string): { to: string[]; anything: boolean } => {
    let d = deps.get(file);
    if (!d) {
      const text = SOURCE.test(file) ? repo.read(file) : '';
      deps.set(file, d = { to: text ? named(repo, file, text) : [], anything: READS_ANYTHING.test(text) });
    }
    return d;
  };
  const reaches = (test: string): boolean => {
    if (look(test).anything) return true;
    const seen = new Set([test]), todo = [test];
    for (let f = todo.pop(); f !== undefined; f = todo.pop()) {
      if (changed.has(f)) return true;
      const d = look(f);
      // A helper or script the test imports that reads anything counts as the test doing it; the app's own code never does.
      if (d.anything && !/^(engine\/)?src\//.test(f)) return true;
      for (const n of d.to) if (!seen.has(n)) { seen.add(n); todo.push(n); }
    }
    return false;
  };
  return { files: tests.filter(reaches) };
}

const onDisk: Repo = {
  read: (f) => readFileSync(f, 'utf8'),
  isFile: (p) => existsSync(p) && statSync(p).isFile(),
};

/** What this pull request changes: GitHub checks out its merge into main, so that commit against its first parent. */
export function prChanges(): Change[] | null {
  const git = (...a: string[]): string => execFileSync('git', a, { encoding: 'utf8' });
  for (let left = 3; ; left--) {
    try { git('fetch', '--quiet', '--no-tags', '--depth=2', 'origin', process.env.GITHUB_SHA!); break; } catch (e) { if (left <= 1) throw e; }
  }
  if (git('rev-list', '--parents', '-n', '1', 'HEAD').trim().split(' ').length !== 3) return null;
  return git('diff', '--no-renames', '--name-status', '-z', 'HEAD^1', 'HEAD').split('\0').slice(0, -1)
    .reduce<Change[]>((out, s, i, all) => (i % 2 ? out : [...out, { status: s, file: all[i + 1]! }]), []);
}

/**
 * The files to run now. Only a pull request's checks on GitHub run fewer than all. Every runner must reach the same
 * list, or a file falls between two deals and runs nowhere: so a runner that can't fetch the change fails, loudly,
 * and never decides on its own to run everything.
 */
export function toRun(tests: readonly string[]): readonly string[] {
  if (process.env.GITHUB_EVENT_NAME !== 'pull_request') return tests;
  const changes = prChanges(), got = changes ? affected(onDisk, tests, changes) : { all: 'this is not a merge into main' };
  if ('all' in got) { console.log(`Running every test file: ${got.all}.`); return tests; }
  console.log(`This change can reach ${got.files.length} of ${tests.length} test files; only those run here. The full suite runs on main after the merge.`);
  return got.files;
}
