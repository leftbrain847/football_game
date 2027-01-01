/**
 * Moves in the lessons and drills (`moves.touch`, `DRILL_TOUCH`): a won truck or stiff-arm lands when the two men touch and
 * moves him at a hit's speed, a won spin goes round him, and no game's config has any of it.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, step, threatOf, type MoveKind, type PlayState, type SimEvent, type Stone, type Threat } from '../../engine/src';
import { contactYds } from '../../engine/src/sim/collide';
import { wayRound } from '../../engine/src/sim/touch';
import { DEFAULT_TUTORIAL as T, DRILL_TOUCH, lessonBase, lessonPlay, NEXT_DRILLS } from '../../src/game';
import { DEFAULT_DIFFICULTY, difficultyLayer } from '../../src/game/difficulty';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../../src/game/next';
import { BC_NO_DOWNS } from '../../src/game/next/bc';

const RUN = T.lessons.findIndex((l) => l.id === 'run');
const LEVELS = DEFAULT_DIFFICULTY.levels.map((l) => l.id);
/** Well-timed presses, ms before contact. */
const GOOD = [100, 200, 300, 400];

/** The run lesson's first man, beaten by one move: each tick from the press until he is behind. `touch` off: the lesson as it was. */
function beat(move: MoveKind, pressMs: number, dir: -1 | 1, level: (typeof LEVELS)[number], touch = true) {
  const t = touch ? T : { ...T, lessons: T.lessons.map((l) => (l.id === 'run' ? { ...l, layer: { ...l.layer, moves: { ...l.layer.moves, touch: undefined } } } : l)) };
  const { config, setup, lesson } = lessonPlay(t, RUN, [difficultyLayer(lessonBase(t, RUN), { run: level, pass: level }, 'run', 'offense'), ...nextLayers(DEFAULT_NEXT_SETTINGS), BC_NO_DOWNS]);
  let s = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], config);
  let him: string | null = null;
  const seen: { landed: boolean; gap: number; pushed: number; right: number; ahead: number }[] = [];
  const dt = config.sim.tickMs / 1000;
  for (let k = 0; k < 2000 && s.phase !== 'resolved'; k++) {
    const threat: Threat | null = him ? null : threatOf(s, config), press = !!s.yac && !!threat && threat.contactMs < pressMs, was = s;
    s = step(s, press ? [{ type: 'move', move, dir }] : [], config);
    if (press) him = threat!.defenderId;
    if (!him || !s.yac) continue;
    const at = (x: PlayState, id: string) => x.disks.find((d) => d.id === id)!;
    const c = at(s, s.yac.carrierId), d = at(s, him), d0 = at(was, him), v = Math.hypot(c.vel.x, c.vel.y) || 1;
    const dx = d.pos.x - c.pos.x, dy = d.pos.y - c.pos.y;
    // Where his own legs took him this tick: how far that is from the runner, and how far he was moved from there.
    const own = { x: d0.pos.x + d.vel.x * dt, y: d0.pos.y + d.vel.y * dt };
    seen.push({ landed: !!was.moves?.active?.shove && !s.moves?.active?.shove, gap: Math.hypot(own.x - c.pos.x, own.y - c.pos.y), pushed: Math.hypot(d.pos.x - own.x, d.pos.y - own.y), right: (dx * c.vel.y - dy * c.vel.x) / v, ahead: (dx * c.vel.x + dy * c.vel.y) / v });
    if (seen.at(-1)!.ahead < -1) break;
  }
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!, d = s.disks.find((x) => x.id === him)!;
  return { seen, touchYds: contactYds(c, d, config) + DRILL_TOUCH.gapYds };
}

describe('moves in the lessons land on touch', () => {
  it('a won truck or stiff-arm lands once the two touch, and moves him over several ticks, at every level', () => {
    for (const level of LEVELS) for (const move of ['truck', 'stiffArm'] as const) for (const ms of GOOD) {
      const { seen, touchYds } = beat(move, ms, 1, level), hit = seen.filter((x) => x.landed), at = [level, move, ms];
      expect([...at, hit.length]).toEqual([...at, 1]);
      // Touching, or as near as the two came (a man off to the side is brushed, not met).
      expect([...at, hit[0]!.gap <= Math.max(touchYds, Math.min(...seen.map((x) => x.gap)) + 0.1)]).toEqual([...at, true]);
      expect([...at, Math.max(...seen.map((x) => x.pushed)) < 0.9]).toEqual([...at, true]);
    }
  });

  it('as it was, the same stiff-arm landed at the end of the tackler\'s reach, all in one tick', () => {
    const { seen, touchYds } = beat('stiffArm', 200, 1, 'allPro', false), hit = seen.find((x) => x.landed)!;
    expect(hit.gap).toBeGreaterThan(touchYds + 0.4);
    expect(hit.pushed).toBeGreaterThan(1.1);
  });

  it('a won spin goes round him: clear of his shoulders as they pass, the way you flicked, at every level', () => {
    for (const level of LEVELS) for (const ms of GOOD) for (const dir of [-1, 1] as const) {
      const { seen } = beat('spin', ms, dir, level), level_ = seen.find((x) => x.ahead <= 0)!;
      const at = [level, ms, dir];
      expect([...at, level_.right * dir < 0]).toEqual([...at, true]);
      expect([...at, Math.min(...seen.map((x) => Math.hypot(x.right, x.ahead))) > 1]).toEqual([...at, true]);
    }
  });

  it('no game has it, only the lessons and drills on moves', () => {
    expect(DEFAULT_GAME_CONFIG.moves.touch).toBeUndefined();
    expect(nextLayers(DEFAULT_NEXT_SETTINGS).some((l) => l.moves?.touch)).toBe(false);
    expect([...T.lessons, ...NEXT_DRILLS.map((d) => d.lesson)].filter((l) => l.layer.moves?.touch).map((l) => l.id)).toEqual(['run', 'chain', 'breakFree']);
  });
});

