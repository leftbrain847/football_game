// Headless helpers for play.mjs: serves a built page, opens it at a phone size, collects every page error.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(process.env.PW_ROOT ?? '/opt/npm-tools/node_modules/')('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

export function serve(root) {
  return new Promise((ok) => {
    const s = http.createServer((q, r) => {
      const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
      if (!f.startsWith(path.resolve(root)) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'text/plain' });
      fs.createReadStream(f).pipe(r);
    }).listen(0, () => ok({ url: `http://localhost:${s.address().port}/`, close: () => s.close() }));
  });
}

export const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

/** A page at a phone size, past the intro, with the given storage; `errors` fills as it runs. */
export async function open(browser, url, { width, height }, storage = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`exception: ${String(e.stack ?? e).slice(0, 700)}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 400)}`); });
  await page.goto(url);
  await page.click('.intro-skip', { timeout: 10000 }).catch(() => {});
  await page.waitForSelector('.menu-play', { timeout: 10000 });
  return { page, errors, close: () => ctx.close() };
}

export const buttons = (page) => page.evaluate(() => [...document.querySelectorAll('button,a,select,input')].filter((x) => x.offsetParent).map((x) => `${x.className}|${x.textContent || x.placeholder || x.id}`.slice(0, 80)));
/** Tap the first visible button whose words match. */
export const tapText = async (page, re) => {
  const ok = await page.evaluate((src) => {
    const r = new RegExp(src, 'i');
    const b = [...document.querySelectorAll('button,a')].find((x) => x.offsetParent && r.test(x.textContent));
    if (b) b.click();
    return !!b;
  }, re.source);
  if (!ok) throw new Error(`no button says ${re}; there are: ${(await buttons(page)).slice(0, 40).join(' / ')}`);
};
export const inGame = (page) => page.waitForFunction(() => window.__game?.stage?.(), null, { timeout: 90000 });
