/**
 * The one way to throw (J, 2026-12-21; docs/decisions/tap_only.md): tap to pass (./tap_throw.ts). The flick
 * (./flick_throw.ts) and the slingshot (controls.ts `slingSpot`, ./sling_ring.ts) stay in the code with nothing that
 * reaches them; this config is the switch that brings them back.
 */
import type { ControlId } from './control_places';
import type { ThrowControl } from './flick_throw';

export interface ThrowMethodConfig {
  /** How you throw when there is no choice. */
  method: ThrowControl;
  /** Offer the choice (Settings and ⚙ "Throw control", the stored pick, the Throw tuning panel). */
  choose: boolean;
}

export const THROW_METHOD: ThrowMethodConfig = { method: 'tap', choose: false };

/** The method in play; the stored pick is read only while there is a choice. */
export const throwMethod = (stored: () => ThrowControl, c: ThrowMethodConfig = THROW_METHOD): ThrowControl => (c.choose ? stored() : c.method);

/** Whether the throw stick is on the screen at all: only the flick and the slingshot use it (and HIKE sits on it then). */
export const throwStickOn = (c: ThrowMethodConfig = THROW_METHOD): boolean => c.choose || c.method !== 'tap';

/** The controls that are not there (`ControlPlacesConfig.off`). */
export const controlsOff = (c: ThrowMethodConfig = THROW_METHOD): readonly ControlId[] => (throwStickOn(c) ? [] : ['throw']);
