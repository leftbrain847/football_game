// Builds the Daily Gauntlet page from the repo's source (gauntlet_only/) and copies it into public/ as game.html
// plus its assets. Devvit's webview runs no inline scripts, so the page must load its script and stylesheet as files.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BUILD = {
  root: join(dirname(fileURLToPath(import.meta.url)), '..', '..'),
  out: 'dist/gauntlet_only',
  page: 'game.html',
};

/** Problems that would stop the page running in Devvit's webview (empty when fine). */
export function pageProblems(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc=/.test(m[1])) out.push('inline script');
  }
  if (/(src|href)="https?:\/\//.test(html)) out.push('outside load');
  if (!/<script[^>]+src="\.\/assets\//.test(html)) out.push('no script file');
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  execFileSync('npx', ['vite', 'build', '-c', 'gauntlet_only/vite.config.ts'], { cwd: BUILD.root, stdio: 'inherit' });
  const dist = join(BUILD.root, BUILD.out);
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const bad = pageProblems(html);
  if (bad.length) throw new Error(`build_game: ${bad.join(', ')}`);
  const pub = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
  if (existsSync(join(pub, 'assets'))) rmSync(join(pub, 'assets'), { recursive: true });
  cpSync(join(dist, 'assets'), join(pub, 'assets'), { recursive: true });
  // The host script goes first, so the game finds it when it starts.
  writeFileSync(join(pub, BUILD.page), html.replace('<script type="module"', '<script type="module" src="./host.js"></script>\n    <script type="module"'));
  console.log(`build_game: wrote public/${BUILD.page} and public/assets/`);
}
