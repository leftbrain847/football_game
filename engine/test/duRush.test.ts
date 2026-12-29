import { describe, expect, it } from 'vitest';
import { canGetOff, duRushCue, duRushMove, engagementOf, inputsFromLog, rushChance, rushTiming, runPlay, step, type DuRush, type PlayState, type PlayerInput, type ResolvedConfig } from '../src';
import { RUSH_MOVES } from '../src/config/next/du';
import { SETUP, disk, feed, fullConfig, play } from './helpers';

const ON = fullConfig({ next: { du: { enabled: true } }, qb: { policy: 'player' } });
const OFF = fullConfig({ qb: { policy: 'player' } });
const start = (dl: string): PlayerInput[] => [{ type: 'controlDefender', defenderId: dl }, { type: 'callPlay', playId: 'slants' }, { type: 'snap' }];
const lineman = (s: PlayState, k = 0) => s.disks.filter((d) => d.role === 'DL').sort((a, b) => a.pos.x - b.pos.x)[k]!.id;

/** Your lineman, snapped, stepped until he is blocked (with `cue` ready). */
function blocked(cfg: ResolvedConfig, seed: number, k = 0): PlayState {
  let s = play(cfg, { ...SETUP, seed, yardsToGoal: 70 });
  s = feed(s, start(lineman(s, k)), cfg);
  for (let i = 0; i < 40 && s.phase === 'live' && !engagementOf(s.line, s.human!.id); i++) s = step(s, [], cfg);
  return s;
}
/** Step until `when`, feeding nothing. */
function until(s: PlayState, cfg: ResolvedConfig, when: (s: PlayState) => boolean, max = 60): PlayState {
  for (let i = 0; i < max && s.phase === 'live' && !when(s); i++) s = step(s, [], cfg);
  return s;
}

describe('your pass rush, off', () => {
  it('a move does nothing and leaves no state: plays with and without the presses are the same', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const presses = Array.from({ length: 12 }, (_, i) => ({ tick: 6 + i * 4, input: { type: 'defMove', move: RUSH_MOVES[i % 4]!, dir: i % 2 ? 1 : -1 } as PlayerInput }));
      const run = (extra: { tick: number; input: PlayerInput }[]) => {
        const cfg = fullConfig();
        const id = lineman(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }));
        return runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [...start(id).map((input, i) => ({ tick: Math.floor(i / 2), input })), ...extra], log: false }).state;
      };
      const a = run([]), b = run(presses);
      expect(b).toEqual(a);
      expect(a.human && 'rush' in a.human).toBe(false);
    }
  });
  it('shows no cue', () => {
    expect(duRushCue(blocked(OFF, 3), OFF)).toBeNull();
  });
  it('on, a play with no defender taken is the same play (the engine\'s own defenders told not to play the ball, `du.ai`)', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = (on: boolean) => runPlay({ config: fullConfig({ next: { du: { enabled: on, ai: { enabled: false } } } }), setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      expect(run(true)).toEqual(run(false));
    }
  });
});

