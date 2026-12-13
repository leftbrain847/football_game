/**
 * The league's formation rules: the standard formation rules with the league's numbers, and the house formation rules
 * it adds on top. The engine itself plays any formation it is given; these settings are read by the play designer and
 * the league's staffs (`src/league/adapt/legality/`), which hold every play to them (a play they make illegal is never
 * called). They live in the game config so the commissioner changes them like any other rule (the rulebook's
 * Formations group, `LeagueWorld.rules`, from the next season on). Sources: docs/play-legality.md.
 */
export type FormationRuleValue = number | 'on' | 'off';

export interface FormationRulesConfig {
  /**
   * Each standard rule by id: a number for a rule with one (its limit; the loosest number turns it off in effect: 0
   * for "at least", 11 for "at most"), `on`/`off` for one without.
   */
  rules: Record<string, FormationRuleValue>;
  /** House formation rules by id: `on` adds it. */
  house: Record<string, 'on' | 'off'>;
}

export const DEFAULT_FORMATION_RULES: FormationRulesConfig = {
  rules: {
    /** Most players on offense at the snap. */
    maxMen: 11,
    /** Fewest on the line of scrimmage. */
    sevenOnLine: 7,
    /** A man not on the line is at least this many yards behind it (the QB under center excepted). */
    offLine: 1,
    /** Most players in the backfield, the QB included. */
    maxBacks: 4,
    /** Fewest men on the line wearing 50–79 who haven't reported eligible. */
    fiveIneligibles: 5,
    /** A man wearing 50–79 or 90–99 catches only after reporting eligible. */
    numbers: 'on',
    /** A man covered up on the line (not an end) is ineligible. */
    covered: 'on',
    /** Nobody past the ball at the snap. */
    offside: 'on',
    /** Someone on the line over the ball to snap it. */
    snapper: 'on',
    /** Most men in motion at the snap (a back, never toward the line). */
    motion: 1,
    /** Most men reporting eligible on one play (the standard rules set none: all eleven). */
    maxReported: 11,
    /** Who may carry a designed run: 0 backs only, 1 backs and the QB, 2 anyone. */
    carriers: 2,
  },
  house: { anyEligible: 'off', tightLine: 'off', qbUnderCenter: 'off' },
};
