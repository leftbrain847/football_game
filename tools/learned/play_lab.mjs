// Every drill in the learned lab, at a phone's size: node tools/learned/play_lab.mjs <page built with VITE_LEARNED_LAB=1> <out dir> [widthxheight]
// ONLY=<words on the tile> plays one, SKIP=<words> leaves one out. For each: every assignment setting for both men, practice, a rep a seat, each
// trained level, leaving and coming back. Writes frames and lab_<size>.json; changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { launch, open, serve, tapText } from '../next_play/lib.mjs';
const [root, out, size = '390x844'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const site = await serve(path.resolve(root)), browser = await launch(), { page, errors } = await open(browser, site.url, { width, height });
const report = {};
let at = '', n = 0;
const say = (k, v) => { ((report[at] ??= {})[k] = v); console.log(at, '|', k, '|', typeof v === 'string' ? v : JSON.stringify(v)); };
const shot = (name) => page.screenshot({ path: path.join(out, `${size}_${String(++n).padStart(3, '0')}_${at.replace(/\W+/g, '_')}_${name.replace(/\W+/g, '_')}.png`) });
const text = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((x) => x.innerText.replace(/\s+/g, ' ')), sel);
const unusable = () => page.evaluate(() => [...document.querySelectorAll('.lo-panel button, .lo-panel select')].flatMap((b) => {
  b.scrollIntoView({ block: 'center' });
  const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2), why = [];
  if (r.height < 32 || r.width < 32) why.push(`${Math.round(r.width)}x${Math.round(r.height)}`);
  if (r.x < 0 || r.right > innerWidth) why.push('off screen');
  if (top && !b.contains(top)) why.push(`covered by ${top.className || top.tagName}`);
  if (b.scrollWidth > b.clientWidth + 1) why.push('words cut off');
  return why.length ? [`${b.textContent}: ${why.join(', ')}`] : [];
}));
const settings = async () => { await page.evaluate(() => [...document.querySelectorAll('.lo-panel button')].find((x) => x.textContent === 'Settings')?.click()); await page.waitForTimeout(200); };
/** Chip `i` of a named row; its words, or null when there is none. */
const chip = async (row, i) => { const w = await page.evaluate(([r, k]) => { const b = document.querySelector(`.lo-panel [role=group][aria-label="${r}"]`)?.querySelectorAll('button')[k]; b?.click(); return b?.textContent ?? null; }, [row, i]); await page.waitForTimeout(250); return w; };
const rows = () => page.evaluate(() => [...document.querySelectorAll('.lo-panel [role=group]')].map((g) => ({ name: g.getAttribute('aria-label'), chips: [...g.querySelectorAll('button')].map((b) => b.textContent) })));
/** One rep: what each man's panel said while it ran, and what came back. */
const rep = async (name, keepShot = true) => {
  const t0 = Date.now();
  await page.click('.lo-snap');
  await page.waitForSelector('.lo-panel', { state: 'detached', timeout: 8000 }).catch(() => say(`${name}: never snapped`, true));
  await page.waitForTimeout(600); if (keepShot) await shot(`${name}_live`);
  const mind = [await text('.lo-mind-col')];
  for (let i = 1; i < 4; i++) { await page.waitForTimeout(450); mind.push(await text('.lo-mind-col')); if (keepShot && i === 2) await shot(`${name}_later`); }
  const back = await page.waitForSelector('.lo-panel', { timeout: 60000 }).then(() => true, () => false);
  if (keepShot) await shot(`${name}_after`);
  say(name, { ms: Date.now() - t0, back, mind, after: await text('.lo-lesson, .lo-count') });
  if (!back) throw new Error(`${name}: the rep never ended`);
};
await tapText(page, /^Learned/);
await page.waitForTimeout(1500);
const tiles = (await text('.title-tile b')).filter((t) => (!process.env.ONLY || t.includes(process.env.ONLY)) && (!process.env.SKIP || !t.includes(process.env.SKIP)));
at = 'lab'; say('tiles', tiles); await shot('tiles');
for (const tile of tiles) {
  at = tile; const from = errors.length;
  try {
    await page.evaluate((t) => [...document.querySelectorAll('.title-tile')].find((x) => x.querySelector('b').textContent === t).click(), tile);
    await page.waitForSelector('.lo-panel', { timeout: 60000 }); await page.waitForTimeout(1200);
    await shot('open'); const R = await rows(); say('rows', R); say('unusable', await unusable());
    await rep('empty');
    const jobs = R.filter((r) => /assignment/i.test(r.name));
    for (let i = 1; i < (jobs[0]?.chips.length ?? 0); i++) { await settings(); const said = []; for (const j of jobs) said.push(await chip(j.name, i)); await rep(`set ${said.join(' / ')}`, i === 1); }
    await settings(); await tapText(page, /^Practice 100$/);
    await page.waitForFunction(() => ![...document.querySelectorAll('.lo-panel button')].some((b) => /^Stop \(/.test(b.textContent)), null, { timeout: 200000 });
    await shot('practiced'); await rep('after 100');
    for (const r of R.filter((x) => x.chips.some((c) => /20,000|5,000/.test(c)) && !/^practice/i.test(x.name))) for (let i = 0; i < r.chips.length; i++) { await settings(); const w = await chip(r.name, i); await rep(`${r.name} ${w}`, false); }
    for (const i of [1, 2]) { await settings(); const w = await chip('Who you are', i); await rep(`you: ${w}`); }
    const goal = R.find((r) => r.chips.at(-1) === 'Any'); if (goal) { await settings(); await chip(goal.name, goal.chips.length - 1); await rep('any goal', false); }
  } catch (e) { say('STOPPED', String(e).slice(0, 300)); await shot('stopped').catch(() => 0); }
  say('errors', errors.slice(from));
  if (tile !== tiles.at(-1)) { await page.reload(); await page.click('.intro-skip', { timeout: 4000 }).catch(() => {}); await page.waitForSelector('.menu-play'); await tapText(page, /^Learned/); await page.waitForSelector('.title-tile b'); await page.waitForTimeout(800); }
}
fs.writeFileSync(path.join(out, `lab_${size}.json`), JSON.stringify(report, null, 1));
await browser.close(); site.close();
