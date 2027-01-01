import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.connectOverCDP('http://localhost:9333'), p = b.contexts()[0].pages()[0]; p.setDefaultTimeout(6000);
for (const a of process.argv.slice(2)) {
  const [k, ...r] = a.split(':'), v = r.join(':');
  try { if (k === 'wait') await p.waitForTimeout(+v); else if (k === 'shot') await p.screenshot({ path: v }); else if (k === 'css') await p.locator(v).first().click(); else if (k === 'has') await p.getByText(v).first().click(); else if (k === 'js') console.log(JSON.stringify(await p.evaluate(v))); else if (k === 'text') console.log((await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, +v || 1500)); else await p.locator(':text-is("' + a + '"):visible').last().click(); } catch (e) { console.log('FAILED', a, e.message.split('\n')[0]); }
  if (!['wait', 'text', 'js', 'shot'].includes(k)) await p.waitForTimeout(700);
}
process.exit(0);
