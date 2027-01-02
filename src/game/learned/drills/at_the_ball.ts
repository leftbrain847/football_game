/** Lane R5: receiver v defender at the ball. Its scene is `at_ball/matchup.ts`, its options and eyes `at_ball/mind.ts`, its pay `at_ball/pay.ts`. */
import { resolveConfig, type ResolvedConfig } from '../../../../engine/src';
import { CATCH, ballIsUp, catchLayer, catchMen, catchSetup, drawCatchPair, leadInputs } from '../at_ball/matchup';
import { CATCH_SEEN, DEFENDER_OPTIONS, RECEIVER_OPTIONS, catchInputs, catchMine, catchOpen, catchRead, catchSee, type CatchOption } from '../at_ball/mind';
import { catchEnd, catchEpa, catchJob } from '../at_ball/pay';
import { ringAt, type Drill, type MindRow } from '../drill';
import { engineLayers } from '../layers';
import { laneBase } from '../matchup';
import { GOALS, drawSituation, goalSituation, situationWords } from '../situation';

let made: ResolvedConfig | null = null;
const config = (): ResolvedConfig => (made ??= resolveConfig(laneBase(), ...engineLayers(), catchLayer()));
/** One line an option while the ball is up; the runs after a catch share one. */
const rows = (o: readonly CatchOption[], after: string): MindRow[] => [...o.flatMap((x, i) => (x.when === 'carry' ? [] : [{ label: x.label, of: [i] }])), { label: after, of: o.flatMap((x, i) => (x.when === 'carry' ? [i] : [])) }];

export const AT_THE_BALL: Drill | null = {
  id: 'at_the_ball',
  playId: CATCH.playId,
  words: {
    title: 'At the ball',
    tile: 'Receiver v defender, ball in the air',
    man: { back: 'Receiver', tackler: 'Defender' },
    job: { back: 'Catch it', tackler: 'Stop the catch' },
    chance: { back: 'Chance he catches it if he…', tackler: 'Chance he stops it if he…' },
    seat: { back: 'Receive', tackler: 'Defend' },
    hint: { back: 'He runs his route · steer once the ball is up', tackler: 'Steer once the ball is up · the button knocks it away' },
    goal: 'Yards to the line (the ball comes down near it)',
    tally: (m, of) => `caught ${m} of ${of}`,
    curve: 'Caught it',
    who: { back: 'receiver', tackler: 'defender' },
    sit: situationWords,
  },
  options: { back: RECEIVER_OPTIONS, tackler: DEFENDER_OPTIONS },
  rows: { back: rows(RECEIVER_OPTIONS, 'Run with it'), tackler: rows(DEFENDER_OPTIONS, 'Go tackle him') },
  goals: GOALS,
  goal: goalSituation,
  draw: (seed, sit) => ({ pair: drawCatchPair(seed), sit: sit ?? drawSituation(seed) }),
  config,
  setup: (c, seed, { pair, sit }) => catchSetup(c, seed, pair, sit),
  men: catchMen,
  seen: CATCH_SEEN,
  strength: false,
  see: (s, { config: c, sit }, _side, men, out, at) => catchSee(s, c, sit, men, out, at),
  open: (s, scene, side, men) => catchOpen(s, scene.config, side, men),
  inputs: (s, scene, side, option, men) => catchInputs(s, scene.config, side, option, men),
  live: ballIsUp,
  // Where it is coming down, once it is up: both men can see that.
  marks: (s) => (s.ball.status === 'inFlight' ? [ringAt(s.ball.to)] : []),
  // Both men are taken from the engine before the snap: it never decides for either.
  snap: (_s, men) => [{ type: 'mind', id: men.back }, { type: 'mind', id: men.tackler }],
  extra: (s, { config: c, sit }, men) => leadInputs(s, sit, c.sport.field.widthYds, men),
  read: (s, scene, side, yours, men) => catchRead(s, scene.config, side, yours, men),
  pressed: (yours) => yours.some((i) => i.type === 'defAction' || i.type === 'defMove' || i.type === 'catchCall'),
  mine: (s, _scene, side, yours, men) => catchMine(s, side, yours, men),
  job: (s, _sit, side, men) => catchJob(s, side, men),
  epa: catchEpa,
  tell(s, _sit, men) {
    const e = catchEnd(s, men), n = Math.round(e.yards), yards = `${n} yard${Math.abs(n) === 1 ? '' : 's'}`;
    return e.by === 'back'
      ? { made: true, yards: e.yards, headline: e.lost ? 'Caught, then fumbled!' : 'Caught it', detail: yards }
      : { made: false, yards: e.yards, headline: e.by ? 'Intercepted!' : 'Incomplete', detail: e.by ? `Picked ${yards} downfield` : 'Nobody came down with it' };
  },
};
