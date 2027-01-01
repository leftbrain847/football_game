/** The players slider (lane NS): how much of the league's film of his position a man is given (../shared_film.ts). At 1: classic's, exactly. */
import type { SharedFilmConfig } from '../shared_film';
import type { LearningNow } from './state';

export const playersFilm = (_now: LearningNow, shared: SharedFilmConfig): SharedFilmConfig => shared;
