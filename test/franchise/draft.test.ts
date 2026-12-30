/** The draft: start modes, order, AI boards and needs, the person's picks, sims, finishing, and saving mid-draft. */
import { describe, expect, it } from 'vitest';
import {
  availablePlayers, DEFAULT_DRAFT_CONFIG, DEFAULT_ROSTER_CONFIG, draftCuts, draftErrors, draftOf, finishDraft, generateFranchise, makePick, onTheClock, picksOf,
  POSITIONS, readSave, releasePlayer, rosterIssues, simPicks, simRest, simRound, simToUserPick, startDraft, startFranchise, suggestPick,
  tradeContext, validateFranchise, writeSave, type FranchiseState,
} from '../../src/franchise';

const AT = '2026-12-03T12:00:00.000Z';
const same = (a: unknown, b: unknown): void => { expect(JSON.stringify(a) === JSON.stringify(b)).toBe(true); };
const roundTrip = (s: FranchiseState): FranchiseState => { const r = readSave(writeSave(s, 'draft', AT)); if (!r.ok) throw new Error(r.error); return r.state; };

const BASE = generateFranchise(41, { year: 2026 });
const ME = BASE.league.teams[3]!.id;
const PRE = startFranchise(41, 'pre_draft', { year: 2026, userTeamId: ME });
const FULL = startFranchise(41, 'full_draft', { year: 2026, userTeamId: ME });
const PRE_DONE = simRest(PRE), FULL_DONE = simRest(FULL);

describe('start modes', () => {
  it('post-draft is the plain generated franchise in its preseason', () => {
    const s = startFranchise(41, 'post_draft', { year: 2026 });
    same(s, BASE);
    expect(draftOf(s)).toBeNull();
  });

  it('pre-draft keeps full rosters and adds a class of free-agent rookies', () => {
    const d = draftOf(PRE)!;
    expect(d.kind).toBe('rookie');
    expect(PRE.clock).toEqual({ year: 2025, phase: 'draft', week: 0 });
    expect(d.order.length).toBe(DEFAULT_DRAFT_CONFIG.rookieRounds * 32);
    expect(d.pool.length).toBe(Math.round(d.order.length * DEFAULT_DRAFT_CONFIG.draftClass.perPick));
    for (const t of PRE.league.teams) expect(PRE.rosters[t.id]!.active.length).toBe(53);
    for (const id of d.pool) expect(PRE.players[id]).toMatchObject({ experience: 0, draft: null });
    expect(new Set(d.pool.map((id) => PRE.players[id]!.position))).toEqual(new Set(POSITIONS));
    expect(validateFranchise(PRE).ok).toBe(true);
  });

  it('full draft empties every roster and pools every player', () => {
    const d = draftOf(FULL)!;
    expect(d.kind).toBe('full');
    expect(d.pool.length).toBe(Object.keys(FULL.players).length);
    for (const t of FULL.league.teams) expect(FULL.rosters[t.id]!.active).toEqual([]);
    expect(d.order.length).toBe(DEFAULT_DRAFT_CONFIG.fullRounds * 32);
    expect(validateFranchise(FULL).ok).toBe(true);
  });
});

describe('order', () => {
  it('rookie draft: the weakest team picks first, the same order every round', () => {
    const d = draftOf(PRE)!, slot = tradeContext(BASE).draftSlot;
    expect(slot[d.order[0]!]).toBe(1);
    expect(d.order.slice(32, 64)).toEqual(d.order.slice(0, 32));
  });

  it('full draft: a seeded order, snaked', () => {
    const d = draftOf(FULL)!;
    expect(d.order.slice(32, 64)).toEqual([...d.order.slice(0, 32)].reverse());
    expect(draftOf(startDraft({ ...BASE, seed: 42 }, 'full'))!.order.slice(0, 32)).not.toEqual(d.order.slice(0, 32));
  });
});

describe('determinism', () => {
  it('the same seed and the same picks make the same draft', () => {
    same(simRest(startFranchise(41, 'pre_draft', { year: 2026, userTeamId: ME })), PRE_DONE);
    same(simRest(startFranchise(41, 'full_draft', { year: 2026, userTeamId: ME })), FULL_DONE);
  });

  it('simming in steps, or saving and loading between them, changes nothing', () => {
    let s = PRE;
    s = roundTrip(simPicks(s, 5));
    s = roundTrip(simRound(s));
    s = simPicks(roundTrip(s), 40);
    same(simRest(roundTrip(s)), roundTrip(PRE_DONE));
  });
});

