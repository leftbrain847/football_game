/**
 * Lane R4: passer v distance and pressure (docs/decisions/learned_matchups.md). One passer, one rusher. The passer is asked
 * to complete it to his man at a distance, the rusher to get to him first. His man runs his route and the defender on him
 * covers him as in any game: neither is learning here (that is the coverage drill). The rusher is held up at the line for a
 * while, nobody knows how long, and the passer has a clock he knows, so the ball has to go sooner or later either way.
 * What each man can do and see is `passer_mind.ts`. `back` is the passer, `tackler` the rusher, as in every drill.
 */
import { DEFAULT_GAME_CONFIG, applyPresnapInputs, createPlay, nextFloat, resolveConfig, step, type Body, type DeepPartial, type LayeredConfig, type PathDef, type PlayState, type Ratings, type ResolvedConfig, type StepInput, type Stone, type Vec } from '../../../../engine/src';
import type { Drill, Man, Men } from '../drill';
import { engineLayers } from '../layers';
import type { Range } from '../matchup';
import { GOALS, drawSituation, epaOf, goalSituation, madeIt, situationWords, type Situation } from '../situation';
import { PASSER_OPTIONS, PASS_BODIES, PASS_RATINGS, PASS_ROWS, PASS_SEEN, RUSHER_OPTIONS, castOf, holding, openPass, passOrders, seePass, type Cast } from './passer_mind';

export const PASSER_SETUP = {
  playId: 'learned_passer',
  rating: { lo: 15, hi: 95 } as Range,
  /** The rusher starts up to this far to either side of the ball; the man who held him up stands this far outside him. */
  rusherSideYds: 6, blockerYds: 2,
  /** The clock on the passer, s: this much, plus this much a yard of the throw asked for; drawn in steps. */
  clock: { from: 1.75, fromPerYd: 0.07, to: 3.25, toPerYd: 0.12, stepS: 0.25 },
  /** The rusher is free after a drawn share of the clock, up to this much: past 1 he never gets there. */
  freeUpTo: 1.2,
  /** His man's split from the ball, and how far off and to the side the defender on him starts. */
  split: { lo: 6, hi: 20 } as Range, cushion: { lo: 1, hi: 8 } as Range, shade: { lo: -1.5, hi: 1.5 } as Range,
  /** A route breaks this far past the line to gain, and never shorter than this. */
  breakPast: 2, leastBreak: 4,
  /** The straight and deep routes only come up when the line is this far off. */
  deepFrom: 10,
};
const C = PASSER_SETUP;
const IDS = { passer: 'o0', target: 'o1', blocker: 'o2', rusher: 'd0', cover: 'd1' } as const;

/** His man's routes for a distance. They start a yard behind the line. */
const routes = (yards: number): PathDef[] => {
  const deep = Math.max(C.leastBreak, yards + C.breakPast) + 1;
  const all: [string, PathDef['end'], PathDef['waypoints']][] = [
    ['hitch', 'stop', [{ dx: 0, dy: deep + 1 }, { dx: -1, dy: deep, speed: 0.4 }]],
    ['out', 'continue', [{ dx: 0, dy: deep }, { dx: 14, dy: deep + 0.5 }]],
    ['in', 'continue', [{ dx: 0, dy: deep }, { dx: -26, dy: deep + 1 }]],
    ['post', 'continue', [{ dx: 0, dy: Math.max(4, deep - 6) }, { dx: -10, dy: deep + 14 }]],
    ['go', 'continue', [{ dx: 0, dy: deep + 25 }]],
  ];
  return all.slice(0, yards >= C.deepFrom ? 5 : 3).map(([id, end, waypoints]) => ({ id: `learned_${id}`, label: id, mirror: true, end, waypoints }));
};

const made = new Map<string, ResolvedConfig>();
function configOf(sit: Situation): ResolvedConfig {
  const ms = Math.round((sit.ask ?? 3) * 1000), key = `${sit.distance}|${ms}`;
  let config = made.get(key);
  if (!config) {
    const layer: DeepPartial<LayeredConfig> = {
      routes: { entries: [...DEFAULT_GAME_CONFIG.routes.entries, ...routes(sit.distance)] },
      formation: { offenseCount: 3, defenseCount: 2, lineCount: 1, defensePackageId: null, receiverRoles: ['WR'], defenseBands: [{ depthYds: 2, weight: 1 }] },
      qb: { policy: 'player' },
      defense: { coverage: 'man' },
      // A catch ends it: what he does with the ball is another matchup.
      yac: { enabled: false },
      sim: { pocketTimerMs: ms, maxPlayDurationMs: ms + 2500 },
    };
    made.set(key, (config = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), layer)));
  }
  return config;
}

