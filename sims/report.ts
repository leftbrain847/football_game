/**
 * The long-run report: reads one or more records files (or run folders holding `records.jsonl`) and writes the
 * markdown summary (src/league/longrun/report.ts) to `--out` (default: printed).
 *
 *   node dist/sims/report.js runs/adaptive-2027 runs/control-2027 --out report.md
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { longRunReport } from '../src/league/longrun/report';
import type { SeasonRecord } from '../src/league/longrun/record';
import { parseArgs } from './args';

const { opts, rest } = parseArgs(process.argv.slice(2));
const records: SeasonRecord[] = [];
for (const p of rest) {
  const file = p.endsWith('.jsonl') ? p : join(p, 'records.jsonl');
  if (!existsSync(file)) { console.log(`skipping ${p}: no records`); continue; }
  for (const l of readFileSync(file, 'utf8').split('\n')) if (l.trim()) records.push(JSON.parse(l) as SeasonRecord);
}
const md = longRunReport(records);
if (opts['out']) writeFileSync(opts['out'], md); else process.stdout.write(md);
