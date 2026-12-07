/**
 * Formation legality as data (src/league/adapt/legality/): the standard rules each fire on their own with plain words
 * and the players involved, the commissioner can turn each off or renumber it and add house rules, and the league's
 * staffs obey the set: a play it makes illegal is benched (kept, never called), never copied or invented.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FORMATION_RULES, DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { baseBook, type PlayProgram } from '../../src/league/adapt/program';
import { mutateOnce } from '../../src/league/adapt/mutate';
import { activeRules, checkFormation, HOUSE_FORMATION_RULES, isStandardSet, programLegal, programViolations, ruleSetKey, STANDARD_FORMATION_RULES, type FormationView, type LinedUp } from '../../src/league/adapt/legality';
import { newDesign, violationsOf, legalityOf, type PlayDesign } from '../../src/league/adapt/design';
import { playPriors, type TeamStaff } from '../../src/league/adapt/staff';
import { benchedDesigns, bookDesigns, franchiseOf, giveDesign, leagueFor, newDesignId, newWorld, saveDesign, withLeague } from '../../src/league';
import { RULEBOOK, ruleChanges, withRule } from '../../src/league/rulebook';
import { seeded } from '../../src/teams';
import { smallFranchise } from './fixtures';

const ruled = (formationRules: DeepPartial<GameConfig>['formationRules']): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules } as DeepPartial<GameConfig>);
const rulesOf = (d: PlayDesign, base?: GameConfig): string[] => violationsOf(d, base).map((v) => v.rule);

/** A plain formation: QB in the gun, five linemen, two ends on the line, a slot, a flanker and a back. */
function plain(): LinedUp[] {
  const m = (key: string, role: LinedUp['role'], number: number, x: number, y: number, catches = false): LinedUp => ({ key, label: key, role, number, reported: false, at: { x, y }, catches });
  return [
    { ...m('qb', 'QB', 12, 0, -5), takesSnap: true },
    ...[-3.2, -1.6, 0, 1.6, 3.2].map((x, i) => m(`ol${i}`, 'OL', [72, 66, 55, 64, 77][i]!, x, 0)),
    m('m0', 'WR', 11, -20, 0, true), m('m1', 'TE', 87, 5, 0, true), m('m2', 'WR', 84, -10, -1, true), m('m3', 'WR', 13, 18, -1, true), m('m4', 'RB', 28, 2, -5, true),
  ];
}
const view = (men: LinedUp[]): FormationView => ({ kind: 'pass', men });
const broken = (men: LinedUp[], cfg = DEFAULT_FORMATION_RULES): string[] => checkFormation(view(men), cfg).map((v) => v.rule);

