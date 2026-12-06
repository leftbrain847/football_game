/** Pre-snap control: the audible row, its keys, the Controls sheet, and a hot-routed, audibled snap replays from the log. */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type PlayerInput, type PlayState } from '../../engine/src';
import { DEFAULT_PRESNAP, audibleCalls, audibleOfKey } from '../../src/game/presnap';
import { DEFAULT_SCREEN, LiveLog, controlsHelp, finishPlay, newGame, nextPlay, type PlayRecord } from '../../src/game';
import { COL, packWarehouse, replayPlay, stateCheck, unpackWarehouse } from '../../src/league';
import { base } from './difficulty_harness';

const rec = (playId: string, offense: 0 | 1 = 0): PlayRecord => ({ playId, offense } as PlayRecord);

describe('audibleCalls', () => {
  const all = () => true;
  it('offers the coach first, then your recent calls, each once, never the play lined up, at most n', () => {
    const log = [rec('a'), rec('b'), rec('x', 1), rec('c'), rec('b')];
    expect(audibleCalls(log, ['c', 'd'], 'b', all, 3)).toEqual(['c', 'd', 'a']);
    expect(audibleCalls(log, [], 'z', all, 3)).toEqual(['b', 'c', 'a']);
    expect(audibleCalls(log, [], 'z', (id) => id !== 'c', 5)).toEqual(['b', 'a']);
    expect(audibleCalls([], [], 'z', all)).toEqual([]);
  });
  it('the digits pick an audible only with no receiver picked (then they pick his route)', () => {
    expect(audibleOfKey(['a', 'b'], 2, false)).toBe('b');
    expect(audibleOfKey(['a', 'b'], 2, true)).toBeNull();
    expect(audibleOfKey(['a', 'b'], 3, false)).toBeNull();
    expect(audibleOfKey(['a', 'b'], null, false)).toBeNull();
  });
  it('the Controls sheet lists the audible on touch and keys', () => {
    for (const mode of ['touch', 'keys'] as const) {
      const rows = controlsHelp(mode).find((s) => s.title === 'Before the snap')!.rows;
      expect(rows.some((r) => r.action === 'Audible')).toBe(true);
    }
    expect(controlsHelp('keys').find((s) => s.title === 'Before the snap')!.rows.find((r) => r.action === 'Audible')!.how).toContain(`1–${DEFAULT_PRESNAP.audibles}`);
  });
});

describe('a hot-routed, audibled snap in the live log', () => {
  it('replays bit for bit from the warehouse, with the changed route', () => {
    const game = newGame(77, base);
    const log = new LiveLog({ seed: game.seed, home: 'HOME', away: 'AWAY', engine: [{}] });
    const passes = base.plays.entries.filter((p) => p.type === 'pass');
    const [first, second] = [passes[0]!, passes[1]!];
    // Lined up with the first play, then the audible: the screen sets the snap up again (log.begin) and calls the second.
    let np = nextPlay(game, base);
    log.begin();
    let curr = applyPresnapInputs(createPlay(np.config, np.setup), [{ type: 'callPlay', playId: first.id }], np.config).state;
    np = nextPlay(game, base);
    log.begin();
    let pending: PlayerInput[] = [];
    const now = (input: PlayerInput): void => { curr = applyPresnapInputs(curr, [input], np.config).state; pending.push(input); };
    curr = createPlay(np.config, np.setup);
    now({ type: 'callPlay', playId: second.id });
    // Hot route: the first receiver whose route isn't already a go runs a go.
    const target = curr.disks.find((d) => d.side === 'offense' && d.routeId && d.routeId !== 'go')!;
    expect(target).toBeDefined();
    now({ type: 'setRoute', diskId: target.id, routeId: 'go' });
    expect(curr.disks.find((d) => d.id === target.id)!.routeId).toBe('go');
    pending.push({ type: 'snap' });
    const events = [];
    let snapped = -1;
    for (let k = 0; curr.phase !== 'resolved' && k < 5000; k++) {
      if (curr.phase === 'live' && snapped < 0) snapped = k;
      if (snapped >= 0 && k === snapped + 20 && curr.ball.status === 'held') pending.push({ type: 'throw', receiverId: target.id, style: 'touch' });
      log.inputs(curr.tick, pending);
      curr = step(curr, pending, np.config);
      pending = [];
      events.push(...curr.events);
    }
    const final: PlayState = curr;
    const after = finishPlay(game, final, second.id, np.config, DEFAULT_SCREEN.flow, { events, onField: np.onField }).game;
    const row = log.snap(game, np, second.id, final, events, after);
    const wh = unpackWarehouse(packWarehouse(log.wh));
    const replayed = replayPlay(wh, row).state;
    expect(stateCheck(replayed)).toBe(wh.plays[row]![COL.check]);
    expect(stateCheck(replayed)).toBe(stateCheck(final));
    expect(replayed.disks.find((d) => d.id === target.id)!.routeId).toBe('go');
  });
});
