/**
 * The sandbox for exhibition games on the game screen (outside any league): stored in localStorage, read when a game
 * opens (`exhibitionLayer`). A league's sandbox lives in its franchise save instead.
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../../engine/src';
import { RULEBOOK, withRules, type RuleValue } from '../../league/rulebook';
import { sandboxEngine, tidySandbox, type SandboxSettings } from '../../league/sandbox';
import type { KeyValue } from '../teams/store';

export const SANDBOX_STORE = {
  key: 'football-game.sandbox.v1',
  /** Commissioner rules a preset sets for exhibition games (rulebook id → value; a league keeps its own rulebook). */
  rulebookKey: 'football-game.sandbox-rulebook.v1',
  /** Which house-rule format this device shows while they are on trial (`formats/index.ts`). */
  formatKey: 'football-game.house-rules-format.v1',
};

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

/** The exhibition rulebook picks: only known rules with one of their own choices (anything else is dropped). */
export function loadExhibitionBook(store: KeyValue | null): Record<string, RuleValue> {
  try {
    const raw = store?.getItem(SANDBOX_STORE.rulebookKey);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!isObj(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([id, x]) => RULEBOOK.some((r) => r.id === id && r.choices.some((c) => c.value === x)))) as Record<string, RuleValue>;
  } catch { return {}; }
}

export function saveExhibitionBook(store: KeyValue | null, book: Readonly<Record<string, RuleValue>>): void {
  try {
    store?.setItem(SANDBOX_STORE.rulebookKey, JSON.stringify(book));
  } catch { /* storage blocked */ }
}

/**
 * The engine layer for a game on the screen (`{}` when nothing is bent): the sandbox's engine part, then the rulebook
 * picks a preset set (3 downs, kickoff returns …) on top. Player shapes don't apply: exhibition teams have no draft.
 */
export const exhibitionLayer = (store: KeyValue | null): DeepPartial<GameConfig> => {
  const { players: _p, coaches: _c, ...rest } = loadExhibition(store);
  const engine = sandboxEngine(rest), book = withRules({}, loadExhibitionBook(store));
  return Object.keys(book).length ? deepMerge(engine as GameConfig, book as GameConfig) as DeepPartial<GameConfig> : engine;
};

/** The house-rule format picked on this device; the first of `ids` when none was, or it's gone. */
export function loadFormat(store: KeyValue | null, ids: readonly string[]): string {
  try { const id = store?.getItem(SANDBOX_STORE.formatKey); if (id && ids.includes(id)) return id; } catch { /* storage blocked */ }
  return ids[0]!;
}
export function saveFormat(store: KeyValue | null, id: string): void {
  try { store?.setItem(SANDBOX_STORE.formatKey, id); } catch { /* storage blocked */ }
}
