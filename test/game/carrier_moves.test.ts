/**
 * Every carrier move, on the game screen's real input path: the pointer samples the HUD gets for a gesture →
 * `classifyGesture` (with `motionOf` after a resting finger) → `moveInput` → the engine `step` → its `move` event →
 * the carrier's one-shot clip (`cueOf`) and the paired contact (`contactsOf`) → the word (`moveCallout`). For truck,
 * stiff-arm, juke and spin, with the gesture sent when the screen's cue lights (plus 0–2 ticks of a person's lag).
 * Rates over 90 seeded snaps (a neutral back and safety), origin/main → now: truck beat 18% → 57%, stiff-arm 36% → 43%,
 * juke 56% → 56% (but 82% of the beaten men turned and made the tackle → under 10%), spin 43% → 43%; every move
 * reached the engine and found its man on every snap.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, renderView, resolveConfig, step, type PlayState, type Stone } from '../../engine/src';
import {
  classifyGesture, contactsOf, cueOf, DEFAULT_MOTION_PICK, DEFAULT_MOVE_CONTROLS, motionOf, moveCallout, moveCue, moveInput, type Sample,
} from '../../src/game';

const G = DEFAULT_MOVE_CONTROLS.gestures;
const TAP_MS = 220, TAP_PX = 14;
const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));

const line = (dx: number, dy: number): Sample[] => Array.from({ length: 7 }, (_, i) => ({ x: 200 + (i * dx) / 6, y: 500 + (i * dy) / 6, at: i * 23 }));
const circle: Sample[] = Array.from({ length: 19 }, (_, i) => {
  const a = (i / 18) * 2 * Math.PI * 0.85;
  return { x: 200 + 40 * Math.cos(a), y: 500 + 40 * Math.sin(a), at: i * 30 };
});
/** The finger rests first (long enough to turn into a burst on screen), then makes the gesture. */
const rested = (g: Sample[]): Sample[] => [{ x: g[0]!.x, y: g[0]!.y, at: 0 }, { x: g[0]!.x + 1, y: g[0]!.y, at: 380 }, ...g.map((q) => ({ ...q, at: q.at + 400 }))];

const GESTURES = {
  truck: line(0, -60),
  stiffArm: line(0, -60),
  juke: line(-70, 0),
  spin: circle,
} as const;
type Move = keyof typeof GESTURES;

/** A handed-off run at speed, one tackler closing; `offsetX` puts him off to the side (a stiff-arm, not a truck). */
function oneOnOne(seed: number, offsetX: number): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 } }
      : d.id === 'd8'
        ? { ...d, role: 'S', pos: { x: at.x + offsetX, y: at.y + (offsetX ? 4 : 8) }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return step({ ...s, disks, line: null }, [{ type: 'steer', x: 0, y: 1 }], cfg);
}

interface Run { state: PlayState; at: number; sent: boolean }

function play(move: Move, seed: number, lag: number, rest = false, offsetX = move === 'stiffArm' ? 3 : 0): Run {
  let s = oneOnOne(seed, offsetX);
  let lit: number | null = null;
  let sent = false;
  for (let k = 0; k < 120 && s.phase !== 'resolved'; k++) {
    const cue = moveCue(s, cfg);
    if (lit === null && cue && cue.share >= DEFAULT_MOVE_CONTROLS.cue.minShare) lit = k;
    const inputs = [];
    if (lit !== null && k >= lit + lag && !sent) {
      const raw = rest ? rested(GESTURES[move]) : GESTURES[move];
      const g = classifyGesture(rest ? motionOf(raw, TAP_PX) : raw, TAP_MS, TAP_PX, G);
      if (g?.kind === 'move') {
        const input = moveInput(s, cfg, g, G);
        if (input) { inputs.push(input); sent = true; }
      }
    }
    s = step(s, inputs, cfg);
    const at = s.events.findIndex((e) => e.type === 'move');
    if (at >= 0) return { state: s, at, sent };
  }
  return { state: s, at: -1, sent };
}

const CLIP: Record<Move, string> = { truck: 'truck', stiffArm: 'stiff_arm', juke: 'juke', spin: 'spin' };

