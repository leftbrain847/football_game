/**
 * Oklahoma Run from the title screen (src/game/oklahoma.ts; docs/decisions/oklahoma_run.md): the game screen in its
 * drill mode, your back against the engine's drill rows, rep after rep. Two league teams for the look (yours in the
 * home uniform); the men on the field are average players. The best session and best rep are kept on this device. When
 * the quick games' rules are bent you're asked which to play; an adjusted session sets no best.
 */
import { OKLAHOMA, type OklahomaSession } from '../game/oklahoma';
import { askRules } from './design/ask';
import { allTeams } from './game/pick';
import { toast } from './kit';
import { exhibitionLayer } from './sandbox/store';

export const OKLAHOMA_STORE = 'football-game.oklahoma.v1';

export const OKLAHOMA_RULES_WORDS = {
  note: 'A session on adjusted rules sets no best.',
  playing: 'Adjusted rules: this session sets no best.',
};

export interface OklahomaBest { total: number; rep: number }

export function readOklahomaBest(): OklahomaBest {
  try {
    const v = JSON.parse(window.localStorage.getItem(OKLAHOMA_STORE) ?? 'null') as Partial<OklahomaBest> | null;
    return { total: typeof v?.total === 'number' ? v.total : 0, rep: typeof v?.rep === 'number' ? v.rep : 0 };
  } catch {
    return { total: 0, rep: 0 };
  }
}

function keepBest(s: OklahomaSession): void {
  const b = readOklahomaBest();
  const next = { total: Math.max(b.total, s.total), rep: Math.max(b.rep, s.bestRep) };
  try { window.localStorage.setItem(OKLAHOMA_STORE, JSON.stringify(next)); } catch { /* not kept: fine */ }
}

/** The tile's words: the title and, once there is one, the best session. */
export function oklahomaTile(): { title: string; sub: string } {
  const b = readOklahomaBest();
  return { title: OKLAHOMA.words.title, sub: b.total > 0 ? `${OKLAHOMA.words.tile} · best ${b.total.toLocaleString()}` : OKLAHOMA.words.tile };
}

/**
 * Start a session on the game screen (its own chunk, loaded on first use); `onExit` when you leave it. Closing the rules
 * question starts nothing and leaves the screen as it is.
 */
export async function startOklahoma(onExit: () => void): Promise<void> {
  const { league } = allTeams();
  const home = league[0], away = league[1] ?? league[0];
  if (!home || !away) return onExit();
  const store = ((): Storage | null => { try { return window.localStorage; } catch { return null; } })();
  const rules = await askRules(store, { note: OKLAHOMA_RULES_WORDS.note });
  if (!rules) return;
  const { runGame } = await import('./game/screen');
  const adjusted = rules === 'adjusted';
  runGame(home, away, onExit, { drill: adjusted ? {} : { onEnd: keepBest }, ...(adjusted ? { layer: exhibitionLayer(store) } : {}) });
  if (adjusted) toast(OKLAHOMA_RULES_WORDS.playing);
}
