import { appendFileSync, readFileSync } from 'node:fs';
import { it } from 'vitest';
import { DEFAULT_PLAYS, RECEIVER_SLOTS, applyPlay, deepMerge, fieldGoal, fourthDownCall, resolveConfig, slotsOf, type DeepPartial, type LayeredConfig, type PlayDef, type PlayerInput, type PlayState, type ReceiverSlot } from '../../../engine/src';
import { newGame, type GameState } from '../../../src/game';
import { DEFAULT_AD_IDEAS } from '../../../src/game/next/ad_ideas';
import { AdMemory } from '../../../src/game/next/ad_plan';
import { base } from '../../game/difficulty_harness';
import { addSnap, emptyTally, featureLayers, playSnap, row, snapOf, type CellSpec, type Tally } from './measure';
import { READER, type PassHabit, type Person } from './person';

/**
 * The passing hunt over whole games (docs/away/lanes/B1.md): one habit on every snap of a game, against the defense as it learns
 * (`AdMemory`), at Pro with every ready feature on. Every play, receiver, throw time, hot route and pocket drift; the best are kept
 * round by round and every round is new snaps, so a lucky one falls out. Ranked by expected points a snap.
 * `ROUNDS=40:200,120:40,400:10` (snaps : how many go on). `SET=plays|hot|drift|all`, `SHARD=i/n`, `IDEAS=1`: they also draw up answers
 * between drives. `OUT=file` keeps every row; `FROM=file` takes the habits of an earlier OUT (`TOP=n` of its best) instead of the set.
 * `OVER='{...}'`: a config to try on every snap.
 * `GAMES=n HABITS='[...]'`: real drives instead, scored in points a drive.
 * `FILM=off`: their practice sees only the play as called and the throw. `npm run tune -- test/realism/next/pass_hunt`.
 */
interface Habit { play: string; /** Said once the ball is up. */ call?: Person['catchCall']; pass: PassHabit; hot?: Partial<Record<ReceiverSlot, string>>; /** Not one habit but several, one drawn each snap (this one among them), so there is no one spot to sit on. */ mix?: Habit[]; }
const env: Record<string, string | undefined> = process.env;
const FEATURES = env['FEATURES'] ?? 'ready', SEED = Number(env['SEED'] ?? 6101), GAME = 40, DRIVE = 6;
const OVER = JSON.parse(env['OVER'] ?? '{}') as DeepPartial<LayeredConfig>;
const TIMES = [400, 700, 1000, 1400, 1900, 2500, 3200], HOT_TIMES = [700, 1100, 1600, 2200, 3000];

const added = (resolveConfig(base, ...featureLayers(FEATURES)).next as unknown as { pb: { entries: PlayDef[] } }).pb.entries;
const PLAYS: PlayDef[] = [...DEFAULT_PLAYS.entries, ...(FEATURES === 'ready' ? added : [])].filter((p) => p.type === 'pass');
const ROUTES = base.routes.entries.map((r) => r.id);
const nameOf = (h: Habit): string => `${h.mix ? `mix of ${h.mix.length + 1}: ` : ''}${h.call ? `(${h.call}) ` : ''}` + `${h.play}${h.hot ? `[${Object.entries(h.hot).map(([s, r]) => `${s}=${r}`).join(' ')}]` : ''} ${h.pass.kind === 'rote' ? `${h.pass.slot}@${h.pass.atMs}${h.pass.bullet ? ' bullet' : ''}${h.pass.drift ? ` drift ${h.pass.drift.x},${h.pass.drift.y} ${h.pass.drift.ms}` : ''}${h.pass.off ? ` off ${h.pass.off.x},${h.pass.off.y}` : ''}${h.pass.pumpMs !== undefined ? ` pump ${h.pass.pumpMs}` : ''}` : Object.values(h.pass).join(' ')}`;

const SETS: Record<string, () => Habit[]> = {
  plays: () => PLAYS.flatMap((p): Habit[] => [{ play: p.id, pass: READER }, ...RECEIVER_SLOTS.flatMap((slot) => TIMES.flatMap((atMs): Habit[] => [false, true].map((bullet) => ({ play: p.id, pass: { kind: 'rote', slot, atMs, ...(bullet ? { bullet } : {}) } }))))]),
  hot: () => ['stick', 'fourVerticals'].flatMap((play) => RECEIVER_SLOTS.flatMap((slot) => ROUTES.flatMap((r) => HOT_TIMES.map((atMs): Habit => ({ play, hot: { [slot]: r }, pass: { kind: 'rote', slot, atMs } }))))),
  drift: () => PLAYS.flatMap((p) => RECEIVER_SLOTS.flatMap((slot) => [[1, 0], [-1, 0], [0, -1], [0.7, -0.7], [-0.7, -0.7]].flatMap(([x, y]) => [1400, 2200, 3200].map((atMs): Habit => ({ play: p.id, pass: { kind: 'rote', slot, atMs, drift: { x: x!, y: y!, ms: atMs - 300 } } }))))),
};

