/**
 * The minds after the men have also practiced the core plays together (`tools/learned/train_plays.ts write`), one file a
 * matchup. Where there is one the full play uses it; else the drill's own file.
 */
import type { MatchupId } from '../record';

export const TOGETHER: Partial<Record<MatchupId, () => Promise<unknown>>> = {
  // The back, from 1,000 reps on, paid for taking the ball through the gap the play gives him. Everyone else plays as well or better with his drill's mind (docs/learned_stages.md).
  tackle: () => import('../trained/plays/learned_oklahoma.json'),
};

/** Has anyone been taught to guard an area? Until then a learned defender in a zone covers the receiver he is matched with, and the screen says so. */
export const ZONE_TAUGHT: boolean = true;
