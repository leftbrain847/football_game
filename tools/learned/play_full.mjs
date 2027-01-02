// The full-play test at a phone's size: node tools/learned/play_full.mjs <built page> <out dir> [widthxheight]
// TILE=<words on the way in, commas between taps>; PLAYS, LEARNED=<names>, PARTS=first to play fewer. Every core play on every part of the field, at today's AI, empty and trained, then every
// assignment setting; each man's card; the same snap twice. Writes frames and full_<size>.json; changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { launch, open, serve, tapText } from '../next_play/lib.mjs';
const [root, out, size = '390x844'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const site = await serve(path.resolve(root)), browser = await launch(), { page, errors } = await open(browser, site.url, { width, height });
const report = []; let n = 0;
const say = (k, v) => { report.push([k, v]); console.log(k, '|', typeof v === 'string' ? v : JSON.stringify(v)); };
const shot = (name) => page.screenshot({ path: path.join(out, `${size}_${String(++n).padStart(3, '0')}_${name.replace(/\W+/g, '_')}.png`) });
const text = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((x) => x.innerText.replace(/\s+/g, ' ')), sel);
const chips = (row) => page.evaluate((r) => [...(document.querySelector(`.lo-panel [role=group][aria-label="${r}"]`)?.querySelectorAll('button') ?? [])].map((b) => b.textContent), row);
const tap = async (row, words) => {
  const ok = await page.evaluate(([r, w]) => { const b = [...(document.querySelector(`.lo-panel [role=group][aria-label="${r}"]`)?.querySelectorAll('button') ?? [])].find((x) => x.textContent === w); if (b && !b.disabled) b.click(); return !!b && !b.disabled; }, [row, words]);
  await page.waitForTimeout(200);
  return ok;
};
const tab = async (i) => { await page.evaluate((k) => document.querySelector('.lo-panel [aria-label="Settings"]').querySelectorAll('button')[k].click(), i); await page.waitForTimeout(200); };
const snap = async (name, frames = false) => {
  const t0 = Date.now();
  await page.click('.lo-snap');
  await page.waitForSelector('.lo-panel', { state: 'detached', timeout: 8000 }).catch(() => say(`${name}: never snapped`, true));
  await page.waitForTimeout(900); if (frames) await shot(`${name}_live`);
  const card = await text('.fp-card');
  const back = await page.waitForSelector('.lo-panel', { timeout: 60000 }).then(() => true, () => false);
  const r = { ms: Date.now() - t0, back, card: card[0], after: await text('.lo-count') , score: await page.evaluate(() => document.querySelector('.hud-top, .hud-score, .score-bug')?.textContent ?? '') };
  if (frames) await shot(`${name}_after`);
  say(name, r);
  if (!back) throw new Error(`${name}: the snap never ended`);
  return r;
};
try {
  for (const t of (process.env.TILE ?? 'Learned,Full play').split(',')) { await tapText(page, new RegExp(t)); await page.waitForTimeout(1200); }
  await page.waitForSelector('.fp-panel', { timeout: 60000 }); await page.waitForTimeout(1500); await shot('open');
  await tab(1); await shot('play_tab');
  const plays = await chips('Play'); say('plays', plays);
  const learned = (process.env.LEARNED ?? "Today's AI,Empty,1000").split(',').map((l) => (/^\d{4,}$/.test(l) ? Number(l).toLocaleString('en-US') : l)), first = process.env.PARTS === 'first';
  await tap('Snaps', '2×');
  for (const p of plays.filter((x) => !process.env.PLAYS || process.env.PLAYS.split(',').includes(x))) {
    await tab(1); await tap('Play', p);
    const parts = await chips('On the field'); say(`${p}: parts`, parts);
    for (const part of first ? parts.slice(0, 1) : parts) for (const l of learned) {
      await tab(1); await tap('On the field', part); await tab(0); await tap('Who', 'Everyone'); await tap('Learned', l);
      await snap(`${p} · ${part} · ${l}`, part === parts[0]);
    }
  }
  await tab(0); await tap('Who', 'Everyone'); await tap('Learned', '1,000');
  for (const s of await chips('Assignment')) { await tap('Assignment', s); await snap(`assignment ${s}`); }
  const men = await page.evaluate(() => [...document.querySelectorAll('.fp-man')].map((b) => b.getAttribute('aria-label')));
  for (const m of men) { await page.evaluate((w) => [...document.querySelectorAll('.fp-man')].find((b) => b.getAttribute('aria-label') === w)?.click(), m); await snap(`man ${m}`); await tab(0); }
} catch (e) { say('STOPPED', String(e).slice(0, 300)); await shot('stopped').catch(() => 0); }
say('errors', errors);
fs.writeFileSync(path.join(out, `full_${size}.json`), JSON.stringify(report, null, 1));
await browser.close(); site.close();
