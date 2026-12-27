/**
 * Drill rows (`config/drill.ts`, `sim/drill.ts`): waiting tacklers spawned ahead of a carrier on a long field, who stand
 * until he's near, then pursue and tackle by the usual odds; dropped once far behind; seeded; off by default.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, EXTRA_RUN_PLAYS, isDrillId, step, renderView, DEFAULT_RUN, type PlayState, type PlayerInput, type ResolvedConfig } from '../src';
import { fullConfig } from './helpers';
import { beforeEv } from './before_ev';

/** An Oklahoma rep: the QB split wide, the back alone behind the ball, one man over it, drill rows on a field with no end. */
function drillConfig(over: Parameters<typeof fullConfig>[0] = {}): ResolvedConfig {
  return fullConfig({
    sport: { field: { lengthYds: 100000 } },
    formation: { offenseCount: 2, defenseCount: 1, lineCount: 0, defensePackageId: null, receiverRoles: ['RB'], qbSpot: { x: -18, y: 1 }, backSpots: [{ x: 0, y: 5 }] },
    run: { plays: [...DEFAULT_RUN.plays, ...EXTRA_RUN_PLAYS] },
    yac: { maxMs: 10 * 60 * 1000, stallMs: 0 },
    sim: { maxPlayDurationMs: 10 * 60 * 1000 },
    drill: { enabled: true },
    ...over,
  });
}

function snapped(cfg: ResolvedConfig, seed = 7): PlayState {
  let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 99000 });
  const rb = s.disks.find((d) => d.role === 'RB')!;
  s = step(s, [{ type: 'setRun', runId: 'directPower', dir: 1, carrierId: rb.id }], cfg);
  return step(s, [{ type: 'snap' }], cfg);
}

/** Run with `input` each tick until the play ends or `ticks` run out. */
function runOut(s: PlayState, cfg: ResolvedConfig, ticks: number, input: (s: PlayState) => PlayerInput[] = () => [{ type: 'steer', x: 0, y: 1 }]): { s: PlayState; wakes: number; maxDisks: number } {
  let wakes = 0, maxDisks = s.disks.length;
  for (let i = 0; i < ticks && s.phase !== 'resolved'; i++) {
    s = step(s, input(s), cfg);
    wakes += s.events.filter((e) => e.type === 'wake').length;
    maxDisks = Math.max(maxDisks, s.disks.length);
  }
  return { s, wakes, maxDisks };
}

describe('drill rows', () => {
  it('are off by default: no drill tacklers, no drill state', () => {
    const s = createPlay(fullConfig(), { seed: 1, down: 1, distance: 10, yardsToGoal: 75 });
    expect(s.drill).toBeUndefined();
    expect(s.disks.some((d) => isDrillId(d.id))).toBe(false);
  });

  it('line the whole pool up in rows ahead of the line, standing in their stance', () => {
    const cfg = drillConfig();
    const s = createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 99000 });
    const drills = s.disks.filter((d) => isDrillId(d.id));
    expect(drills.length).toBe(cfg.drill.pool);
    expect(drills.every((d) => d.dormant && d.pos.y >= s.losY + cfg.drill.firstRowYds - cfg.drill.jitterYds)).toBe(true);
    const view = renderView(s, cfg);
    expect(view.players.filter((p) => isDrillId(p.id)).every((p) => p.action === 'stance')).toBe(true);
  });

  it('a waiting man stands until the carrier is near, then wakes and comes', () => {
    const cfg = drillConfig();
    let s = snapped(cfg, 11);
    const far = s.disks.filter((d) => isDrillId(d.id) && d.pos.y - s.losY > 30);
    s = step(s, [{ type: 'steer', x: 0, y: 1 }], cfg);
    for (const d of far) expect(s.disks.find((x) => x.id === d.id)?.pos).toEqual(d.pos);
    const { wakes } = runOut(s, cfg, 400);
    expect(wakes).toBeGreaterThan(0);
  });

  it('running straight ends in a tackle by the rows, deterministically', () => {
    const cfg = drillConfig();
    const a = runOut(snapped(cfg, 5), cfg, 4000).s, b = runOut(snapped(cfg, 5), cfg, 4000).s;
    expect(a.phase).toBe('resolved');
    expect(a.result?.reason).toBe('tackle');
    expect(a.result).toEqual(b.result);
    expect(a.disks.map((d) => [d.id, d.pos])).toEqual(b.disks.map((d) => [d.id, d.pos]));
  });

  it('recycles the men left behind into rows ahead: the same pool, for ever', () => {
    // Nobody tackles (zero tackling), so the carrier runs on: the count stays bounded and rows keep coming.
    const cfg = drillConfig({ drill: { enabled: true, roles: [{ role: 'LB', weight: 1, wakeRadiusYds: 11, ratings: { tackling: 0, speed: 0, acceleration: 0 } }] }, yac: { maxMs: 10 * 60 * 1000, stallMs: 0, tackle: { chancePerTick: 0, minChance: 0, maxChance: 0 } } });
    const start = snapped(cfg, 2);
    const { s, maxDisks } = runOut(start, cfg, 60 * 20);
    const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
    expect(c.pos.y - s.losY).toBeGreaterThan(200);
    expect(maxDisks).toBe(start.disks.length);
    const awakeBehind = s.disks.filter((d) => isDrillId(d.id) && !d.dormant && d.pos.y < c.pos.y);
    expect(awakeBehind.length).toBeLessThanOrEqual(cfg.drill.maxChasers);
    expect(s.disks.filter((d) => isDrillId(d.id) && d.dormant && d.pos.y > c.pos.y + 20).length).toBeGreaterThan(2);
  });

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('beatenGiveUp: a man beaten by a move stops, stays beaten until he is lined up again, and never comes back', () => beforeEv(() => {
    const cfg = drillConfig({ drill: { enabled: true, beatenGiveUp: true, wholeDefense: true, dropBehindYds: 1, recycleBehindYds: 12 } });
    let beats = 0, recycled = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let s = snapped(cfg, seed);
      const done = new Set<string>();
      for (let i = 0; i < 1500 && s.phase === 'live'; i++) {
        const before = s;
        s = step(s, [{ type: 'steer', x: 0, y: 1 }, ...(i % 7 === 0 ? [{ type: 'move' as const, move: 'juke' as const, dir: 1 as const }] : [])], cfg);
        if (s.phase !== 'live') break;
        const c = s.disks.find((d) => d.id === s.yac?.carrierId);
        for (const id of [...done]) {
          const d = s.disks.find((x) => x.id === id)!, was = before.disks.find((x) => x.id === id)!;
          if (d.pos.y - was.pos.y > 5) {
            // Lined up again, ahead, and only once he was well behind.
            expect(was.pos.y).toBeLessThan(c!.pos.y - 11);
            done.delete(id);
            recycled++;
          } else expect(d.dormant).toBe(true);
        }
        // (The tick after the beat: the drill reads the stun at the start of a tick.)
        for (const e of before.events) if (e.type === 'move' && e.outcome === 'beat' && e.defenderId) { done.add(e.defenderId); beats++; expect(s.disks.find((d) => d.id === e.defenderId)?.beaten).toBe(true); }
      }
    }
    expect(beats).toBeGreaterThan(5);
    expect(recycled).toBeGreaterThan(0);
  }));
});
