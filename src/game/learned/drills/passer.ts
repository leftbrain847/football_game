/**
 * Lane R4: passer v distance and pressure (docs/decisions/learned_matchups.md). One passer, one rusher. The passer is asked
 * to complete it to his man at a distance, the rusher to stop that, by getting to him first or hurrying him. His man runs his route and the defender on him
 * covers him as in any game: neither is learning here (that is the coverage drill). The rusher is held up at the line for a
 * while, nobody knows how long, and the passer has a clock he knows, so the ball has to go sooner or later either way.
 * What each man can do and see is `passer_mind.ts`. `back` is the passer, `tackler` the rusher, as in every drill.
 */
import { DEFAULT_GAME_CONFIG, nextFloat, resolveConfig, type Body, type DeepPartial, type LayeredConfig, type PathDef, type PlayState, type Ratings, type ResolvedConfig } from '../../../../engine/src';
import type { Drill, Man, Men } from '../drill';
import { engineLayers } from '../layers';
import type { Range } from '../matchup';
import { GOALS, drawSituation, epaOf, goalSituation, madeIt, situationWords, type Situation } from '../situation';
import { PASSER_OPTIONS, PASS_BODIES, PASS_RATINGS, PASS_ROWS, PASS_SEEN, RUSHER_OPTIONS, castOf, holding, letGo, openPass, passOrders, passRead, passThumbs, seePass, type Cast } from './passer_mind';

export const PASSER_SETUP = {
  playId: 'learned_passer',
  rating: { lo: 15, hi: 95 } as Range,
  /** The rusher starts up to this far to either side of the ball; the man who held him up stands this far outside him. */
  rusherSideYds: 6, blockerYds: 2,
  /** The clock on the passer, s: this much, plus this much a yard of the throw asked for; drawn in steps. */
  clock: { from: 1.75, fromPerYd: 0.07, to: 3.25, toPerYd: 0.12, stepS: 0.25 },
  /** The rusher is free after a drawn share of the clock, up to this much; this often he is held up all rep, which is how 7 on 7 looks. */
  freeUpTo: 0.35, heldAll: 0.25,
  /** His man's split from the ball (no wider than a phone shows), and how far off and to the side the defender on him starts. */
  split: { lo: 4, hi: 14 } as Range, cushion: { lo: 1, hi: 8 } as Range, shade: { lo: -1.5, hi: 1.5 } as Range,
  /** A route breaks this far past the line to gain, and never shorter than this. */
  breakPast: 2, leastBreak: 4,
  /** In any situation at all the route has nothing to do with the line, as in a real play: it breaks anywhere in here, and he may be split wider. */
  any: { breakAt: { lo: 2, hi: 22 } as Range, split: { lo: 4, hi: 20 } as Range },
  /** The straight and deep routes only come up when the line is this far off. */
  deepFrom: 10,
};
const C = PASSER_SETUP;
/** Who lines up where: `o2` is the lineman who held the rusher up, done once the rusher is free. */
const IDS = { passer: 'o0', target: 'o1', blocker: 'o2', rusher: 'd0', cover: 'd1' } as const;

/** The situation of a rep here: `ask` is the passer's clock, s, and `look` the number everything nobody chose is drawn from (the route, the spots, when the rusher is free), so a rep kept to send plays again. */
interface PassSit extends Situation { ask: number; look: number; /** Where the route breaks, yards past the line of scrimmage, when that isn't just past the line to gain. */ breakAt?: number }
/** Where his route breaks, yards past the line of scrimmage. */
const breakOf = (sit: Situation): number => (sit as Partial<PassSit>).breakAt ?? Math.max(C.leastBreak, sit.distance + C.breakPast);
const lookOf = (sit: Situation): number => (sit as Partial<PassSit>).look ?? 0;

/** His man's routes that break this deep. They start a yard behind the line. */
const routes = (breakAt: number): PathDef[] => {
  const deep = breakAt + 1;
  const all: [string, PathDef['end'], PathDef['waypoints']][] = [
    ['hitch', 'stop', [{ dx: 0, dy: deep + 1 }, { dx: -1, dy: deep, speed: 0.4 }]],
    ['out', 'continue', [{ dx: 0, dy: deep }, { dx: 14, dy: deep + 0.5 }]],
    ['in', 'continue', [{ dx: 0, dy: deep }, { dx: -26, dy: deep + 1 }]],
    ['post', 'continue', [{ dx: 0, dy: Math.max(4, deep - 6) }, { dx: -10, dy: deep + 14 }]],
    ['go', 'continue', [{ dx: 0, dy: deep + 25 }]],
  ];
  return all.slice(0, breakAt - C.breakPast >= C.deepFrom ? 5 : 3).map(([id, end, waypoints]) => ({ id: `learned_${id}`, label: id, mirror: true, end, waypoints }));
};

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


