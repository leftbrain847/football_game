/**
 * Moves at contact, played out: the three switches that go on together (`moves.contact`, `moves.ai.ev`, `run.bodies`;
 * docs/decisions/move_contact_physics.md), stated here whatever ships. What has to be true of a person's move is a
 * relationship, not a rate: a well-timed move beats no move, good timing beats bad, a big back trucks better than a
 * small one. Then the same moves in the hands of the carrier who chooses by expected points. One tackler, set as the
 * drill sets him (move_drill_measure.ts `setUp`): somewhere ahead, coming to cut him off.
 */
import { describe, expect, it } from 'vitest';
import { AI_MOVE_KINDS, aiMoveSide, step, threatOf, type AiMoveKind, type DeepPartial, type GameConfig, type PlayState, type SimEvent } from '../../engine/src';
import { DEFAULT_MOTION_PICK, moveInput, newPickState, pickMotion, type MotionInput } from '../../src/game';
import { drillConfig, setUp, type Man } from './move_drill_measure';

const ON: DeepPartial<GameConfig> = { moves: { contact: { enabled: true }, ai: { ev: { enabled: true } } }, run: { bodies: { enabled: true } } };
const EVEN = Object.fromEntries(['strength', 'tackling', 'elusiveness', 'agility', 'awareness', 'speed', 'acceleration', 'jumping', 'ballSecurity'].map((k) => [k, 50]));
const man = (role: 'RB' | 'S' | 'CB' | 'LB', weightLb: number, heightIn: number, ratings: object = {}): Man => ({ role, weightLb, heightIn, ratings: { ...EVEN, ...ratings } as unknown as Man['ratings'] });
const BACK = man('RB', 215, 72), SAFETY = man('S', 215, 72), CORNER = man('CB', 195, 71, { strength: 45 }), BACKER = man('LB', 245, 74, { strength: 60 });
const BIG = man('RB', 235, 72, { strength: 70, agility: 40, elusiveness: 40 }), SMALL = man('RB', 190, 69, { strength: 45, agility: 70, elusiveness: 70 });

describe('a person\'s move', () => {
  const cfg = drillConfig({ ...ON, yac: { carrier: { control: 'player' } } });
  /** Sent this long before the two meet, ms: the middle of the move's window (a juke's: when its hop is done by then). */
  const GOOD: Record<AiMoveKind, number> = { juke: 325, spin: 175, stiffArm: 150, truck: 150, hurdle: 225 };
  const LATE = 25;

  /** The share of tries on which the first thing the tackler did was fail; tries where the two never met, or the move never went, are left out. */
  function fails(carrier: Man, tackler: Man, move: AiMoveKind | null, atMs = 0, tries = 300): number {
    let met = 0, miss = 0;
    for (let trial = 1; trial <= tries; trial++) {
      const set = setUp(cfg, carrier, tackler, trial)!;
      let s = set.state, sent = false, first: 'miss' | 'tackle' | null = null;
      for (let k = 0; k < 300 && s.phase !== 'resolved' && !first; k++) {
        const threat = threatOf(s, cfg);
        const input = move && !sent && threat && threat.contactMs <= atMs + cfg.sim.tickMs / 2 ? moveInput(s, cfg, { move, ...(move === 'juke' ? { dir: 1 as const } : {}) }) : null;
        if (input) sent = true;
        s = step(s, [{ type: 'steer', x: 0, y: 1 }, ...(input ? [input] : [])], cfg);
        for (const e of s.events) {
          if (first) break;
          if (e.type === 'brokenTackle' && e.defenderId === set.him) first = 'miss';
          if ((e.type === 'tackle' || e.type === 'wrap') && e.tacklerId === set.him) first = 'tackle';
        }
      }
      if (!first || (move && !sent)) continue;
      met++;
      if (first === 'miss') miss++;
    }
    expect(met).toBeGreaterThan(tries / 3);
    return miss / met;
  }

  it('well timed, every kind beats no move, and beats the same move sent late', { timeout: 120_000 }, () => {
    const none = fails(BACK, SAFETY, null);
    for (const move of AI_MOVE_KINDS) {
      const good = fails(BACK, SAFETY, move, GOOD[move]);
      expect(good, `${move} against no move`).toBeGreaterThan(none);
      expect(good, `${move} against a late one`).toBeGreaterThan(fails(BACK, SAFETY, move, LATE));
    }
  });

  it('a big back trucks and stiff-arms better than a small one, and a corner goes down easier than a linebacker', { timeout: 120_000 }, () => {
    for (const move of ['truck', 'stiffArm'] as const) {
      const bigCorner = fails(BIG, CORNER, move, GOOD[move]), smallCorner = fails(SMALL, CORNER, move, GOOD[move]);
      const bigBacker = fails(BIG, BACKER, move, GOOD[move]), smallBacker = fails(SMALL, BACKER, move, GOOD[move]);
      expect(bigCorner, move).toBeGreaterThan(smallCorner);
      expect(bigBacker, move).toBeGreaterThan(smallBacker);
      expect(bigCorner, move).toBeGreaterThan(bigBacker);
      // For the man it is made for, on the man it is made for, it is worth making.
      expect(bigCorner, move).toBeGreaterThan(fails(BIG, CORNER, null));
    }
  });
});

