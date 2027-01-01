// One summer, timed, and a hash of the league it ends in: `<file> <new|classic>`.
import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { afterSeason, ruledOf } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
const { w, season, cfg } = JSON.parse(gunzipSync(readFileSync(process.argv[2]!)).toString()), world = process.argv[3] === 'classic' ? applySandbox(w, { ...sandboxOf(w.franchise), learning: {} }) : w;
const t = performance.now(), next = afterSeason(world, season, ruledOf(world, cfg), cfg), s = (performance.now() - t) / 1000;
console.log(process.argv[2], process.argv[3], s.toFixed(1), 's', createHash('sha1').update(JSON.stringify(next)).digest('hex').slice(0, 12), JSON.stringify(next.history.at(-1)!.adapt && { ...next.history.at(-1)!.adapt, born: undefined, died: undefined, schemes: undefined, schemeMoves: undefined }));
