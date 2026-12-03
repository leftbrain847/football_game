import { describe, expect, it } from 'vitest';
import { autoDepthChart, matchLineups, memoryOf, playerCareer, sentenceOf, withoutPlayers, withSubstitutes, type FranchiseState } from '../../src/franchise';
import {
  DEFAULT_INJURY_CONFIG, afterSeason, carriedInjuries, fromGame, healOffseason, injuryChance, injuryMoments, injurySeverity, newWorld,
  playGame, playSeason, restingOf, tallyInjuries, tickInjuries, weekState, withInjuries, type InjuryConfig, type LeagueSimConfig, type SeasonInjury,
} from '../../src/league';
import { SMALL, smallFranchise } from './fixtures';

const I = DEFAULT_INJURY_CONFIG;
const body = { weightLb: 210, age: 25, traits: [] as string[] };

describe('injury chance', () => {
  it('grows with the other man\'s weight, the closing speed and age; traits tilt it; blocks ignore speed', () => {
    const c = (closing: number, kind: 'tackled' | 'engaged' = 'tackled') => ({ kind, closing });
    const base = injuryChance(I, c(5), body, 210);
    expect(base).toBeCloseTo(I.contact.tackled.base);
    expect(injuryChance(I, c(5), body, 250)).toBeGreaterThan(base);
    expect(injuryChance(I, c(8), body, 210)).toBeGreaterThan(base);
    expect(injuryChance(I, c(5), { ...body, weightLb: 240 }, 210)).toBeLessThan(base);
    expect(injuryChance(I, c(5), { ...body, age: 33 }, 210)).toBeCloseTo(base * (1 + I.age.perYear * 5));
    expect(injuryChance(I, c(5), { ...body, traits: ['brittle'] }, 210)).toBeGreaterThan(base);
    expect(injuryChance(I, c(5), { ...body, traits: ['iron_man'] }, 210)).toBeLessThan(base);
    expect(injuryChance(I, c(0, 'engaged'), body, 210)).toBe(injuryChance(I, c(9, 'engaged'), body, 210));
    // The hit is clamped: a standing contact never goes to zero.
    expect(injuryChance(I, c(0), body, 210)).toBeCloseTo(I.contact.tackled.base * I.impact.min);
  });

  it('severity follows the shares; a season-ending one misses the rest of the season plus its carry', () => {
    expect(injurySeverity(I, [0, 0, 0]).tier).toBe('game');
    expect(injurySeverity(I, [0.999, 0, 0]).tier).toBe('season');
    const mid = injurySeverity(I, [I.severity.game.share + I.severity.short.share + 0.01, 0.5, 0.999]);
    expect(mid).toMatchObject({ tier: 'mid', weeks: I.severity.mid.weeks[1] });
    expect(I.severity.mid.kinds).toContain(mid.kind);
    const [s] = fromGame([{ id: 'p1', team: 'a', vs: 'b', tier: 'season', kind: 'torn_ACL', weeks: 2, play: 9 }], 2026, 5, 10);
    expect(s).toMatchObject({ weeks: 12, left: 12, missed: 0, wk: 5 });
  });
});

describe('the ledger', () => {
  const hurt = (o: Partial<SeasonInjury>): SeasonInjury => ({ id: 'p1', team: 'a', vs: 'b', tier: 'short', kind: 'sprained_ankle', weeks: 2, y: 2026, wk: 1, left: 2, missed: 0, ...o });
  it('a week heals everyone a week; only a team that played misses a game; a playoff bye waits', () => {
    const l = [hurt({}), hurt({ id: 'p2', team: 'c' })];
    expect(tickInjuries(l, new Set(['a']), true).map((i) => [i.left, i.missed])).toEqual([[1, 1], [1, 0]]);
    expect(tickInjuries(l, new Set(['a']), false).map((i) => [i.left, i.missed])).toEqual([[1, 1], [2, 0]]);
    expect(tickInjuries([hurt({ left: 0 })], new Set(['a']), true)[0]).toMatchObject({ left: 0, missed: 0 });
  });
  it('lives on the players between seasons: written, healed by the offseason, carried into the next season', () => {
    const f = smallFranchise();
    const [a, b] = Object.keys(f.players).sort() as [string, string];
    const w = withInjuries(f, [hurt({ id: a, left: 3, missed: 1 }), hurt({ id: b, tier: 'season', left: 40, missed: 2 })]);
    expect(w.players[a]!.injury).toMatchObject({ weeksOut: 3, missed: 1, kind: 'sprained_ankle' });
    expect(withInjuries(w, []).players[a]!.injury).toBeNull();
    const healed = healOffseason(w, I);
    expect(healed.players[a]!.injury).toBeNull();
    expect(healed.players[b]!.injury!.weeksOut).toBe(40 - I.offseasonWeeks);
    const carried = carriedInjuries(healed);
    expect(carried).toHaveLength(1);
    expect(carried[0]).toMatchObject({ id: b, carried: true, prior: 2, left: 40 - I.offseasonWeeks });
    // A carried injury isn't counted again; only the games it costs this season are.
    const t = tallyInjuries(tickInjuries(carried, new Set([carried[0]!.team]), true));
    expect(t.league).toEqual({ n: 0, notable: 0, seasonEnding: 0, gamesLost: 1 });
  });
});