describe('picks and sims', () => {
  it('sim to my pick stops with my team on the clock; my pick is mine', () => {
    const s = simToUserPick(PRE), c = onTheClock(draftOf(s)!)!;
    expect(c.teamId).toBe(ME);
    const want = availablePlayers(draftOf(s)!).at(-1)!;
    const after = makePick(s, want);
    expect(picksOf(draftOf(after)!, ME).at(-1)).toMatchObject({ playerId: want, by: 'user', no: c.no });
    expect(() => makePick(after, want)).toThrow(/not available/);
    expect(suggestPick(s)).not.toBeNull();
  });

  it('sim 1 round ends at the round', () => {
    const s = simRound(simPicks(PRE, 3));
    expect(draftOf(s)!.picks.length).toBe(32);
    expect(draftOf(simRound(s))!.picks.length).toBe(64);
  });

  it('a finished draft can take no more picks', () => {
    expect(onTheClock(draftOf(PRE_DONE)!)).toBeNull();
    expect(() => makePick(PRE_DONE, draftOf(PRE_DONE)!.pool[0]!)).toThrow(/over/);
    expect(() => finishDraft(PRE)).toThrow(/not over/);
  });
});

describe('AI boards', () => {
  it('teams differ: not every team ranks the class the same', () => {
    const d = draftOf(PRE_DONE)!, first = d.picks.slice(0, 32).map((p) => p.playerId);
    expect(new Set(first).size).toBe(32);
    expect(new Set(first.map((id) => PRE_DONE.players[id]!.position)).size).toBeGreaterThan(4);
  });

  it('a team with no quarterbacks drafts one', () => {
    const team = BASE.league.teams[7]!.id;
    let s = BASE;
    for (const id of s.rosters[team]!.active.filter((x) => s.players[x]!.position === 'QB')) s = releasePlayer(s, id);
    const done = simRest(startDraft(s, 'rookie'));
    const qbs = picksOf(draftOf(done)!, team).filter((p) => done.players[p.playerId]!.position === 'QB');
    expect(qbs.length).toBeGreaterThan(0);
  });
});

