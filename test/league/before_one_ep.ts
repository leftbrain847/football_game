/**
 * The league as it was before the one expected-points table went on by default (`DEFAULT_ONE_EP.enabled`, 2026-12-27,
 * docs/decisions/switch_on_3.md), for a test written against it: it states its config instead of riding on what
 * ships. `ONE_EP_OFF` is the setting for a `GameSimConfig.oneEp`; `beforeOneEp(body)` holds the default off around one
 * test's body; `beforeSwitchOn3(body)` holds both of that day's switches off (the table and the engine's carriers by
 * expected points, engine/test/before_ev.ts).
 */
import { beforeEv, held } from '../../engine/test/before_ev';
import { DEFAULT_ONE_EP, type OneEpConfig } from '../../src/league/adapt/ep_table';

export const ONE_EP_OFF: OneEpConfig = { ...DEFAULT_ONE_EP, enabled: false };

export const beforeOneEp = <T>(body: () => T): T => held(() => DEFAULT_ONE_EP.enabled, (v) => { DEFAULT_ONE_EP.enabled = v; }, false, body);

export const beforeSwitchOn3 = <T>(body: () => T): T => beforeEv(() => beforeOneEp(body));
