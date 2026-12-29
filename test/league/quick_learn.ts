/**
 * A league sim config that states a small bootstrap, the one expected-points table still on
 * (docs/decisions/switch_on_3.md): for a test that starts a league year only to read its config or compare two
 * configs. A year started on a league with no film under its rulebook learns its expected points first
 * (src/league/ep_bootstrap.ts: 24 practice games at the rulebook's game length as shipped); such a test starts one for
 * each of several rulebooks and reads nothing the size of that film changes. The learning itself, at its shipped size
 * and smaller, is covered by test/league/one_ep.test.ts and test/client/league/learn.test.ts.
 */
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';
import type { LeagueSimConfig } from '../../src/league/config';

/** The practice games a quick-learning config plays. */
export const QUICK_LEARN_GAMES = 1;

/** The practice snaps it plays under house rules (src/league/trait_practice.ts; covered at full size by test/league/trait_practice.test.ts). */
export const QUICK_PRACTICE = { firstSnaps: 10, snaps: 10, maxSnaps: 10 };

export const quickLearn = (cfg: LeagueSimConfig): LeagueSimConfig => {
  const one = cfg.game.oneEp ?? DEFAULT_ONE_EP;
  return { ...cfg, game: { ...cfg.game, oneEp: { ...one, bootstrap: { ...one.bootstrap, games: QUICK_LEARN_GAMES } } }, traits: { ...cfg.traits, ...QUICK_PRACTICE } };
};
