/**
 * Play a league's first season and write its best snaps as clip specs. Bundled and run by make.mjs:
 *   node sim.js <seed> <n> <out.json>
 */
import { writeFileSync } from 'node:fs';
import { pickClips, simSeason } from './pick';

const [seed, n, out] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]!];
const s = simSeason(seed, (g) => { if (g % 40 === 0) console.log(`league ${seed}: ${g} games`); });
const clips = pickClips(s, seed, n);
writeFileSync(out, JSON.stringify(clips));
for (const c of clips) console.log(`${c.id} ${c.kind} ${c.score} ${c.playS}s | ${c.hook} | ${c.payoff} | ${c.star}`);
