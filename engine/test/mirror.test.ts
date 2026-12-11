import { describe, expect, it } from 'vitest';
import { createPlay, slotsOf, step, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig } from '../src';
import { fullConfig, SETUP } from './helpers';

/** Called and snapped: every man's path set (routes, the QB's drop or boot, the run's paths). */
function snapped(cfg: ResolvedConfig, playId: string, spotX: number): PlayState {
  let s = createPlay(cfg, { ...SETUP, spotX });
  s = step(s, [{ type: 'callPlay', playId }], cfg);
  return step(s, [{ type: 'snap' }], cfg);
}

const offense = (s: PlayState) => s.disks.filter((d) => d.side === 'offense');

/** `b` is `a` reflected across the middle of the field: every offensive man, his route and his path's waypoints. */
function expectReflected(a: PlayState, b: PlayState, width: number): void {
  for (const d of offense(a)) {
    const e = b.disks.find((x) => x.id === d.id)!;
    expect(e.pos.x).toBeCloseTo(width - d.pos.x, 9);
    expect(e.pos.y).toBeCloseTo(d.pos.y, 9);
    expect(e.routeId).toBe(d.routeId);
    expect(e.path?.defId ?? null).toBe(d.path?.defId ?? null);
    const wa = d.path?.waypoints ?? [], wb = e.path?.waypoints ?? [];
    expect(wb.length).toBe(wa.length);
    wa.forEach((w, i) => {
      expect(wb[i]!.x).toBeCloseTo(width - w.x, 9);
      expect(wb[i]!.y).toBeCloseTo(w.y, 9);
    });
  }
}

describe('formation.mirror (flip the play)', () => {
  const plain = fullConfig();
  const flipped = fullConfig({ formation: { mirror: true } });
  const width = plain.sport.field.widthYds;
  const mid = width / 2;

  it('is off by default, and an unflipped play carries no mirror mark', () => {
    expect(plain.formation.mirror).toBe(false);
    expect('mirror' in createPlay(plain, SETUP)).toBe(false);
    expect(createPlay(flipped, SETUP).mirror).toBe(true);
  });

  it('mirrors every offensive spot across the ball, on the hash too (wide men keep the near sideline margin)', () => {
    const hash = mid - plain.sport.field.hashFromCenterYds;
    const a = createPlay(plain, { ...SETUP, spotX: width - hash });
    const b = createPlay(flipped, { ...SETUP, spotX: hash });
    expect(b.spotX).toBe(hash);
    for (const d of offense(a)) {
      const e = b.disks.find((x) => x.id === d.id)!;
      expect(e.pos.x).toBeCloseTo(width - d.pos.x, 9);
      expect(e.pos.y).toBe(d.pos.y);
    }
    expect(b.disks.find((d) => d.role === 'QB')!.pos.x).toBe(hash);
  });

  it('keeps the slots with the men: X is the widest on the right once flipped', () => {
    const a = createPlay(plain, { ...SETUP, spotX: mid }), b = createPlay(flipped, { ...SETUP, spotX: mid });
    expect(slotsOf(b)).toEqual(slotsOf(a));
    const x = Object.entries(slotsOf(b)).find(([, s]) => s === 'X')![0];
    expect(b.disks.find((d) => d.id === x)!.pos.x).toBeGreaterThan(mid);
  });

  for (const p of plain.plays.entries) {
    it(`${p.label}: the flipped call runs every route, drop, boot and run to the other side`, () => {
      const a = snapped(plain, p.id, mid), b = snapped(flipped, p.id, mid);
      expectReflected(a, b, width);
      if (a.call.type === 'run' && b.call.type === 'run') expect(b.call.dir).toBe(-a.call.dir);
      if (a.call.type === 'pass' && a.call.fake && b.call.type === 'pass') expect(b.call.fake?.dir).toBe(-a.call.fake.dir);
    });
  }

  it('flips a designed formation too: an unbalanced line, backs and receivers placed by hand, a drawn route', () => {
    const design: DeepPartial<GameConfig> = {
      formation: { unbalanced: 1, backSpots: [{ x: 1.5, y: 6 }], receiverSpots: [{ x: -18, y: 0 }, null, { x: 9, y: 1 }] },
      routes: { entries: [...plain.routes.entries, { id: 'drawn', label: 'Drawn', mirror: false, end: 'continue', waypoints: [{ dx: 3, dy: 4 }, { dx: 6, dy: 8 }] }] },
      plays: { entries: [...plain.plays.entries, { id: 'd', label: 'D', type: 'pass', routes: { X: 'drawn', Z: 'slant', Y: 'out', H: 'go', RB: 'flat' }, qbSlideId: 'slideLeft', fake: null }] },
    };
    const a = snapped(fullConfig(design), 'd', mid);
    const b = snapped(fullConfig({ ...design, formation: { ...design.formation, mirror: true } }), 'd', mid);
    expectReflected(a, b, width);
    // The defensive line follows the line as it stands: over the long side, now on the left.
    const dl = (s: PlayState) => s.disks.filter((d) => d.role === 'DL').map((d) => d.pos.x).sort((x, y) => x - y);
    dl(b).forEach((x, i) => expect(x).toBeCloseTo(width - dl(a)[dl(a).length - 1 - i]!, 9));
  });
});
