/**
 * How hard a defense goes by what it knows (lane ND). Every staff decision leans on film through one setting
 * (`AdaptiveConfig.perEpa`, ../adapt/choose.ts), low because film of one call against one play is mostly luck. Once a
 * summer's tries stand behind what each call is worth (./matrix.ts), that caution costs more than it saves: a defense
 * that knows its best call still makes it a third of the time. With tries to go by, a defense leans this much harder.
 * Without them (a league's first season, a changed rulebook) it is as careful as ever.
 */
import type { AdaptiveConfig } from '../adapt/choose';
import type { LearningNow } from './state';

export type TrustConfig = Pick<AdaptiveConfig, 'perEpa' | 'maxShift'>;
/** docs/decisions/what_defenses_see.md. */
export const DEFAULT_TRUST: TrustConfig = { perEpa: 25, maxShift: 6 };

/** The chooser's settings for a defense's call: `a` itself on classic, with the part off, or with nothing tried. */
export const callTrust = (now: LearningNow | undefined, a: AdaptiveConfig, cfg: TrustConfig = DEFAULT_TRUST): AdaptiveConfig =>
  now?.config.trust.enabled && now.config.matrix.enabled && now.matrix?.table ? { ...a, perEpa: cfg.perEpa, maxShift: cfg.maxShift } : a;
