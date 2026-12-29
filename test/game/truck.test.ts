/**
 * Trucking on the game screen, end to end on the pure side: the flick the screen classifies → `moveInput` → the
 * engine's `move` event → the paired contact the renderer plays → the word the HUD shows. And the acceptance rates:
 * one back at speed, one tackler closing head on, the flick sent when the screen's cue lights (plus 0–2 ticks of a
 * person's lag), over seeded snaps. Measured before the fix (role-relative mass, base 0.35): neutral back vs neutral
 * safety 19%, a 235 lb back vs a 195 lb corner 35%, a 190 lb back vs a 245 lb linebacker 2% (150 snaps each).
 * After (real weights against each other, retuned truck): 57%, 84%, 17%.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, renderView, resolveConfig, step, type Body, type DiskRole, type PlayState, type Ratings, type Stone } from '../../engine/src';
import { classifyGesture, contactsOf, motionOf, DEFAULT_MOVE_CONTROLS, moveCallout, moveCue, moveInput, type Sample } from '../../src/game';

const G = DEFAULT_MOVE_CONTROLS.gestures;
const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));
/** A flick up on the screen, as the pointer samples it (60 px in 140 ms). */
const flickUp: Sample[] = Array.from({ length: 7 }, (_, i) => ({ x: 200, y: 500 - i * 10, at: i * 23 }));

interface Who { body?: Body; ratings?: Partial<Ratings> }

/** A handed-off run at full speed, one tackler (playing `role`) 8 yards straight ahead and closing, everyone else far away. */
function oneOnOne(seed: number, carrier: Who, role: DiskRole, tackler: Who): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const tid = 'd8';
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 }, ...carrier }
      : d.id === tid
        ? { ...d, role, pos: { x: at.x, y: at.y + 8 }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null, ...tackler }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return step({ ...s, disks, line: null }, [{ type: 'steer', x: 0, y: 1 }], cfg);
}

/** Play the carry as the screen does: flick when the cue lights, `lag` ticks late. */
function truckRun(s: PlayState, lag: number): { state: PlayState; sent: boolean } {
  let lit: number | null = null;
  let sent = false;
  for (let k = 0; k < 120 && s.phase !== 'resolved' && !s.events.some((e) => e.type === 'move'); k++) {
    const cue = moveCue(s, cfg);
    if (lit === null && cue && cue.share >= DEFAULT_MOVE_CONTROLS.cue.minShare) lit = k;
    const inputs = [];
    if (lit !== null && k >= lit + lag && !sent) {
      const g = classifyGesture(flickUp, 220, 14, G);
      if (g?.kind === 'move') {
        const input = moveInput(s, cfg, g);
        if (input) {
          inputs.push(input);
          sent = true;
        }
      }
    }
    s = step(s, inputs, cfg);
  }
  return { state: s, sent };
}

function rate(carrier: Who, role: DiskRole, tackler: Who, n = 150): { beat: number; truck: number } {
  let beat = 0;
  let truck = 0;
  for (let seed = 1; seed <= n; seed++) {
    const { state } = truckRun(oneOnOne(seed, carrier, role, tackler), seed % 3);
    const e = state.events.find((x) => x.type === 'move');
    if (e?.type === 'move' && e.move === 'truck') {
      truck++;
      if (e.outcome === 'beat') beat++;
    }
  }
  return { beat: beat / n, truck: truck / n };
}

/** The same snaps with no flick: how often he runs through the man in front anyway (the tackler's first try at him fails). */
function noMove(carrier: Who, role: DiskRole, tackler: Who, n = 150): number {
  let through = 0;
  for (let seed = 1; seed <= n; seed++) {
    let s = oneOnOne(seed, carrier, role, tackler);
    for (let k = 0; k < 120 && s.phase !== 'resolved'; k++) {
      s = step(s, [], cfg);
      if (s.events.some((e) => e.type === 'brokenTackle' && e.defenderId === 'd8')) { through++; break; }
      if (s.events.some((e) => e.type === 'tackle')) break;
    }
  }
  return through / n;
}