/** The hot routes, said at the line, each to the man at that spot (a man already on the route is left alone). */
const lineCalls = (h: Habit) => (s: PlayState): PlayerInput[] => {
  const slots = slotsOf(s);
  return Object.entries(h.hot ?? {}).flatMap(([slot, routeId]): PlayerInput[] => { const id = Object.keys(slots).find((k) => slots[k] === slot); return id ? [{ type: 'setRoute', diskId: id, routeId }] : []; });
};
/** What the engine took from you, tick by tick, as the screen hands it to their film. */
const taken = (inputs: PlayerInput[][]): { tick: number; input: PlayerInput }[] | undefined => (env['FILM'] === 'off' ? undefined : inputs.flatMap((x, tick) => x.map((input) => ({ tick, input }))));
const merge = (ls: readonly DeepPartial<LayeredConfig>[]): DeepPartial<LayeredConfig> => ls.reduce<DeepPartial<LayeredConfig>>((a, l) => deepMerge(a, l), {});
const specOf = (h: Habit): CellSpec & { person: Person } => ({ playId: h.play, type: 'pass', person: { id: nameOf(h), pass: h.pass, carry: { kind: 'thumb' }, ...(h.call ? { catchCall: h.call } : {}) }, features: FEATURES, extra: OVER, ...(h.hot ? { atLine: lineCalls(h) } : {}) });

/** The habit for a snap: the one, or one of the mix by the snap's own number. */
const turn = (h: Habit, i: number): Habit => (h.mix ? [h, ...h.mix][(Math.imul(i ^ 0x5bd1e995, 2654435761) >>> 9) % (h.mix.length + 1)]! : h);

/** `games` whole games of one habit, from game `from`: each starts on a blank film. */
function playGames(h: Habit, games: number, from: number, ideas: boolean, quarters?: Tally[]): Tally {
  const t = emptyTally();
  for (let g = from; g < from + games; g++) {
    const mem = new AdMemory({ ...DEFAULT_AD_IDEAS, enabled: ideas });
    for (let k = 0; k < GAME; k++) {
      const i = 40_000 + g * 100 + k, now = turn(h, i), spec = specOf(now);
      const c = mem.lineUp<CellSpec>(spec, (x) => snapOf(x, i, SEED).n, base, (call, ls) => ({ ...spec, ...(call ? { coverage: call.coverage, blitzers: call.blitzers } : {}), extra: merge([OVER, ...ls]) }));
      const r = playSnap(c, i, SEED);
      addSnap(t, i, r);
      if (quarters) addSnap(quarters[Math.floor((k * quarters.length) / GAME)]!, i, r);
      mem.saw(r.end, r.events, snapOf(c, i, SEED).n, now.play, taken(r.inputs));
      if (ideas && k % DRIVE === DRIVE - 1) for (const _ of mem.practice(SEED + g)!) void _;
    }
  }
  return t;
}

const DRIVES = 10, FIELD_GOAL = 3;
/**
 * A real game's worth of your drives, `DRIVES` from your own 25, chains and all: the engine's fourth-down rule kicks or goes, and the
 * defense learns and (with `ideas`) practices when a drive ends. Points for each game, and what each drive came to.
 */
function playDrives(h: Habit, game: number, ideas: boolean): { points: number; snaps: number; yards: number; ends: Record<string, number> } {
  const mem = new AdMemory({ ...DEFAULT_AD_IDEAS, enabled: ideas }), out = { points: 0, snaps: 0, yards: 0, ends: {} as Record<string, number> };
  let g: GameState = newGame((SEED * 7919 + game * 104_729) >>> 0, base);
  const end = (how: string, points = 0): void => { out.points += points; out.ends[how] = (out.ends[how] ?? 0) + 1; };
  for (let d = 0; d < DRIVES; d++) {
    g = { ...g, over: false, series: { ...g.series, drive: { ...g.series.drive, offense: 0, down: 1, distance: 10, yardsToGoal: 75, plays: 0 } } };
    for (let k = 0; k < 40; k++) {
      const now = turn(h, game * 1000 + d * 40 + k), from: CellSpec = { ...specOf(now), at: g };
      const c = mem.lineUp<CellSpec>(from, (x) => snapOf(x, 0, SEED).n, base, (call, ls) => ({ ...from, ...(call ? { coverage: call.coverage, blitzers: call.blitzers } : {}), extra: merge([OVER, ...ls]) }));
      if (g.series.drive.down === 4) {
        const n = snapOf(c, 0, SEED).n, call = fourthDownCall(g.series, n.config);
        if (call === 'punt') { end('punt'); break; }
        if (call === 'fieldGoal') { const good = fieldGoal(g.series, n.config, n.setup.seed).kick.good; end(good ? 'field goal' : 'missed', good ? FIELD_GOAL : 0); break; }
      }
      const r = playSnap(c, 0, SEED), after = applyPlay(g.series, r.end, r.config, r.events), how = after.last?.outcome ?? 'continue';
      mem.saw(r.end, r.events, snapOf(c, 0, SEED).n, now.play, taken(r.inputs));
      out.snaps++;
      out.yards += r.end.result!.yards;
      g = { ...g, series: after };
      if (after.drive.offense !== 0 || how === 'touchdown') { end(how, how === 'touchdown' ? 7 : how === 'safety' ? -2 : 0); break; }
    }
    if (ideas) for (const _ of mem.practice(SEED + game)!) void _;
  }
  return out;
}