describe('the standard formation rules', () => {
  it('each rule has a title and plain words; the standard set is every standard rule and no house rule', () => {
    for (const r of [...STANDARD_FORMATION_RULES, ...HOUSE_FORMATION_RULES]) { expect(r.title.length).toBeGreaterThan(3); expect(r.says.length).toBeGreaterThan(20); }
    expect(isStandardSet(DEFAULT_FORMATION_RULES)).toBe(true);
    expect(ruleSetKey()).toBe('std');
    expect(activeRules().map((a) => a.id)).toEqual(STANDARD_FORMATION_RULES.map((r) => r.id));
    expect(broken(plain())).toEqual([]);
  });

  it('every rule fires on its own, names the players and says why', () => {
    const at = (men: LinedUp[], key: string, x: number, y: number): LinedUp[] => men.map((m) => (m.key === key ? { ...m, at: { x, y } } : m));
    // Too few on the line: the TE steps back.
    const six = at(plain(), 'm1', 5, -1);
    expect(broken(six)).toContain('sevenOnLine');
    // Five in the backfield (the same move puts five back there).
    expect(broken(six)).toContain('maxBacks');
    // Half on the line, offside.
    expect(broken(at(plain(), 'm2', -10, -0.5))).toEqual(['offLine']);
    expect(broken(at(plain(), 'm2', -10, 1))).toEqual(expect.arrayContaining(['offside']));
    // A tackle wearing 77 runs a route: ineligible by number until he reports.
    const tackle = plain().map((m) => (m.key === 'ol4' ? { ...m, at: { x: 3.2, y: 0 }, catches: true } : m)).filter((m) => m.key !== 'm1');
    const tackleOut = [...tackle, { ...plain().find((m) => m.key === 'm1')!, at: { x: -5, y: 0 }, catches: false }];
    const v = checkFormation(view(tackleOut));
    expect(v.find((x) => x.rule === 'numbers')).toMatchObject({ players: ['ol4'] });
    expect(v.find((x) => x.rule === 'numbers')!.text).toMatch(/wears 77.*reports eligible/);
    const reported = tackleOut.map((m) => (m.key === 'ol4' ? { ...m, reported: true } : m));
    // Reported, he catches; but only four numbered linemen are left on the line who haven't reported.
    expect(broken(reported)).toEqual(['fiveIneligibles']);
    // A covered man going out.
    const covered = checkFormation(view(at(plain(), 'm3', 20, 0)));
    expect(covered.map((x) => x.rule)).toEqual(['covered']);
    expect(covered[0]!.players).toEqual(['m1', 'm3']);
    // Nobody over the ball.
    expect(broken(plain().map((m) => (m.key === 'ol2' ? { ...m, at: { x: 0, y: -2 } } : m)))).toContain('snapper');
    // Motion: two men, one toward the line, one on the line.
    const moving = plain().map((m) => (m.key === 'm2' ? { ...m, motion: { x: 0, y: 1 } } : m.key === 'm0' ? { ...m, motion: { x: 1, y: 0 } } : m));
    expect(checkFormation(view(moving)).map((x) => x.text).join(' | ')).toMatch(/2 men in motion at the snap: the rules allow 1.*M0 is on the line and in motion.*M2 is moving toward the line/);
  });
});

describe('the commissioner: each rule off or renumbered, house rules added', () => {
  it('a rule turned off or renumbered stops firing; house rules add or relax', () => {
    const six = plain().map((m) => (m.key === 'm1' ? { ...m, at: { x: 5, y: -1 } } : m));
    expect(broken(six, { ...DEFAULT_FORMATION_RULES, rules: { sevenOnLine: 6, maxBacks: 5 } })).toEqual([]);
    expect(broken(six, { ...DEFAULT_FORMATION_RULES, rules: { sevenOnLine: 'off', maxBacks: 11 } })).toEqual([]);
    const covered = plain().map((m) => (m.key === 'm3' ? { ...m, at: { x: 20, y: 0 } } : m));
    expect(broken(covered, { rules: {}, house: { anyEligible: 'on' } })).toEqual([]);
    expect(broken(plain(), { rules: {}, house: { qbUnderCenter: 'off', tightLine: 'on' } })).toEqual([]);
    const split = plain().map((m) => (m.key === 'ol0' ? { ...m, at: { x: -12, y: 0 } } : m));
    expect(broken(split, { rules: {}, house: { tightLine: 'on' } })).toEqual(['tightLine']);
  });

  it('the rulebook offers them (Formations, Formation house rules), standard values come out, changes read in words', () => {
    const r = RULEBOOK.find((x) => x.id === 'formation.sevenOnLine')!;
    expect(r.group).toBe('Formations');
    const rules = withRule({}, r, 6);
    expect(rules).toEqual({ formationRules: { rules: { sevenOnLine: 6 } } });
    expect(withRule(rules, r, 7)).toEqual({});
    expect(ruleChanges({}, rules).map((c) => c.text)).toEqual(['Seven on the line: 7 → 6']);
    const h = RULEBOOK.find((x) => x.id === 'formation.house.anyEligible')!;
    expect(ruleChanges({}, withRule({}, h, 'on')).map((c) => c.text)).toEqual(['Anyone can catch: Off → On']);
    expect(RULEBOOK.some((x) => x.id === 'formation.maxMen')).toBe(false); // the engine plays eleven
  });

  it('a design is held to its league\'s set', () => {
    const d = newDesign('user.1', 'pass');
    d.men[1]!.at = { x: 20, y: 0 }; // the flanker steps up and covers the tight end
    d.men[2]!.route = { kind: 'library', id: 'curl' };
    expect(rulesOf(d)).toEqual(['covered']);
    expect(legalityOf(d, ruled({ rules: { covered: 'off' } }))).toEqual([]);
    expect(legalityOf(d, ruled({ house: { anyEligible: 'on' } }))).toEqual([]);
    // Numbers: a man wearing 75 out on a route must report.
    const n = newDesign('user.2', 'pass');
    n.men[0]!.number = 75;
    n.men[0]!.route = { kind: 'library', id: 'go' };
    expect(rulesOf(n)).toEqual(['numbers']);
    n.men[0]!.reported = true;
    expect(rulesOf(n)).toEqual([]);
    expect(rulesOf(n, ruled({ rules: { maxReported: 0 } }))).toEqual(['maxReported']);
  });
});

