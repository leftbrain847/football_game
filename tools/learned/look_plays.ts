/** What the minds do on each core play, no screen: when the passer throws, to whom, how it ends. `node dist/look_plays.mjs dist/v1/plays_20000_1.json 60` (`ai`: today's AI). */
import { readFileSync } from 'node:fs';
import { step } from '../../engine/src';
import { coreMenOf } from '../../src/game/learned/core_plays';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { lineUpSnap, PRACTICED, snapConfig, type Snap } from '../../src/game/learned/full/practice';
import { Team } from '../../src/game/learned/full/team';
import { outcomeOf, type MatchupId } from '../../src/game/learned/record';
import { mindOf, type Stage } from '../../src/game/learned/session';
import type { Assignment } from '../../src/game/learned/drill';
const [file = 'ai', n = '40', ask = 'line', part = ''] = process.argv.slice(2), N = Number(n);
const S = file === 'ai' ? null : (JSON.parse(readFileSync(file, 'utf8')) as Partial<Record<MatchupId, Stage>>);
const get = (m: MatchupId, side: 'back' | 'tackler') => { const d = IN_PLAY[m]?.drill, x = S?.[m]; return d && x ? mindOf(x[side], side, d) : null; };
const cache = new Map<string, ReturnType<typeof get>>();
for (const m of Object.keys(IN_PLAY) as MatchupId[]) for (const s of ['back', 'tackler'] as const) cache.set(m + s, get(m, s));
for (const p of PRACTICED) {
  const how: Record<string, number> = {}, to: Record<string, number> = {}; let t = 0, threw = 0, epa = 0, yards = 0, caught = 0;
  for (let i = 0; i < N; i++) {
    const x: Snap = { play: p.play, part: (part || p.parts[0]!) as Snap['part'], defense: i % 2 ? 'man' : 'zone', sit: { down: 1, distance: 10, yardsToGoal: 65 }, seed: 700_000_000 + i }, config = snapConfig(x);
    let s = lineUpSnap(x); const names = Object.fromEntries(Object.entries(coreMenOf(s)).map(([a, b]) => [b, a]));
    const team = new Team(config, x.sit, S ? Object.fromEntries(s.disks.map((d) => [d.id, { ask: ask as Assignment, wander: 0, learns: false, mind: (m: MatchupId, side: 'back' | 'tackler') => cache.get(m + side) ?? null }])) : {}, x.seed);
    s = step(s, [...team.take(s), { type: 'snap' }], config);
    let did = false;
    for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { s = step(s, team.orders(s), config); if (!did && s.ball.status === 'inFlight' && !s.ball.lateral) { did = true; threw++; t += s.timeMs - (s.snapTimeMs ?? 0); const w = names[s.ball.targetId] ?? '?'; to[w] = (to[w] ?? 0) + 1; } }
    const o = outcomeOf(s, x.sit); how[o.how] = (how[o.how] ?? 0) + 1; epa += o.epa; yards += o.yards; if (did && s.result?.kind === 'receiverWins') caught++;
  }
  console.log(`${p.play.padEnd(14)} EPA ${(epa / N).toFixed(2)}  ${(yards / N).toFixed(1)} yds  ${threw ? `throws at ${(t / threw / 1000).toFixed(1)} s, caught ${Math.round((100 * caught) / threw)}%  to ${JSON.stringify(to)}` : ''}  ${JSON.stringify(how)}`);
}
