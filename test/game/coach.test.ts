import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayResult, type PlayState, type SimEvent } from '../../engine/src';
import { catchDots, DEFAULT_CONTROLS, coachFacts, coachNote, DEFAULT_COACH as C, DEFAULT_TUTORIAL as T, lessonPlay, trackOpen, type CoachInput, type OpenTrack } from '../../src/game';

const moves = resolveConfig(DEFAULT_GAME_CONFIG).moves;
const W = C.words;
const down = (yards: number, timeMs: number): SimEvent => ({ type: 'ball_down', timeMs, result: { yards } as PlayResult });
const mv = (move: 'truck' | 'juke' | 'spin', outcome: 'beat' | 'held' | 'whiff', timeMs: number): SimEvent => ({ type: 'move', carrierId: 'o1', move, dir: 0, outcome, defenderId: outcome === 'whiff' ? null : 'd1', timing: 1, timeMs });
const fact = (move: 'truck' | 'juke' | 'spin', timeMs: number, contactMs: number | null, ydsAt = 3): CoachInput => ({ kind: 'move', move, timeMs, contactMs, ydsAt });
const thrown = (style: 'touch' | 'bullet', timeMs = 1000): SimEvent => ({ type: 'throw', receiverId: 'o1', timeMs, target: { x: 0, y: 20 }, arriveMs: timeMs + 600, style });
const rel = (open: number, peakOpen: number, peakAtMs: number, timeMs = 1000): CoachInput => ({ kind: 'release', receiverId: 'o1', timeMs, open, peakOpen, peakAtMs });
const arr = (behindYds: number, coverYds: number): CoachInput => ({ kind: 'arrive', receiverId: 'o1', behindYds, coverYds });

describe('coachNote: moves', () => {
  it('a move that beat its man, with the yards it gained after', () => {
    expect(coachNote([mv('juke', 'beat', 2000), down(7, 3000)], [fact('juke', 2000, 200, 3)], moves)?.text).toBe('Juke beat him: +4 yd');
    expect(coachNote([mv('truck', 'beat', 2000), down(9, 3000)], [fact('truck', 2000, 100, 3)], moves)).toMatchObject({ text: 'Trucked him: +6 yd', tone: 'good', key: 'beat', move: 'truck' });
    expect(coachNote([mv('spin', 'beat', 2000), down(3, 3000)], [fact('spin', 2000, 200, 3)], moves)?.text).toBe(W.beat.spin);
  });

  it('too early: the man was further off than the window', () => {
    const w = moves.moves.juke.window!;
    expect(coachNote([mv('juke', 'whiff', 2000)], [fact('juke', 2000, w.toMs + w.slackMs + 50)], moves)).toMatchObject({ text: W.early, tone: 'bad', key: 'early', move: 'juke' });
  });

  it('too late: he was already on you (by the window), or a press the engine never played with the tackle on it', () => {
    const w = moves.moves.juke.window!;
    expect(coachNote([mv('juke', 'held', 2000)], [fact('juke', 2000, w.fromMs - 100)], moves)?.text).toBe(W.late.juke);
    const tackle: SimEvent = { type: 'tackle', tacklerId: 'd1', carrierId: 'o1', timeMs: 2100, yards: 2 };
    expect(coachNote([tackle, down(2, 2100)], [{ kind: 'press', move: 'truck', timeMs: 2050, ready: true }], moves)?.text).toBe("Trucked too late: he'd already wrapped you");
    // …and one the engine refused because the last move was still under way says so.
    expect(coachNote([tackle, down(2, 2100)], [{ kind: 'press', move: 'truck', timeMs: 2050, ready: false }], moves)?.text).toBe(W.cooldown);
    // A press the engine did play is judged by its move.
    expect(coachNote([mv('truck', 'beat', 2050), down(9, 3000)], [{ kind: 'press', move: 'truck', timeMs: 2050, ready: true }, fact('truck', 2050, 100)], moves)?.text).toBe('Trucked him: +6 yd');
  });

  it('well timed but held, and nobody close enough', () => {
    expect(coachNote([mv('truck', 'held', 2000)], [fact('truck', 2000, 100)], moves)?.text).toBe(W.wonAnyway);
    expect(coachNote([mv('juke', 'whiff', 2000)], [fact('juke', 2000, null)], moves)?.text).toBe(W.nobody);
  });

  it('a move after the catch speaks over the throw', () => {
    const catchE: SimEvent = { type: 'catch', receiverId: 'o1', timeMs: 1600, yards: 20 };
    expect(coachNote([thrown('touch'), catchE, mv('juke', 'beat', 2000), down(25, 2500)], [fact('juke', 2000, 200, 21)], moves)?.text).toBe('Juke beat him: +4 yd');
  });

  it('a whiff at nobody after the move that beat its man does not hide it', () => {
    expect(coachNote([mv('truck', 'beat', 2000), mv('truck', 'whiff', 2600), down(9, 3000)], [fact('truck', 2000, 100), fact('truck', 2600, null)], moves)?.text).toBe('Trucked him: +6 yd');
  });

  it('nothing to say on a run with no move', () => {
    expect(coachNote([down(3, 2000)], [], moves)).toBeNull();
  });
});

