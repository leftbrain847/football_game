/**
 * The league's way of learning: today's (`classic`) or the new one beside it (`new`), and the new one's settings
 * (J, 2026-12-31; docs/decisions/new_learning.md). Saved with the league's other bent rules, beside its adaptation speed
 * (`extra.sandbox.learning`), only what differs from the defaults: a save that says nothing is `classic`, and then every
 * number in the league is the one it always was, bit for bit.
 *
 * Everything the new system does asks `newLearning(league)` once, where a season's coaching is put together
 * (`learningNow`, ./state.ts), and carries the answer from there. Undefined is classic: no hook runs. Pure.
 */
import type { FranchiseState } from '../../franchise/types';

export type LearningSystem = 'classic' | 'new';
export const LEARNING_SYSTEMS: readonly LearningSystem[] = ['classic', 'new'];

/** The parts of the new system, each its own switch (all on but `defenses` and `trust`; a part switched off falls back to what classic does there). */
export const LEARNING_PARTS = ['practice', 'personnel', 'borrow', 'fade', 'film', 'matrix', 'change', 'defenses', 'trust'] as const;
export type LearningPart = (typeof LEARNING_PARTS)[number];

export interface PartConfig { enabled: boolean }

export interface LearningConfig {
  system: LearningSystem;
  /** How much coaches learn from other people's snaps, 0 to 2: 0 only plays they ran themselves, 1 both sides of their own games, 2 every league game like their own. */
  coaches: number;
  /** How much players learn from the league's film of their position, 0 to 2: 0 only their own tries, 1 as classic, 2 twice that. */
  players: number;
  /** Sandbox: staffs may use every matchup, tried or not. */
  everything: boolean;
  /** Honest practice of new plays (./practice.ts). */
  practice: PartConfig;
  /** The defense's package learned by backs, tight ends and receivers (./personnel.ts). */
  personnel: PartConfig;
  /** A thin matchup borrows from the same kind of play and personnel first (./borrow.ts). */
  borrow: PartConfig;
  /** Last year's tendencies fade as this year's snaps arrive (./fade.ts). */
  fade: PartConfig;
  /** Each team's own film, by the coaches slider (./film.ts). */
  film: PartConfig;
  /** Plays against calls, tried ahead of the season (./matrix.ts). */
  matrix: PartConfig;
  /** What a new league and a changed one work out before the first game (./change.ts). */
  change: PartConfig;
  /** Staffs draw up defenses of their own, try them, keep and copy them (./defenses.ts). Off until J says otherwise. */
  defenses: PartConfig;
  /** Defenses go harder by what each call is worth once it was tried (./trust.ts). Off until it is measured in leagues. */
  trust: PartConfig;
}

export const DEFAULT_LEARNING: LearningConfig = {
  system: 'classic', coaches: 1, players: 1, everything: false,
  practice: { enabled: true }, personnel: { enabled: true }, borrow: { enabled: true }, fade: { enabled: true },
  film: { enabled: true }, matrix: { enabled: true }, change: { enabled: true }, defenses: { enabled: false }, trust: { enabled: false },
};

/** Both sliders' range. */
export const SLIDER = { min: 0, max: 2 } as const;

/** What a league saves: only what differs from `DEFAULT_LEARNING`. */
export type LeagueLearning = Partial<Pick<LearningConfig, 'system' | 'coaches' | 'players' | 'everything'>> & Partial<Record<LearningPart, Partial<PartConfig>>>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const slid = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(SLIDER.max, Math.max(SLIDER.min, v)) : or);

/** A saved setting with everything said: anything missing, or not a setting at all, is the default. */
export function fullLearning(s: unknown): LearningConfig {
  const v = isObj(s) ? s : {}, d = DEFAULT_LEARNING;
  const out: LearningConfig = {
    ...d,
    system: (LEARNING_SYSTEMS as readonly unknown[]).includes(v['system']) ? (v['system'] as LearningSystem) : d.system,
    coaches: slid(v['coaches'], d.coaches), players: slid(v['players'], d.players),
    everything: typeof v['everything'] === 'boolean' ? v['everything'] : d.everything,
  };
  for (const p of LEARNING_PARTS) { const x = v[p]; if (isObj(x) && typeof x['enabled'] === 'boolean') out[p] = { ...d[p], enabled: x['enabled'] }; }
  return out;
}

/** A setting with everything at its default left out (what is saved). */
export function trimLearning(s: unknown): LeagueLearning {
  const f = fullLearning(s), d = DEFAULT_LEARNING, out: LeagueLearning = {};
  if (f.system !== d.system) out.system = f.system;
  if (f.coaches !== d.coaches) out.coaches = f.coaches;
  if (f.players !== d.players) out.players = f.players;
  if (f.everything !== d.everything) out.everything = f.everything;
  for (const p of LEARNING_PARTS) if (f[p].enabled !== d[p].enabled) out[p] = { enabled: f[p].enabled };
  return out;
}

/** The league's setting, everything said. */
export const learningOf = (state: Pick<FranchiseState, 'extra'>): LearningConfig =>
  fullLearning((state.extra?.['sandbox'] as { learning?: unknown } | undefined)?.learning);

/** The new system's settings when the league learns by it; undefined in a classic league: the one question every hook hangs on. */
export function newLearning(state: Pick<FranchiseState, 'extra'>): LearningConfig | undefined {
  const l = learningOf(state);
  return l.system === 'new' ? l : undefined;
}
