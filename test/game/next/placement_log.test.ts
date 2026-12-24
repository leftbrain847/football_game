/** A dragged throw through the league's play log: what comes back plays the same snap. */
import { expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, aimAt, createPlay, holder, isReceiver, resolveConfig, step, type PlayerInput, type PlayState } from '../../../engine/src';
import { LogWriter, inputOf, stateCheck } from '../../../src/league/playlog';
import { NEXT_QB } from '../../../src/game/next/qb';

it('a placed throw is logged and replays bit for bit', () => {
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' } }, NEXT_QB.layer);
  const setup = { seed: 42, down: 1, distance: 10, yardsToGoal: 60 };
  const play = (inputs: { tick: number; input: PlayerInput }[]): PlayState => {
    let s = createPlay(cfg, setup);
    for (let t = 0; t < 900 && s.phase !== 'resolved'; t++) s = step(s, inputs.filter((i) => i.tick === t).map((i) => i.input), cfg);
    return s;
  };
  const start: { tick: number; input: PlayerInput }[] = [{ tick: 0, input: { type: 'callPlay', playId: 'curlFlat' } }, { tick: 0, input: { type: 'snap' } }];
  let s = createPlay(cfg, setup);
  for (let t = 0; t < 70; t++) s = step(s, start.filter((i) => i.tick === t).map((i) => i.input), cfg);
  expect(holder(s)).not.toBeNull();
  const dot = aimAt(holder(s)!, s.disks.find((d) => isReceiver(d) && d.role === 'WR')!, s, cfg).target;
  const inputs = [...start, { tick: 70, input: { type: 'throwAt', x: dot.x + 1.7, y: dot.y - 0.6, style: 'touch' } as PlayerInput }];
  const w = new LogWriter();
  for (const i of inputs) w.input(0, i.tick, i.input);
  const rows = JSON.parse(JSON.stringify(w.wh)) as typeof w.wh;
  const back = rows.inputs.map((r) => inputOf(rows, r));
  expect(back).toEqual(inputs);
  const a = play(inputs), b = play(back);
  expect(a.phase).toBe('resolved');
  expect(stateCheck(b)).toBe(stateCheck(a));
  expect(JSON.stringify(b)).toBe(JSON.stringify(a));
});
