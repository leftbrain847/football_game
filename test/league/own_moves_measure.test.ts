/** `LONG=1 GAMES=96`: how much of a back's record on a kind of move is him and how much is luck (docs/decisions/carrier_own_moves.md).
 * `PHYS='{"traction":0.4}'`: under those physics dials. */
import { it } from 'vitest';
import { deepMerge, DECISIONS, tendencyOf, type Tendencies } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, newSeason, playGame } from '../../src/league';
import { physicsLayer, type PhysicsValues } from '../../src/league/sandbox/physics';

it.runIf(process.env.LONG)('prints the spread between men against the spread luck alone gives', { timeout: 7_200_000 }, () => {
  const f = generateFranchise(Number(process.env.SEED ?? 2027)), season = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG), games = Number(process.env.GAMES ?? 96);
  const list = [];
  for (let w = 1; w <= season.schedule.weeks && list.length < games; w++) list.push(...weekGames(season.schedule, w));
  const half: Record<string, [number, number]>[][] = DECISIONS.moveWon.map(() => [{}, {}]);
  let points = 0, sacks = 0, moves = 0;
  list.slice(0, games).forEach((g, i) => {
    const r = playGame(f, g.home, g.away, gameSeed(f, season.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(physicsLayer(JSON.parse(process.env.PHYS ?? '{}') as PhysicsValues), { moves: { ai: { ev: { record: { enabled: true } } } } }) as never });
    points += r.score[0] + r.score[1];
    for (const line of Object.values(r.box.lines) as { sk?: number }[]) sacks += line.sk ?? 0;
    for (const [id, t] of Object.entries(r.learned ?? {}) as [string, Tendencies][]) DECISIONS.moveWon.forEach((_, k) => {
      const [n, won] = tendencyOf(t, 'moveWon', k);
      if (n) { const h = half[k]![i % 2]!; const o = (h[id] ??= [0, 0]); o[0] += n; o[1] += won / 100; moves += n; }
    });
  });
  console.log(`${games} games: ${(points / games).toFixed(1)} points, ${(sacks / games).toFixed(1)} sacks, ${(moves / games).toFixed(1)} moves`);
  // Odd games against even games: what the two halves of a man's record share is him, the rest is luck.
  const all: [number, number][] = [];
  DECISIONS.moveWon.forEach((kind, k) => {
    const [a, b] = half[k]!;
    let n = 0, won = 0;
    for (const h of [a!, b!]) for (const [t, x] of Object.values(h)) { n += t; won += x; }
    const mean = won / Math.max(1, n), rows: [number, number][] = [];
    for (const id of Object.keys(a!)) { const x = a![id]!, y = b![id]; if (y) { const m = Math.sqrt(x[0] * y[0]); rows.push([m, m * (x[1] / x[0] - mean) * (y[1] / y[0] - mean)]); } }
    all.push(...rows);
    console.log(`${kind}: ${n} sent, won ${(100 * mean).toFixed(1)} points over the odds given, between men ${spread(rows)}`);
  });
  console.log(`every kind: between men ${spread(all)}`);
});

/** The weighted variance between men and its standard error, from (weight, weight × product of a man's two halves). */
function spread(rows: readonly [number, number][]): string {
  const w = rows.reduce((t, r) => t + r[0], 0) || 1, v = rows.reduce((t, r) => t + r[1], 0) / w;
  return `${v.toFixed(5)} ± ${(Math.sqrt(rows.reduce((t, r) => t + (r[1] - r[0] * v) ** 2, 0)) / w).toFixed(5)} (variance, ${rows.length} men)`;
}
