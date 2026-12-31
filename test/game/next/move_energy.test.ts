/** The ring of the runner's energy for moves (src/game/next/move_energy.ts, src/client/game/next/move_energy_draw.ts). */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, type PlayState } from '../../../engine/src';
import { MoveEnergyRing } from '../../../src/client/game/next/move_energy_draw';
import { moveEnergy, MOVE_ENERGY as L } from '../../../src/game/next/move_energy';

const C = resolveConfig(DEFAULT_GAME_CONFIG);
const at = (stamina: number, o: object = {}) => ({ phase: 'live', timeMs: 1000, yac: { carrierId: 'o1' }, moves: { carrierId: 'o1', stamina, staminaMs: 1000 }, ...o }) as unknown as PlayState;

describe('what it shows', () => {
  it('nothing for a fresh man, nobody with the ball, or a play that is over', () => {
    expect(moveEnergy(at(1), C)).toBeNull();
    expect(moveEnergy(at(0.5, { moves: undefined }), C)).toBeNull();
    expect(moveEnergy(at(0.5, { yac: null }), C)).toBeNull();
    expect(moveEnergy(at(0.5, { phase: 'resolved' }), C)).toBeNull();
    // The last man's energy is not the next one's.
    expect(moveEnergy(at(0.1, { yac: { carrierId: 'o2' } }), C)).toBeNull();
  });
  it('drains by what a juke costs, and comes back with time', () => {
    const cost = C.moves.moves.juke.cost;
    expect(moveEnergy(at(1 - cost), C)!.share).toBeCloseTo(1 - cost, 9);
    expect(moveEnergy(at(0.2, { timeMs: 3000 }), C)!.share).toBeCloseTo(0.2 + 2 * C.moves.stamina.regenPerS, 9);
  });
  it('its color turns where moves really start to weaken: below the dearest move, then below them all', () => {
    const costs = (['juke', 'spin', 'truck', 'stiffArm', 'hurdle'] as const).map((m) => C.moves.moves[m].cost), hi = Math.max(...costs), lo = Math.min(...costs);
    expect([hi, hi - 0.01, lo, lo - 0.01].map((s) => moveEnergy(at(s), C)!.tone)).toEqual(['all', 'some', 'some', 'none']);
  });
});

describe('the ring', () => {
  it('is up only when there is something to show, and what is left stays on the near side', () => {
    const g = new THREE.Group(), r = new MoveEnergyRing(g, 0.02), [track, fill] = g.children as any[];
    r.draw(null, null, { x: 0, z: 1 });
    expect([track.visible, fill.visible]).toEqual([false, false]);
    for (const near of [{ x: 0, z: 1 }, { x: 0, z: -1 }]) {
      r.draw({ carrierId: 'o1', share: 0.5, tone: 'some' }, { x: 3, z: 4, size: 1 }, near);
      fill.updateMatrixWorld(true);
      const idx = fill.geometry.index, pos = fill.geometry.attributes.position, n = fill.geometry.drawRange.count, mid = new THREE.Vector3();
      expect(n).toBeCloseTo(idx.count / 2, -1);
      for (let i = 0; i < n; i++) mid.add(new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(fill.matrixWorld));
      mid.divideScalar(n);
      expect(Math.sign(mid.z - 4)).toBe(near.z);
      expect(Math.abs(mid.x - 3)).toBeLessThan(0.05);
    }
    r.draw({ carrierId: 'o1', share: 0, tone: 'none' }, { x: 0, z: 0, size: 1 }, { x: 0, z: 1 });
    expect([track.visible, fill.visible]).toEqual([true, false]);
    expect(L.ringM[0]).toBeLessThan(L.ringM[1]);
  });
});
