/**
 * What the shared sandbox page (`../index.ts`) and a house-rule format give each other. The page owns the rules being
 * edited, the practice snaps, saving and every other tab; a format only draws the rules and changes them in place, so
 * switching formats never touches a rule.
 */
import type { CustomRule, GameConfig } from '../../../../engine/src';
import type { SandboxSettings } from '../../../league/sandbox';

/** The page, as a format sees it. */
export interface FormatHost {
  /** In a league (its teams practice the house rules); else quick games on this device. */
  league: boolean;
  seed: () => number;
  /** The lines about players followed in this league, for a wait (../../tips/wait.ts). None outside one. */
  follow?: (() => readonly string[]) | undefined;
  /** Everything bent so far, not yet applied. */
  settings: () => SandboxSettings;
  /** The house rules being edited: the same objects whichever format shows them. A format changes them in place. */
  rules: () => CustomRule[];
  /** The rules open for changing, kept across a switch (Sentence shows every rule open). */
  opened: Set<CustomRule>;
  /** The rules they will play under once applied. */
  config: () => Pick<GameConfig, 'sport'>;
  /** Why a rule can never fire; when it can, what else to know. */
  checks: (r: CustomRule) => { problems: string[]; notes: string[] };
  /** The one practice-snaps setting (`league/sandbox/practice.ts`): every Try it and, in a league, the teams' practice. */
  snaps: () => number;
  setSnaps: (n: number) => void;
  /** Something was changed: the bar under the page says so. */
  edited: () => void;
  /** Draw the tab again, the page staying where it is; `top`: from the top (a page of the format's own came or went). */
  redraw: (top?: boolean) => void;
  /** Take a rule out (the focus goes to the format's `.sb-add`). */
  remove: (r: CustomRule) => void;
  /** Run `f` when something outside a rule changes what its notes say; forgotten at the next redraw. */
  onRepaint: (f: () => void) => void;
  /** The first element of the page `selector` matches. */
  find: (selector: string) => HTMLElement | null;
}

/** A format at work on one page. */
export interface RuleFormat {
  /** The rules, how to add one, and the practice snaps. */
  body: () => HTMLElement;
  /** A page of the format's own over the whole screen (null: the tab). */
  ownPage?: () => HTMLElement | null;
}

export interface FormatSpec {
  id: string;
  /** Its name on the switch. */
  label: string;
  /** The class its styles hang under. */
  scope: string;
  make: (host: FormatHost) => RuleFormat;
  /** Hide the apply bar while nothing is bent. */
  quietBar?: boolean;
}
