/**
 * Times 32-team seasons in node (./time_season.ts): `node dist/sims/time.js --which standard|house|later --save FILE`.
 * `later` plays on from `--from FILE` (a save written by an earlier run); `--games N` times N games only.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { FranchiseState } from '../src/franchise';
import { parseArgs } from './args';
import { HOUSE_RULE, newLeague, report, timeSeason } from './time_season';

const { opts } = parseArgs(process.argv.slice(2));
const which = opts['which'] ?? 'standard', seed = Number(opts['seed'] ?? '2027');
const state = opts['from'] ? (JSON.parse(readFileSync(opts['from'], 'utf8')) as FranchiseState) : newLeague(seed, which === 'house' ? HOUSE_RULE : undefined);
const r = timeSeason(state, opts['games'] ? Number(opts['games']) : Infinity);
console.log(report(which, r.time));
if (opts['save']) writeFileSync(opts['save'], JSON.stringify(r.state));
