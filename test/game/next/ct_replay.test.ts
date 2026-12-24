/** Snaps played with catch calls (feature `ct`) replay bit for bit from the play log alone. */
import { expect, it } from 'vitest';
import { applyPresnapInputs, CATCH_CALLS, createPlay, step, type PlayerInput, type SimEvent } from '../../../engine/src';
import { DEFAULT_SCREEN, finishPlay, LiveLog, newGame, nextPlay } from '../../../src/game';
import { NEXT_CT } from '../../../src/game/next/ct';
import { COL, INPUT_TYPES, packWarehouse, replayPlay, stateCheck, unpackWarehouse } from '../../../src/league';
import { base } from '../difficulty_harness';

it('replays every row through the packed log', () => {
  const log = new LiveLog({ seed: 77, home: 'HOME', away: 'AWAY', engine: [{}] });
  const passes = base.plays.entries.filter((p) => p.type === 'pass');
  const ends: string[] = [], said = new Set<string>();
  for (let n = 0; n < 24; n++) {
    const game = newGame(500 + n, base), playId = passes[n % passes.length]!.id;
    const np = nextPlay(game, base, null, null, [NEXT_CT.layer]);
    log.begin();
    let s = createPlay(np.config, np.setup), pending: PlayerInput[] = [{ type: 'callPlay', playId }], thrown = false;
    s = applyPresnapInputs(s, pending, np.config).state;
    const events: SimEvent[] = [];
    for (let k = 0; s.phase !== 'resolved' && k < 3000; k++) {
      if (k === 4) pending.push({ type: 'snap' });
      if (!thrown && s.phase === 'live' && k > 24 && s.ball.status === 'held') {
        thrown = true;
        pending.push({ type: 'throw', receiverId: s.disks.filter((d) => d.role === 'WR' || d.role === 'TE')[n % 3]!.id, style: 'touch' });
      } else if (thrown && s.ball.status === 'inFlight' && k % 3 === 0) pending.push({ type: 'catchCall', call: CATCH_CALLS[n % 3]! });
      log.inputs(s.tick, pending);
      s = step(s, pending, np.config);
      pending = [];
      for (const e of s.events) if (e.type === 'catchCall') said.add(`${e.by} ${e.call}`);
      events.push(...s.events);
    }
    log.snap(game, np, playId, s, events, finishPlay(game, s, playId, np.config, DEFAULT_SCREEN.flow, { events, onField: np.onField }).game);
    ends.push(JSON.stringify(s));
  }
  expect([...said].sort()).toEqual(['person high', 'person run', 'person secure']);
  const wh = unpackWarehouse(packWarehouse(log.wh));
  expect(wh.inputs.some((r) => INPUT_TYPES[r[2]!] === 'catchCall')).toBe(true);
  ends.forEach((end, i) => {
    const { state } = replayPlay(wh, i);
    expect(stateCheck(state)).toBe(wh.plays[i]![COL.check]);
    expect(JSON.stringify(state)).toBe(end);
  });
});
