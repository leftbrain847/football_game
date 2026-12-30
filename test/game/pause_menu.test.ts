/**
 * The pause menu (src/game/pause_menu.ts, docs/decisions/pause_menu.md): opening it and watching any play again leaves
 * the game exactly as a game that never paused; a recent snap is watched from the frames the screen drew (the very
 * states), an older one from its row (`replayPlay`), which ends as the row says.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type DefenseCall, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import { DEFAULT_SCREEN, LiveLog, finishPlay, newGame, nextPlay } from '../../src/game';
import { base } from './difficulty_harness';
import { COL, KICK_KIND, playJob, startJob, stateCheck, type Warehouse } from '../../src/league';
import { isRefused, LeagueGame, TakenInputs, type SnapPlayback } from '../../src/game/league_game';
import { boxScore, boxWords, DEFAULT_PAUSE_MENU, depthRows, FrameBuffer, pauseReel, playByPlay, ReplayGate, spotWords } from '../../src/game/pause_menu';
import { replayReel } from '../../src/game/replay_reel';
import { standardGames, type ParityGame } from '../league/stepper_fixtures';

const games = standardGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;
const ABBR = ['HOM', 'AWY'] as const;

/** Draw a watched snap as the screen does, every drawn state into `frames`; held at the snap for a few ticks. */
function drawSnap(p: SnapPlayback, frames: FrameBuffer): PlayState {
  frames.begin(p.first);
  let last = p.first, held = 0;
  for (let guard = 0; guard < 10000 && !p.done; guard++) {
    const s = p.next(held >= 5);
    if (!s) { held++; continue; }
    frames.push(s);
    last = s;
  }
  return last;
}

/** Open the menu and watch every snap again: the play-by-play, each reel, the box and depth charts. Returns what was watched. */
function pauseAndWatchAll(lg: LeagueGame, frames: FrameBuffer): { frames: number; rows: number; lines: number } {
  const wh = lg.view().log!;
  const lines = playByPlay(wh, ABBR, (r) => !!frames.frames(r));
  let fromFrames = 0, fromRows = 0;
  for (const l of lines) {
    const r = pauseReel(wh, l.row, frames);
    if (l.replay === 'none') { expect(r).toBeNull(); continue; }
    expect(r!.source).toBe(l.replay);
    const last = r!.reel.states[r!.reel.states.length - 1]!;
    // Either way the reel ends as the row says the snap ended.
    expect(stateCheck(last)).toBe(wh.plays[l.row]![COL.check]);
    expect(last.tick).toBe(wh.plays[l.row]![COL.ticks]);
    if (r!.source === 'frames') fromFrames++; else fromRows++;
  }
  boxScore(lg.view().box, lg.view().lineups);
  for (const l of lg.view().lineups) depthRows(l);
  return { frames: fromFrames, rows: fromRows, lines: lines.length };
}

