import { createRequire } from 'node:module'; import { appendFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const c = await chromium.launchPersistentContext(process.argv[2], { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, args: ['--remote-debugging-port=9333'] }), p = c.pages()[0];
const log = (t) => appendFileSync(process.argv[2] + '.errors', `${new Date().toISOString()} ${t}\n`);
p.on('pageerror', (e) => log('ERR ' + e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log(m.type() + ' ' + m.text().slice(0, 300)); });
await p.goto('http://localhost:5202/football-game/'); setInterval(() => {}, 1e6);
