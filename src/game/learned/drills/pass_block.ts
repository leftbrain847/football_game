/** Lane R2: pass blocker v rusher. The line-up is `pass_block/lineup.ts`, what each man can do and sees `pass_block/options.ts`, the pay `pass_block/pay.ts`. */
import { DEFAULT_GAME_CONFIG, type PlayState } from '../../../../engine/src';
import type { Drill, MindRow, Side } from '../drill';
import { situationWords } from '../situation';
import { HOLD, HOLD_GOALS, drawHold, holdConfig, holdGoal, holdMen, holdS, holdSetup } from '../pass_block/lineup';
import { BLOCKER_OPTIONS, HOLD_SEEN, RUSHER_OPTIONS, holdInputs, holdOpen, holdOptions, holdRead, holdSee, holdThumbs } from '../pass_block/options';
import { holdEpa, holdJob, nearYds, reached } from '../pass_block/pay';

/** One line of the panel for each thing he can do: the same move to either side is one line. */
const rowsOf = (side: Side): MindRow[] => {
  const rows = new Map<string, number[]>();
  holdOptions(side).forEach((o, i) => { const r = rows.get(o.label); if (r) r.push(i); else rows.set(o.label, [i]); });
  return [...rows].map(([label, of]) => ({ label, of }));
};
const secondsIn = (s: PlayState): number => (s.timeMs - (s.snapTimeMs ?? s.timeMs)) / 1000;

export const PASS_BLOCK: Drill = {
  id: 'pass_block',
  playId: HOLD.playId,
  words: {
    title: 'Pass blocker v rusher',
    tile: 'Pass blocker v rusher',
    man: { back: 'Blocker', tackler: 'Rusher' },
    job: { back: 'Keep him off', tackler: 'Reach the passer' },
    chance: { back: 'Chance he holds if he…', tackler: 'Chance he gets there if he…' },
    seat: { back: 'Block', tackler: 'Rush' },
    hint: { back: 'Steer: you block whoever you meet', tackler: 'Steer · flick for moves' },
    goal: 'Seconds to hold',
    tally: (m, of) => `held ${m} of ${of}`,
    curve: 'Held him off',
    who: { back: 'blocker', tackler: 'rusher' },
    sit: (s) => `Hold ${holdS(s)} s · ${situationWords(s)}`,
  },
  options: { back: BLOCKER_OPTIONS, tackler: RUSHER_OPTIONS },
  rows: { back: rowsOf('back'), tackler: rowsOf('tackler') },
  goals: HOLD_GOALS,
  goal: holdGoal,
  draw: drawHold,
  config: holdConfig,
  setup: holdSetup,
  base: () => DEFAULT_GAME_CONFIG,
  men: holdMen,
  seen: HOLD_SEEN,
  strength: false,
  see: (s, { config, sit }, side, men, out, at) => holdSee(s, config, sit, side, men, out, at),
  open: (s, { config }, side, men) => holdOpen(s, config, side, men),
  inputs: (s, _scene, side, option, men) => holdInputs(s, side, option, men),
  snap: (_s, men) => [{ type: 'mind', id: men.back }, { type: 'mind', id: men.tackler }],
  live: (s) => s.phase === 'live' && !s.yac && !s.grasp && s.ball.status === 'held',
  read: (s, _scene, side, yours, men) => holdRead(s, side, yours, men),
  pressed: (yours) => yours.some((i) => i.type === 'defAction' || i.type === 'defMove'),
  mine: (s, _scene, side, yours, men) => holdThumbs(s, side, yours, men),
  job: (s, _sit, side, men) => holdJob(s, side, men),
  epa: holdEpa,
  trained: () => import('../trained/pass_block.json'),
  tell(s, _sit, men) {
    const got = reached(s), t = secondsIn(s).toFixed(1);
    return { made: !got, yards: s.result?.yards ?? 0, headline: got ? 'He got there' : 'Held him off', detail: got ? `after ${t} s` : `${t} s · ${nearYds(s, men).toFixed(1)} yards away` };
  },
};
