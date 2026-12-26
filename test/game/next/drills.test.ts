import { describe, expect, it } from 'vitest';
import { createPlay, duRushCue, step, type PlayerInput, type PlayState, type SimEvent } from '../../../engine/src';
import { DEFAULT_TUTORIAL, drillKick, drillsFor, drillsTile, lessonBase, lessonPlay, lessonVerdict, NEXT_DRILLS } from '../../../src/game';
import { DEFAULT_DIFFICULTY, difficultyLayer } from '../../../src/game/difficulty';
import { DEFAULT_NEXT_SETTINGS, NEXT_FEATURES, NEXT_NONE, nextLayers } from '../../../src/game/next';

const ON = { on: true, off: [] };
const LEVELS = DEFAULT_DIFFICULTY.levels.map((l) => l.id);
/** Every ready Next feature, as the screen lays them over a drill when they are all on. */
const allOn = nextLayers(ON);
/** A drill alone, as the screen runs it (your difficulty on top), with a hand on the controls. */
function play(id: string, hand: (s: PlayState) => PlayerInput[], opt: { seed?: number; level?: (typeof LEVELS)[number] } = {}, more = allOn, before: PlayerInput[] = []) {
  const t = { ...DEFAULT_TUTORIAL, lessons: NEXT_DRILLS.filter((d) => d.lesson.id === id).map((d) => d.lesson) };
  const d = t.lessons[0]!, axis = d.throwDrill || d.defend ? 'pass' : 'run';
  const { config, setup, lesson } = lessonPlay(t, 0, opt.level ? [difficultyLayer(lessonBase(t, 0), { run: opt.level, pass: opt.level }, axis, d.defend ? 'defense' : 'offense'), ...more] : more);
  let s = createPlay(config, opt.seed === undefined ? setup : { ...setup, seed: opt.seed });
  s = step(s, [{ type: 'callPlay', playId: lesson.playId }, ...before, { type: 'snap' }], config);
  const tape: SimEvent[] = [...s.events];
  let from: number | null = null;
  while (s.phase !== 'resolved' && s.timeMs < 30000) {
    s = step(s, hand(s), config);
    if (from === null && s.events.some((e) => e.type === 'throw')) from = s.losY - s.disks.find((d) => d.id === 'o0')!.pos.y;
    tape.push(...s.events.filter((e) => !tape.includes(e)));
  }
  return { s, tape, verdict: lessonVerdict(lesson, s, tape, false, from) };
}
const steer = (f: (s: PlayState) => { x: number; y: number } | null) => (s: PlayState): PlayerInput[] => [{ type: 'steer', ...(f(s) ?? { x: 0, y: 0 }) }];
const up = () => ({ x: 0, y: 1 });
const SEEDS = [1, 2, 3, 4, 5, 6, 8, 9, 10];

