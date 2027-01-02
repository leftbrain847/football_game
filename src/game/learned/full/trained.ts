/**
 * The minds after the men have also practiced the core plays together (`tools/learned/train_plays.ts write`), one file a
 * matchup. Where there is one the full play uses it; else the drill's own file.
 */
import type { MatchupId } from '../record';

export const TOGETHER: Partial<Record<MatchupId, () => Promise<unknown>>> = {
  // The blockers on runs, from 1,000 reps on. Run defenders got worse, and the back learned to run round everyone instead of his gap: both keep their drills' minds (docs/learned_stages.md).
  run_block: () => import('../trained/plays/learned_run_block.json'),
};

/** Has anyone been taught to guard an area? Until then a learned defender in a zone covers the receiver he is matched with, and the screen says so. */
export const ZONE_TAUGHT: boolean = false;