describe('timing in the lesson', () => {
  /** The run lesson at a jog (`share` of his speed), one move sent the first time the man is `from` to `to` ms away. */
  const jog = (move: MoveKind, from: number, to: number, level: (typeof LEVELS)[number]) => {
    const { config, setup, lesson } = lessonPlay(T, RUN, [difficultyLayer(lessonBase(T, RUN), { run: level, pass: level }, 'run', 'offense'), ...nextLayers(DEFAULT_NEXT_SETTINGS), BC_NO_DOWNS]);
    let s = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], config);
    for (let k = 0; k < 2000 && s.phase !== 'resolved'; k++) {
      const t: Threat | null = threatOf(s, config), go = !!s.yac && !!t && t.contactMs >= from && t.contactMs <= to;
      s = step(s, [{ type: 'pace', share: 0.4 }, { type: 'steer', x: 0, y: 1 }, ...(go ? [{ type: 'move' as const, move, dir: 1 as const }] : [])], config);
      const e = s.events.find((x: SimEvent) => x.type === 'move');
      if (e?.type === 'move') return e.outcome;
    }
    return null;
  };
  it('in time always wins; more than half a second early never does, at every level', () => {
    for (const level of LEVELS) for (const move of ['juke', 'truck', 'spin', 'stiffArm', 'hurdle'] as const) {
      expect([level, move, jog(move, 0, 480, level)]).toEqual([level, move, 'beat']);
      expect([level, move, jog(move, 520, 2000, level)]).toEqual([level, move, 'whiff']);
    }
  });
});

describe('one move after another', () => {
  it('a second move flicked straight after a won truck or stiff-arm does not cancel its hit', () => {
    for (const first of ['truck', 'stiffArm'] as const) for (const second of ['juke', 'spin'] as const) for (const gap of [50, 100, 150, 200, 250]) {
      const { config, setup, lesson } = lessonPlay(T, RUN, [...nextLayers(DEFAULT_NEXT_SETTINGS), BC_NO_DOWNS]);
      let s = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], config), at = -1, done = 0;
      for (let k = 0; k < 400 && s.phase !== 'resolved' && (at < 0 || s.timeMs < at + 1200); k++) {
        const t: Threat | null = threatOf(s, config), go = at < 0 && !!s.yac && !!t && t.contactMs < 250;
        if (go) at = s.timeMs;
        s = step(s, go ? [{ type: 'move', move: first, dir: 1 }] : at >= 0 && s.timeMs === at + gap ? [{ type: 'move', move: second, dir: 1 }] : [], config);
        done = Math.max(done, s.moves?.active?.push?.done ?? 0);
      }
      const yds = config.moves.moves[first].shoveYds;
      expect([first, second, gap, done > yds * 0.9]).toEqual([first, second, gap, true]);
    }
  });

  // Not on Rookie, and not from every distance: slower men are never near enough unless you keep running at them, as before.
  it('two in a row still works with the stick left alone', () => {
    const t = { ...T, lessons: NEXT_DRILLS.filter((d) => d.lesson.id === 'chain').map((d) => d.lesson) }, L = t.lessons[0]!;
    for (const level of LEVELS.filter((l) => l !== 'rookie')) for (const ms of [100, 300]) for (const gap of [100, 200, 300]) {
      const { config, setup } = lessonPlay(t, 0, [difficultyLayer(lessonBase(t, 0), { run: level, pass: level }, 'run', 'offense'), ...nextLayers(DEFAULT_NEXT_SETTINGS)]);
      let s = step(createPlay(config, setup), [{ type: 'callPlay', playId: L.playId }, { type: 'snap' }], config), at = -1;
      const tape: SimEvent[] = [];
      for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) {
        const th: Threat | null = threatOf(s, config), go = at < 0 && !!s.yac && !!th && th.contactMs < ms;
        if (go) at = s.timeMs;
        s = step(s, go ? [{ type: 'move', move: 'juke', dir: 1 }] : at >= 0 && s.timeMs === at + gap ? [{ type: 'move', move: 'spin', dir: 1 }] : [], config);
        tape.push(...s.events);
      }
      expect([level, ms, gap, L.passWhen!(tape, null, s)]).toEqual([level, ms, gap, true]);
    }
  });

  it('a spin with no way asked for never goes round him out of bounds', () => {
    const { config } = lessonPlay(T, RUN), c = { pos: { x: 52, y: 40 }, vel: { x: 0, y: 8 } } as Stone, up = { x: 0, y: 1 };
    const way = (x: number, him: number, asked: -1 | 0 | 1 = 0) => wayRound({ ...c, pos: { x, y: 40 } }, { ...c, pos: { x: x + him, y: 43 } }, up, asked, DRILL_TOUCH, config);
    expect([way(26, -0.2), way(26, 0.2)]).toEqual([1, -1]);
    expect([way(52, -0.2), way(1.5, 0.2)]).toEqual([-1, 1]);
    // The way you flicked is yours.
    expect(way(52, -0.2, 1)).toBe(1);
  });
});