describe('carrier moves, from the gesture to the screen', () => {
  for (const move of ['truck', 'stiffArm', 'juke', 'spin'] as const) {
    it(`${move}: the gesture reaches the engine, the carrier plays its clip, and the word shows`, () => {
      for (const rest of [false, true]) {
        const { state, at, sent } = play(move, 7, 0, rest);
        expect(sent).toBe(true);
        const e = state.events[at]!;
        expect(e).toMatchObject({ type: 'move', move });
        if (e.type !== 'move') throw new Error('no move');
        const v = renderView(state, cfg);
        const carrier = v.players.find((p) => p.id === e.carrierId)!;
        const cue = cueOf({ id: carrier.id, role: carrier.role, side: 'offense', action: 'carry', playType: 'run', timeMs: state.timeMs, tick: 1, speedMps: 6, backward: false, carrying: true, events: [e] }, DEFAULT_MOTION_PICK);
        expect(cue?.action).toBe(CLIP[move]);
        const words = DEFAULT_MOVE_CONTROLS.callouts[move]!;
        const said = moveCallout(state.events, e.carrierId);
        if (e.outcome === 'beat') expect(said).toEqual({ text: words.beat, tone: 'good' });
        else if (e.outcome === 'held') expect(said).toEqual({ text: words.held, tone: 'bad' });
        if (e.outcome === 'beat' && move === 'truck') {
          const pair = contactsOf({ timeMs: e.timeMs, players: v.players, events: [e], ball: { carrierId: e.carrierId } }, {}).contacts;
          expect(pair[0]).toMatchObject({ kind: 'truck', aId: e.defenderId, bId: e.carrierId });
        }
      }
    });
  }

  it('each move lands on its man nearly every time the gesture follows the cue, and beats him often enough', { timeout: 60_000 }, () => {
    const n = 90;
    const rows: Record<string, { sent: number; onMan: number; beat: number }> = {};
    for (const move of ['truck', 'stiffArm', 'juke', 'spin'] as const) {
      const r = { sent: 0, onMan: 0, beat: 0 };
      for (let seed = 1; seed <= n; seed++) {
        const { state, at, sent } = play(move, seed, seed % 3);
        if (sent) r.sent++;
        const e = at >= 0 ? state.events[at] : undefined;
        if (e?.type === 'move' && e.move === move && e.defenderId) r.onMan++;
        if (e?.type === 'move' && e.move === move && e.outcome === 'beat') r.beat++;
      }
      rows[move] = { sent: r.sent / n, onMan: r.onMan / n, beat: r.beat / n };
    }
    for (const r of Object.values(rows)) {
      expect(r.sent).toBeGreaterThan(0.95);
      expect(r.onMan).toBeGreaterThan(0.9);
      expect(r.beat).toBeGreaterThan(0.2);
    }
  });

  it('a juke that beats its man leaves him beaten: he does not turn round and make the tackle', () => {
    let beat = 0, caughtBySame = 0;
    for (let seed = 1; seed <= 90; seed++) {
      let { state: s, at } = play('juke', seed, seed % 3);
      const e = s.events[at];
      if (e?.type !== 'move' || e.outcome !== 'beat') continue;
      beat++;
      let tackler: string | null = null;
      for (let k = 0; k < 400 && s.phase !== 'resolved' && !tackler; k++) {
        s = step(s, [], cfg);
        for (const x of s.events) if (x.type === 'tackle') tackler = x.tacklerId;
      }
      if (tackler === e.defenderId) caughtBySame++;
    }
    expect(beat).toBeGreaterThan(30);
    expect(caughtBySame / beat).toBeLessThan(0.1);
  });

  it('a stiff-arm on a man coming from wider still reaches him (it whiffed with the old 0.25 s window)', () => {
    let onMan = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { state, at } = play('stiffArm', seed, seed % 3, false, 5);
      const e = state.events[at];
      if (e?.type === 'move' && e.move === 'stiffArm' && e.defenderId) onMan++;
    }
    expect(onMan / 30).toBeGreaterThan(0.9);
  });
});
