// seasons.mjs <n> <tag>: sim n seasons from Team, one at a time, and keep the save after each.
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.connectOverCDP('http://localhost:9333'), p = b.contexts()[0].pages()[0]; p.setDefaultTimeout(10000);
const dump = () => p.evaluate(async () => { const out = {}; for (const d of await indexedDB.databases()) { const db = await new Promise((ok, no) => { const r = indexedDB.open(d.name); r.onsuccess = () => ok(r.result); r.onerror = no; }); for (const s of db.objectStoreNames) { const t = db.transaction(s).objectStore(s), keys = await new Promise((ok) => { const r = t.getAllKeys(); r.onsuccess = () => ok(r.result); }), vals = await new Promise((ok) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); }); keys.forEach((k, i) => { if (typeof vals[i] === 'string') out[`${d.name}/${s}/${String(k)}`] = vals[i]; }); } db.close(); } return out; });
if (process.argv[2] === '0') { writeFileSync(`save_${process.argv[3]}.json`, JSON.stringify(await dump())); process.exit(0); }
for (let i = 0; i < Number(process.argv[2]); i++) {
  const shut = () => p.evaluate(() => { for (const b of [...document.querySelectorAll('button')].filter((x) => x.innerText.trim() === '✕' && x.offsetParent && x.closest('[role=dialog],.ui-sheet,.sheet'))) b.click(); });
  await shut(); await p.waitForTimeout(600);
  await p.locator(':text-is("Team"):visible').last().click().catch(() => {}); await p.waitForTimeout(900);
  const t = Date.now(); await p.locator(':text-is("Sim a season"):visible').first().click();
  await p.waitForTimeout(5000);
  for (;;) { const txt = await p.evaluate(() => document.body.innerText); if (/Sim a season/.test(txt)) break; if (Date.now() - t > 1.5e6) { console.log('TIMED OUT', txt.slice(0, 500)); process.exit(1); } await p.waitForTimeout(3000); }
  const d = await dump(); writeFileSync(`save_${process.argv[3]}${i + 1}.json`, JSON.stringify(d));
  console.log(process.argv[3], i + 1, Math.round((Date.now() - t) / 1000), 's', Object.entries(d).map(([k, v]) => `${k} ${v.length}`).filter((x) => !/plays/.test(x)).slice(0, 6).join('; '), (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').match(/NEXT UP[^|]*|Next up[^|]*/)?.[0]);
}
process.exit(0);