it.runIf(env['GAMES'])('passing habits on real drives', { timeout: 7_200_000 }, () => {
  const games = Number(env['GAMES']), habits = JSON.parse(env['HABITS'] ?? '[]') as Habit[], [shard, of] = (env['SHARD'] ?? '0/1').split('/').map(Number) as [number, number];
  for (const h of habits.filter((_, k) => k % of === shard)) {
    const all = Array.from({ length: games }, (_, g) => playDrives(h, Number(env['GAMES_FROM'] ?? 0) + g, !!env['IDEAS'])), pts = all.map((x) => x.points / DRIVES), mean = pts.reduce((a, b) => a + b, 0) / games;
    const se = Math.sqrt(pts.reduce((a, b) => a + (b - mean) ** 2, 0) / games / games), ends: Record<string, number> = {}, snaps = all.reduce((a, x) => a + x.snaps, 0);
    for (const x of all) for (const [k, v] of Object.entries(x.ends)) ends[k] = (ends[k] ?? 0) + v;
    console.log(`${nameOf(h).padEnd(40)} ${mean.toFixed(2)} ±${se.toFixed(2)} points a drive over ${games} games, ${(all.reduce((a, x) => a + x.yards, 0) / snaps).toFixed(1)} yd a snap (${snaps}), ${Object.entries(ends).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((100 * v) / games / DRIVES).toFixed(0)}%`).join(', ')}`);
  }
});

it.runIf(!env['GAMES'])('passing habits over whole games', { timeout: 7_200_000 }, () => {
  const [shard, of] = (env['SHARD'] ?? '0/1').split('/').map(Number) as [number, number];
  const rounds = (env['ROUNDS'] ?? '40:200,120:40,400:10').split(',').map((r) => r.split(':').map(Number) as [number, number]);
  const mean = (t: Tally): number => t.epa / t.n, ideas = !!env['IDEAS'];
  const which = env['SET'] ?? 'all';
  let live: Habit[] = env['HABITS'] ? (JSON.parse(env['HABITS']) as Habit[]) : env['FROM']
    ? readFileSync(env['FROM'], 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { h: Habit; epa: number; round: number }).filter((x) => x.round === Number(env['ROUND'] ?? 0)).sort((a, b) => b.epa - a.epa).slice(0, Number(env['TOP'] ?? 20)).map((x) => x.h)
    : (which === 'all' ? Object.values(SETS) : which.split(',').map((s) => SETS[s]!)).flatMap((f) => f());
  live = live.filter((_, k) => k % of === shard);
  let from = Number(env['GAMES_FROM'] ?? 0);
  rounds.forEach(([snaps, keep], round) => {
    const games = Math.max(1, Math.round(snaps / GAME)), t0 = performance.now();
    const got = live.map((h) => {
      const quarters = env['QUARTERS'] ? Array.from({ length: 4 }, emptyTally) : undefined, t = playGames(h, games, from, ideas, quarters);
      if (env['OUT']) appendFileSync(env['OUT'], `${JSON.stringify({ round, h, n: t.n, epa: mean(t), yds: t.yds / t.n })}\n`);
      return { h, t, quarters };
    }).sort((a, b) => mean(b.t) - mean(a.t));
    from += games;
    console.log([`round ${round + 1}: ${got.length} habits, ${games * GAME} snaps each, ${((performance.now() - t0) / got.length / games / GAME).toFixed(1)} ms a snap`, ...got.slice(0, 25).map((x) => `${row(nameOf(x.h), x.t)}${x.quarters ? `  by quarter ${x.quarters.map((q) => mean(q).toFixed(2)).join(' ')}` : ''}`)].join('\n'));
    live = got.slice(0, keep).map((x) => x.h);
  });
});
