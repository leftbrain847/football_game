// Times time_trial.ts in Chromium, slowed four times: what a phone's one thread would take.
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [file, teams, rule, slow] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage();
p.on('console', (m) => console.log(m.text())); p.on('pageerror', (e) => console.log('ERR', e.message));
await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: Number(slow) });
p.setDefaultTimeout(0); await p.evaluate(([t, r]) => { globalThis.process = { argv: ['', '', t, r], env: {} }; }, [teams, rule]);
await p.evaluate(readFileSync(file, 'utf8') + ';0'); await b.close();
