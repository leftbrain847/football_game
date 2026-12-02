/** Teams and the league: plain-JSON specs, their schema, checks, colours and the seeded fictional-league generator. */
export * from './types';
export * from './schema';
export * from './spec';
export * from './colors';
export * from './generate';
export * from './league';
export { CITIES, NICKNAMES, REGIONS } from './names';
export { REAL_PRO_NICKNAMES, isRealNickname } from './real_names';
export { seeded, type Rand } from './rng';
