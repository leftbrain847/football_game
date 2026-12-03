import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCOUTING_CONFIG, advanceWeek, baselineOverall, assign, autoAssign, budgetLeft, canAssign, consensusBoard, consensusRank, hire, knowledgeIn,
  mediaValue, newScouting, nextScoutingYear, overallEstimate, prospectValue, release, stockOf, totalWeeks, trueValue, unassign, windowOf,
  type ScoutingState,
} from '../../../src/franchise/scouting';

const cfg = DEFAULT_SCOUTING_CONFIG;
const start = newScouting(21, 2027);
const toWeek = (s: ScoutingState, week: number): ScoutingState => { while (s.week < week) s = advanceWeek(s); return s; };
const playYear = (s: ScoutingState): ScoutingState => { while (windowOf(s.week) !== 'draft') s = advanceWeek(autoAssign(s)); return s; };
const full = playYear(start);

describe('calendar', () => {
  it('runs fall, all-star, testing, spring, then the draft', () => {
    const S = cfg.season;
    expect(windowOf(1)).toBe('fall');
    expect(windowOf(S.fallWeeks + 1)).toBe('allstar');
    expect(windowOf(S.fallWeeks + 2)).toBe('testing');
    expect(windowOf(totalWeeks())).toBe('spring');
    expect(windowOf(totalWeeks() + 1)).toBe('draft');
    expect(advanceWeek(full)).toBe(full);
  });
});

describe('a scouting year', () => {
  it('starts with a staff, a pool, salaries already out of the budget and a media board', () => {
    expect(start.staff).toHaveLength(cfg.season.staffStart);
    expect(start.pool).toHaveLength(cfg.season.poolSize);
    expect(start.budget.spent).toBe(start.staff.reduce((a, s) => a + s.salary, 0));
    expect(start.boards[0]!.ids).toHaveLength(cfg.season.boardSize);
  });

  it('is deterministic: same seed and moves, same year', () => {
    expect(playYear(newScouting(21, 2027))).toEqual(full);
  });

  it('charges assignments with travel, refunds them, and refuses what the week or budget does not allow', () => {
    const scout = start.staff[0]!, p = start.prospects.find((x) => !x.withdrawn)!;
    const film = canAssign(start, { scoutId: scout.id, method: 'film', prospectId: p.id });
    expect(film).toEqual({ ok: true, cost: cfg.methods.film.cost });
    const game = canAssign(start, { scoutId: scout.id, method: 'game', prospectId: p.id });
    expect(game.ok && game.cost).toBeGreaterThanOrEqual(cfg.methods.game.cost);
    expect(canAssign(start, { scoutId: scout.id, method: 'workout', prospectId: p.id }).ok).toBe(false);
    expect(canAssign(start, { scoutId: scout.id, method: 'testing', prospectId: p.id }).ok).toBe(false);
    const s1 = assign(start, { scoutId: scout.id, method: 'film', prospectId: p.id });
    expect(budgetLeft(s1)).toBe(budgetLeft(start) - 1);
    expect(canAssign(s1, { scoutId: scout.id, method: 'film', prospectId: start.prospects[1]!.id }).ok).toBe(false);
    expect(budgetLeft(unassign(s1, 0))).toBe(budgetLeft(start));
    const broke = { ...start, budget: { ...start.budget, spent: start.budget.total } };
    expect(canAssign(broke, { scoutId: scout.id, method: 'film', prospectId: p.id }).ok).toBe(false);
  });

  it('turns assignments into reports that narrow what you know', () => {
    const p = start.prospects[0]!, scout = start.staff[0]!;
    let s = start;
    const before = overallEstimate(p.position, knowledgeIn(s, p)).sd;
    for (let w = 0; w < 3; w++) s = advanceWeek(assign(s, { scoutId: scout.id, method: 'film', prospectId: p.id }));
    expect(s.reports.filter((r) => r.prospectId === p.id && r.scoutId === scout.id)).toHaveLength(3);
    expect(overallEstimate(p.position, knowledgeIn(s, p)).sd).toBeLessThan(before);
    expect(s.assignments).toHaveLength(0);
  });

  it('lets one all-star assignment watch several invited players of a group', () => {
    const s = toWeek(start, cfg.season.fallWeeks + 1), scout = s.staff[0]!;
    const group = (['backs', 'secondary', 'dline'] as const).find((g) => canAssign(s, { scoutId: scout.id, method: 'allstar', group: g }).ok)!;
    const after = advanceWeek(assign(s, { scoutId: scout.id, method: 'allstar', group }));
    const seen = after.reports.filter((r) => r.method === 'allstar');
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.length).toBeLessThanOrEqual(cfg.allstarGroupSize);
    for (const r of seen) expect(after.prospects.find((p) => p.id === r.prospectId)!.allstarInvite).toBe(true);
  });

  it('reports the testing event for every invitee, measured unless he skipped the drills', () => {
    const testing = full.reports.filter((r) => r.method === 'testing');
    expect(testing.length).toBeGreaterThan(0);
    for (const r of testing) {
      const p = full.prospects.find((x) => x.id === r.prospectId)!;
      expect(p.testingInvite).toBe(true);
      expect(r.scoutId).toBeNull();
      expect(r.measured === null).toBe(p.skipsDrills);
    }
  });

  it('gives several looks per scout over a year with auto-assign, spending the budget but never over it', () => {
    expect(budgetLeft(full)).toBeGreaterThanOrEqual(0);
    expect(budgetLeft(full)).toBeLessThan(cfg.season.budget / 4);
    for (const s of full.staff) expect(full.reports.filter((r) => r.scoutId === s.id).length).toBeGreaterThan(8);
  });

  it('hires within staff and budget limits and releases without refunding salary', () => {
    const x = start.pool[0]!;
    const h = hire(start, x.id);
    expect(h.staff).toHaveLength(start.staff.length + 1);
    expect(h.budget.spent).toBe(start.budget.spent + x.salary);
    expect(() => hire(h, x.id)).toThrow();
    const r = release(h, x.id);
    expect(r.staff).toHaveLength(start.staff.length);
    expect(r.budget.spent).toBe(h.budget.spent);
    let one = start;
    while (one.staff.length > 1) one = release(one, one.staff[0]!.id);
    expect(() => release(one, one.staff[0]!.id)).toThrow();
  });

  it('writes each scout’s own grades into the ledger at draft time and starts a new class the next year', () => {
    expect(full.ledger.length).toBeGreaterThan(0);
    for (const g of full.ledger) expect(full.staff.some((s) => s.id === g.scoutId)).toBe(true);
    const n = nextScoutingYear(full);
    expect(n.year).toBe(2028);
    expect(n.week).toBe(1);
    expect(n.reports).toHaveLength(0);
    expect(n.ledger).toEqual(full.ledger);
    expect(n.staff.map((s) => s.experience)).toEqual(full.staff.map((s) => s.experience + 1));
    expect(n.prospects[0]!.id.startsWith('d2028')).toBe(true);
  });
});

