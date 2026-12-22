/**
 * The rules of quick games (Play Now and the mini games): what the device has bent, in words, and the library plays the
 * picker may offer under them. Pure: no DOM.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../../engine/src';
import { legalityOf, programOf } from '../../league/adapt/design';
import { programLegal } from '../../league/adapt/legality/view';
import type { PlayProgram } from '../../league/adapt/program';
import { DEFAULT_DESIGN_BOOK } from '../../league/designs';
import { ruleChanges } from '../../league/rulebook';
import { lateralWords } from '../lab/rules_summary';
import { exhibitionLayer, loadExhibition } from '../sandbox/store';
import type { KeyValue } from '../teams/store';
import { loadLibrary } from './library';

export const QUICK_OWNER = 'Quick games';

export interface QuickRules { bent: boolean; lines: string[] }

/**
 * Every change in force for quick games: the rulebook picks, physics and house rules (read off the very layer a game
 * plays) and AI laterals. Body and coach shapes apply only in a league, so they aren't listed.
 */
export function quickRulesSummary(store: KeyValue | null): QuickRules {
  const lines = ruleChanges({}, exhibitionLayer(store)).map((c) => c.text);
  const lateral = lateralWords(loadExhibition(store).aiLaterals);
  if (lateral) lines.push(lateral);
  return { bent: lines.length > 0, lines };
}

/** The library's plays that are legal under these rules (`layer` absent: the standard), as `runGame`'s `designs`. */
export function quickDesigns(store: KeyValue | null, layer?: DeepPartial<GameConfig>): { program: PlayProgram; mastery: number }[] {
  const base = layer ? deepMerge(DEFAULT_GAME_CONFIG, layer as GameConfig) : DEFAULT_GAME_CONFIG;
  return loadLibrary(store).plays.flatMap((d) => {
    if (legalityOf(d, base).length) return [];
    const program = programOf(d);
    return programLegal(program, base) ? [{ program, mastery: DEFAULT_DESIGN_BOOK.mastery }] : [];
  });
}
