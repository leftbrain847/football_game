/**
 * Next gameplay (docs/decisions/next_gameplay.md): features the game screen can switch on, each an engine layer that is
 * logged with the snap, so replays hold. All off by default. Never read by Sim drive, the league or any AI-vs-AI sim.
 */
import type { DeepPartial, LayeredConfig } from '../../../engine/src';
import type { NextFeature } from './types';
import { NEXT_TK } from './tk';
import { NEXT_BC } from './bc';
import { NEXT_QB } from './qb';
import { NEXT_CT } from './ct';
import { NEXT_RU } from './ru';
import { NEXT_OL } from './ol';
import { NEXT_CV } from './cv';
import { NEXT_MN } from './mn';
import { NEXT_DU } from './du';
import { NEXT_PB } from './pb';
import { NEXT_PS } from './ps';
import { NEXT_AD } from './ad';
import { NEXT_AO } from './ao';
import { NEXT_KI } from './ki';
import { NEXT_BL } from './bl';
import { NEXT_PU } from './pu';
import { NEXT_RF } from './rf';
import { NEXT_MQ } from './mq';
import { NEXT_ST } from './st';
import { NEXT_BZ } from './bz';
import { NEXT_FX } from './fx';
import { NEXT_RD } from './rd';
import { NEXT_WX } from './wx';
import { NEXT_PL } from './pl';

export type { NextFeature } from './types';

export const NEXT_FEATURES: readonly NextFeature[] = [NEXT_TK, NEXT_BC, NEXT_QB, NEXT_CT, NEXT_RU, NEXT_OL, NEXT_CV, NEXT_MN, NEXT_DU, NEXT_PB, NEXT_PS, NEXT_AD, NEXT_AO, NEXT_KI, NEXT_BL, NEXT_PU, NEXT_RF, NEXT_MQ, NEXT_ST, NEXT_BZ, NEXT_FX, NEXT_RD, NEXT_WX, NEXT_PL];

/** The master switch, and the features turned off one by one while it is on. */
export interface NextSettings {
  on: boolean;
  off: string[];
}

/** On for every game (J, 2026-12-25: every mode plays them); the gear sheet turns the lot, or one, off for your own games. */
export const DEFAULT_NEXT_SETTINGS: NextSettings = { on: true, off: [] };
/** None of them: games shared at one level, which play the plain engine (lessons and reps follow your switch). */
export const NEXT_NONE: NextSettings = { on: false, off: [] };

/** The features in force. */
export const nextOn = (s: NextSettings, features: readonly NextFeature[] = NEXT_FEATURES): NextFeature[] =>
  s.on ? features.filter((f) => f.ready && !s.off.includes(f.id)) : [];

/** Is one feature in force? For drawing and controls that go with it. */
export const nextHas = (s: NextSettings, id: string, features: readonly NextFeature[] = NEXT_FEATURES): boolean =>
  nextOn(s, features).some((f) => f.id === id);

/** A feature's layer with every switch it sets turned off instead (`rf` sets two: its own and `alley`'s). */
const switchedOff = (o: object): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === 'enabled') out[k] = false;
    else if (v && typeof v === 'object' && !Array.isArray(v)) {
      const inner = switchedOff(v as object);
      if (Object.keys(inner).length) out[k] = inner;
    }
  }
  return out;
};
const offLayer = (f: NextFeature): DeepPartial<LayeredConfig> => {
  const next = switchedOff((f.layer as { next?: object }).next ?? {});
  return Object.keys(next).length ? ({ next } as DeepPartial<LayeredConfig>) : {};
};

/**
 * One engine layer per feature: its own when it is in force, and its switches turned off when it is not, because a
 * league game's config comes with every feature on (`NEXT_ALL_ON`) and a game played over it must be able to turn one off.
 */
export const nextLayers = (s: NextSettings, features: readonly NextFeature[] = NEXT_FEATURES): DeepPartial<LayeredConfig>[] => {
  const on = new Set(nextOn(s, features).map((f) => f.id));
  return features.map((f) => (on.has(f.id) ? f.layer : offLayer(f))).filter((l) => Object.keys(l).length > 0);
};