describe('the carrier who chooses', () => {
  const cfg = drillConfig(ON);
  /** The first move he makes on each try, with the two men as they stood the tick he sent it. */
  function firstMoves(carrier: Man, tackler: Man, tries: number) {
    const out: { e: Extract<SimEvent, { type: 'move' }>; rule: number | undefined; before: PlayState }[] = [];
    for (let trial = 1; trial <= tries; trial++) {
      const set = setUp(cfg, carrier, tackler, trial)!;
      let s = set.state;
      for (let k = 0; k < 200 && s.phase !== 'resolved'; k++) {
        const before = s;
        s = step(s, [], cfg);
        const e = s.events.find((x) => x.type === 'move');
        if (e?.type !== 'move') continue;
        const at = (id: string) => before.disks.find((d) => d.id === id)!;
        out.push({ e, before, rule: aiMoveSide(e.move as AiMoveKind, at(e.carrierId), at(set.him), cfg) });
        break;
      }
    }
    return out;
  }
  const big = firstMoves(BIG, CORNER, 200), small = firstMoves(SMALL, CORNER, 200);
  const share = (of: typeof big, ...kinds: string[]): number => of.filter((m) => kinds.includes(m.e.move)).length / of.length;

  it('makes moves, each one a person can send; a big back runs through men more than a small one, who makes them miss', () => {
    if (process.env.REPORT) for (const [n, r] of [['big', big], ['small', small]] as const) console.log(n, r.length, AI_MOVE_KINDS.map((k) => `${k} ${share(r, k).toFixed(2)}`).join(' '));
    expect(big.length).toBeGreaterThan(20);
    expect(small.length).toBeGreaterThan(20);
    for (const m of [...big, ...small]) expect(AI_MOVE_KINDS as readonly string[]).toContain(m.e.move);
    expect(share(big, 'truck', 'stiffArm')).toBeGreaterThan(share(small, 'truck', 'stiffArm'));
    expect(share(small, 'juke', 'spin', 'hurdle')).toBeGreaterThan(share(big, 'juke', 'spin', 'hurdle'));
  });

  it('is seeded: the same tries give the same moves', () => {
    const again = firstMoves(SMALL, CORNER, 40).map((m) => m.e);
    expect(again.length).toBeGreaterThan(5);
    expect(again).toEqual(small.slice(0, again.length).map((m) => m.e));
  });

  it('sends a sided move the way the rule reads the two men, and the screen plays that side', () => {
    const CLIPS: Record<string, [string, string]> = { juke: ['juke', 'juke_r'], spin: ['spin', 'spin_l'], stiffArm: ['stiff_arm_l', 'stiff_arm'] };
    let sided = 0;
    const seen = new Set<string>();
    for (const { e, rule } of [...big, ...small]) {
      const clips = CLIPS[e.move];
      if (!clips) continue;
      sided++;
      expect(e.dir, e.move).toBe(rule);
      const input: MotionInput = { id: e.carrierId, role: 'RB', side: 'offense', action: 'carry', playType: 'run', timeMs: e.timeMs, tick: 50, speedMps: 7, backward: false, carrying: true, events: [e] };
      const clip = pickMotion(newPickState(), input, DEFAULT_MOTION_PICK).pick.action;
      expect(clip, `${e.move} ${e.dir}`).toBe(clips[e.dir! < 0 ? 0 : 1]);
      seen.add(clip);
    }
    expect(sided).toBeGreaterThan(20);
    // Both ways turn up.
    expect(seen.size).toBeGreaterThan(2);
  });
});
