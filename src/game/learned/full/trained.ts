/**
 * The minds after the men have also practiced the core plays together (`tools/learned/train_plays.ts write`), one file a
 * matchup. Where there is one the full play uses it; else the drill's own file.
 */
import type { MatchupId } from '../record';

export const TOGETHER: Partial<Record<MatchupId, () => Promise<unknown>>> = {};
