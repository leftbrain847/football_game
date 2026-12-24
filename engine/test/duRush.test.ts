import { describe, expect, it } from 'vitest';
import { duRushCue, duRushMove, engagementOf, inputsFromLog, rushChance, rushTiming, runPlay, step, type DuRush, type PlayState, type PlayerInput, type ResolvedConfig } from '../src';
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
  it('on, a play with no defender taken is the same play', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = (on: boolean) => runPlay({ config: fullConfig({ next: { du: { enabled: on } } }), setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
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
    let won = 0, lost = 0;
    for (const { at, out } of tries('swim')) {
      const ev = out.events.find((x) => x.type === 'rushMove');
      if (!ev || ev.type !== 'rushMove') throw new Error('no move');
      expect(ev).toMatchObject({ move: 'swim', dir: 1 });
      const id = at.human!.id;
      if (ev.made) {
        won++;
        expect(engagementOf(out.line, id)).toBeUndefined();
        expect(out.line!.freeUntil[id]!).toBeGreaterThan(out.timeMs);
      } else if (engagementOf(out.line, id)) {
        lost++;
        expect(out.human!.rush!.lean).toBe(1);
        // Held there for the counter, then he squares up again.
        const later = until(out, ON, (x) => x.timeMs >= out.timeMs + ON.next.du.rush.setUp.overMs + 700);
        if (later.human?.rush && engagementOf(later.line, id)?.sinceMs === later.human.rush.sinceMs && later.phase === 'live') expect(later.human.rush.lean).toBeLessThan(1);
      }
      // Too soon for another.
      expect(duRushMove(out, 'rip', -1, ON)).toBe(out);
    }
    expect(won).toBeGreaterThan(3);
    expect(lost).toBeGreaterThan(3);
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
  for (let seed = 1; seed <= 8; seed++) {
    const setup = { ...SETUP, seed, yardsToGoal: 70 };
    const id = lineman(play(cfg, setup), seed % 3);
    const inputs = [...start(id).map((input, i) => ({ tick: Math.floor(i / 2), input })), { tick: 8, input: { type: 'defSteer', x: 1, y: 0 } as PlayerInput },
      ...Array.from({ length: 10 }, (_, i) => ({ tick: 14 + i * 5, input: { type: 'defMove', move: RUSH_MOVES[(i + seed) % 4]!, dir: i % 2 ? 1 : -1 } as PlayerInput }))];
    const a = runPlay({ config: cfg, setup, inputs, log: true });
    const b = runPlay({ config: cfg, setup, inputs: inputsFromLog(a.log!), log: false });
    expect(b.state).toEqual(a.state);
  }
});
