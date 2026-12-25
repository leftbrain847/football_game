/** Snaps with a live loose ball (feature `bl`) replay bit for bit from the play log alone, and the tracker names the man who forced it. */
import { expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type PlayerInput, type SimEvent } from '../../../engine/src';
import { DEFAULT_SCREEN, finishPlay, LiveLog, newGame, nextPlay } from '../../../src/game';
import { contactsOf, DEFAULT_CONTACT_PICK, type ContactMemory } from '../../../src/game/motion_pick';
import { NEXT_BL } from '../../../src/game/next/bl';
import { COL, packWarehouse, replayPlay, SLOTS, stateCheck, unpackWarehouse } from '../../../src/league';
import { TRACK_COLUMNS, trackPlay } from '../../../src/league/nfldata/tracking';
import { renderView } from '../../../engine/src';
import { base } from '../difficulty_harness';

it('replays every fumble through the packed log, and draws one tackle: the hit', () => {
  const log = new LiveLog({ seed: 78, home: 'HOME', away: 'AWAY', engine: [{}] });
  const plays = base.plays.entries, ends: string[] = [], forced: (number | null)[] = [];
  let loose = 0, pressed = 0;
  for (let n = 0; n < 24; n++) {
    const game = newGame(700 + n, base), playId = plays[n % plays.length]!.id;
    const np = nextPlay(game, base, null, null, [NEXT_BL.layer, { yac: { fumbles: { chancePerTackle: 1 } } }]);
    log.begin();
    let s = createPlay(np.config, np.setup), pending: PlayerInput[] = [{ type: 'callPlay', playId }];
    s = applyPresnapInputs(s, pending, np.config).state;
    const events: SimEvent[] = [];
    const tackles: string[] = [];
    let memory: ContactMemory = {};
    for (let k = 0; s.phase !== 'resolved' && k < 3000; k++) {
      if (k === 4) pending.push({ type: 'snap' });
      // Half the time the person goes for it.
      if (n % 2 && s.loose && !s.loose.pressMs) pending.push({ type: 'move', move: 'truck' });
      log.inputs(s.tick, pending);
      s = step(s, pending, np.config);
      pending = [];
      events.push(...s.events);
      // A slow frame draws only every fourth tick: the hit is still drawn, once.
      if (k % 4 && s.phase !== 'resolved') continue;
      const drawn = contactsOf(renderView(s, np.config), memory, DEFAULT_CONTACT_PICK);
      memory = drawn.memory;
      if (s.loose) for (const c of drawn.contacts) if (c.holds === 'both') tackles.push(c.aId);
    }
    if (s.loose) {
      loose++;
      if (s.loose.pressMs) pressed++;
      expect(tackles).toEqual([s.loose.tacklerId]);
    }
    log.snap(game, np, playId, s, events, finishPlay(game, s, playId, np.config, DEFAULT_SCREEN.flow, { events, onField: np.onField }).game);
    ends.push(JSON.stringify(s));
    forced.push(s.loose ? SLOTS.indexOf(s.loose.tacklerId as (typeof SLOTS)[number]) : null);
  }
  expect(loose).toBeGreaterThan(5);
  expect(pressed).toBeGreaterThan(2);
  const wh = unpackWarehouse(packWarehouse(log.wh));
  ends.forEach((end, i) => {
    const { state } = replayPlay(wh, i);
    expect(stateCheck(state)).toBe(wh.plays[i]![COL.check]);
    expect(JSON.stringify(state)).toBe(end);
    const by = trackPlay(wh, i)![TRACK_COLUMNS.indexOf('ffBy')];
    if (forced[i] !== null) expect(by).toBe(forced[i]);
  });
});
