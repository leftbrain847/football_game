/**
 * Next gameplay: one config per feature, each off by default, so sims, the league and every golden play as before.
 * Only the game screen turns them on (src/game/next/). Each file belongs to one lane; this index is pre-wired.
 */
import { DEFAULT_NEXT_TK, type NextTkConfig } from './tk';
import { DEFAULT_NEXT_BC, type NextBcConfig } from './bc';
import { DEFAULT_NEXT_QB, type NextQbConfig } from './qb';
import { DEFAULT_NEXT_CT, type NextCtConfig } from './ct';
import { DEFAULT_NEXT_RU, type NextRuConfig } from './ru';
import { DEFAULT_NEXT_OL, type NextOlConfig } from './ol';
import { DEFAULT_NEXT_CV, type NextCvConfig } from './cv';
import { DEFAULT_NEXT_MN, type NextMnConfig } from './mn';
import { DEFAULT_NEXT_DU, type NextDuConfig } from './du';
import { DEFAULT_NEXT_PB, type NextPbConfig } from './pb';
import { DEFAULT_NEXT_PS, type NextPsConfig } from './ps';
import { DEFAULT_NEXT_AD, type NextAdConfig } from './ad';
import { DEFAULT_NEXT_AO, type NextAoConfig } from './ao';
import { DEFAULT_NEXT_KI, type NextKiConfig } from './ki';
import { DEFAULT_NEXT_BL, type NextBlConfig } from './bl';
import { DEFAULT_NEXT_PU, type NextPuConfig } from './pu';
import { DEFAULT_NEXT_RF, type NextRfConfig } from './rf';
import { DEFAULT_NEXT_MQ, type NextMqConfig } from './mq';
import { DEFAULT_NEXT_ST, type NextStConfig } from './st';
import { DEFAULT_NEXT_BZ, type NextBzConfig } from './bz';
import { DEFAULT_NEXT_FX, type NextFxConfig } from './fx';
import { DEFAULT_NEXT_RD, type NextRdConfig } from './rd';
import { DEFAULT_NEXT_WX, type NextWxConfig } from './wx';
import { DEFAULT_NEXT_PL, type NextPlConfig } from './pl';

export interface NextConfig {
  tk: NextTkConfig;
  bc: NextBcConfig;
  qb: NextQbConfig;
  ct: NextCtConfig;
  ru: NextRuConfig;
  ol: NextOlConfig;
  cv: NextCvConfig;
  mn: NextMnConfig;
  du: NextDuConfig;
  pb: NextPbConfig;
  ps: NextPsConfig;
  ad: NextAdConfig;
  ao: NextAoConfig;
  ki: NextKiConfig;
  bl: NextBlConfig;
  pu: NextPuConfig;
  rf: NextRfConfig;
  mq: NextMqConfig;
  st: NextStConfig;
  bz: NextBzConfig;
  fx: NextFxConfig;
  rd: NextRdConfig;
  wx: NextWxConfig;
  pl: NextPlConfig;
}

export const DEFAULT_NEXT: NextConfig = {
  tk: DEFAULT_NEXT_TK,
  bc: DEFAULT_NEXT_BC,
  qb: DEFAULT_NEXT_QB,
  ct: DEFAULT_NEXT_CT,
  ru: DEFAULT_NEXT_RU,
  ol: DEFAULT_NEXT_OL,
  cv: DEFAULT_NEXT_CV,
  mn: DEFAULT_NEXT_MN,
  du: DEFAULT_NEXT_DU,
  pb: DEFAULT_NEXT_PB,
  ps: DEFAULT_NEXT_PS,
  ad: DEFAULT_NEXT_AD,
  ao: DEFAULT_NEXT_AO,
  ki: DEFAULT_NEXT_KI,
  bl: DEFAULT_NEXT_BL,
  pu: DEFAULT_NEXT_PU,
  rf: DEFAULT_NEXT_RF,
  mq: DEFAULT_NEXT_MQ,
  st: DEFAULT_NEXT_ST,
  bz: DEFAULT_NEXT_BZ,
  fx: DEFAULT_NEXT_FX,
  rd: DEFAULT_NEXT_RD,
  wx: DEFAULT_NEXT_WX,
  pl: DEFAULT_NEXT_PL,
};

/**
 * Every feature switched on, as one layer (J, 2026-12-25: every mode plays them: league sims, watched and played games).
 * The engine's own defaults stay off, so its tests keep reading the plain engine; a game mode lays this over its config.
 * `rf.alley` goes with run defense, as the game screen's switch sets it.
 */
export const NEXT_ALL_ON: { next: { [K in keyof NextConfig]: { enabled: true } } & { rf: { enabled: true; alley: { enabled: true } } } } = {
  next: {
    tk: { enabled: true }, bc: { enabled: true }, qb: { enabled: true }, ct: { enabled: true }, ru: { enabled: true }, ol: { enabled: true },
    cv: { enabled: true }, mn: { enabled: true }, du: { enabled: true }, pb: { enabled: true }, ps: { enabled: true }, ad: { enabled: true },
    ao: { enabled: true }, ki: { enabled: true }, bl: { enabled: true }, pu: { enabled: true }, rf: { enabled: true, alley: { enabled: true } },
    mq: { enabled: true }, st: { enabled: true }, bz: { enabled: true }, fx: { enabled: true }, rd: { enabled: true }, wx: { enabled: true },
    pl: { enabled: true },
  },
};