describe('finishing', () => {
  it('rookie draft: rookies join, rosters are cut to the limits, the clock moves to the preseason', () => {
    const s = finishDraft(PRE_DONE), d = draftOf(PRE_DONE)!;
    expect(validateFranchise(s)).toEqual({ ok: true, errors: [] });
    expect(draftOf(s)).toBeNull();
    expect(s.clock).toEqual({ year: 2026, phase: 'preseason', week: 1 });
    const kept = d.picks.filter((p) => [...s.rosters[p.teamId]!.active, ...s.rosters[p.teamId]!.practice].includes(p.playerId));
    expect(kept.length).toBeGreaterThan(d.picks.length * 0.6);
    for (const p of kept) expect(s.players[p.playerId]!.draft).toEqual({ year: 2025, round: p.round, pick: p.no, teamId: p.teamId });
    for (const t of s.league.teams) {
      const r = s.rosters[t.id]!;
      expect(r.active.length).toBe(DEFAULT_ROSTER_CONFIG.activeMax);
      expect(r.practice.length).toBeLessThanOrEqual(DEFAULT_ROSTER_CONFIG.practiceMax);
      const nums = [...r.active, ...r.practice].map((id) => s.players[id]!.jersey);
      expect(new Set(nums).size).toBe(nums.length);
    }
  });

  it('who goes when the draft ends is known before it does: the same men, team by team', () => {
    const done = finishDraft(PRE_DONE);
    let gone = 0;
    for (const t of PRE_DONE.league.teams) {
      const c = draftCuts(PRE_DONE, t.id), was = PRE_DONE.rosters[t.id]!, r = done.rosters[t.id]!;
      const had = [...was.active, ...was.practice, ...picksOf(draftOf(PRE_DONE)!, t.id).map((p) => p.playerId)];
      expect([...c.released].sort()).toEqual(had.filter((id) => !r.active.includes(id) && !r.practice.includes(id)).sort());
      expect([...c.practice].sort()).toEqual(r.practice.filter((id) => !was.practice.includes(id)).sort());
      gone += c.released.length;
    }
    expect(gone).toBeGreaterThan(0);
    expect(draftCuts(FULL_DONE, ME)).toEqual({ practice: [], released: [] });
    expect(draftCuts(PRE, ME).released).toEqual([]); // no picks yet: 53 men stay
  });

  it('who goes passes over a man his team gave its word to, as the cut does', () => {
    const d = draftOf(PRE_DONE)!, first = draftCuts(PRE_DONE, ME), man = [...first.released, ...first.practice][0]!;
    const held: FranchiseState = { ...PRE_DONE, extra: { ...PRE_DONE.extra, draft: { ...d, hold: [man] } } }, c = draftCuts(held, ME), r = finishDraft(held).rosters[ME]!;
    expect([...c.released, ...c.practice]).not.toContain(man);
    expect(r.active).toContain(man);
    expect([...c.practice].sort()).toEqual(r.practice.filter((id) => !PRE_DONE.rosters[ME]!.practice.includes(id)).sort());
  });

  it('full draft: every team has a legal, complete roster and a full depth chart', () => {
    const s = finishDraft(FULL_DONE);
    expect(validateFranchise(s)).toEqual({ ok: true, errors: [] });
    for (const t of s.league.teams) {
      expect(s.rosters[t.id]!.active.length).toBe(DEFAULT_DRAFT_CONFIG.fullRounds);
      // Every needed position at its minimum, every depth chart slot filled: no warnings at all.
      expect(rosterIssues(s, t.id)).toEqual([]);
      for (const pos of POSITIONS) {
        const n = s.rosters[t.id]!.active.filter((id) => s.players[id]!.position === pos).length;
        expect(n).toBeGreaterThanOrEqual(DEFAULT_ROSTER_CONFIG.positionMins[pos] ?? 0);
      }
    }
  });

  it('full draft: the person can draft badly and still ends with every needed position', () => {
    // My team takes quarterbacks with its first eight picks; the forced picks at the end still cover the minimums.
    let s = FULL;
    while (onTheClock(draftOf(s)!)) {
      s = simToUserPick(s);
      const d = draftOf(s)!;
      if (!onTheClock(d)) break;
      const qb = availablePlayers(d).find((id) => s.players[id]!.position === 'QB');
      s = qb && picksOf(d, ME).length < 8 ? makePick(s, qb) : simPicks(s, 1);
    }
    const done = finishDraft(s);
    expect(validateFranchise(done).ok).toBe(true);
    for (const pos of POSITIONS) {
      const n = done.rosters[ME]!.active.filter((id) => done.players[id]!.position === pos).length;
      expect(n).toBeGreaterThanOrEqual(DEFAULT_ROSTER_CONFIG.positionMins[pos] ?? 0);
    }
  });
});

describe('saving', () => {
  it('a draft in progress survives a save', () => {
    const mid = makePick(simToUserPick(PRE), availablePlayers(draftOf(simToUserPick(PRE))!)[0]!);
    same(roundTrip(mid), mid);
    expect(draftOf(roundTrip(mid))).toEqual(draftOf(mid));
  });

  it('migrates a version 3 save: no draft', () => {
    const v3 = { ...BASE, version: 3, extra: { explore: { views: [] }, career: { games: [], players: {}, follow: [] } } };
    const r = readSave(JSON.stringify(v3));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.extra?.['draft']).toBeNull();
  });

  it('refuses a broken draft', () => {
    const d = draftOf(simPicks(PRE, 2))!;
    const bad = (draft: unknown): boolean => validateFranchise({ ...PRE, extra: { ...PRE.extra, draft } }).ok;
    expect(bad(d)).toBe(true);
    expect(bad({ ...d, picks: [d.picks[1], d.picks[0]] })).toBe(false);
    expect(bad({ ...d, picks: [d.picks[0], { ...d.picks[1]!, playerId: d.picks[0]!.playerId }] })).toBe(false);
    expect(bad({ ...d, order: d.order.slice(1) })).toBe(false);
    expect(draftErrors({ extra: { draft: null } })).toEqual([]);
  });
});