describe('his hands', () => {
  it('the cue counts down to the best moment and starts over after each punch', () => {
    let s = blocked(ON, 5);
    const H = ON.next.du.rush.hands;
    const first = duRushCue(s, ON)!;
    expect(first.bestInMs).toBeGreaterThan(0);
    expect(first.bestInMs).toBeLessThanOrEqual(H.firstMs);
    let resets = 0, last = first.bestInMs, best = 0;
    for (let i = 0; i < 40; i++) {
      s = step(s, [], ON);
      const c = duRushCue(s, ON);
      if (!c) break;
      best = Math.max(best, c.timing);
      if (c.bestInMs > last) resets++;
      else expect(last - c.bestInMs).toBeCloseTo(ON.sim.tickMs, 6);
      last = c.bestInMs;
    }
    expect(resets).toBeGreaterThanOrEqual(1);
    expect(best).toBeGreaterThan(0.8);
  });
  it('a press just after a punch is late for it, not early for the next', () => {
    const { idealMs, windowMs } = ON.next.du.rush.hands;
    let late = 0, soon = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let s = blocked(ON, seed), was = s.human?.rush?.punchMs;
      for (let i = 0; i < 40 && s.phase === 'live' && was !== undefined && s.human?.rush?.punchMs === was; i++) s = step(s, [], ON);
      const r = s.human?.rush;
      if (!duRushCue(s, ON) || r?.lastMs === undefined) continue;
      expect(r.lastMs).toBeLessThanOrEqual(s.timeMs);
      for (let i = 0; i < 9 && duRushCue(s, ON); i++, s = step(s, [], ON)) {
        const e = step(s, [{ type: 'defMove', move: 'rip', dir: 1 }], ON).events.find((x) => x.type === 'rushMove');
        if (e?.type !== 'rushMove' || s.human!.rush!.lastMs !== r.lastMs) continue;
        const gone = s.timeMs - r.lastMs + idealMs, ahead = r.punchMs - s.timeMs - idealMs;
        expect(e.early).toBe(ahead <= gone);
        expect(e.quality).toBeCloseTo(Math.max(0, 1 - Math.min(Math.abs(gone), Math.abs(ahead)) / windowMs), 6);
        if (e.early) soon++; else late++;
      }
    }
    expect(late).toBeGreaterThan(3);
    expect(soon).toBeGreaterThan(3);
  });
  it('timing is best a moment before the punch and nothing a window away', () => {
    const { idealMs, windowMs } = ON.next.du.rush.hands;
    expect(rushTiming({ punchMs: 1000 + idealMs }, 1000, ON)).toBe(1);
    expect(rushTiming({ punchMs: 1000 + idealMs + windowMs }, 1000, ON)).toBe(0);
    expect(rushTiming({ punchMs: 1000 + idealMs - windowMs }, 1000, ON)).toBe(0);
  });
});

