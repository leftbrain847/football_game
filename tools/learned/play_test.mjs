// A phone-sized walk through the Learned drill: node tools/learned/play_test.mjs <built page> <out dir> [widthxheight]
// (build the page with tools/next_play/build.sh <dir>). Writes frames and report.json; changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { launch, open, serve, tapText } from '../next_play/lib.mjs';
const [root, out, size = '390x844'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const site = await serve(path.resolve(root)), browser = await launch(), { page, errors } = await open(browser, site.url, { width, height });
const log = [], say = (...a) => { const t = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); log.push(t); console.log(t); };
let n = 0;
const shot = async (name) => page.screenshot({ path: path.join(out, `${size}_${String(++n).padStart(2, '0')}_${name}.png`) });
const text = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((x) => x.offsetParent !== null || getComputedStyle(x).position === 'fixed').map((x) => x.innerText.replace(/\s+/g, ' ')), sel);
// What a thumb can't use: under 32 px a side, off the screen, or covered by something else.
const bad = () => page.evaluate(() => [...document.querySelectorAll('.lo-panel button, .lo-panel select, .lo-panel input')].flatMap((b) => {
  b.scrollIntoView({ block: 'center' });
  const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2), why = [];
  if (r.height < 32 || r.width < 32) why.push(`${Math.round(r.width)}x${Math.round(r.height)}`);
  if (r.x < 0 || r.right > innerWidth) why.push('off screen');
  if (top && !b.contains(top)) why.push(`covered by ${top.className || top.tagName}`);
  if (b.scrollWidth > b.clientWidth + 1) why.push('words cut off');
  return why.length ? [`${b.textContent}: ${why.join(', ')}`] : [];
}));
const snapped = async (name) => {
  const t0 = Date.now();
  await page.click('.lo-snap');
  await page.waitForSelector('.lo-panel', { state: 'detached', timeout: 8000 }).catch(() => say(name, 'the panel never left'));
  await page.waitForTimeout(700); await shot(`${name}_live`);
  say(name, 'mind panel live', await text('.lo-mind'));
  await page.waitForSelector('.lo-panel', { timeout: 90000 }).catch(() => say(name, 'PANEL NEVER CAME BACK'));
  say(name, `rep took ${Date.now() - t0} ms`, await text('.lo-lesson, .lo-count')); await shot(`${name}_after`);
};
try {
  await shot('menu');
  await tapText(page, process.env.TILE ? new RegExp(process.env.TILE) : /Learned Oklahoma/);
  await page.waitForSelector('.lo-panel', { timeout: 60000 }); await page.waitForTimeout(1500);
  await shot('open'); say('panel', await text('.lo-panel')); say('unusable', await bad());
  await snapped('empty');
  await page.evaluate(() => { const b = [...document.querySelectorAll('.lo-panel button')].find((x) => x.textContent === 'Settings'); b?.click(); });
  await tapText(page, /^Reach the line$/); await page.waitForTimeout(300); await tapText(page, /^Stop him$/); await page.waitForTimeout(300);
  const t = Date.now(); await tapText(page, /^Practice 1,000$/);
  await page.waitForTimeout(3000); await shot('practicing');
  await page.waitForFunction(() => ![...document.querySelectorAll('.lo-panel button')].some((b) => /^Stop \(/.test(b.textContent)), null, { timeout: 400000 });
  say('1,000 reps took', `${Date.now() - t} ms`, await text('.lo-count')); await shot('practiced');
  await snapped('taught'); await snapped('taught2');
  say('unusable, small panel', await bad());
  await tapText(page, /Earlier/); await page.waitForTimeout(600); await shot('earlier'); say('stage', await text('.lo-stages'));
  await snapped('earlier');
  await page.evaluate(() => { const b = [...document.querySelectorAll('.lo-panel button')].find((x) => x.textContent === 'Settings'); b?.click(); });
  await tapText(page, /^Carry$/); await page.waitForTimeout(600); await snapped('carry');
} catch (e) { say('STOPPED', String(e).slice(0, 500)); await shot('stopped'); }
say('errors', errors);
fs.writeFileSync(path.join(out, `report_${size}.json`), JSON.stringify({ log, errors }, null, 1));
await browser.close(); site.close();
