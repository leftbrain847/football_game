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

/** The parts of the new system, each its own switch (a part switched off falls back to what classic does there; the ones off in `DEFAULT_LEARNING` didn't show that they help). */
export const LEARNING_PARTS = ['practice', 'personnel', 'borrow', 'fade', 'film', 'matrix', 'weigh', 'weighPlays', 'change', 'defenses'] as const;
export type LearningPart = (typeof LEARNING_PARTS)[number];

/** How sure a staff must be before it keeps an idea of its own (./practice.ts `IDEA_BARS`). */
export type IdeaBar = 'strict' | 'easier';
export const IDEA_BARS_NAMED: readonly IdeaBar[] = ['strict', 'easier'];

export interface PartConfig { enabled: boolean }

export interface LearningConfig {
  system: LearningSystem;
  /** How much coaches learn from other people's snaps, 0 to 2: 0 only plays they ran themselves, 1 both sides of their own games, 2 every league game like their own. */
  coaches: number;
  /** How much players learn from the league's film of their position, 0 to 2: 0 only their own tries, 1 as classic, 2 twice that. */
  players: number;
  /** Sandbox: staffs may use every matchup, tried or not. Turns `matrix` on. */
  everything: boolean;
  /** How sure honest practice must be to keep an idea: `strict` keeps few, nearly all good; `easier` keeps more, some of them no better (docs/decisions/honest_practice.md). For measuring until J picks. */
  ideaBar: IdeaBar;
  /** Honest practice of new plays (./practice.ts). */
  practice: PartConfig;
  /** The defense's package learned by backs, tight ends and receivers (./personnel.ts). Off: not shown to help (docs/decisions/what_defenses_see.md). */
  personnel: PartConfig;
  /** A thin matchup borrows from the same kind of play and personnel first (./borrow.ts). Off: not shown to help (docs/decisions/what_defenses_see.md). */
  borrow: PartConfig;
  /** Last year's tendencies fade as this year's snaps arrive (./fade.ts). Off: not shown to help (docs/decisions/what_defenses_see.md). */
  fade: PartConfig;
  /** Each team's own film, by the coaches slider (./film.ts). */
  film: PartConfig;
  /** Plays against calls, tried ahead of the season (./matrix.ts). Off: it didn't help defenses (docs/decisions/matchup_matrix.md). */
  matrix: PartConfig;
  /** A defense acts harder on what it knows, and less on thin film of one situation (./weigh.ts). */
  weigh: PartConfig;
  /** An offense acts on its film of its plays the same way (./weigh.ts). */
  weighPlays: PartConfig;
  /** What a new league and a changed one work out before the first game (./change.ts). */
  change: PartConfig;
  /** Staffs draw up defenses of their own, try them, keep and copy them (./defenses.ts). Off until J says otherwise. */
  defenses: PartConfig;
}

export const DEFAULT_LEARNING: LearningConfig = {
  system: 'classic', coaches: 1, players: 1, everything: false, ideaBar: 'strict',
  practice: { enabled: true }, personnel: { enabled: false }, borrow: { enabled: false }, fade: { enabled: false },
  film: { enabled: true }, matrix: { enabled: false }, weigh: { enabled: true }, weighPlays: { enabled: true }, change: { enabled: true }, defenses: { enabled: false },
};

/** Both sliders' range. */
export const SLIDER = { min: 0, max: 2 } as const;

/** What a league saves: only what differs from `DEFAULT_LEARNING`. */
export type LeagueLearning = Partial<Pick<LearningConfig, 'system' | 'coaches' | 'players' | 'everything' | 'ideaBar'>> & Partial<Record<LearningPart, Partial<PartConfig>>>;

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
    ideaBar: (IDEA_BARS_NAMED as readonly unknown[]).includes(v['ideaBar']) ? (v['ideaBar'] as IdeaBar) : d.ideaBar,
  };
  // Every matchup is the matrix's: asking for it turns that on.
  if (out.everything) out.matrix = { ...d.matrix, enabled: true };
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
  if (f.ideaBar !== d.ideaBar) out.ideaBar = f.ideaBar;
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
