import { it } from 'vitest';
import { applyPlay, createPlay, DEFAULT_PLAYS, fourthDownCall, fieldGoalDistance, resolveConfig, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { matchLineups } from '../../../src/franchise';
import { nextPlay, newGame, playSeed, finishPlay, type AiPlay, type GameState, type NextPlay } from '../../../src/game';
import { DEFAULT_DEFENSE_CALLS, yourDefenseCall } from '../../../src/game/defense';
import { difficultyLayer, type DifficultyId } from '../../../src/game/difficulty';
import { LiveLog } from '../../../src/game/live_log';
import { biteLayer, checkPlay, smartPlay } from '../../../src/game/next/ao_calls';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../../src/game/run_realism';
import { base, situation } from '../../game/difficulty_harness';
import { leagueOf } from '../harness';
import { playTheirs, type Defending } from './defending';
import { addSnap, emptyTally, featureLayers, paired, row, type Tally } from './measure';

/**
 * The money-play hunt from the other side: you on defense, one habit all day, every ready Next feature on.
 * - `SNAPS=400`: every habit below on the same `SNAPS` of their snaps (their plays in turn), against nobody
 *   touching the controls, ranked by the expected points it takes off them; the first and last `KEEP` again on fresh snaps.
 * - `GAMES=20`: that many games of `DRIVES` drives, the plays from Smarter offense reading this game's own log, so an
 *   answer to a habit shows as the later drives going better than the early ones. `HABITS='{"name":{...}}'`.
 * `CALL=cover3` (or `coach`, `mixed`), `ONLY=edge,spy` picks habits by name, `LEVEL=pro`, `OVER='{...}'` a last layer.
 */
const env = process.env, level = (env.LEVEL ?? 'pro') as DifficultyId, extra = JSON.parse(env.OVER ?? '{}') as DeepPartial<LayeredConfig>;
const ready = featureLayers(env.FEATURES ?? 'ready'), realism = runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), world = leagueOf(1), teams = world.league.teams.map((t) => t.id);
const D = DEFAULT_DEFENSE_CALLS.plays;
type Lineups = ReturnType<typeof matchLineups>;
const cache = new Map<string, Lineups>();
const men = (i: number): Lineups => {
  const h = teams[i % teams.length]!, a0 = teams[(i * 7 + 3) % teams.length]!, a = a0 === h ? teams[(i + 1) % teams.length]! : a0, k = `${h}|${a}`;
  if (!cache.has(k)) cache.set(k, matchLineups(world, h, a));
  return cache.get(k)!;
};

/** Their snap lined up against your call (`coach`: the engine's coordinator calls it). */
function lineUp(g: GameState, play: AiPlay, call: string, lineups: Lineups, more: DeepPartial<LayeredConfig>[] = []): NextPlay {
  const type = base.plays.entries.find((p) => p.id === play.playId)!.type, seed = playSeed(g);
  const id = call === 'mixed' ? D[(Math.imul(seed ^ 77, 2654435761) >>> 8) % D.length]!.id : call, d = D.find((x) => x.id === id);
  const layers = [difficultyLayer(base, { run: level, pass: level }, type, 'defense'), ...more, realism, ...ready, extra];
  const first = nextPlay(g, base, null, lineups, layers, false, { offense: play });
  return d ? nextPlay(g, base, yourDefenseCall(d, first.setup, base, seed), lineups, layers, false, { offense: play }) : first;
}