describe('coachNote: throws', () => {
  const catchE = (yards: number): SimEvent => ({ type: 'catch', receiverId: 'o1', timeMs: 1600, yards });
  const inc: SimEvent = { type: 'incomplete', targetId: 'o1', timeMs: 1600 };
  it('late: he had been open and the window had closed at the release', () => {
    expect(coachNote([thrown('bullet'), inc], [rel(0.1, 0.9, 400), arr(0, 3)], moves)).toMatchObject({ text: W.lateThrow, tone: 'bad', key: 'lateThrow' });
    expect(coachNote([thrown('bullet'), catchE(8)], [rel(0.1, 0.9, 400), arr(0, 3)], moves)?.text).toBe(W.caughtLate);
  });
  it('behind him, out in front of him, into coverage, picked off', () => {
    expect(coachNote([thrown('bullet'), inc], [rel(0.9, 0.9, 900), arr(2, 4)], moves)?.text).toBe(W.behind);
    expect(coachNote([thrown('bullet'), inc], [rel(0.9, 0.9, 900), arr(-3, 4)], moves)?.text).toBe(W.ahead);
    expect(coachNote([thrown('bullet'), inc], [rel(0.9, 0.9, 900), arr(0, 1)], moves)?.text).toBe(W.coverage);
    expect(coachNote([thrown('bullet'), { type: 'interception', defenderId: 'd1', timeMs: 1600 }], [rel(0.9, 0.9, 900), arr(0, 1)], moves)?.text).toBe(W.picked);
    expect(coachNote([thrown('bullet'), catchE(8)], [rel(0.9, 0.9, 900), arr(2, 4)], moves)?.text).toBe(W.caughtBehind);
  });
  it('batted down at the line is not a drop', () => {
    expect(coachNote([thrown('bullet'), { type: 'bat', defenderId: 'd1', timeMs: 1000 }, inc], [rel(0.9, 0.9, 900)], moves)).toMatchObject({ text: W.batted, tone: 'bad', key: 'batted' });
  });
  it('touch over the top, a bullet into a tight window, on time', () => {
    expect(coachNote([thrown('touch'), catchE(30)], [rel(0.8, 0.8, 1000), arr(0, 3)], moves)).toMatchObject({ text: W.overTop, tone: 'good', key: 'overTop' });
    expect(coachNote([thrown('bullet'), catchE(8)], [rel(0.5, 0.6, 900), arr(0, 2)], moves)?.text).toBe(W.tight);
    expect(coachNote([thrown('bullet'), catchE(8)], [rel(0.8, 0.8, 1000), arr(0, 6)], moves)?.text).toBe(W.onTarget);
  });
});

describe('coach facts from real snaps', () => {
  /** A lesson snap, throwing to `to` after `wait` ticks, taking the facts the game screen takes each tick. */
  function run(i: number, to: string, wait: number, style: 'touch' | 'bullet' = 'bullet'): { s: PlayState; events: SimEvent[]; inputs: CoachInput[] } {
    const { config: cfg, setup, lesson } = lessonPlay(T, i);
    let s = step(createPlay(cfg, setup), [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], cfg);
    const events: SimEvent[] = [...s.events], inputs: CoachInput[] = [];
    let track: OpenTrack = {};
    for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) {
      const before = s;
      s = step(s, k === wait ? [{ type: 'throw', receiverId: to, style }] : [], cfg);
      events.push(...s.events);
      inputs.push(...coachFacts(before, s, cfg, track, null));
      track = trackOpen(track, catchDots(s, cfg, DEFAULT_CONTROLS.dots), s.timeMs);
    }
    return { s, events, inputs };
  }

  it('a caught throw on the first lesson takes a release and an arrival, and gets a throw note', () => {
    const r = run(0, 'o1', 10);
    expect(r.events.some((e) => e.type === 'catch')).toBe(true);
    expect(r.inputs.map((i) => i.kind)).toEqual(['release', 'arrive']);
    const note = coachNote(r.events, r.inputs, lessonPlay(T, 0).config.moves);
    expect([W.onTarget, W.tight, W.caughtBehind, W.caughtLate, W.overTop]).toContain(note?.text);
  });

  it('a juke on the Oklahoma drill takes the contact time and says it beat him', () => {
    const { config: cfg, setup, lesson } = lessonPlay(T, T.lessons.findIndex((l) => l.id === 'run'));
    let s = step(createPlay(cfg, setup), [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], cfg);
    const events: SimEvent[] = [], inputs: CoachInput[] = [];
    let sent = false;
    for (let k = 0; k < 3000 && s.phase !== 'resolved'; k++) {
      const before = s;
      const t = s.yac ? s.disks.find((d) => d.side === 'defense' && Math.hypot(d.pos.x - s.disks.find((c) => c.id === s.yac!.carrierId)!.pos.x, d.pos.y - s.disks.find((c) => c.id === s.yac!.carrierId)!.pos.y) < 3) : undefined;
      s = step(s, t && !sent ? [{ type: 'move', move: 'juke', dir: 1 }] : [], cfg);
      if (t && !sent) sent = true;
      events.push(...s.events);
      inputs.push(...coachFacts(before, s, cfg, {}, null));
      if (events.some((e) => e.type === 'move')) break;
    }
    const m = inputs.find((i) => i.kind === 'move');
    expect(m && m.kind === 'move' && m.contactMs !== null).toBe(true);
    expect(coachNote(events, inputs, cfg.moves)?.text.startsWith(W.beat.juke!)).toBe(true);
  });
});
