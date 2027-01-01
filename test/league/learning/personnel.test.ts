/** A defense's package is learned by the men it sees, not by receivers alone (src/league/learning/personnel.ts). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { decisionKey, type Belief } from '../../../src/league/adapt/choose';
import { baseBook, compileProgram } from '../../../src/league/adapt/program';
import { PACKAGE_DECISION, callCounter, packageOptions, type TeamStaff } from '../../../src/league/adapt/staff';
import { fullLearning, type LeagueLearning } from '../../../src/league/learning/config';
import { PACKAGE_MEN_DECISION, menOnField } from '../../../src/league/learning/personnel';
import { factsOf } from '../../../src/league/learning/state';

const base = deepMerge(DEFAULT_GAME_CONFIG, {}), sit = { down: 1, distance: 10, yardsToGoal: 60 }, pkgs = packageOptions(base.defenseCaller);
const show = (receiverRoles: ('WR' | 'TE' | 'RB')[]): DeepPartial<LayeredConfig> => ({ formation: { receiverRoles } });
/** As many receivers, different backs. */
const oneBack = show(['WR', 'WR', 'TE', 'TE', 'RB']), twoBacks = show(['WR', 'WR', 'TE', 'RB', 'RB']);
const staff = (decisions: Record<string, Belief>, l?: LeagueLearning): TeamStaff => ({ teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: {}, defense: {}, decisions, ...(l ? { learning: { config: fullLearning({ system: 'new', personnel: { enabled: true }, ...l }), plays: {} } } : {}) });
type Note = NonNullable<Parameters<typeof callCounter>[9]>;
const note = (st: TeamStaff, off: DeepPartial<LayeredConfig>): Note => { const n: Note = {}; callCounter(st, sit, base, off, {}, 1, undefined, undefined, undefined, n); return n; };
const share = (st: TeamStaff, off: DeepPartial<LayeredConfig>, pkg: string): number => { let n = 0; for (let s = 0; s < 400; s++) if (callCounter(st, sit, base, off, {}, s * 7919).packageId === pkg) n++; return n / 400; };

describe('the package', () => {
  it('a play shows the men it was drawn with', () => {
    for (const p of baseBook()) expect(menOnField(resolveConfig(base, compileProgram(p, 1, 1)))).toBe(factsOf(p).group);
  });
  it('two sets with as many receivers and different backs keep separate film', () => {
    const st = staff({}, {}), a = note(st, oneBack), b = note(st, twoBacks);
    expect(a.packageMen).toBe('1-2-2-long');
    expect(b.packageMen).toBe('2-1-2-long');
    expect(a.packageSituation).toBe(b.packageSituation);
  });
  it('is learned for the men it was seen against, and no others', () => {
    const at = note(staff({}, {}), twoBacks).packageMen!, usual = pkgs.map((p) => share(staff({}, {}), twoBacks, p)), other = pkgs[usual.indexOf(Math.min(...usual))]!;
    const film = Object.fromEntries(pkgs.map((p): [string, Belief] => [decisionKey(PACKAGE_MEN_DECISION, at, p), p === other ? [300, -90] : [300, 150]])), st = staff(film, {});
    expect(share(st, twoBacks, other)).toBeGreaterThan(0.7);
    expect(share(st, oneBack, other)).toBe(share(staff({}, {}), oneBack, other));
  });
  it('with no film it is the coordinator\'s own map', () => {
    for (const off of [oneBack, twoBacks]) for (const p of pkgs) expect(share(staff({}, {}), off, p)).toBe(share(staff({}), off, p));
  });
  it('off, or on classic, goes by receivers as ever', () => {
    const off = staff({}, { personnel: { enabled: false } });
    expect(note(off, twoBacks).packageMen).toBeUndefined();
    expect(note(staff({}), twoBacks).packageMen).toBeUndefined();
    const film: Record<string, Belief> = Object.fromEntries(pkgs.map((p, i): [string, Belief] => [decisionKey(PACKAGE_DECISION, note(off, twoBacks).packageSituation!, p), [200, 40 * i]]));
    for (const p of pkgs) expect(share({ ...off, decisions: film }, twoBacks, p)).toBe(share(staff(film), twoBacks, p));
  });
});
