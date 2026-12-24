/** Snaps with a live loose ball (feature `bl`) replay bit for bit from the play log alone, and the tracker names the man who forced it. */
import { expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type PlayerInput, type SimEvent } from '../../../engine/src';
import { DEFAULT_SCREEN, finishPlay, LiveLog, newGame, nextPlay } from '../../../src/game';
import { contactsOf, DEFAULT_CONTACT_PICK } from '../../../src/game/motion_pick';
import { NEXT_BL } from '../../../src/game/next/bl';
import { COL, packWarehouse, replayPlay, stateCheck, unpackWarehouse } from '../../../src/league';
import { renderView } from '../../../engine/src';
import { base } from '../difficulty_harness';

it('replays every fumble through the packed log, and draws one tackle: the hit', () => {
  const log = new LiveLog({ seed: 78, home: 'HOME', away: 'AWAY', engine: [{}] });
  const plays = base.plays.entries, ends: string[] = [];
  let loose = 0;
  for (let n = 0; n < 24; n++) {
    const game = newGame(700 + n, base), playId = plays[n % plays.length]!.id;
    const np = nextPlay(game, base, null, null, [NEXT_BL.layer, { yac: { fumbles: { chancePerTackle: 1 } } }]);
    log.begin();
    let s = createPlay(np.config, np.setup), pending: PlayerInput[] = [{ type: 'callPlay', playId }];
    s = applyPresnapInputs(s, pending, np.config).state;
    const events: SimEvent[] = [];
    const tackles: string[] = [];
    for (let k = 0; s.phase !== 'resolved' && k < 3000; k++) {
      if (k === 4) pending.push({ type: 'snap' });
      log.inputs(s.tick, pending);
      s = step(s, pending, np.config);
      pending = [];
      events.push(...s.events);
      if (s.loose) for (const c of contactsOf(renderView(s, np.config), {}, DEFAULT_CONTACT_PICK).contacts) if (c.kind.startsWith('tackle')) tackles.push(c.aId);
    }
    if (s.loose) {
      loose++;
      expect(tackles).toEqual([s.loose.tacklerId]);
    }
    log.snap(game, np, playId, s, events, finishPlay(game, s, playId, np.config, DEFAULT_SCREEN.flow, { events, onField: np.onField }).game);
    ends.push(JSON.stringify(s));
  }
  expect(loose).toBeGreaterThan(5);
  const wh = unpackWarehouse(packWarehouse(log.wh));
  ends.forEach((end, i) => {
    const { state } = replayPlay(wh, i);
    expect(stateCheck(state)).toBe(wh.plays[i]![COL.check]);
    expect(JSON.stringify(state)).toBe(end);
  });
});
