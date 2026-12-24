/** The engine's own look changes stay off until J picks them (src/client/faces/engine_look.ts). */
import { afterAll, expect, it } from 'vitest';
import { JOINT_SKIN } from '3d_engine/joint_skin.js';
import { MOTION } from '3d_engine/motion_state.js';
import { applyEngineLook, ENGINE_LOOK } from '../../src/client/faces/engine_look';

afterAll(() => applyEngineLook());

it('loading the player files holds the joint skinning and the soft knee off, and the config can turn them on', async () => {
  await import('../../src/client/faces/assets');
  expect(ENGINE_LOOK).toEqual({ jointSkin: false, minKneeDeg: 0 });
  expect([JOINT_SKIN.on, MOTION.plant.minKnee]).toEqual([false, 0]);
  applyEngineLook({ jointSkin: true, minKneeDeg: 8 });
  expect([JOINT_SKIN.on, MOTION.plant.minKnee]).toEqual([true, 8]);
});