/** The engine with the routes that break this deep: made once. */
const bases = new Map<number, ResolvedConfig>();
function baseOf(breakAt: number): ResolvedConfig {
  let config = bases.get(breakAt);
  if (!config) {
    const layer: DeepPartial<LayeredConfig> = {
      routes: { entries: [...DEFAULT_GAME_CONFIG.routes.entries, ...routes(breakAt)] },
      formation: {
        offenseCount: 3, lineCount: 1, receiverRoles: ['WR'], defensePackageId: 'learned_rush',
        defensePackages: [...DEFAULT_GAME_CONFIG.formation.defensePackages, { id: 'learned_rush', label: 'One rusher, one corner', counts: { DL: 1, LB: 0, CB: 1, S: 0 } }],
      },
      qb: { policy: 'player' },
      defense: { coverage: 'man' },
      // A catch ends it: what he does with the ball is another matchup.
      yac: { enabled: false },
    };
    bases.set(breakAt, (config = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), layer)));
  }
  return config;
}

/** How long the rusher is held up, ms after the snap. */
function heldMs(sit: Situation): number {
  const u = roll(lookOf(sit), 0x1f83d9ab);
  return u() < C.heldAll ? Infinity : Math.round((u() * C.freeUpTo * (sit.ask ?? 3) * 1000) / 50) * 50;
}

/** The last few reps' settings: the base with this rep's spots, route and clock. */
const made = new Map<string, ResolvedConfig>();
function configOf(sit: Situation): ResolvedConfig {
  const ms = Math.round((sit.ask ?? 3) * 1000), key = `${breakOf(sit)}|${ms}|${lookOf(sit)}`, had = made.get(key);
  if (had) return had;
  const base = baseOf(breakOf(sit)), u = roll(lookOf(sit), 0x52dce729), side = u() < 0.5 ? -1 : 1, x = side * lerp(u(), (sit as Partial<PassSit>).breakAt === undefined ? C.split : C.any.split);
  const rush = (u() * 2 - 1) * C.rusherSideYds, out = rush < 0 ? -1 : 1, shade = lerp(u(), C.shade), cushion = lerp(u(), C.cushion);
  const ways = base.routes.entries.filter((e) => e.id.startsWith('learned_')), route = ways[Math.min(ways.length - 1, Math.floor(u() * ways.length))]!.id;
  const config: ResolvedConfig = {
    ...base,
    plays: { ...base.plays, entries: [...base.plays.entries, { id: C.playId, label: 'Passer v pressure', type: 'pass', routes: {}, routesById: { [IDS.target]: route }, qbSlideId: null, fake: null }] },
    formation: { ...base.formation, receiverSpots: [{ x, y: 0 }], lineSpots: [{ x: rush + out * C.blockerYds, y: 0 }], defenseSpots: [{ x: rush, y: 0 }, { x: x + shade, y: cushion }] },
    sim: { ...base.sim, pocketTimerMs: ms, maxPlayDurationMs: ms + 2500 },
  };
  if (made.size > 40) made.clear();
  made.set(key, config);
  return config;
}