const BIG: Who = { body: { heightIn: 72, weightLb: 235 }, ratings: { strength: 70 } };
const SMALL: Who = { body: { heightIn: 69, weightLb: 190 }, ratings: { strength: 45 } };
const CORNER: Who = { body: { heightIn: 71, weightLb: 195 }, ratings: { strength: 45 } };
const BACKER: Who = { body: { heightIn: 74, weightLb: 245 }, ratings: { strength: 60 } };

describe('trucking', () => {
  it('the flick reaches the engine as a truck on the man square in front, and the screen shows it', () => {
    const s0 = oneOnOne(7, BIG, 'CB', CORNER);
    const { state, sent } = truckRun(s0, 0);
    expect(sent).toBe(true);
    const e = state.events.find((x) => x.type === 'move');
    expect(e).toMatchObject({ type: 'move', move: 'truck' });
    if (e?.type !== 'move') throw new Error('no move');
    // The word on screen, and the paired truck animation when it wins.
    expect(moveCallout([e], e.carrierId)).toEqual(e.outcome === 'beat' ? { text: 'TRUCK!', tone: 'good' } : { text: 'Stuffed', tone: 'bad' });
    expect(moveCallout([e], 'someone else')).toBeNull();
    if (e.outcome === 'beat') {
      const at = state.events.indexOf(e);
      const v = renderView(state, cfg);
      const pair = contactsOf({ timeMs: e.timeMs, players: v.players, events: state.events.slice(at, at + 1), ball: { carrierId: e.carrierId } }, {}).contacts;
      expect(pair[0]).toMatchObject({ kind: 'truck', aId: e.defenderId, bId: e.carrierId });
    }
  });

  it('a big back trucks a corner more often than a small one does, and far more often than he gets by making no move', { timeout: 60_000 }, () => {
    const big = rate(BIG, 'CB', CORNER);
    const small = rate(SMALL, 'CB', CORNER);
    const worst = rate(SMALL, 'LB', BACKER);
    // Every snap got its truck in (the cue lit, the flick landed before contact).
    for (const r of [big, small, worst]) expect(r.truck).toBeGreaterThan(0.95);
    // The same man in front of both, and the same back with no flick (J, 2026-12-28).
    expect(big.beat).toBeGreaterThan(small.beat);
    expect(small.beat).toBeGreaterThan(worst.beat);
    expect(worst.beat).toBeLessThanOrEqual(0.25);
    expect(big.beat).toBeGreaterThan(noMove(BIG, 'CB', CORNER));
  });

  it('a finger resting on the glass, then flicking, still trucks; a burst gives way to the truck', () => {
    // Found on the game screen: a press held past `holdMs` became a burst, whose cooldown then refused the flick. A
    // resting finger now does nothing and no screen input sends a burst; the engine's burst still gives way.
    const rest: Sample[] = [{ x: 200, y: 500, at: 0 }, { x: 201, y: 501, at: 200 }, { x: 200, y: 500, at: 420 }];
    const flick = flickUp.map((q) => ({ ...q, at: q.at + 440 }));
    const all = [...rest, ...flick];
    expect(classifyGesture(all, 220, 14, G)).toBeNull();
    expect(classifyGesture(motionOf(all, 14), 220, 14, G)).toEqual({ kind: 'move', move: 'truck' });
    let s = oneOnOne(7, BIG, 'CB', CORNER);
    s = step(s, [moveInput(s, cfg, { move: 'burst' })!], cfg);
    expect(s.moves?.active?.kind).toBe('burst');
    s = step(s, [], cfg);
    // Mid-burst, the truck still goes in (burst gives way); a second burst waits for its cooldown.
    expect(moveInput(s, cfg, { move: 'burst' })).toBeNull();
    const truck = moveInput(s, cfg, { move: 'truck' });
    expect(truck).toEqual({ type: 'move', move: 'truck' });
    s = step(s, [truck!], cfg);
    expect(s.events.find((e) => e.type === 'move')).toMatchObject({ move: 'truck' });
    // The same move still waits for its own cooldown.
    expect(moveInput(s, cfg, { move: 'truck' })).toBeNull();
  });

  it('is seeded: the same snap and flick give the same result', () => {
    const a = truckRun(oneOnOne(11, BIG, 'CB', CORNER), 1).state;
    const b = truckRun(oneOnOne(11, BIG, 'CB', CORNER), 1).state;
    expect(a.events).toEqual(b.events);
  });
});