describe('the moves', () => {
  const s = blocked(ON, 5);
  const e = engagementOf(s.line, s.human!.id)!;
  const b = { me: disk(s, s.human!.id), blockers: e.blockerIds.map((id) => disk(s, id)) };
  const fresh: DuRush = { ...s.human!.rush!, lean: 0, overUntilMs: 0, anchorUntilMs: 0, driveUntilMs: 0, used: {} };
  const chance = (move: (typeof RUSH_MOVES)[number], side: -1 | 1, q: number, r: Partial<DuRush> = {}) => rushChance(b, move, side, q, { ...fresh, ...r }, s, ON);

  it('better timing always helps; a blocker who has seen it is harder; going the way he leans is worse than going the other way', () => {
    for (const m of RUSH_MOVES) {
      expect(chance(m, 1, 1)).toBeGreaterThan(chance(m, 1, 0));
      expect(chance(m, 1, 1, { used: { [m]: 2 } })).toBeLessThan(chance(m, 1, 1));
      if (m !== 'bull') expect(chance(m, -1, 1, { lean: 1 })).toBeGreaterThan(chance(m, 1, 1, { lean: 1 }));
    }
  });
  it('the spin is the counter: worst of the three cold, best once he has overset; a bull sets up the swim', () => {
    expect(chance('spin', -1, 1)).toBeLessThan(chance('swim', -1, 1));
    expect(chance('spin', -1, 1, { lean: 1 })).toBeGreaterThan(chance('swim', -1, 1, { lean: 1 }));
    expect(chance('swim', 1, 1, { anchorUntilMs: s.timeMs + 500 })).toBeGreaterThan(chance('swim', 1, 1));
  });

  /** One press at the best moment on each of many plays: how it went. */
  const tries = (move: (typeof RUSH_MOVES)[number]) => Array.from({ length: 40 }, (_, i) => {
    const at = until(blocked(ON, i + 1), ON, (x) => (duRushCue(x, ON)?.timing ?? 0) > 0.8);
    return { at, out: step(at, [{ type: 'defMove', move, dir: 1 }], ON) };
  }).filter((x) => duRushCue(x.at, ON));

  it('a swim that works frees him past the blocker; one that fails overcommits the blocker to that side', () => {
    let won = 0, lost = 0, squared = 0;
    for (const { at, out } of tries('swim')) {
      const ev = out.events.find((x) => x.type === 'rushMove');
      if (!ev || ev.type !== 'rushMove') throw new Error('no move');
      expect(ev).toMatchObject({ move: 'swim', dir: 1 });
      const id = at.human!.id, e = engagementOf(at.line, id)!;
      if (ev.made) {
        won++;
        expect(engagementOf(out.line, id)).toBeUndefined();
        expect(out.line!.freeUntil[id]!).toBeGreaterThan(out.timeMs);
      } else if (engagementOf(out.line, id)) {
        lost++;
        expect(out.human!.rush!.lean).toBe(1);
        // Held there for the counter, then he squares up again.
        const later = until(out, ON, (x) => x.timeMs >= out.timeMs + ON.next.du.rush.setUp.overMs + 700);
        if (later.phase === 'live' && engagementOf(later.line, id)?.sinceMs === e.sinceMs) {
          squared++;
          expect(later.human!.rush!.lean).toBeLessThan(0.2);
        }
      }
      // Too soon for another.
      expect(duRushMove(out, 'rip', -1, ON)).toBe(out);
    }
    expect(won).toBeGreaterThan(3);
    expect(lost).toBeGreaterThan(3);
    expect(squared).toBeGreaterThan(0);
  });

  it('a bull that works walks the pocket back and never sheds by itself', () => {
    let driven = 0;
    for (const { at, out } of tries('bull')) {
      const ev = out.events.find((x) => x.type === 'rushMove');
      if (ev?.type !== 'rushMove' || !ev.made) continue;
      let a = out, base = step(at, [], ON);
      for (let i = 0; i < 6; i++) { a = step(a, [], ON); base = step(base, [], ON); }
      const id = at.human!.id;
      if (!engagementOf(a.line, id) || !engagementOf(base.line, id)) continue;
      driven++;
      expect(engagementOf(a.line, id)!.contact.y).toBeLessThan(engagementOf(base.line, id)!.contact.y);
    }
    expect(driven).toBeGreaterThan(3);
  });

  it('the stick works the block to that side and the blocker leans with it', () => {
    const from = blocked(ON, 5);
    const go = (x: number) => { let p = step(from, [{ type: 'defSteer', x, y: 0 }], ON); for (let i = 0; i < 8; i++) p = step(p, [], ON); return p; };
    const r = go(1), l = go(-1), id = from.human!.id;
    expect(r.human!.rush!.lean).toBeGreaterThan(0.3);
    expect(l.human!.rush!.lean).toBeLessThan(-0.3);
    expect(disk(r, id).pos.x).toBeGreaterThan(disk(l, id).pos.x);
  });
});

it('a logged snap with the moves on replays bit for bit', () => {
  const cfg = fullConfig({ next: { du: { enabled: true } } });
  let moves = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const setup = { ...SETUP, seed, yardsToGoal: 70 };
    const id = lineman(play(cfg, setup), seed % 3);
    const inputs = [...start(id).map((input, i) => ({ tick: Math.floor(i / 2), input })), { tick: 8, input: { type: 'defSteer', x: 1, y: 0 } as PlayerInput },
      ...Array.from({ length: 10 }, (_, i) => ({ tick: 14 + i * 5, input: { type: 'defMove', move: RUSH_MOVES[(i + seed) % 4]!, dir: i % 2 ? 1 : -1 } as PlayerInput }))];
    const a = runPlay({ config: cfg, setup, inputs, log: true });
    const b = runPlay({ config: cfg, setup, inputs: inputsFromLog(a.log!), log: false });
    expect(b.state).toEqual(a.state);
    moves += a.log!.ticks.flatMap((t) => t.events).filter((e) => e.type === 'rushMove').length;
  }
  expect(moves).toBeGreaterThan(8);
});

