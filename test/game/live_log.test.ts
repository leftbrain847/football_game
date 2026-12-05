/**
 * The game screen's play log (src/game/live_log.ts): a scripted live game, driven the way screen.ts drives one
 * (presnap inputs applied at once and handed to the next step, live inputs handed to `step` at their tick, your
 * snaps with YOU_PLAY and a difficulty layer, defended snaps with a defender of yours, Sim drive, watched snaps),
 * replays every row bit for bit from the warehouse alone.
 */
import { describe, expect, it } from 'vitest';
import { applyHumanInputs, applyPresnapInputs, callDefense, createPlay, step, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import { generateFranchise, matchLineups } from '../../src/franchise';
import { DEFAULT_SCREEN, LiveLog, finishPlay, newGame, nextPlay, simTheirDrive, simTheirPlay, theirCall, type GameState, type Lineups, type NextPlay } from '../../src/game';
import { axisOfPlay, difficultyLayer } from '../../src/game/difficulty';
import { COL, INPUT_TYPES, PLAY_KINDS, LogWriter, mergeWarehouses, packWarehouse, packedSize, replayPlay, stateCheck, unpackWarehouse, type Warehouse } from '../../src/league';
import { base } from './difficulty_harness';
import { deepMerge } from '../../engine/src';

const FLOW = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 3 };
const HARD = { run: 'allPro', pass: 'legend' } as const;

type Mode = 'play' | 'defend' | 'sim' | 'watch';

/** One snap as the screen plays it: its own loop of `step`s, the person's inputs scripted by tick. */
function screenSnap(game: GameState, np: NextPlay, playId: string, log: LiveLog, person: (s: PlayState, k: number) => PlayerInput[], defender: string | null): { state: PlayState; events: SimEvent[] } {
  log.begin();
  let curr = createPlay(np.config, np.setup);
  let pending: PlayerInput[] = [];
  // applyNow: a presnap input shows at once and is handed to the next step too.
  const applyNow = (input: PlayerInput): void => { curr = applyPresnapInputs(curr, [input], np.config).state; pending.push(input); };
  applyNow({ type: 'callPlay', playId });
  if (defender) { curr = applyHumanInputs(curr, [{ type: 'controlDefender', defenderId: defender }], np.config); pending.push({ type: 'controlDefender', defenderId: defender }); }
  const events: SimEvent[] = [];
  for (let k = 0; curr.phase !== 'resolved' && k < 5000; k++) {
    // The person waits a few frames, then hikes (the screen's snap button, or theirSnapAt when they have the ball).
    if (curr.phase === 'presnap' && k === 4) pending.push({ type: 'snap' });
    if (curr.phase === 'live') pending.push(...person(curr, k));
    log.inputs(curr.tick, pending);
    curr = step(curr, pending, np.config);
    pending = [];
    events.push(...curr.events);
  }
  return { state: curr, events };
}

/** A whole scripted game; returns the log and every snap's final state by row. */
function scriptedGame(seed: number, lineups: Lineups): { wh: Warehouse; finals: Map<number, PlayState>; modes: Mode[] } {
  let game = newGame(seed, base);
  const log = new LiveLog({ seed, home: 'HOME', away: 'AWAY', engine: [{}] });
  const finals = new Map<number, PlayState>(), modes: Mode[] = [];
  let theirSnaps = 0;
  for (let n = 0; !game.over && n < 200; n++) {
    if (game.series.drive.offense === 1) {
      const mode: Mode = theirSnaps % 5 === 4 ? 'sim' : theirSnaps % 2 ? 'watch' : 'defend';
      theirSnaps++;
      modes.push(mode);
      if (mode === 'sim') {
        const before = log.wh.plays.length;
        game = simTheirDrive(game, base, FLOW, lineups, log).game;
        for (let i = before; i < log.wh.plays.length; i++) expect(log.wh.plays[i]![COL.inputs]).toBe(0);
        continue;
      }
      const playId = theirCall(game, base);
      const kind = base.plays.entries.find((p) => p.id === playId)!.type;
      const watch = mode === 'watch';
      const yourCall = watch ? null : callDefense(nextPlay(game, base).setup, base, seed ^ n);
      const np = nextPlay(game, base, yourCall, lineups, watch ? [] : [difficultyLayer(base, HARD, axisOfPlay(kind), 'defense')], watch);
      const me = watch ? null : createPlay(np.config, np.setup).disks.find((d) => d.side === 'defense' && d.role === 'LB')?.id ?? null;
      const person = (s: PlayState, k: number): PlayerInput[] => (watch ? [] : k % 9 === 0 ? [{ type: 'defSteer', x: Math.sin(k) * 0.8, y: -0.6 }] : k === 30 ? [{ type: 'defAction' }] : []);
      const r = screenSnap(game, np, playId, log, person, me);
      const after = finishPlay(game, r.state, playId, np.config, FLOW, { events: r.events, onField: np.onField }).game;
      finals.set(log.snap(game, np, playId, r.state, r.events, after), r.state);
      game = after;
      continue;
    }
    modes.push('play');
    const plays = base.plays.entries;
    const play = plays[(n * 7) % plays.length]!;
    const np = nextPlay(game, base, null, lineups, [difficultyLayer(base, HARD, axisOfPlay(play.type), 'offense')]);
    // Throw to the first receiver a few ticks after the snap; steer and juke once the ball is in someone's hands.
    let snapped = -1;
    const person = (s: PlayState, k: number): PlayerInput[] => {
      if (snapped < 0) snapped = k;
      // Carrying: steer, juke, a stiff-arm with his left arm, and hold him back now and then (patience; his burst is automatic).
      if (s.yac) return k % 6 === 0 ? [{ type: 'steer', x: Math.cos(k / 5) * 0.5, y: 1 }] : k % 23 === 0 ? [{ type: 'move', move: 'juke', dir: 1 }] : k % 29 === 0 ? [{ type: 'move', move: 'stiffArm', dir: -1 }] : k % 17 === 1 ? [{ type: 'patience', hold: true }] : k % 17 === 9 ? [{ type: 'patience', hold: false }] : [];
      const target = s.disks.find((d) => d.side === 'offense' && (d.role === 'WR' || d.role === 'TE'));
      return s.call.type === 'pass' && k === snapped + 14 + (n % 9) && s.ball.status === 'held' && target ? [{ type: 'throw', receiverId: target.id, style: n % 2 ? 'touch' : 'bullet' }] : [];
    };
    const r = screenSnap(game, np, play.id, log, person, null);
    const after = finishPlay(game, r.state, play.id, np.config, FLOW, { events: r.events, onField: np.onField }).game;
    finals.set(log.snap(game, np, play.id, r.state, r.events, after), r.state);
    game = after;
  }
  expect(game.over).toBe(true);
  return { wh: log.wh, finals, modes };
}

