/**
 * Diagnostic: run a program many times with tryProgram (neutral players, the 8 tryout defenses) and report yards a
 * snap, TD rate, completion and who the ball went to. Compares an invented league play with variants and base plays.
 *   node dist/diag/probe.js [--reps 25] [--mastery 0.5]
 */
import { DEFAULT_TRYOUT, tryProgram } from '../src/league/adapt/tryout';
import { baseBook, type PlayProgram } from '../src/league/adapt/program';
import { parseArgs } from '../sims/args';

const { opts } = parseArgs(process.argv.slice(2));
const reps = Number(opts['reps'] ?? 25), mastery = Number(opts['mastery'] ?? 0.5);

const greenSail: PlayProgram = {"id":"burlington_kudus.2029.0","name":"Green Sail","kind":"pass","formation":{"receivers":["WR","WR","TE","WR","RB"],"qbDepthYds":5},"pass":{"routes":{"X":{"waypoints":[{"dx":0,"dy":6},{"dx":0,"dy":5,"speed":0.4}],"end":"stop"},"Z":{"waypoints":[{"dx":4,"dy":1},{"dx":6,"dy":4},{"dx":6,"dy":25}],"end":"continue"},"H":{"waypoints":[{"dx":0,"dy":10},{"dx":7,"dy":20}],"end":"continue"},"Y":{"waypoints":[{"dx":2.8,"dy":3.9},{"dx":0,"dy":5,"speed":0.4}],"end":"stop"},"RB":{"waypoints":[{"dx":5,"dy":1},{"dx":10,"dy":2}],"end":"continue"}},"qbSlideId":"drop","fakeRunId":null,"reads":["RB","Z","H","Y","X"],"depth":"deep"}} as PlayProgram;
const lantern: PlayProgram = {"id":"indianapolis_foresters.2028.2","name":"Lantern Fork","kind":"pass","formation":{"receivers":["WR","WR","TE","WR","RB"],"qbDepthYds":5},"pass":{"routes":{"X":{"waypoints":[{"dx":0,"dy":10},{"dx":-10,"dy":10}],"end":"continue"},"Z":{"waypoints":[{"dx":0,"dy":10},{"dx":7,"dy":20}],"end":"continue"},"H":{"waypoints":[{"dx":0,"dy":2},{"dx":-14,"dy":3}],"end":"continue"},"Y":{"waypoints":[{"dx":0,"dy":12},{"dx":9,"dy":12}],"end":"continue"},"RB":{"waypoints":[{"dx":4,"dy":1},{"dx":6,"dy":4},{"dx":6,"dy":25}],"end":"continue"}},"qbSlideId":"drop","fakeRunId":null,"reads":["Z","H","Y","X","RB"],"depth":"deep"}} as PlayProgram;
const clone = (p: PlayProgram): PlayProgram => JSON.parse(JSON.stringify(p)) as PlayProgram;
const withRoute = (p: PlayProgram, slot: string, r: unknown, id: string): PlayProgram => { const q = clone(p); (q.pass!.routes as Record<string, unknown>)[slot] = r; q.id = id; return q; };
const curl = { waypoints: [{ dx: 0, dy: 10 }, { dx: 0, dy: 8, speed: 0.4 }], end: 'stop' };
const base = Object.fromEntries(baseBook().map((p) => [p.id, p]));
const only = opts['only']?.split(',');
const progs0: PlayProgram[] = [
  greenSail,
  withRoute(greenSail, 'Z', curl, 'gs.noZwheel'),
  withRoute(greenSail, 'H', curl, 'gs.noHcorner'),
  withRoute(withRoute(greenSail, 'Z', curl, 'x'), 'H', curl, 'gs.neither'),
  lantern,
  withRoute(lantern, 'RB', { waypoints: [{ dx: 5, dy: 1 }, { dx: 10, dy: 2 }], end: 'continue' }, 'lf.noRBwheel'),
  withRoute(lantern, 'Z', curl, 'lf.noZcorner'),
  withRoute(lantern, 'X', curl, 'lf.noXout'),
  withRoute(greenSail, 'Z', { waypoints: [{ dx: 2, dy: 1 }, { dx: 2, dy: 4 }, { dx: 2, dy: 25 }], end: 'continue' }, 'gs.Zwheel_inbounds'),
  base['base.slants']!, base['base.mesh']!, base['base.fourVerticals']!, base['base.smash']!,
].filter(Boolean);
const progs = only ? progs0.filter((p) => only.includes(p.id)) : progs0;

for (const p of progs) {
  let n = 0, yds = 0, td = 0, comp = 0, att = 0;
  const to: Record<string, [number, number]> = {}, byDef: Record<string, [number, number]> = {};
  for (let s = 1; s <= reps; s++) {
    const t = tryProgram(p, {}, { ...DEFAULT_TRYOUT, mastery, seed: s * 31 + 7 });
    for (const sn of t.snaps) {
      n++; yds += sn.yards; if (sn.outcome === 'touchdown') td++;
      const res = sn.run.state.result;
      if (res?.targetId) { att++; if (sn.yards > 0 || sn.outcome === 'catch' || sn.outcome === 'touchdown') comp++; const tgt = sn.run.state.disks.find((d) => d.id === res.targetId); const k = `${res.targetId}${tgt ? '@x' + Math.round(tgt.pos.x) : ''}:${res.reason}`; to[k] = to[k] ?? [0, 0]; to[k][0]++; to[k][1] += sn.yards; }
      byDef[sn.defense] = byDef[sn.defense] ?? [0, 0]; byDef[sn.defense][0]++; byDef[sn.defense][1] += sn.yards;
    }
  }
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  console.log(`${p.id.padEnd(32)} ypp ${r1(yds / n)} td% ${r1((100 * td) / n)} comp ${r1((100 * comp) / Math.max(1, att))}% | to ${Object.entries(to).map(([k, v]) => `${k}:${v[0]}/${r1(v[1] / v[0])}`).join(' ')} | ${Object.entries(byDef).map(([k, v]) => `${k}:${r1(v[1] / v[0])}`).join(' ')}`);
}