const lerp = (u: number, r: Range): number => r.lo + u * (r.hi - r.lo);
/** Numbers for a seed, in [0, 1). `salt`: a stream of its own. */
function roll(seed: number, salt: number): () => number {
  let rng = (Math.imul(seed ^ salt, 0x9e3779b1)) >>> 0;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  u();
  return u;
}
function man(u: () => number, keys: readonly (keyof Ratings)[], b?: { heightIn: Range; weightLb: Range }): Man {
  const ratings: Partial<Ratings> = {};
  for (const k of keys) ratings[k] = Math.round(lerp(u(), C.rating));
  const body: Body = b ? { heightIn: Math.round(lerp(u(), b.heightIn)), weightLb: Math.round(lerp(u(), b.weightLb)) } : { heightIn: 73, weightLb: 200 };
  return { ratings, body };
}

/** Who is who on the field. */
export const castIn = (s: PlayState, men: Men): Cast => castOf(s, men.back, s.disks.find((d) => d.side === 'offense' && d.role === 'WR')!.id, men.tackler);

export interface PassEnd { how: 'caught' | 'incomplete' | 'picked' | 'sack' | 'away' | 'time' | 'live'; yards: number; lost: boolean }
/** How it ended. Out of time with the ball in his hand is as good as a sack where he stands. */
export function passEnd(s: PlayState, passer: string): PassEnd {
  const x = s.result, back = (): number => Math.min(0, s.disks.find((d) => d.id === passer)!.pos.y - s.losY);
  if (!x) return { how: 'live', yards: 0, lost: false };
  if (x.reason === 'sack') return { how: 'sack', yards: back(), lost: false };
  if (x.reason === 'pocketExpired' || x.reason === 'timeout') return { how: 'time', yards: back(), lost: false };
  if (x.reason === 'throwaway') return { how: 'away', yards: 0, lost: false };
  if (x.kind === 'receiverWins') return { how: 'caught', yards: x.yards, lost: false };
  if (x.kind === 'defenderWins') return { how: 'picked', yards: s.ball.status === 'dead' ? s.ball.pos.y - s.losY : 0, lost: true };
  return { how: 'incomplete', yards: 0, lost: false };
}

const HEAD: Record<PassEnd['how'], string> = { caught: 'Complete', incomplete: 'Incomplete', picked: 'Picked off', sack: 'Got to him', away: 'Thrown away', time: 'Out of time', live: '' };

