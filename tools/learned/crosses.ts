/** Do learned runs stay the called run? Where the back crosses the line (yards right of the ball), how often he makes 4, out of bounds. Files as `bench_plays.ts` takes them. Everyone learned, 3rd & 4, zone. */
import { readFileSync } from 'node:fs';
import { step } from '../../engine/src';
import type { Assignment, Side } from '../../src/game/learned/drill';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { lineUpSnap, snapConfig, type Snap } from '../../src/game/learned/full/practice';
import { Team } from '../../src/game/learned/full/team';
import { outcomeOf, type MatchupId } from '../../src/game/learned/record';
import { mindOf, type Stage } from '../../src/game/learned/session';
type Lib = Record<string, Record<Side, ReturnType<typeof mindOf>>>;
const IDS = Object.keys(IN_PLAY) as MatchupId[], from = process.env.FROM ?? 'src/game/learned/trained', N = Number(process.env.N ?? '150');
function lib(f: string): Lib | null {
  if (f === 'ai') return null;
  const [file, only = '', r = '0'] = f.split('@'), on = only.split(','), t = file === 'drills' ? null : (JSON.parse(readFileSync(file!, 'utf8')) as Record<string, Stage>);
  return Object.fromEntries(IDS.map((m) => { const d = IN_PLAY[m]!.drill, own = (JSON.parse(readFileSync(`${from}/${d.id}.json`, 'utf8')) as { stages: Stage[] }).stages.find((s) => s.reps === Number(r))!, take = (s: Side) => mindOf((t && on.includes(`${m}.${s}`) ? t[m]! : own)[s], s, d); return [m, { back: take('back'), tackler: take('tackler') }]; }));
}
for (const a of process.argv.slice(2)) {
  const [name, file] = a.split('=') as [string, string], L = lib(file);
  let row = name.padEnd(22);
  for (const part of (process.env.PARTS ?? 'lines').split(',')) for (const play of ['insideZone', 'toss']) for (const ask of (process.env.ASK ?? 'line').split(',') as Assignment[]) {
    let made = 0, out = 0, never = 0, epa = 0; const xs: number[] = [];
    for (let i = 0; i < N; i++) {
      const x: Snap = { play, part: part as Snap['part'], defense: 'zone', sit: { down: 3, distance: 4, yardsToGoal: 60 }, seed: 830_000_000 + i }, c = snapConfig(x);
      let s = lineUpSnap(x), over: number | null = null;
      const team = new Team(c, x.sit, L ? Object.fromEntries(s.disks.map((d) => [d.id, { ask, wander: 0, learns: false, mind: (m: MatchupId, side: Side) => L[m]?.[side] ?? null }])) : {}, x.seed), rb = s.disks.find((d) => d.role === 'RB')!.id;
      s = step(s, [...team.take(s), { type: 'snap' }], c);
      for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { s = step(s, team.orders(s), c); const b = s.disks.find((d) => d.id === rb)!; if (over === null && s.yac?.carrierId === rb && b.pos.y >= s.losY) over = b.pos.x - s.spotX; }
      const o = outcomeOf(s, x.sit); made += o.yards >= 4 && !o.turnover ? 1 : 0; out += o.how === 'out of bounds' ? 1 : 0; epa += o.epa; if (over === null) never++; else xs.push(over);
    }
    xs.sort((p, q) => p - q);
    row += ` | ${part} ${play} ${ask}: made ${Math.round((100 * made) / N)}% crosses ${xs.length ? xs[xs.length >> 1]!.toFixed(1) : '-'} (never ${Math.round((100 * never) / N)}%) oob ${Math.round((100 * out) / N)}% ${(epa / N).toFixed(2)}`;
  }
  console.log(row);
}
