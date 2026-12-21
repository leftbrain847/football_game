/** The Classic camera's shots as the game screen poses them, for ./classic_screen.test.ts (run headless: ./tap_screen_harness.ts). */
import { camera, key, lineUp, stop, wait } from './tap_screen_harness';

export const SIZES = [['portrait', 390, 844], ['landscape', 844, 390]] as const;

const six = (n: number) => Math.round(n * 1e6) / 1e6;
/** Where the drawn camera is, its lens, and the projection's line-of-scrimmage term. */
const shot = (): number[] => [...camera().position.toArray(), camera().fov, camera().projectionMatrix.elements[9]!].map(six);

/** Lined up and played, a pass and a run, with `stored` as the camera choice and Classic as the camera style. */
export async function classicShots(stored: string, w: number, h: number): Promise<Record<string, number[]>> {
  const out: Record<string, number[]> = {};
  for (const play of ['pass', 'run'] as const) {
    localStorage.setItem('football-game.camera.v1', stored);
    localStorage.setItem('football-game.camera-style.v1', 'classic');
    // (The harness's `window` has no storage of its own: the screen reads this.)
    Object.assign(window, { localStorage });
    await lineUp(w, h, play);
    out[`${play} lined up`] = shot();
    key(' ');
    await wait(900);
    out[`${play} live`] = shot();
    stop();
  }
  return out;
}