describe('lineups', () => {
  const f = newWorld(smallFranchise()).franchise;
  const [home, away] = f.league.teams.map((t) => t.id) as [string, string];
  const l = matchLineups(f, home, away)![0];
  const rb = l.slots.RB[0]!;
  it('a hurt player is gone from every slot and package; the next man up plays', () => {
    const out = withoutPlayers(l, new Set([rb.id]));
    expect(out.slots.RB[0]?.id).toBe(l.slots.RB[1]?.id);
    expect(out.pool.some((p) => p.id === rb.id)).toBe(false);
    for (const p of Object.values(out.packages!)) for (const list of Object.values(p!.slots)) expect(list.some((x) => x.id === rb.id)).toBe(false);
  });
  it('rotation: share 1 sits nobody, share 0 sits the starter for a backup of his position', () => {
    expect(restingOf(l, { RB: 1 }, 5).size).toBe(0);
    const subs = restingOf(l, { RB: 0 }, 5);
    expect(subs.get(rb.id)?.position).toBe('RB');
    const r = withSubstitutes(l, subs);
    expect(r.slots.RB[0]!.id).toBe(subs.get(rb.id)!.id);
    expect(r.slots.RB.some((x) => x.id === rb.id)).toBe(false);
  });
  it('the auto depth chart starts the healthy man; the hurt starter keeps a place behind him', () => {
    const t = f.league.teams[0]!.id, qb = f.depthCharts[t]!.slots.QB[0]!;
    const hurtQb: FranchiseState = { ...f, players: { ...f.players, [qb]: { ...f.players[qb]!, injury: { kind: 'concussion', weeksOut: 2, year: 2026, week: 1 } } } };
    const d = autoDepthChart(hurtQb, t);
    expect(d.slots.QB[0]).not.toBe(qb);
    expect(d.slots.QB).toContain(qb);
  });
});

/** The small league with contact far more dangerous, so a short test sees plenty of injuries. */
const ROUGH: LeagueSimConfig = (() => {
  const contact = Object.fromEntries(Object.entries(I.contact).map(([k, v]) => [k, { ...v, base: v.base * 25 }])) as InjuryConfig['contact'];
  return { ...SMALL, game: { ...SMALL.game, injury: { ...I, contact } } };
})();

describe('injuries in games and seasons', () => {
  const f = newWorld(smallFranchise()).franchise;
  const [home, away] = f.league.teams.map((t) => t.id) as [string, string];
  const g = playGame(f, home, away, 5, { config: ROUGH.game });
  it('come from contact, deterministically; each hurt player leaves the game once', () => {
    expect(g.injuries.length).toBeGreaterThan(0);
    expect(playGame(f, home, away, 5, { config: ROUGH.game })).toEqual(g);
    expect(new Set(g.injuries.map((i) => i.id)).size).toBe(g.injuries.length);
    for (const i of g.injuries) expect([home, away]).toContain(i.team);
  });
  it('the lead back rotates: he takes about his share of the backs\' snaps', () => {
    const calm = playGame(f, home, away, 6, { config: SMALL.game });
    const rb1 = matchLineups(f, home, away)![0].slots.RB[0]!.id;
    const mine = (pos: string) => Object.entries(calm.snaps).filter(([id]) => f.players[id]!.position === pos && f.rosters[home]!.active.includes(id));
    const offense = mine('QB').reduce((a, [, n]) => a + n, 0);
    const share = (calm.snaps[rb1] ?? 0) / offense;
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.85);
  });
  it('a season keeps the ledger: the hurt sit out later weeks, write their careers, and the history counts them', () => {
    const w0 = newWorld(smallFranchise(3));
    const s = playSeason(w0.franchise, ROUGH);
    const t = tallyInjuries(s.injuries);
    expect(t.league.n).toBeGreaterThan(5);
    expect(t.league.gamesLost).toBeGreaterThan(0);
    // Whoever is out after the season is not in any lineup the next game would field.
    const out = s.injuries.filter((i) => i.left > 0).map((i) => i.id);
    const now = weekState(w0.franchise, s);
    for (const id of out) expect(now.players[id]!.injury!.weeksOut).toBeGreaterThan(0);
    const w1 = afterSeason(w0, s, ROUGH, ROUGH);
    expect(w1.history[0]!.injuries!.league).toEqual(t.league);
    const ms = injuryMoments(s.injuries, s.year, ROUGH.game.injury);
    const [id, m] = ms.find(([pid]) => w1.franchise.players[pid])!;
    expect(playerCareer(w1.franchise, id).m).toContainEqual(m);
    expect(memoryOf(w1.franchise, id).length).toBeGreaterThan(0);
  });
});

describe('memory', () => {
  const f = smallFranchise();
  const id = Object.keys(f.players)[0]!, vs = f.league.teams[1]!;
  it('reads injuries and returns as plain facts', () => {
    expect(sentenceOf(f, id, { k: 'hurt', y: 2026, wk: 4, vs: vs.id, what: 'torn_ACL', out: 3 })).toMatch(/torn ACL/);
    expect(sentenceOf(f, id, { k: 'hurt', y: 2026, wk: 4, vs: vs.id, what: 'torn_ACL', out: 13, se: 1 })).toMatch(new RegExp(`torn ACL.*(season|${vs.city})`));
    expect(sentenceOf(f, id, { k: 'back', y: 2026, what: 'sprained_ankle', n: 1 })).toMatch(/sprained ankle.*1 game\b/);
  });
});
