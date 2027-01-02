/** Where the back alone, learned, crosses the line with today's AI round him: is it still the run that was called? N=150 (bundle as the others). */
import { step } from '../../engine/src';
import { setDials } from '../../src/game/learned/full/dials';
import { DialMinds, loadLibrary } from '../../src/game/learned/full/minds';
import { FullSession, readFull } from '../../src/game/learned/full/session';
const lib = await loadLibrary(), N = Number(process.env['N'] ?? '150');
for (const play of ['insideZone', 'toss']) for (const l of ['ai', 100, 1000, 5000, 20000] as const) {
  const S = readFull({ play, same: false }), F = new FullSession(S, 4242, new DialMinds(lib)), at: number[] = [];
  if (l !== 'ai') S.dials = setDials({}, ['RB'], { learning: l, strength: 'line', keeps: false });
  for (let i = 0; i < N; i++) {
    F.begin();
    const mid = F.spots.find((x) => x.place === 'C')!.x, rb = F.spots.find((x) => x.place === 'RB')!.id;
    let s = step(F.fresh, [...F.inputs(F.fresh), { type: 'snap' }], F.config);
    for (let k = 0, over = false; k < 600 && s.phase !== 'resolved'; k++) { s = step(s, F.inputs(s), F.config); const b = s.disks.find((d) => d.id === rb)!; if (!over && s.yac && b.pos.y >= s.losY) { over = true; at.push(b.pos.x - mid); } }
    if (s.phase === 'resolved') F.end(s);
  }
  at.sort((a, b) => a - b);
  console.log(`${play} ${l}: crossed ${at.length} of ${N}, yards right of the center: middle ${at[at.length >> 1]?.toFixed(1)}, 8 in 10 between ${at[Math.floor(at.length * 0.1)]?.toFixed(1)} and ${at[Math.floor(at.length * 0.9)]?.toFixed(1)}`);
}
