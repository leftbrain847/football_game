/**
 * The engine as it was before carriers chose by expected points and the move and tackle physics that came with it
 * went on by default (`moves.ai.ev.enabled`, 2026-12-27, docs/decisions/switch_on_3.md), for a test written against
 * that engine: it states its config instead of riding on what ships. Three ways, the narrowest that fits:
 * `EV_OFF` as a config layer; `beforeEv(body)` around one test's body (the default is put back after it, and after a
 * promise it returns); `import './ev_off'` first in a file whose fixtures are built at import.
 */
import { DEFAULT_GAME_CONFIG, type DeepPartial, type GameConfig } from '../src';

/** The switch stated off, as a layer. */
export const EV_OFF: DeepPartial<GameConfig> = { moves: { ai: { ev: { enabled: false } } } };

/** A switch held at `value` while `body` runs (through a promise it returns), then put back. */
export function held<T>(get: () => boolean, set: (v: boolean) => void, value: boolean, body: () => T): T {
  const was = get();
  set(value);
  let later = false;
  try {
    const r = body();
    if (r && typeof (r as { then?: unknown }).then === 'function') {
      later = true;
      return (r as unknown as Promise<unknown>).finally(() => set(was)) as unknown as T;
    }
    return r;
  } finally { if (!later) set(was); }
}

/** Run `body` on the engine before the switch: the old chooser, the old move odds and costs, the old tackle and fall. */
export const beforeEv = <T>(body: () => T): T => held(() => DEFAULT_GAME_CONFIG.moves.ai.ev.enabled, (v) => { DEFAULT_GAME_CONFIG.moves.ai.ev.enabled = v; }, false, body);


/** A test's body as it is: for a generated test only some of whose cases state their config (`(cond ? beforeEv : unchanged)(body)`). */
export const unchanged = <T>(body: () => T): T => body();