describe('the staffs obey the league\'s set', () => {
  it('the base book and its mutants are legal under the standard rules', () => {
    for (const p of baseBook()) expect(programViolations(p)).toEqual([]);
    const rand = seeded(3);
    for (const p of baseBook()) for (let i = 0; i < 20; i++) expect(programLegal(mutateOnce(p, rand))).toBe(true);
  });

  it('a play the rules make illegal is benched: kept in the book, never called', () => {
    const base = baseBook();
    const four: PlayProgram = { ...base.find((p) => p.kind === 'run')!, id: 'x.4rb', formation: { receivers: ['RB', 'WR', 'RB', 'RB', 'RB'], qbDepthYds: 5 } };
    expect(programViolations(four).map((v) => v.rule)).toContain('maxBacks');
    const staff = { book: [...base, four].map((program) => ({ program, mastery: 1, since: 1, origin: 'base' })), style: { runLean: 0 } } as unknown as TeamStaff;
    const sit = { down: 1, distance: 10, yardsToGoal: 60 } as Parameters<typeof playPriors>[1];
    const std = playPriors(staff, sit, DEFAULT_GAME_CONFIG);
    expect(std[std.length - 1]).toBe(0);
    expect(std.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    const loose = playPriors(staff, sit, ruled({ rules: { maxBacks: 11, sevenOnLine: 0 } }));
    expect(loose[loose.length - 1]).toBeGreaterThan(0);
  });

  it('a given design that a rule change makes illegal is benched with why', () => {
    const w = newWorld(smallFranchise(11), { adaptive: true });
    let s = franchiseOf(w, w.franchise.league.teams[0]!.id);
    const n = newDesignId(s);
    s = saveDesign(n.state, newDesign(n.id, 'pass', 'Four back'));
    const given = giveDesign(s, n.id, [s.userTeamId!]);
    expect(given.ok).toBe(true);
    s = (given as { state: typeof s }).state;
    expect(benchedDesigns(s)).toEqual([]);
    expect(bookDesigns(s, s.userTeamId!).map((d) => d.program.name)).toEqual(['Four back']);
    const l = leagueFor(s);
    s = withLeague(s, { ...l, rules: { formationRules: { rules: { maxBacks: 3 } } } });
    const b = benchedDesigns(s);
    expect(b).toHaveLength(1);
    expect(b[0]!.teams).toEqual([s.userTeamId]);
    expect(b[0]!.reasons.join(' ')).toMatch(/4 in the backfield.*the rules allow 3/);
    // The game screen's picker doesn't offer it either.
    expect(bookDesigns(s, s.userTeamId!)).toEqual([]);
    // A new give is refused under the league's rules.
    expect(giveDesign(s, n.id, [s.userTeamId!]).ok).toBe(false);
  });
});