/** Who is who on the field: with the drill's own rusher, held up at the line until his time. */
const castIn = (s: PlayState, sit: Situation, men: Men): Cast => {
  const c = castOf(s, men.back, s.disks.find((d) => d.side === 'offense' && d.role === 'WR')!.id, men.tackler);
  return s.timeMs - (s.snapTimeMs ?? s.timeMs) < heldMs(sit) ? { ...c, stuck: true } : c;
};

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
    tile: 'When to throw, and how hard',
    man: { back: 'Passer', tackler: 'Rusher' },
    job: { back: 'Complete it past the line', tackler: 'Stop the completion' },
    chance: { back: 'Chance he completes it if he…', tackler: 'Chance he stops it if he…' },
    seat: { back: 'Pass', tackler: 'Rush' },
    hint: { back: 'Steer · tap your man to throw', tackler: 'Steer · the button dives' },
    goal: 'Yards to the line',
    tally: (m, of) => `${m} of ${of}`,
    curve: 'Completed it',
    who: { back: 'passer', tackler: 'rusher' },
    sit: (s) => `${situationWords(s).split(' · ')[0]!}${s.ask ? ` · ${s.ask} s to throw` : ''}`,
  },
  options: { back: PASSER_OPTIONS, tackler: RUSHER_OPTIONS },
  rows: PASS_ROWS,
  goals: GOALS,
  goal: goalSituation,
  draw(seed, sit) {
    const u = roll(seed, 0x3c6ef372), at = sit ?? drawSituation(seed), K = C.clock, breakAt = sit ? (sit as Partial<PassSit>).breakAt : Math.round(lerp(roll(seed, 0x2b992ddf)(), C.any.breakAt));
    const yards = breakAt === undefined ? at.distance : Math.max(1, breakAt - C.breakPast), from = K.from + K.fromPerYd * yards, to = K.to + K.toPerYd * yards;
    const clock = Math.round((from + u() * (to - from)) / K.stepS) * K.stepS, own = at as Partial<PassSit>, spec: PassSit = { ...at, ask: own.ask ?? clock, look: own.look ?? seed >>> 0, ...(breakAt === undefined ? {} : { breakAt }) };
    return { pair: { back: man(u, PASS_RATINGS.passer, PASS_BODIES.passer), tackler: man(u, PASS_RATINGS.rusher, PASS_BODIES.rusher) }, sit: spec };
  },
  config: configOf,
  base: () => DEFAULT_GAME_CONFIG,
  setup(_config, seed, { pair, sit }) {
    const u = roll(seed, 0x1b873593), target = man(u, PASS_RATINGS.target), cover = man(u, PASS_RATINGS.cover);
    return {
      down: sit.down, distance: sit.distance, yardsToGoal: sit.yardsToGoal, seed: seed >>> 0,
      ratings: { [IDS.passer]: pair.back.ratings, [IDS.rusher]: pair.tackler.ratings, [IDS.target]: target.ratings, [IDS.cover]: cover.ratings },
      bodies: { [IDS.passer]: pair.back.body, [IDS.rusher]: pair.tackler.body, [IDS.target]: target.body, [IDS.cover]: cover.body },
    };
  },
  men: () => ({ back: IDS.passer, tackler: IDS.rusher }),
  // The passer, the rusher and the lineman answer to orders from the snap; the other two are today's game.
  snap: () => [IDS.passer, IDS.rusher, IDS.blocker].map((id) => ({ type: 'mind', id })),
  seen: PASS_SEEN,
  strength: false,
  see: (s, scene, side, men, out, at) => seePass(s, scene.config, scene.sit, side, castIn(s, scene.sit, men), out, at),
  open: (s, scene, side, men) => openPass(s, scene.config, side, castIn(s, scene.sit, men)),
  inputs: (s, scene, side, option, men) => passOrders(s, scene.config, side, option, castIn(s, scene.sit, men)),
  live: (s) => holding(s, IDS.passer),
  extra: (s, scene, men) => (holding(s, men.back) ? letGo(s, castIn(s, scene.sit, men)) : []),
  read: (s, scene, side, yours, men) => passRead(s, scene.config, side, yours, castIn(s, scene.sit, men)),
  pressed: (yours) => yours.some((i) => i.type === 'throw' || i.type === 'throwAt' || i.type === 'throwAway' || i.type === 'defAction'),
  mine: (s, scene, side, yours, men) => passThumbs(s, scene.config, side, yours, castIn(s, scene.sit, men)),
  throws: true,
  job(s, sit, side, men) {
    const e = passEnd(s, men.back);
    const ok = e.how === 'caught' && madeIt(sit, e.yards);
    return side === 'back' ? (ok ? 1 : 0) : s.result && !ok ? 1 : 0;
  },
  epa(s, sit, men) { const e = passEnd(s, men.back); return s.result ? epaOf(sit, e.yards, e.lost) : 0; },
  tell(s, sit, men) {
    const e = passEnd(s, men.back), ok = e.how === 'caught' && madeIt(sit, e.yards), n = Math.round(e.yards);
    return { made: ok, yards: e.yards, headline: e.how === 'caught' && !ok ? 'Caught short of the line' : HEAD[e.how], detail: `${n} yard${Math.abs(n) === 1 ? '' : 's'}` };
  },
  trained: () => import('../trained/learned_passer.json'),
};
