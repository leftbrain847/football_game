/**
 * Role played: the settings `role.ts` reads. A player's role on a side of the ball is the depth chart slot he's in
 * on that side; these say what he played when the chart doesn't name him there (the match filled a spot from the
 * bench, a rotation sub), and what wins a tie between two sides.
 */
import type { Position } from '../../franchise/positions';

export interface RoleConfig {
  /** On offense with no chart slot there, by what he did on that side: threw (passer), ran it (carrier), was thrown to (receiver). First that applies. */
  touch: { passer: Position; carrier: Position; receiver: Position };
  /** On a side with no chart slot and no touch: his listed position when it's on that side, else this. */
  side: { offense: Position; defense: Position };
  /** Two sides with the same snaps in a game: the side his listed position is on (true), else offense. */
  tieToListed: boolean;
}

export const DEFAULT_ROLE_CONFIG: RoleConfig = {
  touch: { passer: 'QB', carrier: 'RB', receiver: 'WR' },
  side: { offense: 'TE', defense: 'LB' },
  tieToListed: true,
};
