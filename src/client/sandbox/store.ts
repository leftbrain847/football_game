/**
 * The sandbox for exhibition games on the game screen (outside any league): stored in localStorage, read when a game
 * opens (`exhibitionLayer`). A league's sandbox lives in its franchise save instead.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { sandboxEngine, tidySandbox, type SandboxSettings } from '../../league/sandbox';
import type { KeyValue } from '../teams/store';

export const SANDBOX_STORE = { key: 'football-game.sandbox.v1' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function loadExhibition(store: KeyValue | null): SandboxSettings {
  try {
    const raw = store?.getItem(SANDBOX_STORE.key);
    if (!raw) return {};
    const v: unknown = JSON.parse(raw);
    return isObj(v) ? tidySandbox(v as SandboxSettings) : {};
  } catch { return {}; }
}

export function saveExhibition(store: KeyValue | null, s: SandboxSettings): void {
  const t = tidySandbox(s);
  try { store?.setItem(SANDBOX_STORE.key, JSON.stringify(t)); } catch { /* storage blocked */ }
}

/** The engine layer for a game on the screen (`{}` when nothing is bent). Player shapes don't apply: exhibition teams have no draft. */
export const exhibitionLayer = (store: KeyValue | null): DeepPartial<GameConfig> => {
  const { players: _p, coaches: _c, ...rest } = loadExhibition(store);
  return sandboxEngine(rest);
};
