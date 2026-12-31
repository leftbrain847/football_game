/**
 * The summer's steps after the draft, with the person's word in them (../world.ts `offseason`). A step he decides (or
 * is asked about) that he hasn't answered is run once to see what his staff wants; when there is something to say, the
 * offseason stops there (`open`), as it stops at the draft for the draft room. Answered, it is made as he said. Pure.
 */
import { payroll, type ContractConfig } from '../../franchise/contracts';
import { DEFAULT_ROSTER_CONFIG } from '../../franchise/config';
import type { FranchiseState } from '../../franchise/types';
import type { Hand } from './hand';
import type { SummerAsk, SummerHand, SummerMarket, SummerMove, SummerStep } from './types';

interface StepFeed {
  /** His word so far; absent (or with no `who`): his staff runs the summer. */
  calls?: SummerHand | undefined;
  /** Sees the first step that waits for him (it may throw to stop there, as `SummerFeed.open`). */
  open?: ((ask: SummerAsk) => void) | undefined;
}

/** One step: `run` makes it on a state, with his hand in it (none: his staff's). */
export type StepRun = (hand: Hand | undefined, s: FranchiseState) => FranchiseState;

export function summerStep(feed: StepFeed, year: number, cfg: ContractConfig): (step: SummerStep, s: FranchiseState, run: StepRun) => FranchiseState {
  const { calls, open } = feed, who = calls?.who;
  if (!calls || !who || Object.values(who).every((w) => w === 'staff')) return (_step, s, run) => run(undefined, s);
  return (step, s, run) => {
    const word = calls.said?.[step];
    if (!word && open) {
      const ideas: SummerMove[] = [], hand: Hand = { team: calls.team, who, said: null, ideas };
      let seen = s;
      if (step === 'roster') {
        // Who he has to cut from is known only once his class has joined: the roster as it is then.
        const full = run({ ...hand, uncut: (x) => { seen = x; } }, s);
        if (ideas.length || (who.cut === 'me' && overLimit(seen, calls.team))) open({ step, year, team: calls.team, ideas, state: { ...full, rosters: { ...full.rosters, [calls.team]: seen.rosters[calls.team]! } } });
        return full;
      }
      let market: SummerMarket | undefined;
      const out = run(step === 'sign' ? { ...hand, market: (m) => { market = m; } } : hand, s);
      const mine = step === 'sign' ? who.sign === 'me' : step === 'cap' && who.cut === 'me' && payroll(s, calls.team, year) > cfg.cap;
      if (ideas.length || mine) open({ step, year, team: calls.team, ideas, state: s, ...(market ? { market } : {}) });
      return out;
    }
    if (!word && calls.staffRest) return run(undefined, s);
    return run({ team: calls.team, who, said: word?.moves ?? [], ideas: [] }, s);
  };
}

/** Over the active roster or the practice squad's limit. */
export const overLimit = (s: FranchiseState, team: string): boolean => { const r = s.rosters[team]; return !!r && (r.active.length > DEFAULT_ROSTER_CONFIG.activeMax || r.practice.length > DEFAULT_ROSTER_CONFIG.practiceMax); };