describe('the game screen play log', () => {
  for (const [label, lineups] of [['quick play', null], ['franchise lineups', (() => { const f = generateFranchise(7), [h, a] = f.league.teams.map((t) => t.id) as [string, string]; return matchLineups(f, h, a); })()]] as const) {
    it(`a scripted live game (${label}) replays every row bit for bit from the warehouse alone`, { timeout: 120_000 }, () => {
      const { wh: live, finals, modes } = scriptedGame(9091, lineups);
      expect(new Set(modes)).toEqual(new Set(['play', 'defend', 'sim', 'watch']));
      // Through the store's format and back, and merged with another game: nothing but the rows.
      const other = new LogWriter();
      other.game({ ...live.games[0]!, seed: 1 });
      const wh = unpackWarehouse(packWarehouse(mergeWarehouses([other.wh, live])));
      expect(wh.plays.length).toBe(live.plays.length);
      expect(wh.inputs.length).toBeGreaterThan(live.plays.length * 2);
      expect(wh.layers.length).toBeGreaterThan(1);
      // Held back (patience) and let go, and burst by himself in the open: both replay from the rows.
      expect(wh.inputs.filter((r) => INPUT_TYPES[r[2]!] === 'patience').length).toBeGreaterThan(2);
      expect([...finals.values()].some((f) => f.moves?.burstUsed)).toBe(true);
      if (process.env.PRINT) console.log(`live game (${label}): ${live.plays.length} rows, ${live.inputs.length} inputs, pack ${packedSize(packWarehouse(live))} chars`);
      for (let i = 0; i < wh.plays.length; i++) {
        const { state } = replayPlay(wh, i);
        expect(state.tick, `row ${i} ticks`).toBe(wh.plays[i]![COL.ticks]);
        expect(stateCheck(state), `row ${i} final state`).toBe(wh.plays[i]![COL.check]);
        const shown = finals.get(i);
        if (shown) expect(JSON.stringify(state), `row ${i} = the screen's play`).toBe(JSON.stringify(shown));
      }
      // The inputs are what make the rows: one throw a tick later is another play.
      const t = wh.inputs.findIndex((r) => r[2] === 1);
      expect(t).toBeGreaterThanOrEqual(0);
      const moved = { ...wh, inputs: wh.inputs.map((r, k) => (k === t ? [r[0]!, r[1]! + 1, ...r.slice(2)] : r)) };
      const row = wh.inputs[t]![0]!;
      expect(stateCheck(replayPlay(moved, row).state)).not.toBe(wh.plays[row]![COL.check]);
    });
  }
});

describe('LiveLog: XFL tries', () => {
  it("logs the AI's try as a twoPoint row that replays bit for bit with the game's tries layer", () => {
    const layer = { specialTeams: { tries: { mode: 'xfl' as const } } };
    const xfl = deepMerge(base, layer);
    const g0 = newGame(5150, xfl);
    // Team 1 has just scored: its try waits for the AI's pick.
    const g: GameState = { ...g0, try: { team: 1, after: { ...g0.series, drive: { ...g0.series.drive, offense: 1 } }, option: null } };
    const log = new LiveLog({ seed: g.seed, home: 'HOME', away: 'AWAY', engine: [layer] });
    log.begin();
    const r = simTheirPlay(g, xfl, DEFAULT_SCREEN.flow, null, log);
    expect(r.game.try ?? null).toBeNull();
    const wh = unpackWarehouse(packWarehouse(log.wh));
    expect(wh.plays.length).toBe(1);
    expect(PLAY_KINDS[wh.plays[0]![COL.kind]!]).toBe('twoPoint');
    expect(stateCheck(replayPlay(wh, 0).state)).toBe(wh.plays[0]![COL.check]);
  });
});