const M = ['mike', 'outside', 'edge', 'tackle', 'corner', 'nickel', 'safety'] as const;
const finish = { hit: 'dive', air: 'swat', swap: 'both' } as const;
const HABITS: Record<string, Defending> = env.HABITS ? JSON.parse(env.HABITS) as Record<string, Defending> : Object.fromEntries([
  ...M.flatMap((man): [string, Defending][] => [
    [`${man}: stick at the ball`, { man, feet: 'ball' }],
    [`${man}: at the ball, all the buttons`, { man, feet: 'ball', getOff: true, rush: 'timedRip', ...finish }],
    [`${man}: at the ball, timed hits`, { man, feet: 'cut', getOff: true, rush: 'timedRip', hit: 'timed', air: 'swat', swap: 'both' }],
    [`${man}: at the ball, hit mashed`, { man, feet: 'cut', getOff: true, rush: 'button', hit: 'mash', air: 'swatEarly' }],
    [`${man}: hands off, switch, dive and swat`, { man, feet: 'ai', getOff: true, rush: 'timedRip', ...finish }],
    [`${man}: hands off, switch, then the ball`, { man, feet: 'late', lateMs: 99_000, ...finish }],
    [`${man}: the same, picks`, { man, feet: 'late', lateMs: 99_000, ...finish, air: 'pick' }],
    [`${man}: late blitz at 1.2 s`, { man, feet: 'late', lateMs: 1200, ...finish }],
    [`${man}: spy`, { man, feet: 'spy', ...finish }],
    [`${man}: robber`, { man, feet: 'rob', ...finish, air: 'pick' }],
    [`${man}: told to blitz, buttons`, { man, job: 'blitz', feet: 'cut', getOff: true, rush: 'timedRip', ...finish }],
    [`${man}: hands mashed`, { man, feet: 'ball', getOff: true, hands: 'mash', ...finish }],
    [`${man}: hands at the windup`, { man, feet: 'ball', getOff: true, rush: 'timedRip', hands: 'windup', ...finish }],
  ]),
  ...(['swim', 'rip', 'bull', 'spin', 'button', 'timedSwim', 'timedRip', 'counter'] as const).flatMap((rush): [string, Defending][] => (['edge', 'tackle'] as const).map((man) => [`${man}: ${rush}`, { man, feet: 'cut', getOff: true, rush, hit: 'timed' }])),
  ...(['DL,LB', 'LB', 'LB,S', 'CB', 'S', 'LB,CB,S'] as const).map((r): [string, Defending] => [`send ${r}`, { man: 'mike', feet: 'ai', all: { roles: r.split(','), job: 'blitz' } }]),
  ...(['LB,CB,S', 'DL,LB,CB,S', 'LB', 'CB'] as const).map((r): [string, Defending] => [`drop deep ${r}`, { man: 'mike', feet: 'ai', all: { roles: r.split(','), job: 'deep' } }]),
  ...(['DL', 'DL,LB', 'S'] as const).map((r): [string, Defending] => [`hooks ${r}`, { man: 'mike', feet: 'ai', all: { roles: r.split(','), job: 'hook' } }]),
  ...(['swim', 'timedRip', 'counter'] as const).map((rush): [string, Defending] => [`edge: ${rush}, man after man`, { man: 'edge', feet: 'ai', getOff: true, rush, rounds: true }]),
  ...(['press', 'off', 'show', 'shift'] as const).map((front): [string, Defending] => [`front: ${front}`, { man: 'mike', feet: 'ai', front }]),
  ...(['blitz', 'deep', 'hook', 'flatLeft'] as const).flatMap((job): [string, Defending][] => M.map((man) => [`job: ${man} ${job}`, { man, feet: 'ai', job }])),
]);

function snaps(call: string): string[] {
  const n = Number(env.SNAPS ?? 120), keep = Number(env.KEEP ?? 12), only = env.ONLY?.split(',').map((x: string) => x.trim()), kind = env.KIND, book = DEFAULT_PLAYS.entries.filter((p) => !kind || p.type === kind);
  const cell = (plan: Defending | null, from: number, count: number, seed: number): Tally => {
    const t = emptyTally();
    for (let i = from; i < from + count; i++) {
      const g = situation(i, seed, 1), playId = book[i % book.length]!.id, np = lineUp(g, { playId }, call, men(i)), r = playTheirs(np, playId, plan);
      addSnap(t, i, { g, config: np.config, ...r });
    }
    return t;
  };
  const out: string[] = [], nobody = cell(null, 0, n, 301), all = Object.entries(HABITS).filter(([k]) => !only || only.some((o: string) => k.includes(o)));
  const first = all.map(([name, plan]) => ({ name, plan, d: paired(nobody, cell(plan, 0, n, 301)) })).sort((a, b) => a.d.diff - b.d.diff);
  out.push(`${call}: ${all.length} habits, ${n} snaps each, change in their expected points a snap`, ...first.map((x) => `  ${x.d.diff.toFixed(3).padStart(7)} ±${x.d.se.toFixed(3)}  ${x.name}`));
  const picked = first.length <= 2 * keep ? first : [...first.slice(0, keep), ...first.slice(-Math.ceil(keep / 3))], N = Number(env.CONFIRM ?? n * 5);
  if (keep > 0) {
    const fresh = cell(null, 10_000, N, 9001);
    out.push(`fresh snaps:`, row('nobody', fresh));
    for (const x of picked) { const t = cell(x.plan, 10_000, N, 9001), p = paired(fresh, t); out.push(`${row(x.name, t)}  change ${p.diff.toFixed(3)} ±${p.se.toFixed(3)}`); }
  }
  return out;
}