describe('the Next gameplay drills', () => {
  it('none while Next gameplay is off, or with their feature switched off', () => {
    expect(drillsFor(NEXT_NONE)).toBeNull();
    expect(drillsFor({ on: false, off: [] })).toBeNull();
    // On by default: the default settings offer what the master switch on does.
    expect(drillsFor(DEFAULT_NEXT_SETTINGS)).toEqual(drillsFor(ON));
    expect(drillsFor({ on: true, off: NEXT_DRILLS.map((d) => d.feature) })).toBeNull();
    expect(drillsFor(ON)!.lessons.length).toBeGreaterThan(0);
    // The freeze needs the two-speed stick: without it there is no such drill.
    expect(drillsFor(ON)!.lessons.map((l) => l.id)).not.toContain('freeze');
    expect(drillsFor(ON, true)!.lessons.map((l) => l.id)).toContain('freeze');
    expect(drillsTile({ lessons: [DEFAULT_TUTORIAL.lessons[0]!] })).toBe('One quick drill');
  });

  it('each belongs to a real feature and has its own words, and the first tutorial is untouched', () => {
    for (const d of NEXT_DRILLS) {
      expect(NEXT_FEATURES.map((f) => f.id)).toContain(d.feature);
      expect(DEFAULT_TUTORIAL.lessons.map((l) => l.id)).not.toContain(d.lesson.id);
      expect(d.lesson.hint.touch).not.toMatch(/key/i);
    }
    expect(drillsFor(ON)!.storageKey).not.toBe(DEFAULT_TUTORIAL.storageKey);
  });

  it('stumble: following the arrow saves him; running straight on or letting go does not', () => {
    const arrow = steer((s) => (s.stumble && s.stumble.graceUntilMs === undefined ? s.stumble.lean : up()));
    for (const opt of [...SEEDS.map((seed) => ({ seed })), ...LEVELS.map((level) => ({ level }))]) {
      const good = play('stumble', arrow, opt);
      expect(good.tape.some((e) => e.type === 'stumble' && e.phase === 'start')).toBe(true);
      expect(good.verdict).toBe('pass');
      expect(good.s.timeMs).toBeLessThan(15000);
      expect(play('stumble', steer(up), opt).verdict).toBe('miss');
      expect(play('stumble', steer((s) => (s.stumble ? null : up())), opt).verdict).toBe('miss');
    }
  });

  it('pocket: standing still is a sack; stepping up buys the throw, on every difficulty', () => {
    const throwAt = (ms: number, from: number | null) => (s: PlayState): PlayerInput[] => {
      const depth = s.losY - s.disks.find((d) => d.id === 'o0')!.pos.y;
      return [
        ...(from !== null && s.timeMs >= from ? [{ type: 'qbMove' as const, x: 0, y: depth > 3.4 ? 1 : 0 }] : []),
        ...(s.timeMs >= ms ? [{ type: 'throw' as const, receiverId: 'o1' }] : []),
      ];
    };
    for (const level of LEVELS) {
      const stood = play('pocket', throwAt(3000, null), { level });
      expect(stood.s.result?.outcome).toBe('sack');
      expect(stood.verdict).toBe('miss');
      for (const from of [400, 800, 1200, 1500]) expect([level, from, play('pocket', throwAt(3000, from), { level }).verdict]).toEqual([level, from, 'pass']);
      // Getting rid of it at once is a catch, but not the lesson.
      const quick = play('pocket', throwAt(1500, null), { level });
      expect(quick.verdict).toBe('miss');
      // Nor is drifting back or sliding across: whatever becomes of the throw, he didn't step up.
      for (const way of [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: -1, y: 0 }]) for (const from of [0, 400, 800, 1200]) {
        const drift = play('pocket', (s) => [...(s.timeMs >= from ? [{ type: 'qbMove' as const, ...way }] : []), ...(s.timeMs >= 2700 ? [{ type: 'throw' as const, receiverId: 'o1' }] : [])], { level });
        expect(drift.verdict).not.toBe('pass');
      }
      // A push and let go: too short a one isn't a step up, anything from there to well up the pocket is.
      const nudge = (forMs: number) => play('pocket', (s) => [...(s.timeMs >= 600 ? [{ type: 'qbMove' as const, x: 0, y: s.timeMs < 600 + forMs ? 1 : 0 }] : []), ...(s.timeMs >= 3000 ? [{ type: 'throw' as const, receiverId: 'o1' }] : [])], { level }).verdict;
      expect([200, 600, 900, 1200].map(nudge)).toEqual(['miss', 'pass', 'pass', 'pass']);
      // Holding it all the way up makes him a runner, and the screen says so.
      expect(play('pocket', (s) => (s.timeMs >= 300 ? [{ type: 'qbMove', x: 0, y: 1 }] : []), { level }).verdict).toBe('qbRun');
    }
  });

  /** The carrier and the nearest defender's distance. */
  const near = (s: PlayState): number => {
    const c = s.disks.find((d) => d.id === s.yac?.carrierId);
    return c ? Math.min(...s.disks.filter((d) => d.side === 'defense' && d.pos.y > c.pos.y - 1).map((d) => Math.hypot(d.pos.x - c.pos.x, d.pos.y - c.pos.y))) : 99;
  };

  it('chain: a second, different move flows out of the first; the same one, or one alone, is not it', () => {
    const hand = (second: 'spin' | 'juke' | null) => (s: PlayState): PlayerInput[] => {
      const used = s.moves?.active ? s.timeMs - s.moves.active.startMs : null;
      const move: PlayerInput[] = used === null ? (near(s) < 3 ? [{ type: 'move', move: 'juke', dir: 1 }] : []) : second && used > 250 && used < 900 ? [{ type: 'move', move: second, dir: -1 }] : [];
      return [{ type: 'steer', ...up() }, ...move];
    };
    for (const level of LEVELS) {
      expect([level, play('chain', hand('spin'), { level }).verdict]).toEqual([level, 'pass']);
      expect(play('chain', hand('juke'), { level }).verdict).toBe('miss');
      expect(play('chain', hand(null), { level }).verdict).toBe('miss');
    }
  });

  it('freeze: easing off and pushing out near him freezes him; running at full speed does not', () => {
    const hand = (easeAt: number) => {
      let from: number | null = null;
      return (s: PlayState): PlayerInput[] => {
        if (from === null && s.yac && near(s) < easeAt) from = s.timeMs;
        return [{ type: 'steer', ...up() }, { type: 'pace', share: from !== null && s.timeMs - from < 350 ? 0.6 : 1 }];
      };
    };
    for (const level of LEVELS) {
      for (const at of [5, 6, 7]) expect([level, at, play('freeze', hand(at), { level }).verdict]).toEqual([level, at, 'pass']);
      expect(play('freeze', hand(-1), { level }).verdict).toBe('miss');
    }
  });

  it('jump ball: up while the ball is in the air wins it; saying nothing, or anything else, does not', () => {
    const hand = (call: 'high' | 'secure' | 'run' | null, at = 1500) => (s: PlayState): PlayerInput[] => {
      const thrown = s.events.some((e) => e.type === 'throw');
      return [...(!thrown && s.timeMs >= at ? [{ type: 'throw' as const, receiverId: 'o1' }] : []), ...(thrown && call ? [{ type: 'catchCall' as const, call }] : [])];
    };
    for (const level of LEVELS) {
      for (const at of [600, 1000, 1500, 2200]) expect([level, at, play('highBall', hand('high', at), { level }).verdict]).toEqual([level, at, 'pass']);
      for (const call of ['secure', 'run', null] as const) for (const at of [600, 1000, 1500, 2200]) {
        const other = play('highBall', hand(call, at), { level });
        expect(other.verdict).toBe('miss');
        // And he really doesn't catch it: no "Try again" over a big gain.
        expect(other.tape.some((e) => e.type === 'catch')).toBe(false);
      }
    }
  });

  it('break free: a truck or a spin once he has you gets you out; waiting does not', () => {
    const hand = (move: 'truck' | 'spin' | null, afterMs: number) => {
      let held: number | null = null;
      return (s: PlayState): PlayerInput[] => {
        if (held === null && s.yac?.grip) held = s.timeMs;
        return [{ type: 'steer', ...up() }, ...(move && held !== null && s.timeMs >= held + afterMs ? [{ type: 'move' as const, move, dir: 1 as const }] : [])];
      };
    };
    for (const level of LEVELS) for (const more of [[], allOn]) {
      for (const move of ['truck', 'spin'] as const) for (const after of [100, 300, 500]) expect([level, more.length, move, after, play('breakFree', hand(move, after), { level }, more).verdict]).toEqual([level, more.length, move, after, 'pass']);
      expect(play('breakFree', hand(null, 0), { level }, more).verdict).toBe('miss');
    }
  });

  it('reach: up near the line dives for it; just running in is not it', () => {
    const hand = (from: number | null) => (s: PlayState): PlayerInput[] => {
      const c = s.disks.find((d) => d.id === s.yac?.carrierId);
      const left = c ? s.losY + 8 - c.pos.y : 99;
      return [{ type: 'steer', ...up() }, ...(from !== null && left <= from ? [{ type: 'move' as const, move: 'truck' as const }] : [])];
    };
    for (const level of LEVELS) for (const more of [[], allOn]) {
      for (const from of [0.8, 1.2]) expect([level, more.length, from, play('reach', hand(from), { level }, more).verdict]).toEqual([level, more.length, from, 'pass']);
      expect(play('reach', hand(null), { level }, more).verdict).toBe('miss');
    }
  });

  it('hot route: any route but the called one passes, the called one does not; only this lesson allows it', () => {
    const hand = (s: PlayState): PlayerInput[] => (s.timeMs >= 1800 ? [{ type: 'throw', receiverId: 'o1' }] : []);
    for (const level of LEVELS) for (const more of [[], allOn]) {
      // Every route a flick can ask of the man on the left: up, in and out.
      for (const routeId of ['go', 'post', 'slant', 'corner', 'out']) expect([level, routeId, play('hotRoute', hand, { level }, more, [{ type: 'setRoute', diskId: 'o1', routeId }]).verdict]).toEqual([level, routeId, 'pass']);
      expect(play('hotRoute', hand, { level }, more).verdict).toBe('miss');
    }
    expect([...DEFAULT_TUTORIAL.lessons, ...NEXT_DRILLS.map((d) => d.lesson)].filter((l) => l.hotRoute).map((l) => l.id)).toEqual(['hotRoute']);
  });

  it('rush: a move as the ring closes beats the block; early, mashed or no move does not', () => {
    const cfgOf = (level: (typeof LEVELS)[number], more: typeof allOn) => {
      const t = { ...DEFAULT_TUTORIAL, lessons: NEXT_DRILLS.filter((d) => d.lesson.id === 'rush').map((d) => d.lesson) };
      return lessonPlay(t, 0, [difficultyLayer(lessonBase(t, 0), { run: level, pass: level }, 'pass', 'defense'), ...more]).config;
    };
    for (const level of LEVELS) for (const more of [[], allOn]) {
      const config = cfgOf(level, more);
      const hand = (when: (inMs: number) => boolean, move: 'swim' | 'rip' = 'swim') => {
        let tries = 0;
        return (s: PlayState): PlayerInput[] => {
          const cue = duRushCue(s, config);
          if (!cue || !cue.ready || tries > 0 || !when(cue.bestInMs)) return [];
          tries++;
          return [{ type: 'defMove', move, dir: 1 }];
        };
      };
      const go = (h: (s: PlayState) => PlayerInput[]) => play('rush', h, { level }, more, [{ type: 'controlDefender', defenderId: 'd0' }]).verdict;
      for (const move of ['swim', 'rip'] as const) for (const off of [0, 80]) expect([level, more.length, move, off, go(hand((ms) => Math.abs(ms - off) < 20, move))]).toEqual([level, more.length, move, off, 'pass']);
      expect(go(hand((ms) => ms > 300))).toBe('miss');
      expect(go(() => [])).toBe('miss');
      // Mashing, at any beat: only the first try counts, so it is luck, one time in three at best.
      const beats = [100, 200, 300, 500, 800].flatMap((every) => [0, 150, 300, 450].map((from) => {
        let next = from;
        return go((s) => { if (s.timeMs < next) return []; next = s.timeMs + every; return [{ type: 'defMove', move: 'swim', dir: 1 }]; });
      }));
      expect([level, more.length, beats.filter((v) => v === 'pass').length <= beats.length / 3]).toEqual([level, more.length, true]);
    }
  });

  it('kick: a clean strike is good; short, long or wide is not, whatever the seed', () => {
    const t = { ...DEFAULT_TUTORIAL, lessons: NEXT_DRILLS.filter((d) => d.lesson.kick).map((d) => d.lesson) };
    const good = (press: { power: number; aim: number }, seed: number, more: typeof allOn) => {
      const k = drillKick({ ...t, setup: { ...t.setup, seed } }, 0, press, more).kick;
      return k.kind !== 'punt' && k.good;
    };
    for (const more of [[], allOn]) for (const seed of [7, ...SEEDS]) {
      for (const p of [{ power: 1, aim: 0 }, { power: 1.05, aim: 0.05 }, { power: 0.95, aim: -0.05 }]) expect([seed, p, good(p, seed, more)]).toEqual([seed, p, true]);
      for (const p of [{ power: 0.5, aim: 0 }, { power: 1.3, aim: 0 }, { power: 1, aim: 0.5 }, { power: 1, aim: -0.5 }]) expect([seed, p, good(p, seed, more)]).toEqual([seed, p, false]);
    }
  });

  it('kick: no snap passes it, whatever the play did', () => {
    const lesson = NEXT_DRILLS.find((d) => d.lesson.kick)!.lesson;
    for (const outcome of ['touchdown', 'catch', 'run'] as const) expect(lessonVerdict(lesson, { result: { outcome, yards: 80 } } as unknown as PlayState, [], true)).toBe('miss');
  });

  it('is deterministic: the same hand, the same play', () => {
    for (const id of NEXT_DRILLS.filter((d) => !d.lesson.kick).map((d) => d.lesson.id)) expect(play(id, steer(up)).s).toEqual(play(id, steer(up)).s);
  });
});
