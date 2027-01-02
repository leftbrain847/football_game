/** Learned Oklahoma as a drill: carrier v tackler in a lane. Its field and line-up are `matchup.ts`, its eyes and options `brain.ts`. */
import { resolveConfig, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import { BACK_OPTIONS, DIVE, SEEN, TACKLER_OPTIONS, inputsFor, mirrorOf, openOptions, readPerson, see } from '../brain';
import type { Drill, Men, MindRow, Side } from '../drill';
import { engineLayers } from '../layers';
import { MATCHUP, depthFor, drawPair, idsOf, laneBase, matchupLayer, matchupSetup } from '../matchup';
import { GOALS, beyondOf, drawSituation, epaOf, goalSituation, madeIt, situationWords, type Situation } from '../situation';

/** Yards past the line so far (the whistle's spot once it is over), and whether the back lost the ball. */
export function gainOf(s: PlayState, backId = idsOf(s).back): { yards: number; lost: boolean } {
  const b = s.disks.find((d) => d.id === backId)!;
  if (!s.result) return { yards: b.pos.y - s.losY, lost: false };
  return { yards: s.result.reason === 'touchdown' ? Math.max(s.result.yards, Math.round(b.pos.y - s.losY)) : s.result.yards, lost: s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId) };
}

const ROWS: Record<Side, readonly MindRow[]> = {
  back: [
    { label: 'Stand', of: [0] }, { label: 'Run upfield', of: [2, 3, 4] }, { label: 'Run wide', of: [1, 5] },
    ...(['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as const).map((m) => ({ label: { juke: 'Juke', spin: 'Spin', stiffArm: 'Stiff-arm', truck: 'Truck', hurdle: 'Hurdle' }[m], of: BACK_OPTIONS.flatMap((o, i) => (o.move === m ? [i] : [])) })),
  ],
  tackler: [{ label: 'Stand', of: [0] }, { label: 'Attack', of: [1] }, { label: 'Cut him off', of: [2] }, { label: 'Take a side', of: [3, 4] }, { label: 'Give ground', of: [5] }, { label: 'Dive', of: [DIVE] }],
};

const made = new Map<number, ResolvedConfig>();
/** The engine in the lane, the tackler lined up for the distance. */
function configOf(sit: Situation): ResolvedConfig {
  const depth = depthFor(sit);
  let config = made.get(depth);
  if (!config) made.set(depth, (config = resolveConfig(laneBase(), ...engineLayers(), matchupLayer(depth))));
  return config;
}

export const OKLAHOMA: Drill = {
  id: 'learned_oklahoma',
  playId: MATCHUP.playId,
  words: {
    title: 'Learned Oklahoma',
    tile: 'Carrier v tackler',
    man: { back: 'Ball carrier', tackler: 'Tackler' },
    job: { back: 'Reach the line', tackler: 'Stop him' },
    chance: { back: 'Chance he makes it if he…', tackler: 'Chance he stops him if he…' },
    seat: { back: 'Carry', tackler: 'Tackle' },
    hint: { back: 'Steer · flick for moves', tackler: 'Steer · the button dives' },
    goal: 'Yards to the line',
    tally: (m, of) => `reached it ${m} of ${of}`,
    curve: 'Reached the line',
    who: { back: 'back', tackler: 'tackler' },
    sit: situationWords,
  },
  options: { back: BACK_OPTIONS, tackler: TACKLER_OPTIONS },
  rows: ROWS,
  goals: GOALS,
  goal: goalSituation,
  draw: (seed, sit) => ({ pair: drawPair(seed), sit: sit ?? drawSituation(seed) }),
  config: configOf,
  setup: (config, seed, { pair, sit }) => matchupSetup(config, seed, pair, sit),
  men: idsOf,
  seen: SEEN,
  trained: () => import('../trained/learned_oklahoma.json'),
  strength: false,
  see: (s, scene, _side, men, out, at) => see(s, scene, out, at, men),
  open: (s, scene, side) => openOptions(s, scene.config, side),
  inputs: (s, _scene, side, option, men) => inputsFor(s, side, option, men),
  // A back's run and pace hold by themselves; a defender's steering is sent every tick (a dive isn't).
  hold: (s, _scene, side, option, men) => (side === 'tackler' && option !== DIVE ? inputsFor(s, side, option, men) : []),
  live: (s) => s.phase === 'live' && !!s.yac,
  start: (s, men) => (s.human?.id !== men.tackler ? [{ type: 'controlDefender', defenderId: men.tackler }] : []),
  read: (s, _scene, side, yours, men) => readPerson(s, side, yours, men),
  job(s, sit, side, men) {
    const g = gainOf(s, men.back), ok = madeIt(sit, g.yards) && !g.lost;
    return side === 'back' ? (ok ? 1 : 0) : s.result && !ok ? 1 : 0;
  },
  epa(s, sit, men) { const g = gainOf(s, men.back); return epaOf(sit, g.yards, g.lost); },
  tell(s, sit, men) {
    const { yards, lost } = gainOf(s, men.back), ok = madeIt(sit, yards) && !lost, beyond = beyondOf(sit, yards), n = Math.round(yards);
    return { made: ok, yards, headline: lost ? 'Fumble!' : ok ? 'Reached the line' : 'Stopped short', detail: `${n} yard${Math.abs(n) === 1 ? '' : 's'}${beyond >= 1 ? ` · ${Math.round(beyond)} beyond` : ''}` };
  },
};

/**
 * The same drill in the lab, where the carrier also sees the gap his play gives him: how far across it is (`Situation.ask`,
 * yards from the ball). The drill gives him none, so it is straight ahead of the ball. The tackler isn't told.
 */
export const OKLAHOMA_GAP: Drill = {
  ...OKLAHOMA,
  seen: SEEN + 1,
  see(s, scene, side, men, out, at) { OKLAHOMA.see(s, scene, side, men, out, at); out[at + SEEN] = side === 'back' ? gapSeen(s, scene.sit, men) : 0; },
};
/** How far across the gap is from the carrier, on the side his eyes are mirrored to. */
export const gapSeen = (s: PlayState, sit: Situation, men: Men): number => Math.max(-2, Math.min(2, ((s.spotX + (sit.ask ?? 0) - s.disks.find((d) => d.id === men.back)!.pos.x) * mirrorOf(s, men)) / 5));