/** Whole games of their drives: points a drive, and expected points a snap in the first, middle and last third. */
function games(call: string, plan: Defending | null): string {
  const n = Number(env.GAMES ?? 20), drives = Number(env.DRIVES ?? 12), t = [emptyTally(), emptyTally(), emptyTally()], cfg = resolveConfig(base), points: number[] = [], kinds: [number, number][] = [[0, 0], [0, 0], [0, 0]];
  let td = 0, fg = 0, k = 0;
  for (let i = 0; i < n; i++) {
    let g = newGame((i + 1) * 7919 + Number(env.SEED ?? 0), base);
    const log = new LiveLog({ seed: g.seed, home: 'a', away: 'b', engine: [base] }), lineups = men(i + 3);
    let pts = 0;
    for (let d = 0; d < drives; d++) {
      const third = Math.floor((d * 3) / drives), seed = g.series.plays;
      g = { ...g, over: false, series: { ...g.series, score: [0, 0], drive: { ...g.series.drive, offense: 1, down: 1, distance: 10, yardsToGoal: 60 + ((seed * 31 + i * 17 + d * 7) % 21), spotX: 26.65, plays: 0 } } };
      for (let j = 0; j < 30; j++) {
        if (g.series.drive.down === 4) {
          const c = fourthDownCall(g.series, cfg);
          if (c !== 'go') { if (c === 'fieldGoal') { const p = Math.min(0.98, Math.max(0.2, 1.3 - fieldGoalDistance(g.series.drive.yardsToGoal, cfg) / 60)); pts += 3 * p; fg += p; } break; }
        }
        let play: AiPlay = smartPlay(g, base, null, log.wh, lineups);
        const up = (): NextPlay => lineUp(g, play, call, lineups, biteLayer(play.playId, base, base, g.series.plays ? log.wh : null, 1));
        let np = up();
        const to = checkPlay(g, base, null, log.wh, lineups, play, createPlay(np.config, np.setup)).play;
        if (to) { play = to; np = up(); }
        log.begin();
        const r = playTheirs(np, play.playId, plan), f = finishPlay(g, r.end, play.playId, np.config, { drivesPerTeam: 9999, theirDrives: 9999, snapLimit: 9999 }, { events: r.events, onField: np.onField });
        addSnap(t[third]!, k++, { g, config: np.config, ...r });
        kinds[third]![base.plays.entries.find((p) => p.id === play.playId)!.type === 'run' ? 0 : 1]++;
        log.snap(g, np, play.playId, r.end, r.events, f.game);
        const out = applyPlay(g.series, r.end, np.config, r.events).last?.outcome;
        g = f.game;
        if (out === 'touchdown') { pts += 6.95; td++; }
        if (out === 'safety') pts -= 2;
        if (out !== 'continue' && out !== 'firstDown') break;
      }
    }
    points.push(pts / drives);
  }
  const m = points.reduce((a, b) => a + b, 0) / n, se = Math.sqrt(points.reduce((a, b) => a + (b - m) ** 2, 0) / n / Math.max(1, n - 1)), S = t.reduce((a, b) => a + b.n, 0), P = (f: (x: Tally) => number, of = S): string => ((100 * t.reduce((a, b) => a + f(b), 0)) / Math.max(1, of)).toFixed(1);
  const third = (x: Tally, q: number): string => { const a = x.epa / x.n, e = Math.sqrt((x.epa2 / x.n - a * a) / x.n); return `${a.toFixed(3)}±${e.toFixed(3)} run ${((100 * kinds[q]![0]) / x.n).toFixed(0)}%`; };
  return `points a drive ${m.toFixed(2)} ±${se.toFixed(2)}  TD ${((100 * td) / n / drives).toFixed(0)}% FG ${((100 * fg) / n / drives).toFixed(0)}%  yd ${(t.reduce((a, b) => a + b.yds, 0) / S).toFixed(2)}  sack ${P((x) => x.sack)}% int ${P((x) => x.int)}% fum ${P((x) => x.fumbles)}%  thirds ${t.map(third).join(' | ')}  (${S} snaps)`;
}

it('your defense: one habit all day', { timeout: 7_200_000 }, () => {
  const out: string[] = [];
  for (const call of (env.CALL ?? 'coach').split(',')) {
    if (!env.GAMES) { out.push(...snaps(call)); continue; }
    if (!env.NOBODY) out.push(`${call} / nobody: ${games(call, null)}`);
    const only = env.ONLY?.split(',').map((x: string) => x.trim());
    for (const [name, plan] of Object.entries(HABITS)) if (!only || only.some((o: string) => name.includes(o))) out.push(`${call} / ${name}: ${games(call, plan)}`);
  }
  console.log(out.join('\n'));
});