it('what the blocker has seen stays with him when you switch men and back', () => {
  let s = until(blocked(ON, 5), ON, (x) => duRushCue(x, ON) !== null);
  const id = s.human!.id;
  s = step(s, [{ type: 'defMove', move: 'bull' }], ON);
  expect(s.human!.rush!.used).toEqual({ bull: 1 });
  const other = s.disks.find((d) => d.role === 'S')!.id;
  s = step(s, [{ type: 'controlDefender', defenderId: other }], ON);
  expect(s.human!.rush).toBeUndefined();
  s = step(s, [{ type: 'controlDefender', defenderId: id }], ON);
  expect(s.human!.rush!.used).toEqual({ bull: 1 });
  // With the feature off a switch carries nothing.
  const off = blocked(OFF, 5);
  expect(Object.keys(step(off, [{ type: 'controlDefender', defenderId: other }], OFF).human!).sort()).toEqual(['id', 'jump', 'moveReadyMs', 'steer']);
});

it('the open side stays the open side as he bends round the passer', () => {
  // The same block with the ball put all the way round in front of him, a degree at a time: the way + lean is never jumps.
  const s = until(blocked(ON, 5), ON, (x) => duRushCue(x, ON) !== null);
  const e = engagementOf(s.line, s.human!.id)!, qb = s.disks.find((d) => d.role === 'QB')!.id;
  let last: { x: number; y: number } | null = null;
  for (let deg = -170; deg <= -10; deg++) {
    const a = (deg * Math.PI) / 180;
    const at = { ...s, disks: s.disks.map((d) => (d.id === qb ? { ...d, pos: { x: e.contact.x + 5 * Math.cos(a), y: e.contact.y + 5 * Math.sin(a) } } : d)) };
    const w = duRushCue(at, ON)!.across;
    if (last) expect(w.x * last.x + w.y * last.y).toBeGreaterThan(0.99);
    last = w;
    if (deg === -90) expect(w.x).toBeCloseTo(1, 6);
  }
});

it('against a run block too, and a double team is harder', () => {
  let moved = 0, doubles = 0;
  for (let seed = 1; seed <= 30; seed++) {
    let s = play(ON, { ...SETUP, seed, yardsToGoal: 70 });
    s = feed(s, [{ type: 'controlDefender', defenderId: lineman(s, 1) }, { type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], ON);
    s = until(s, ON, (x) => duRushCue(x, ON) !== null, 40);
    const cue = duRushCue(s, ON);
    if (!cue) continue;
    expect(s.line!.mode).toBe('run');
    const e = engagementOf(s.line, s.human!.id)!, me = disk(s, s.human!.id), one = disk(s, e.blockerIds[0]!);
    const mate = s.disks.find((d) => d.role === 'OL' && d.id !== one.id)!;
    expect(rushChance({ me, blockers: [one, mate] }, 'rip', 1, 1, s.human!.rush!, s, ON)).toBeLessThan(rushChance({ me, blockers: [one] }, 'rip', 1, 1, s.human!.rush!, s, ON));
    doubles++;
    const out = step(s, [{ type: 'defMove', move: 'rip', dir: -1 }], ON);
    if (out.events.some((x) => x.type === 'rushMove')) moved++;
  }
  expect(moved).toBeGreaterThan(5);
  expect(doubles).toBeGreaterThan(5);
});

it('reading him beats mashing: timed and countered, more of the moves work', () => {
  const share = (pick: (c: NonNullable<ReturnType<typeof duRushCue>>) => PlayerInput | null, steer: number) => {
    let made = 0, all = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s = blocked(ON, seed, seed % 4);
      if (s.phase !== 'live') continue;
      s = step(s, [{ type: 'defSteer', x: steer, y: 0 }], ON);
      for (let i = 0; i < 50 && s.phase === 'live'; i++) {
        const c = duRushCue(s, ON), go = c?.ready ? pick(c) : null;
        s = step(s, go ? [go] : [], ON);
        for (const e of s.events) if (e.type === 'rushMove') { all++; if (e.made) made++; }
      }
    }
    expect(all).toBeGreaterThan(30);
    return made / all;
  };
  const mash = share(() => ({ type: 'defMove', move: 'swim', dir: 1 }), 0);
  const read = share((c) => (c.timing > 0.7 && c.lean > 0.45 ? { type: 'defMove', move: c.lean > 0.9 ? 'spin' : 'swim', dir: -1 } : null), 1);
  expect(mash).toBeLessThan(0.12);
  expect(read).toBeGreaterThan(2 * mash);
});