export const PASSER: Drill | null = {
  id: 'learned_passer',
  playId: C.playId,
  words: {
    title: 'Passer v pressure',
    tile: 'Passer v pressure',
    man: { back: 'Passer', tackler: 'Rusher' },
    job: { back: 'Complete it past the line', tackler: 'Get to him first' },
    chance: { back: 'Chance he completes it if he…', tackler: 'Chance he gets there if he…' },
    seat: { back: 'Pass', tackler: 'Rush' },
    hint: { back: 'Steer · tap your man to throw', tackler: 'Steer · the button dives' },
    goal: 'Yards to the line',
    tally: (m, of) => `completed ${m} of ${of}`,
    curve: 'Completed it',
    who: { back: 'passer', tackler: 'rusher' },
    sit: (s) => `${situationWords(s)}${s.ask ? ` · ${s.ask} s to throw` : ''}`,
  },
  options: { back: PASSER_OPTIONS, tackler: RUSHER_OPTIONS },
  rows: PASS_ROWS,
  goals: GOALS,
  goal: goalSituation,
  draw(seed, sit) {
    const u = roll(seed, 0x3c6ef372), at = sit ?? drawSituation(seed), K = C.clock, from = K.from + K.fromPerYd * at.distance, to = K.to + K.toPerYd * at.distance;
    const ask = at.ask ?? Math.round((from + u() * (to - from)) / K.stepS) * K.stepS;
    return { pair: { back: man(u, PASS_RATINGS.passer, PASS_BODIES.passer), tackler: man(u, PASS_RATINGS.rusher, PASS_BODIES.rusher) }, sit: { ...at, ask } };
  },
  config: configOf,
  setup(_config, seed, { pair, sit }) {
    const u = roll(seed, 0x1b873593), target = man(u, PASS_RATINGS.target), cover = man(u, PASS_RATINGS.cover);
    return {
      down: sit.down, distance: sit.distance, yardsToGoal: sit.yardsToGoal, seed: seed >>> 0,
      ratings: { [IDS.passer]: pair.back.ratings, [IDS.rusher]: pair.tackler.ratings, [IDS.target]: target.ratings, [IDS.cover]: cover.ratings },
      bodies: { [IDS.passer]: pair.back.body, [IDS.rusher]: pair.tackler.body, [IDS.target]: target.body, [IDS.cover]: cover.body },
    };
  },
  lineUp(config, setup) {
    const u = roll(setup.seed, 0x52dce729), s = createPlay(config, setup), W = config.sport.field.widthYds, x = s.spotX;
    const side = u() < 0.5 ? -1 : 1, rx = Math.min(W - 3, Math.max(3, x + side * lerp(u(), C.split))), rushX = x + (u() * 2 - 1) * C.rusherSideYds, out = rushX < x ? -1 : 1;
    const spot: Record<string, Vec> = {
      [IDS.passer]: { x, y: s.losY - 5 }, [IDS.target]: { x: rx, y: s.losY - 1 }, [IDS.blocker]: { x: rushX + out * C.blockerYds, y: s.losY - 1 },
      [IDS.rusher]: { x: rushX, y: s.losY + 1 }, [IDS.cover]: { x: rx + lerp(u(), C.shade), y: s.losY + lerp(u(), C.cushion) },
    };
    const free = Math.round((u() * C.freeUpTo * config.sim.pocketTimerMs) / 50) * 50;
    const ids = config.routes.entries.filter((e) => e.id.startsWith('learned_')).map((e) => e.id), route = ids[Math.min(ids.length - 1, Math.floor(u() * ids.length))]!;
    const disks = s.disks.map((d): Stone => ({
      ...d, role: d.id === IDS.rusher ? 'DL' : d.id === IDS.cover ? 'CB' : d.role, pos: { ...spot[d.id]! }, home: { ...spot[d.id]! },
      // Held up at the line: he can't come, or bring anyone down, until then.
      ...(d.id === IDS.rusher ? { stunUntilMs: s.timeMs + free } : {}),
    }));
    const taken: StepInput[] = [IDS.passer, IDS.rusher, IDS.blocker].map((id) => ({ type: 'mind', id }));
    return step(applyPresnapInputs({ ...s, disks }, [{ type: 'setRoute', diskId: IDS.target, routeId: route }], config).state, taken, config);
  },
  men: () => ({ back: IDS.passer, tackler: IDS.rusher }),
  seen: PASS_SEEN,
  strength: false,
  see: (s, scene, side, men, out, at) => seePass(s, scene.config, scene.sit, side, castIn(s, men), out, at),
  open: (s, scene, side, men) => openPass(s, scene.config, side, castIn(s, men)),
  inputs: (s, scene, side, option, men) => passOrders(s, scene.config, side, option, castIn(s, men)),
  live: (s) => holding(s, IDS.passer),
  read: () => 0,
  job(s, sit, side, men) {
    const e = passEnd(s, men.back);
    return side === 'back' ? (e.how === 'caught' && madeIt(sit, e.yards) ? 1 : 0) : e.how === 'sack' ? 1 : 0;
  },
  epa(s, sit, men) { const e = passEnd(s, men.back); return s.result ? epaOf(sit, e.yards, e.lost) : 0; },
  tell(s, sit, men) {
    const e = passEnd(s, men.back), ok = e.how === 'caught' && madeIt(sit, e.yards), n = Math.round(e.yards);
    return { made: ok, yards: e.yards, headline: e.how === 'caught' && !ok ? 'Caught short of the line' : HEAD[e.how], detail: `${n} yard${Math.abs(n) === 1 ? '' : 's'}` };
  },
};
