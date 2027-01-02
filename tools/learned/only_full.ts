/**
 * Is a man held fully to his job better at it when all his practice is on Full, instead of a fifth of it? Trains a
 * drill on Full alone and plays it against the shipped file's men, everyone on Full. DRILL=coverage SEED=1 REPS=20000 N=400
 */
import { DRILLS } from '../../src/game/learned/drills';
import { brainDriver, playRep } from '../../src/game/learned/rep';
import { COACH, Coach, mindOf, readStages } from '../../src/game/learned/session';
import { lessonAt } from '../../src/game/learned/training';
import type { Net } from '../../src/game/learned/net';
const env = (k: string, v: string): string => process.env[k] ?? v;
const d = DRILLS.find((x) => x.id === env('DRILL', 'coverage'))!, N = Number(env('N', '400')), asks = { back: 'line', tackler: 'line' } as const;
const file = await d.trained!(), st = readStages((file as { default?: unknown }).default ?? file, d).find((s) => s.reps === 20_000)!;
const ship = { back: mindOf(st.back, 'back', d)!, tackler: mindOf(st.tackler, 'tackler', d)! };
const C = new Coach(Number(env('SEED', '1')), null, COACH, d);
C.ask(asks); C.plan = () => ({ sit: lessonAt(C.reps, d).sit, asks: { ...asks } });
const rate = (b: Net, t: Net): number => { let m = 0; for (let i = 0; i < N; i++) { const s = 920_000_000 + i, r = d.draw(s, null), x = playRep(s, r, (c) => ({ back: brainDriver(b, c, s), tackler: brainDriver(t, c, s) }), asks, d); m += d.tell(x.state, r.sit, d.men(x.state)).made ? 1 : 0; } return Math.round((100 * m) / N); };
console.log(d.id, 'seed', C.seed, 'shipped v shipped', rate(ship.back, ship.tackler));
for (const at of [4000, 20_000]) { if (at > Number(env('REPS', '20000'))) break; C.left = at - C.reps; C.run(() => false); const n = C.nets; console.log(d.id, 'seed', C.seed, 'Full only', at, '| his offense v shipped', rate(n.back, ship.tackler), '| shipped offense v his defense', rate(ship.back, n.tackler), '| both', rate(n.back, n.tackler)); }
