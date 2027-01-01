/**
 * League setup's Rules card: what's bent from the standard game, as one line (src/client/lab/setup.ts). Pure: reads
 * the franchise's pending rules (src/league/lab/setup.ts) and the sandbox settings, no DOM.
 */
import { speedLines } from '../../league/adapt/speed_words';
import { madeOn } from '../../league/learning/made_on';
import { learningLines } from '../../league/learning/words';
import type { FranchiseState } from '../../franchise';
import { ruleChanges } from '../../league/rulebook';
import { setupRules } from '../../league/lab/setup';
import { tidySandbox, type SandboxSettings } from '../../league/sandbox';

/** Each thing bent, in words: the rulebook, physics and house rules, then bodies, coaches and AI laterals. */
export function setupChanges(state: FranchiseState, sandbox: SandboxSettings): string[] {
  const changes = ruleChanges({}, setupRules(state)).map((c) => c.text);
  const t = tidySandbox(sandbox);
  const bodies = Object.keys(t.players ?? {}), coaches = Object.keys(t.coaches ?? {});
  if (bodies.length) changes.push(`Bodies reshaped: ${bodies.join(', ')}`);
  if (coaches.length) changes.push(`Coaches reshaped: ${coaches.length} setting${coaches.length === 1 ? '' : 's'}`);
  changes.push(...speedLines(t.speed), ...learningLines(t.learning, madeOn(state)));
  const lateral = lateralWords(t.aiLaterals);
  if (lateral) changes.push(lateral);
  if (t.practiceSnaps) changes.push(`Teams practice house rules for ${t.practiceSnaps} snaps`);
  return changes;
}

/** AI laterals in words (null: they never do). Also quick games' list (src/client/design/quick_rules.ts). */
export const lateralWords = (perTick: number | undefined): string | null => (perTick ? `AI ball carriers lateral (${+(perTick * 100).toFixed(1)}% a tick)` : null);

/** How many changes the summary line names before "and N more" (the Rules screen lists them all). */
export const SUMMARY_NAMED = 3;

/** The one summary line: "The standard rules. Nothing bent." or "5 rules bent: a · b · c · and 2 more." */
export function rulesSummary(changes: readonly string[], named = SUMMARY_NAMED): string {
  if (!changes.length) return 'The standard rules. Nothing bent.';
  const more = changes.length - named;
  const list = [...changes.slice(0, named), ...(more > 0 ? [`and ${more} more`] : [])];
  return `${changes.length} rule${changes.length === 1 ? '' : 's'} bent: ${list.join(' · ')}.`;
}