describe('news', () => {
  it('breaks during the year, is public in the prospect story, and costs injured players ceiling', () => {
    expect(full.news.length).toBeGreaterThan(10);
    for (const n of full.news) {
      const p = full.prospects.find((x) => x.id === n.prospectId)!;
      expect(p.story.some((e) => e.text === n.text && e.week === n.week)).toBe(true);
    }
    for (const n of full.news.filter((x) => x.kind === 'injured')) {
      const before = start.prospects.find((x) => x.id === n.prospectId)!, after = full.prospects.find((x) => x.id === n.prospectId)!;
      expect(after.truth.potential).toBeLessThanOrEqual(before.truth.potential);
      expect(after.truth.injuryRisk).toBeGreaterThan(before.truth.injuryRisk);
    }
    for (const n of full.news.filter((x) => x.kind === 'returns_to_school')) {
      expect(full.prospects.find((x) => x.id === n.prospectId)!.withdrawn).toBe(true);
      expect(full.boards.at(-1)!.ids).not.toContain(n.prospectId);
    }
  });
});

describe('consensus board', () => {
  it('ranks by media value, tracks rank and stock, and is noisy against the truth', () => {
    const board = consensusBoard(full);
    expect(board).toEqual(full.boards.at(-1)!.ids);
    const vals = board.map((id) => mediaValue(full, full.prospects.find((p) => p.id === id)!, full.week - 1));
    for (let i = 1; i < vals.length; i++) expect(vals[i]!).toBeLessThanOrEqual(vals[i - 1]!);
    expect(consensusRank(full, board[0]!)).toBe(1);
    expect(consensusRank(full, 'nobody')).toBeNull();
    expect(board.some((id) => (stockOf(full, id) ?? 0) !== 0)).toBe(true);
    // Better than chance, worse than perfect.
    const top = [...full.prospects].filter((p) => !p.withdrawn).sort((a, b) => trueValue(b) - trueValue(a)).slice(0, 32).map((p) => p.id);
    const overlap = board.slice(0, 32).filter((id) => top.includes(id)).length;
    expect(overlap).toBeGreaterThan(8);
    expect(overlap).toBeLessThan(32);
  });

  it('puts a league-average starter at any position at the anchor before the position bonus', () => {
    const v = cfg.value;
    for (const pos of ['QB', 'CB', 'OG'] as const) {
      const o = baselineOverall(pos);
      expect(prospectValue({ overall: o, potential: o, position: pos, age: v.ageFree }, v) - v.positionBonus[pos]).toBeCloseTo(v.anchor);
    }
  });
});
