/**
 * The long-run league runner: one league, single-threaded, one season at a time. After every season it appends the
 * season's record to `<out>/records.jsonl` and rewrites `<out>/checkpoint.json` (written to a temp file, then
 * renamed), so a killed run resumes where it stopped and a finished run can be extended (`--seasons` is the total).
 *
 *   npm run sims:build
 *   node dist/sims/league.js --seed 2027 --seasons 30 --mode adaptive --out runs/adaptive-2027
 *   node dist/sims/league.js --seasons 100 --resume runs/adaptive-2027 --out runs/adaptive-2027
 *
 * `--preset small` plays the 8-team test league (smoke runs). `--budget-minutes N` stops cleanly after the season
 * that would leave too little time for another (so a CI job ends before its timeout and still uploads its files).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRun, runSeason, saveRun, startRun, type LongRun, type RunPreset } from '../src/league/longrun/run';
import type { RunMode, SeasonRecord } from '../src/league/longrun/record';
import { parseArgs } from './args';

const { opts } = parseArgs(process.argv.slice(2));
const need = (k: string): string => { const v = opts[k]; if (v === undefined) throw new Error(`missing --${k}`); return v; };
const int = (k: string, v: string): number => { if (!/^\d+$/.test(v)) throw new Error(`--${k} must be a whole number`); return Number(v); };

const out = need('out'), seasons = int('seasons', need('seasons'));
const budgetMs = opts['budget-minutes'] ? int('budget-minutes', opts['budget-minutes']) * 60_000 : Infinity;
const t0 = Date.now();
mkdirSync(out, { recursive: true });
const recordsFile = join(out, 'records.jsonl'), checkpointFile = join(out, 'checkpoint.json');

let run: LongRun, kept: string[] = [];
if (opts['resume']) {
  const from = opts['resume'];
  run = loadRun(readFileSync(join(from, 'checkpoint.json'), 'utf8'));
  const lines = existsSync(join(from, 'records.jsonl')) ? readFileSync(join(from, 'records.jsonl'), 'utf8').split('\n').filter((l) => l.trim()) : [];
  // Keep the checkpoint's seasons only (a run killed between the record and the checkpoint wrote one too many).
  kept = lines.slice(0, run.season);
  kept.forEach((l, i) => { const r = JSON.parse(l) as SeasonRecord; if (r.season !== i + 1 || r.league !== run.league) throw new Error(`records don't match the checkpoint at line ${i + 1}`); });
  if (kept.length !== run.season) throw new Error(`checkpoint is at season ${run.season} but only ${kept.length} records were found`);
  console.log(`resuming ${run.league} after season ${run.season}`);
} else {
  if (existsSync(checkpointFile)) throw new Error(`${checkpointFile} exists: pass --resume ${out} to continue it`);
  const mode = need('mode');
  if (mode !== 'adaptive' && mode !== 'control') throw new Error('--mode must be adaptive or control');
  const preset = opts['preset'] ?? 'full';
  if (preset !== 'full' && preset !== 'small') throw new Error('--preset must be full or small');
  run = startRun(int('seed', need('seed')), mode as RunMode, preset as RunPreset);
  console.log(`starting ${run.league} (${run.preset})`);
}
writeFileSync(recordsFile, kept.map((l) => `${l}\n`).join(''));

let last = 0;
const status = (done: boolean): void => writeFileSync(join(out, 'status.json'), JSON.stringify({ league: run.league, season: run.season, target: seasons, done }));
while (run.season < seasons) {
  if (last && Date.now() - t0 + last * 1.25 > budgetMs) { console.log(`stopping after season ${run.season}: the time budget would run out during the next one`); break; }
  const s0 = Date.now();
  const r = runSeason(run);
  run = r.run;
  appendFileSync(recordsFile, `${JSON.stringify(r.record)}\n`);
  writeFileSync(`${checkpointFile}.tmp`, saveRun(run));
  renameSync(`${checkpointFile}.tmp`, checkpointFile);
  last = Date.now() - s0;
  const top = r.record.top[0];
  console.log(`${run.league} season ${run.season}/${seasons} (${r.record.year}): ${(last / 1000).toFixed(0)} s; #1 ${top?.family ?? '-'} ${top ? Math.round(top.share * 100) : 0}%; league EPA/play ${r.record.leagueEpa}`);
}
status(run.season >= seasons);
