/**
 * The Players slider (docs/decisions/new_learning.md): how much of the league's film of his position a man is given
 * (../shared_film.ts). His own tries always count in full, at every setting. At 1: classic's lesson, exactly (the same
 * object). At 0 there is no lesson: only what he tried himself. At 2 the league's word is worth twice as many tries.
 * Read where a season's games get their players' records (`withFilm`, ../season.ts); nothing of it is saved. Pure.
 */
import type { SharedFilmConfig } from '../shared_film';
import type { LearningNow } from './state';

export function playersFilm(now: Pick<LearningNow, 'config'>, shared: SharedFilmConfig): SharedFilmConfig {
  const c = now.config.players;
  return c === 1 ? shared : { ...shared, tries: Math.round(shared.tries * c), oddsWeight: (shared.oddsWeight ?? 1) * c };
}
