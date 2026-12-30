/**
 * Play a league's first season and write its best snaps as clip specs. Bundled and run by make.mjs:
 *   node sim.js <seed> <n> <out.json> [season.json] [games]
 * `season.json`: the played season is kept there and read back the next time, so picking again takes seconds.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { packWarehouse, unpackWarehouse } from '../../src/league';
import { pickClips, simSeason, type PlayedSeason } from './pick';

declare const process: { argv: string[] };
const [seed, n, out, kept, games] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]!, process.argv[5], Number(process.argv[6] ?? Infinity)];
const s = ((): PlayedSeason => {
  if (kept && existsSync(kept)) { const k = JSON.parse(readFileSync(kept, 'utf8')); return { ...k, log: unpackWarehouse(k.log) }; }
  const played = simSeason(seed, (g) => { if (g % 40 === 0) console.log(`league ${seed}: ${g} games`); }, games);
  if (kept) writeFileSync(kept, JSON.stringify({ ...played, log: packWarehouse(played.log) }));
  return played;
})();
const clips = pickClips(s, seed, n);
writeFileSync(out, JSON.stringify(clips));
for (const c of clips) console.log(`${c.id} ${c.kind} ${c.score} ${c.playS}s | ${c.hook} | ${c.payoff} | ${c.star}`);