describe('the pause menu changes nothing', () => {
  it('a game paused every few snaps, every play watched again each time, is the game that never paused (log, box, result)', () => {
    const g = byName('standard 1');
    const lg = new LeagueGame(startJob(g.ctx, g.job), ABBR), frames = new FrameBuffer(DEFAULT_PAUSE_MENU.bufferPlays);
    let snaps = 0, watchedFrames = 0, watchedRows = 0;
    for (let i = 0; i < 3000; i++) {
      const d = lg.next();
      if (d.kind === 'over') break;
      if (d.kind !== 'snap') continue;
      // Paused mid-snap (its step is taken, the snap is being drawn): the menu lists what is in the log, moving nothing.
      if (snaps % 7 === 3) {
        const before = JSON.stringify({ s: lg.state(), v: lg.view(), peek: lg.upcoming() });
        pauseAndWatchAll(lg, frames);
        expect(JSON.stringify({ s: lg.state(), v: lg.view(), peek: lg.upcoming() })).toBe(before);
      }
      drawSnap(d.playback, frames);
      frames.push(d.playback.last);
      frames.close(lg.whistle().row);
      snaps++;
      if (snaps % 5 === 0) {
        const w = pauseAndWatchAll(lg, frames);
        watchedFrames += w.frames;
        watchedRows += w.rows;
      }
    }
    expect(snaps).toBeGreaterThanOrEqual(20);
    expect(watchedFrames).toBeGreaterThan(0);
    expect(watchedRows).toBeGreaterThan(0);
    expect(JSON.stringify(lg.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  it('the state between steps is the same before and after a pause with every play watched', () => {
    const g = byName('standard xfl + house rule');
    const lg = new LeagueGame(startJob(g.ctx, g.job), ABBR), frames = new FrameBuffer(3);
    for (let k = 0; k < 4; k++) lg.simDrive();
    const before = JSON.stringify({ s: lg.state(), v: lg.view(), peek: lg.upcoming() });
    const w = pauseAndWatchAll(lg, frames);
    expect(w.rows).toBeGreaterThan(0);
    expect(JSON.stringify({ s: lg.state(), v: lg.view(), peek: lg.upcoming() })).toBe(before);
  });
});

describe('recent snaps from the frames drawn, older ones from their rows', () => {
  it('a buffered replay is the recorded frames themselves (the same states, from the last presnap one to the whistle)', () => {
    const g = byName('standard 2');
    const lg = new LeagueGame(startJob(g.ctx, g.job), ABBR), frames = new FrameBuffer(2);
    const drawn = new Map<number, PlayState[]>();
    for (let n = 0; n < 6;) {
      const d = lg.next();
      if (d.kind === 'over') break;
      if (d.kind !== 'snap') continue;
      const mine: PlayState[] = [d.playback.first];
      const spy = { begin: (s: PlayState) => frames.begin(s), push: (s: PlayState) => { if (mine[mine.length - 1] !== s) mine.push(s); frames.push(s); } } as unknown as FrameBuffer;
      // Draw through a spy that keeps its own copy of what was pushed.
      drawSnap(d.playback, spy);
      const row = lg.whistle().row!;
      frames.close(row);
      drawn.set(row, mine);
      n++;
    }
    const wh = lg.view().log!;
    expect(frames.rows.length).toBe(2);
    for (const row of frames.rows) {
      const r = pauseReel(wh, row, frames)!;
      expect(r.source).toBe('frames');
      const mine = drawn.get(row)!, snapAt = mine.findIndex((s) => s.phase !== 'presnap');
      const want = mine.slice(Math.max(0, snapAt - 1));
      expect(r.reel.states.length).toBe(want.length);
      r.reel.states.forEach((s, k) => expect(s).toBe(want[k]));
      // And they are the row's replay, state for state from that point (a watched snap is drawn from it).
      const fromRow = replayReel(wh, row);
      const tail = fromRow.states.slice(fromRow.states.length - want.length);
      expect(tail.map(stateCheck)).toEqual(want.map(stateCheck));
      expect(r.reel.snap - r.reel.start).toBe(1);
    }
    // Older rows are not held: they come from the log.
    const older = [...drawn.keys()].filter((row) => !frames.rows.includes(row));
    expect(older.length).toBe(4);
    for (const row of older) expect(pauseReel(wh, row, frames)!.source).toBe('row');
  });

  it('a snap you play: its frames kept under its row; watched again they are the states you played, ending as the row', () => {
    const g = byName('standard 3');
    const lg = new LeagueGame(startJob(g.ctx, g.job), ABBR), frames = new FrameBuffer(4);
    const ids = lg.view().base.plays.entries.map((p) => p.id);
    let played = 0;
    for (let i = 0; i < 400 && !lg.done && played < 3; i++) {
      const pre = lg.upcoming();
      if (!pre || pre.kind !== 'snap') { lg.step(); continue; }
      const offense = pre.snap.offense === 0;
      const l = lg.lineUp(offense ? { play: ids[played % ids.length]! } : { defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 1 } as DefenseCall });
      if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
      // The screen's loop: the call at once, then a step a tick, each drawn state into the buffer.
      const cfg = l.snap.config, taken = new TakenInputs(), call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
      let curr = createPlay(cfg, l.snap.setup);
      frames.begin(curr);
      curr = applyPresnapInputs(curr, [call], cfg).state;
      let pending: PlayerInput[] = [call];
      const mine: PlayState[] = [];
      for (let guard = 0; curr.phase !== 'resolved' && guard < 5000; guard++) {
        if (curr.tick === 6) pending.push({ type: 'snap' });
        frames.push(curr);
        taken.add(curr.tick, pending);
        curr = step(curr, pending, cfg);
        frames.push(curr);
        mine.push(curr);
        pending = [];
      }
      const r = lg.playYours(l, taken.all, curr, lg.yourTouchdown(l, curr) ? lg.tryOf(0) : undefined);
      if (isRefused(r)) throw new Error(r.refused);
      expect(r.matched).toBe(true);
      frames.close(r.matched ? r.row : null);
      const reel = pauseReel(lg.view().log!, r.row!, frames)!;
      expect(reel.source).toBe('frames');
      expect(reel.reel.states[reel.reel.states.length - 1]).toBe(curr);
      expect(mine).toContain(reel.reel.states[reel.reel.states.length - 2]);
      expect(stateCheck(curr)).toBe(lg.view().log!.plays[r.row!]![COL.check]);
      played++;
    }
    expect(played).toBe(3);
  });
});

describe('own loop (quick play): the screen\'s own play log', () => {
  it('a snap played on the screen\'s own loop replays from its drawn frames; older ones from their rows; pausing changes no row', () => {
    let game = newGame(7, base);
    const log = new LiveLog({ seed: 7, home: 'HOME', away: 'AWAY', engine: [{}] }), frames = new FrameBuffer(2);
    const FLOW = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 2 };
    const drawn = new Map<number, PlayState[]>(), finals = new Map<number, PlayState>();
    const plays = base.plays.entries;
    for (let n = 0; n < 5 && !game.over; n++) {
      const playId = plays[(n * 5) % plays.length]!.id, np = nextPlay(game, base);
      // As screen.ts runs a snap: the call shown at once and handed to the next step, a hike, then a step a tick.
      log.begin();
      let curr = createPlay(np.config, np.setup);
      frames.begin(curr);
      const mine: PlayState[] = [curr];
      curr = applyPresnapInputs(curr, [{ type: 'callPlay', playId }], np.config).state;
      let pending: PlayerInput[] = [{ type: 'callPlay', playId }];
      const events: SimEvent[] = [];
      for (let k = 0; curr.phase !== 'resolved' && k < 5000; k++) {
        if (k === 4) pending.push({ type: 'snap' });
        if (k === 40) pending.push({ type: 'steer', x: 0.5, y: 1 });
        frames.push(curr);
        if (mine[mine.length - 1] !== curr) mine.push(curr);
        log.inputs(curr.tick, pending);
        curr = step(curr, pending, np.config);
        frames.push(curr);
        mine.push(curr);
        events.push(...curr.events);
        pending = [];
      }
      const after = finishPlay(game, curr, playId, np.config, FLOW, { events, onField: np.onField }).game;
      const row = log.snap(game, np, playId, curr, events, after);
      frames.close(row);
      drawn.set(row, mine);
      finals.set(row, curr);
      game = after;
      // Paused after every snap: every snap watched again, the log unchanged.
      const before = JSON.stringify(log.wh);
      for (const l of playByPlay(log.wh, ['HOM', 'AWY'], (r) => !!frames.frames(r))) pauseReel(log.wh, l.row, frames);
      expect(JSON.stringify(log.wh)).toBe(before);
    }
    expect(drawn.size).toBe(5);
    expect(frames.rows.length).toBe(2);
    for (const [row, mine] of drawn) {
      const r = pauseReel(log.wh, row, frames)!;
      const last = r.reel.states[r.reel.states.length - 1]!;
      expect(stateCheck(last)).toBe(log.wh.plays[row]![COL.check]);
      if (frames.rows.includes(row)) {
        expect(r.source).toBe('frames');
        const snapAt = mine.findIndex((x) => x.phase !== 'presnap');
        const want = mine.slice(Math.max(0, snapAt - 1));
        expect(r.reel.states.length).toBe(want.length);
        r.reel.states.forEach((x, k) => expect(x).toBe(want[k]));
        expect(last).toBe(finals.get(row));
      } else expect(r.source).toBe('row');
    }
  });
});

describe('one replay at a time', () => {
  it('a second Watch while one loads or is open does nothing; closing (or a failed load) frees it', () => {
    const g = new ReplayGate();
    expect(g.start()).toBe(true);
    expect(g.busy && !g.open).toBe(true);
    expect(g.start()).toBe(false);
    g.opened();
    expect(g.open).toBe(true);
    expect(g.start()).toBe(false);
    g.ended();
    expect(g.busy).toBe(false);
    expect(g.start()).toBe(true);
    g.ended();
    expect(g.start()).toBe(true);
  });
});

describe('the frame buffer', () => {
  const s = (tick: number, phase: PlayState['phase'] = 'live'): PlayState => ({ tick, phase }) as PlayState;
  it('keeps the latest N snaps by row, drops the idle presnap, forgets a snap set up again, keeps none at 0', () => {
    const b = new FrameBuffer(2);
    const pre = [s(0, 'presnap'), s(1, 'presnap'), s(2, 'presnap')];
    b.begin(pre[0]!);
    b.push(pre[0]!);
    b.push(pre[1]!);
    b.push(pre[2]!);
    const live = [s(3), s(4, 'resolved')];
    for (const x of live) b.push(x);
    b.close(10);
    expect(b.frames(10)).toEqual([pre[2], ...live]);
    b.begin(s(0, 'presnap'));
    b.close(11);
    b.begin(s(0, 'presnap'));
    b.close(12);
    expect(b.rows).toEqual([11, 12]);
    expect(b.frames(10)).toBeUndefined();
    b.begin(s(0, 'presnap'));
    b.drop();
    b.close(13);
    expect(b.rows).toEqual([11, 12]);
    b.begin(s(0, 'presnap'));
    b.close(null);
    expect(b.rows).toEqual([11, 12]);
    const none = new FrameBuffer(0);
    none.begin(s(0));
    none.close(1);
    expect(none.rows).toEqual([]);
  });
});

describe('the play-by-play, box score and depth charts', () => {
  const g = byName('standard 1');
  const lg = new LeagueGame(startJob(g.ctx, g.job), ABBR);
  while (!lg.done) lg.simDrive();
  const wh: Warehouse = lg.view().log!;

  it('lists every row newest first (up to listMax), kicks in words with nothing to watch, snaps from their rows', () => {
    const all = playByPlay(wh, ABBR);
    expect(all.length).toBe(wh.plays.length);
    expect(all[0]!.row).toBe(wh.plays.length - 1);
    expect(all.every((l, k) => l.row === wh.plays.length - 1 - k)).toBe(true);
    for (const l of all) {
      const kick = wh.plays[l.row]![COL.kind]! >= KICK_KIND;
      expect(l.replay).toBe(kick ? 'none' : 'row');
      expect(l.situation.startsWith(ABBR[l.offense])).toBe(true);
      expect(l.text.length).toBeGreaterThan(0);
      // Distances and spots in whole yards ("inches" under one), play names in words.
      expect(l.situation).not.toMatch(/\d\.\d/);
      expect(l.text).not.toMatch(/^[a-z]|[a-z][A-Z]/);
    }
    expect(all.some((l) => l.big)).toBe(true);
    expect(playByPlay(wh, ABBR, () => false, { listMax: 5 }).length).toBe(5);
    expect(playByPlay(null, ABBR)).toEqual([]);
  });

  it('says where the ball is on any field', () => {
    expect(spotWords(75, 100)).toBe('own 25');
    expect(spotWords(50, 100)).toBe('midfield');
    expect(spotWords(35, 100)).toBe('opp 35');
    expect(spotWords(45, 80)).toBe('own 35');
  });

  it('the box score lists who did something by team; depth charts read the lineups; none without rosters', () => {
    const teams = boxScore(lg.view().box, lg.view().lineups);
    expect(teams.map((t) => t.team)).toEqual([0, 1]);
    expect(teams.every((t) => t.rows.length > 0)).toBe(true);
    expect(teams[0]!.rows[0]!.words).toMatch(/^\d+\/\d+ -?\d+ yds/);
    expect(boxScore(lg.view().box, null)).toEqual([]);
    expect(boxWords({})).toBe('');
    expect(boxWords({ ra: 3, ry: 12, rt: 1 })).toBe('3 car 12 yds 1 TD');
    const d = depthRows(lg.view().lineups[0]);
    expect(d.find((r) => r.slot === 'QB')?.names).toMatch(/^#\d+ /);
  });
});

describe('the screen\'s wiring', () => {
  // No DOM harness for screen.ts: these read its source for the wiring (the behaviour is the module above).
  const src = readFileSync('src/client/game/screen.ts', 'utf8');
  it('every drawn state goes into the buffer; each snap is closed under its row at the whistle', () => {
    expect(src).toMatch(/curr = played \?\? step\(curr, pending, cfg\(\)\);\s*frames\.push\(curr\);/);
    expect(src).toMatch(/const row = liveLog\?\.snap\([^;]*;\s*frames\.push\(state\);\s*frames\.close\(row \?\? null\);/);
    expect(src).toMatch(/const w = lg!\.whistle\(\);\s*frames\.push\(state\);\s*frames\.close\(w\.row\);/);
    expect(src).toMatch(/frames\.close\(r\.matched \? r\.row : null\);/);
  });
  it('the menu holds the game as the other sheets do, and a replay keeps it held until Resume', () => {
    expect(src).toMatch(/function openPause\(\): void \{\s*if \(replay\.busy\) return;\s*if \(sheetAt !== null\) return closeSheet\(\);\s*blur\(\);\s*sheetAt = hold\(\);/);
    expect(src).toMatch(/if \(replay\.busy\) return;\s*if \(helpAt !== null\)/);
    expect(src).toMatch(/onClose: \(\) => \{\s*replay\.ended\(\);\s*if \(sheetAt !== null && !stopped\) showPause\(\);/);
    // Only one replay: Watch asks the gate first; a load that finds the menu gone, or fails, frees it.
    expect(src).toMatch(/function watchAgain\([^)]*\): void \{\s*(\/\/[^\n]*\s*)*if \(!replay\.start\(\)\) return;/);
    expect(src).toMatch(/if \(!r \|\| sheetAt === null \|\| stopped\) return replay\.ended\(\);/);
    expect(src).toMatch(/\.catch\(\(e: unknown\) => \{\s*replay\.ended\(\);/);
  });
});
