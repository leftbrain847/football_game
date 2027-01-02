/** Receiver v coverage as a drill: be open at the spot when the ball gets there, or don't let him be. The rep is `coverage_rep.ts`, the two minds `coverage_mind.ts`. */
import { DEFAULT_GAME_CONFIG, type PlayState, type PlayerInput, type Vec } from '../../../../engine/src';
import { ringAt, type Drill, type Men, type Scene, type Side } from '../drill';
import { situationWords } from '../situation';
import { COVERAGE_SEEN, COVER_OPTIONS, RECEIVER_OPTIONS, coverageOpen, coverageOrder, coverageSee, nearestOption } from './coverage_mind';
import { COVERAGE_MEN, COVERAGE_REP, ROUTE_GOALS, coverageConfig, coverageGoal, coverageSetup, drawCoverage, epaOfGrade, gradeOf, isHis, routeOf, throwsNow, type CoverageSit, type Grade, type Route } from './coverage_rep';

const sitOf = (sit: Scene['sit']): CoverageSit => sit as CoverageSit;
const route = (s: PlayState, sit: Scene['sit'], men: Men): Route => routeOf(s, sitOf(sit), men);
/** The rep's grade, once the ball is there. */
const gradeAt = (s: PlayState, sit: Scene['sit'], men: Men): Grade => gradeOf(s, route(s, sit, men), coverageConfig(sitOf(sit)), men);
/** The way a person's thumb sends his man: the last one this tick, or none (he keeps going as he was). */
const thumb = (yours: readonly PlayerInput[]): Vec | null => { const i = [...yours].reverse().find((x) => x.type === 'steer' || x.type === 'defSteer'); return i?.type === 'steer' || i?.type === 'defSteer' ? { x: i.x, y: i.y } : null; };
const goals = ROUTE_GOALS.map((g) => g.up);

export const COVERAGE: Drill | null = {
  id: 'coverage',
  playId: COVERAGE_REP.playId,
  words: {
    title: 'Receiver v coverage',
    tile: 'Receiver v coverage',
    man: { back: 'Receiver', tackler: 'Cover man' },
    job: { back: 'Be open at the spot on time', tackler: 'Don’t let him be open' },
    chance: { back: 'Chance he makes the catch if he…', tackler: 'Chance it isn’t caught if he…' },
    seat: { back: 'Receiver', tackler: 'Cover' },
    hint: { back: 'Steer · be in the ring as it closes', tackler: 'Steer · you aren’t told where he’s going' },
    goal: 'Route',
    tally: (m, of) => `open ${m} of ${of}`,
    curve: 'Open (a catch 3 times in 4)',
    who: { back: 'receiver', tackler: 'cover man' },
    sit: (s) => {
      const at = (s as Partial<CoverageSit>).spot, g = ROUTE_GOALS.find((x) => x.up === s.ask);
      return `${g ? g.label : at ? `${Math.round(at.up)} deep` : 'Any route'}${at ? ` by ${(at.ms / 1000).toFixed(1)} s` : ''} · ${situationWords(s).split(' · ')[0]}`;
    },
  },
  options: { back: RECEIVER_OPTIONS, tackler: COVER_OPTIONS },
  rows: {
    back: [{ label: 'Stand', of: [0] }, { label: 'To the spot', of: [1, 2] }, { label: 'Bend away', of: [3] }, { label: 'Lean on him', of: [4] }, { label: 'Break away', of: [5] }, { label: 'Cut across', of: [6] }, { label: 'Turn back', of: [7] }],
    tackler: [{ label: 'Stand', of: [0] }, { label: 'Run at him', of: [1, 2] }, { label: 'Stay deep', of: [3] }, { label: 'Play under', of: [4] }, { label: 'Take a side', of: [5, 6] }, { label: 'Back up', of: [7] }, { label: 'Go to ball', of: [8] }, { label: 'Go to area', of: [9] }],
  },
  goals,
  goal: coverageGoal,
  goalWords: (v) => ROUTE_GOALS.find((g) => g.up === v)?.label ?? String(v),
  draw: (seed, sit) => drawCoverage(seed, sit),
  config: (sit) => coverageConfig(sitOf(sit)),
  // A whole field, not the lane.
  base: () => DEFAULT_GAME_CONFIG,
  setup: (_config, seed, spec) => coverageSetup(seed, spec),
  men: () => COVERAGE_MEN,
  seen: COVERAGE_SEEN,
  strength: true,
  see: (s, { config, sit }, side, men, out, at) => coverageSee(s, config, sit, route(s, sit, men), side, men, out, at),
  open: (s, { sit }, side, men) => coverageOpen(s, route(s, sit, men), side),
  inputs: (s, { config, sit }, side, option, men) => coverageOrder(s, config, route(s, sit, men), side, option, men),
  live: (s) => s.phase === 'live',
  // All three are taken from the engine at the snap: it decides nothing for the two, and the passer stands still, so his throw is timed to the tick.
  snap: (s, men) => [men.back, men.tackler, s.disks.find((d) => d.role === 'QB')!.id].map((id) => ({ type: 'mind', id })),
  // The passer puts it on the spot at its time, whoever is there.
  extra: (s, { config, sit }, men) => { const r = route(s, sit, men); return throwsNow(s, r, config) ? [{ type: 'throwAt', x: r.at.x, y: r.at.y }] : []; },
  read: (s, { config, sit }, side: Side, yours, men) => nearestOption(s, config, route(s, sit, men), side, thumb(yours) ?? { x: 0, y: 0 }, men),
  // The spot, for the receiver and whoever watches, closing as the ball comes due. The man covering him isn't told; an area he guards is the wide ring.
  marks(s, { sit }, seat, men) {
    const r = route(s, sit, men), area = r.area && seat !== 'back' ? [ringAt(r.area, COVERAGE_REP.guard.radiusYds)] : [];
    if (seat === 'tackler') return area;
    const left = s.snapTimeMs === null ? 1 : Math.max(0, (r.dueMs - s.timeMs) / sitOf(sit).spot.ms);
    return [...area, ringAt(r.at, COVERAGE_REP.markYds.lo + left * (COVERAGE_REP.markYds.hi - COVERAGE_REP.markYds.lo))];
  },
  pressed: () => false,
  mine: (_s, _scene, side, yours, men) => { const go = thumb(yours); return go ? [{ type: 'mind', id: men[side], go }] : []; },
  job(s, sit, side, men) {
    if (!s.result) return 0;
    const { caught } = gradeAt(s, sit, men);
    return side === 'back' ? caught : isHis(route(s, sit, men)) ? 1 - caught : 1;
  },
  epa: (s, sit, men) => (s.result ? epaOfGrade(gradeAt(s, sit, men), sitOf(sit)) : 0),
  tell(s, sit, men) {
    const g = gradeAt(s, sit, men), open = g.caught >= COVERAGE_REP.openAt, far = g.off > 2, his = isHis(route(s, sit, men));
    return { made: open, yards: sitOf(sit).spot.up, headline: open ? 'Open' : far ? 'Not at his spot' : 'Covered', detail: `${g.room.toFixed(1)} yards between them · caught ${Math.round(100 * g.caught)}% of the time${his ? '' : ' · outside his area'}` };
  },
  trained: () => import('../trained/coverage.json'),
};
