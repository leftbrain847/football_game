/**
 * The level a shared score is played at (the Daily Drive, a Daily Gauntlet snap): everyone the same, whatever they've
 * stored, so one person's score means what another's does and a try re-plays from its seed and inputs. Pure; only the
 * game screen reads it (the difficulty layer is still built there alone).
 */
import { DEFAULT_DIFFICULTY, type DifficultySettings } from './difficulty';
import { DEFAULT_RUN_REALISM_SETTINGS, type RunRealismSettings } from './run_realism';

export interface SharedLevel {
  /** Running and passing settings: new players' defaults. */
  difficulty: DifficultySettings;
  /** Run realism (test): the screen's default strengths. */
  realism: RunRealismSettings;
}

export const sharedLevel: SharedLevel = {
  difficulty: { ...DEFAULT_DIFFICULTY.defaults },
  realism: { ...DEFAULT_RUN_REALISM_SETTINGS },
};

const levelName = (id: string): string => DEFAULT_DIFFICULTY.levels.find((l) => l.id === id)?.label ?? id;

/** The gear sheet's line in a shared mode: "Everyone plays the Daily Drive at the same level: running Pro, passing Pro …". */
export function sharedLevelWords(mode: string, level: SharedLevel = sharedLevel): string {
  return `Everyone plays ${mode} at the same level: running ${levelName(level.difficulty.run)}, passing ${levelName(level.difficulty.pass)}, run realism as standard, auto patience off. Your own difficulty comes back in other games.`;
}