describe('off the ball', () => {
  /** Your lineman, `wait` ticks after the snap, then a press. */
  const go = (wait: number, seed = 5, cfg = ON) => {
    let s = play(cfg, { ...SETUP, seed, yardsToGoal: 70 });
    s = feed(s, start(lineman(s, 1)), cfg);
    for (let i = 0; i < wait; i++) s = step(s, [], cfg);
    return { before: s, after: step(s, [{ type: 'defMove', move: 'getOff' }], cfg) };
  };
  it('sooner is better, once a snap, not after the window, and only for a man in the rush', () => {
    const G = ON.next.du.getOff;
    const q = [1, 4, 7].map((w) => go(w).after.events.find((e) => e.type === 'getOff')).map((e) => (e?.type === 'getOff' ? e.quality : null));
    expect(q[0]).toBe(1);
    expect(q[2]!).toBeLessThan(q[1]!);
    expect(q[2]!).toBeGreaterThan(0);
    expect(canGetOff(go(1).after, ON)).toBe(false);
    expect(canGetOff(go(Math.ceil(G.windowMs / ON.sim.tickMs) + 2).before, ON)).toBe(false);
    const s = go(1).before, safety = s.disks.find((d) => d.role === 'S')!.id;
    expect(canGetOff(step(s, [{ type: 'controlDefender', defenderId: safety }], ON), ON)).toBe(false);
    // One a snap: not again through another man, and the edge stays with the one who made it.
    const { after } = go(1), id = after.human!.id, mate = lineman(after, 2);
    const other = step(after, [{ type: 'controlDefender', defenderId: mate }], ON);
    expect(other.human!.id).toBe(mate);
    expect(canGetOff(other, ON)).toBe(false);
    expect(step(other, [{ type: 'controlDefender', defenderId: id }], ON).human!.du!.getOff).toEqual({ id, q: 1 });
    expect(go(1, 5, OFF).after).toEqual(step(go(1, 5, OFF).before, [], OFF));
  });
  it('fires him out at the ball', () => {
    const { before, after } = go(1), id = after.human!.id, qb = disk(after, after.disks.find((d) => d.role === 'QB')!.id), was = disk(before, id);
    if (engagementOf(before.line, id)) throw new Error('already met');
    const plain = step(before, [], ON), toward = (s: PlayState) => { const m = disk(s, id), x = qb.pos.x - was.pos.x, y = qb.pos.y - was.pos.y; return ((m.pos.x - was.pos.x) * x + (m.pos.y - was.pos.y) * y) / Math.hypot(x, y); };
    expect(toward(after)).toBeGreaterThan(toward(plain));
  });
  it('makes his moves likelier for a moment, and spends no roll', () => {
    const { before, after } = go(1);
    expect(after.rng).toBe(step(before, [], ON).rng);
    const met = until(after, ON, (x) => duRushCue(x, ON) !== null), e = engagementOf(met.line, met.human!.id)!;
    const b = { me: disk(met, met.human!.id), blockers: e.blockerIds.map((id) => disk(met, id)) }, r = met.human!.rush!;
    const plain: PlayState = { ...met, human: { ...met.human!, du: {} } };
    expect(rushChance(b, 'swim', 1, 1, r, met, ON) - rushChance(b, 'swim', 1, 1, r, plain, ON)).toBeCloseTo(ON.next.du.getOff.edge, 6);
    const late = { ...met, timeMs: met.snapTimeMs! + ON.next.du.getOff.edgeMs + 1 };
    expect(rushChance(b, 'swim', 1, 1, r, late, ON)).toBe(rushChance(b, 'swim', 1, 1, r, { ...late, human: plain.human }, ON));
  });
});
