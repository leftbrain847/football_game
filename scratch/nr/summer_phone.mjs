// `<bundle> <season.gz> <workers> <shares|tasks> <new|classic> <slowdown>`
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const { chromium } = createRequire(import.meta.url)('playwright');
const [file, data, n, how, system, slow] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage();
p.setDefaultTimeout(0); await p.evaluate(readFileSync(file, 'utf8') + ';0');
await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: Number(slow) });
console.log(data, system, how, n, await p.evaluate(([j, k, h, s]) => globalThis.summer(j, k, h, s), [gunzipSync(readFileSync(data)).toString(), Number(n), how, system])); await b.close();
