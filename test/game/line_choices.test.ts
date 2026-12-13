/**
 * The screen's route and motion chips (Q9 line PR 3, #241): the choices the league forbids are greyed with the
 * reason, and they are exactly the changes the league's step would refuse (the same `lineChangeViolations`).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, DEFAULT_MOTIONS, createPlay, deepMerge, resolveConfig, type DeepPartial, type GameConfig } from '../../engine/src';
import { baseProgram } from '../../src/league/match';
import { callInputs } from '../../src/league/adapt/program';
import { refuseLineChanges, presnapView } from '../../src/league/adapt/legality/line_change';
import { viewOfProgram } from '../../src/league/adapt/legality/view';
import { motionChoices, routeChoices, NO_MOTION_LABEL, type LineContext } from '../../src/game/line_choices';

const ruled = (rules: Record<string, number>): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules } } as DeepPartial<GameConfig>);
const PLAY = 'fourVerticals';

function ctxOf(base: GameConfig, league = true): LineContext {
  const config = resolveConfig(base);
  const given = callInputs(PLAY).filter((x) => x.input.type === 'callPlay');
  const { state } = presnapView(config, createPlay(config, { seed: 1, down: 1, distance: 10, yardsToGoal: 70 }), given);
  return { program: baseProgram(PLAY), base, state, config, made: [], league };
}
const rbOf = (c: LineContext): string => c.state.disks.find((d) => d.side === 'offense' && d.role === 'RB')!.id;

describe('line choices on the game screen', () => {
  it('motion chips are the engine\'s own library, plus "No motion"; the standard rules allow a back in motion', () => {
    const c = ctxOf(DEFAULT_GAME_CONFIG);
    const chips = motionChoices(c, rbOf(c), c.config.motions.entries);
    expect(chips.map((m) => m.id)).toEqual([null, ...DEFAULT_MOTIONS.entries.map((m) => m.id)]);
    expect(chips[0]!.label).toBe(NO_MOTION_LABEL);
    expect(chips.every((m) => m.reason === null)).toBe(true);
  });

  it('a league that allows no motion greys every motion with the reason, and "No motion" stays legal', () => {
    const c = ctxOf(ruled({ motion: 0 }));
    const chips = motionChoices(c, rbOf(c), c.config.motions.entries);
    expect(chips[0]!.reason).toBeNull();
    for (const m of chips.slice(1)) expect(m.reason).toMatch(/motion/);
  });

  it('quick play (no league) holds only the engine\'s limits: the same rules do not grey it', () => {
    const c = ctxOf(ruled({ motion: 0 }), false);
    expect(motionChoices(c, rbOf(c), c.config.motions.entries).every((m) => m.reason === null)).toBe(true);
  });

  it('a lineman is no receiver: the engine\'s limit greys every motion for him, in any game', () => {
    const c = ctxOf(DEFAULT_GAME_CONFIG, false);
    const ol = c.state.disks.find((d) => d.side === 'offense' && d.role === 'OL')!.id;
    expect(motionChoices(c, ol, c.config.motions.entries).every((m) => /eligible|nobody/.test(m.reason ?? ''))).toBe(true);
  });

  it('what is greyed is exactly what the league step refuses', () => {
    const ruleSets: Record<string, number>[] = [{}, { motion: 0 }];
    for (const rules of ruleSets) {
      const c = ctxOf(ruled(rules));
      const id = rbOf(c);
      const routes = c.config.routes.entries.map((r) => ({ id: r.id, label: r.label }));
      const chips = [...routeChoices(c, id, routes).map((r) => ({ type: 'setRoute' as const, diskId: id, routeId: r.id as string, grey: r.reason !== null })), ...motionChoices(c, id, c.config.motions.entries).map((m) => ({ type: 'setMotion' as const, diskId: id, motionId: m.id, grey: m.reason !== null }))];
      for (const { grey, ...input } of chips) {
        const r = refuseLineChanges([{ tick: 0, input }], viewOfProgram(baseProgram(PLAY)!, c.base), c.base.formationRules, undefined, () => ({ state: c.state, config: c.config }));
        expect(r.refused.length > 0, JSON.stringify(input)).toBe(grey);
      }
    }
  });

  it('a change already made counts toward the next: a second man in motion is greyed under a one-man rule', () => {
    const c = ctxOf(DEFAULT_GAME_CONFIG);
    const legalFor = (x: LineContext, id: string): boolean => motionChoices(x, id, x.config.motions.entries).some((m) => m.id && m.reason === null);
    const withOne: LineContext = { ...c, made: [{ type: 'setMotion', diskId: rbOf(c), motionId: 'jet' }] };
    // A second man able to go in motion (a back or a man off the line) when none has: PLAY's other backs and receivers.
    const other = c.state.disks.filter((d) => d.side === 'offense' && d.id !== rbOf(c)).map((d) => d.id).find((id) => legalFor(c, id));
    expect(other, 'a second man who may move').toBeDefined();
    expect(legalFor(withOne, other!)).toBe(false);
  });
});
