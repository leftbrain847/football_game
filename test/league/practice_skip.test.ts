/** Practice doesn't play a snap no house rule can touch (`noRuleCanMatch`, engine/src/rules/custom.ts): that is only right if none ever does. */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, bookOf, matchCustomRule, noRuleCanMatch, runPlay, type CustomRule, type RuleCondition, type SimEvent } from '../../engine/src';
import { newWorld, ruledOf, setRules } from '../../src/league';
import type { PreparedSnap } from '../../src/league/match';
import { newSeason, startJob } from '../../src/league/season';
import { calledPass } from '../../src/league/trait_practice';
import { SMALL, smallFranchise } from './fixtures';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL;
const rule = (...when: RuleCondition[]): CustomRule => ({ when, then: { id: 'offensePoints', n: 1 } });
/** Each settled by the snap alone, or by a designed run: with nothing else asked, they match whenever they can. */
const RULES: CustomRule[] = [rule({ id: 'run' }), rule({ id: 'down', n: 3 }), rule({ id: 'distanceAtLeast', n: 8 }), rule({ id: 'redZone' }), rule({ id: 'ownHalf' }), rule({ id: 'goalToGo' }), rule({ id: 'run' }, { id: 'down', n: 1 })];

describe('a snap no rule can touch', () => {
  it('is only ever one no rule matches once it is played, and every other is one that might', () => {
    const w = setRules(newWorld(smallFranchise(11), { adaptive: true }), {}), ruled = ruledOf(w, CFG), teams = w.franchise.league.teams;
    let skipped = 0, matched = 0, passes = 0;
    let last: PreparedSnap | null = null;
    for (let g = 0; g < 4; g++) {
      const game = startJob({ franchise: w.franchise, game: ruled.game, film: newSeason(w.franchise, ruled).tape }, { home: teams[g]!.id, away: teams[g + 1]!.id, seed: 100 + g, injuries: [] });
      for (let next = game.peek(); next && next.kind !== 'over'; next = game.peek()) {
        if (next.kind === 'snap' && next.snap.kind === 'scrimmage') {
          const { snap, series } = next, events: SimEvent[] = [];
          const { state } = runPlay({ config: snap.config, setup: snap.setup, inputs: [...snap.inputs], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
          events.push(...state.events);
          const pass = calledPass(snap);
          if (pass) { passes++; expect(state.call.type).toBe('pass'); }
          last = snap;
          for (const r of RULES) {
            const config = { ...snap.config, customRules: { ...snap.config.customRules, list: [r] } };
            const hit = matchCustomRule(series.drive, state, config, events) !== null;
            if (noRuleCanMatch(series.drive, pass, config)) { skipped++; expect(hit).toBe(false); } else if (hit) matched++;
          }
        }
        if (game.step().done) break;
      }
    }
    for (const n of [skipped, matched, passes]) expect(n).toBeGreaterThan(0);

    // Every play in the book, not only the ones those staffs called: a pass with a run built in is never called a pass.
    const base = last! as PreparedSnap;
    let options = 0;
    for (const def of bookOf(base.config)) {
      const snap: PreparedSnap = { ...base, playId: def.id, inputs: base.inputs.map((i) => (i.input.type === 'callPlay' ? { ...i, input: { type: 'callPlay' as const, playId: def.id } } : i)) };
      const { state } = runPlay({ config: snap.config, setup: snap.setup, inputs: [...snap.inputs], log: false });
      if (state.option) options++;
      if (calledPass(snap)) expect(state.call.type, def.id).toBe('pass');
      else expect(def.type === 'run' || !!state.option, def.id).toBe(true);
    }
    expect(options).toBeGreaterThan(0);
  });

  it('one rule that might match is enough, and a rule switched off never is', () => {
    const drive = { offense: 0, down: 1, distance: 10, yardsToGoal: 70, spotX: 26, plays: 0 } as Parameters<typeof noRuleCanMatch>[0];
    const can = (calledAPass: boolean, ...list: CustomRule[]): boolean => !noRuleCanMatch(drive, calledAPass, { customRules: { list } } as Parameters<typeof noRuleCanMatch>[2]);
    expect(can(true, RULES[0]!, rule({ id: 'touchdown' }))).toBe(true);
    expect(can(true, RULES[0]!, { ...rule({ id: 'touchdown' }), off: true })).toBe(false);
    expect([can(true, RULES[0]!), can(false, RULES[0]!)]).toEqual([false, true]);
    expect([can(false, rule({ id: 'redZone' }, { id: 'touchdown' })), can(false, rule({ id: 'ownHalf' }, { id: 'touchdown' }))]).toEqual([false, true]);
  });
});
