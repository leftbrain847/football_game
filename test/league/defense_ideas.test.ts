/**
 * Defenses draw up their own answers (src/league/adapt/defense_ideas.ts, defense_learn.ts): ideas aimed at where throws
 * land, practiced on the same snaps with and without, kept when clearly better, weighed by the one chooser. Off: nothing.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, NEXT_ALL_ON, createPlay, defenseLayer, resolveConfig, strongSideOf, type LayeredConfig, type DeepPartial } from '../../engine/src';
import { COL, coachingOf, newSeason, playGame, replayPlay, stateCheck, weekJobs } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, type AdaptConfig, type PracticeMemo } from '../../src/league/adapt/learn';
import type { DefenseBookEntry } from '../../src/league/adapt/defense_book';
import { isDefenseLegal, type DefenseDesign } from '../../src/league/adapt/defense_design';
import { DEFAULT_DEFENSE_IDEAS, blankFor, clearBy, defenseIdea, placedOn, practiceDefenses, seatsOf } from '../../src/league/adapt/defense_ideas';
import { OWN_CALL, packageSeats, pickDesign } from '../../src/league/adapt/defense_learn';
import type { HitSpot } from '../../src/league/adapt/landing';
import type { Rep } from '../../src/league/adapt/practice_rep';
import { emptyTape, type GameStaff, type Tape } from '../../src/league/match';
import { staffsOf } from '../../src/league/season';
import { seeded } from '../../src/teams';
import { TINY, adaptedWorld, fingerprint } from './stepper_fixtures';
import { smallFranchise } from './fixtures';
import { configOfSnapshot, snapshotOf } from '../../src/league/store/season_log';

const base = DEFAULT_GAME_CONFIG, ref = packageSeats(base, 'nickel');
const hit = (x: number, y: number, epa: number): HitSpot => ({ x, y, throws: 10, yards: 100, epa });
/** The safety on the strong side stands over a sideline throw and has that ground; the rest is the call's. */
const overTop = (id = 'def.1'): DefenseDesign => {
  const d = blankFor('nickel'), s = ref.filter((x) => x.role === 'S').sort((a, b) => b.x - a.x)[0]!;
  d.men[s.seat] = { at: { x: 19, y: 16 }, duty: { kind: 'cover', area: 'spot1' } };
  return { ...d, id, areas: { spot1: { x: 21, y: 20, deep: true } } };
};
/** The sideline habit: four verticals, thrown to the wide man on the strong side at 1.4 s whatever they do. */
const rep = (mirror: boolean) => (i: number): Rep => {
  const config = resolveConfig(base, NEXT_ALL_ON as DeepPartial<LayeredConfig>, { formation: { mirror }, qb: { policy: 'player' } } as DeepPartial<LayeredConfig>, defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 })), setup = { seed: 9000 + i, down: 1, distance: 10, yardsToGoal: 65 };
  return { drive: config, config, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'fourVerticals' } }, { tick: 0, input: { type: 'snap' } }, { tick: 28, input: { type: 'throw', receiverId: 'o2', style: 'touch' } }] };
};
const finish = <T>(it: Generator<void, T>): T => { let s = it.next(); while (!s.done) s = it.next(); return s.value; };

describe('an idea', () => {
  it('sends men off the line at the spots that were hit, legally; with nothing hit there is none', () => {
    const N = DEFAULT_DEFENSE_IDEAS.near, line = new Set(ref.filter((s) => s.role === 'DL').map((s) => s.seat));
    let made = 0;
    for (let k = 0; k < 60; k++) {
      const d = defenseIdea(blankFor('nickel'), [hit(16, 12, 5), hit(-16, 4, -3)], ref, `i${k}`, seeded(k), base);
      if (!d) continue;
      made++;
      expect(isDefenseLegal(d, base)).toBe(true);
      const moved = d.men.map((m, seat) => ({ ...m, seat })).filter((m) => m.at || m.duty);
      expect(moved.length).toBeGreaterThan(0);
      for (const m of moved) {
        expect(line.has(m.seat)).toBe(false);
        if (m.at) expect(Math.abs(m.at.x - 16)).toBeLessThanOrEqual(N.acrossYds + 0.05);
        if (m.duty?.kind === 'cover') expect(Math.abs(d.areas![m.duty.area]!.x - 16)).toBeLessThanOrEqual(N.acrossYds + 0.05);
      }
    }
    expect(made).toBeGreaterThan(40);
    expect(defenseIdea(blankFor('nickel'), [hit(0, 4, -2)], ref, 'x', seeded(1), base)).toBeNull();
    expect(defenseIdea(blankFor('nickel'), [hit(16, 12, 5)], ref, 'x', seeded(3), base)).toEqual(defenseIdea(blankFor('nickel'), [hit(16, 12, 5)], ref, 'x', seeded(3), base));
  });

  it('turns over with the offense: the same job on the other side, by the man of the same position there', () => {
    const lined = (mirror: boolean) => { const r = rep(mirror)(0); return createPlay(r.config, r.setup); };
    const d = overTop(), right = lined(false), left = lined(true);
    expect(strongSideOf(right)).toBe(1);
    expect(strongSideOf(left)).toBe(-1);
    expect(placedOn(d, ref, right)).toBe(d);
    const t = placedOn(d, ref, left), at = t.men.findIndex((m) => m.duty), man = seatsOf(left).find((s) => s.seat === at)!;
    expect(t.men.filter((m) => m.duty)).toHaveLength(1);
    expect(t.men[at]!.at).toEqual({ x: -19, y: 16 });
    expect(t.areas!['spot1']!.x).toBe(-21);
    expect(man.role).toBe('S');
    expect(man.x).toBeLessThan(0);
  });
});

describe('practice', () => {
  it.each([false, true])('a real answer is clear of luck and one that changes nothing never gets on (flipped: %s)', (mirror) => {
    // Enough snaps that luck is out of it: a season's or a game's practice is shorter, and misses some good ones.
    const P = { ...DEFAULT_DEFENSE_IDEAS.practice, screen: 60, snaps: 240 };
    const seen = finish(practiceDefenses(rep(mirror), [blankFor('nickel'), overTop()], ref, {}, P));
    expect(seen.map((p) => p.design.id)).toEqual(['def.1']);
    expect(seen[0]!.snaps).toBe(P.snaps);
    expect(clearBy(seen[0]!)).toBeGreaterThan(DEFAULT_DEFENSE_IDEAS.practice.minZ);
  }, 60_000);
});

describe('which design goes on a call', () => {
  const entry = (practiced?: [number, number, number], more: Partial<DefenseBookEntry> = {}): DefenseBookEntry => ({ design: overTop(), since: 1, origin: 'invented', turns: true, ...(practiced ? { practiced } : {}), ...more });
  const style = { runLean: 0, trust: 1, curiosity: 1, copycat: 1 }, call = { packageId: 'nickel' };
  const share = (e: DefenseBookEntry[], decisions = {}, c = call): number => Array.from({ length: 100 }, (_, i) => pickDesign({ defenseBook: e, style, decisions }, c, { p: 1 }, (i + 0.5) / 100, () => true)).filter((x) => x.design).length;
  it('practice that saved points gets it played; real snaps against the play that say otherwise take it off', () => {
    expect(share([])).toBe(0);
    expect(share([entry()])).toBeLessThan(10);
    expect(share([entry([48, -40, 200])])).toBeGreaterThan(80);
    expect(share([entry([48, -40, 200])], { [`design@p|def.1`]: [60, 40], [`design@p|${OWN_CALL}`]: [60, 0] })).toBeLessThan(10);
    expect(share([entry([48, -40, 200])], {}, { packageId: 'dime' })).toBe(0);
  });
  it('a design the user gave the team is played as before, and not weighed', () => {
    const p = pickDesign({ defenseBook: [entry([48, -40, 200]), { ...entry(), origin: 'user' }], style }, call, {}, 0.5, () => true);
    expect(p).toMatchObject({ entry: null, chose: false });
    expect(p.design?.id).toBe('def.1');
  });
});

describe('in the league', () => {
  const w = adaptedWorld(), c = coachingOf(w)!, season = newSeason(w.franchise, TINY), job = weekJobs(w.franchise, season)[0]!;
  const on = { ...DEFAULT_DEFENSE_IDEAS, enabled: true };
  it('a drawn-up defense is played, filmed beside the call as it is, and every snap replays; off, the film has none of it', () => {
    const play = (enabled: boolean, book: boolean) => {
      const [h, a] = staffsOf(c, job.home, job.away, season.tape)!, e: DefenseBookEntry = { design: { ...overTop(), packageId: undefined as never }, since: 1, origin: 'invented', turns: true, practiced: [48, -40, 200] };
      delete (e.design as { packageId?: string }).packageId;
      const away: GameStaff = book ? { ...a, staff: { ...a.staff, defenseBook: [e] } } : a;
      return playGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseIdeas: { ...on, enabled } }, staffs: [h, away], ep: c.ep, log: { season: 1, week: 1 } });
    };
    const r = play(true, true), wh = r.log!, keys = Object.keys(r.tape.decisions!).filter((k) => k.startsWith('design@'));
    expect(keys.some((k) => k.endsWith('|def.1'))).toBe(true);
    const rows = wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0 && wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes('"defenseSpots"'));
    expect(rows.length).toBeGreaterThan(0);
    for (const i of rows) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    // On with nothing drawn up is the same game (throws are filmed besides).
    const plain = play(false, false), idle = play(true, false);
    expect(Object.keys(plain.tape.decisions ?? {}).filter((k) => k.startsWith('design@'))).toEqual([]);
    expect(plain.tape.landings).toBeUndefined();
    const { landings: _l, ...tape } = idle.tape;
    expect(fingerprint({ ...idle, tape })).toBe(fingerprint(plain));
  }, 60_000);

  it('the offseason keeps what practice says, the same worked out ahead, and changes nothing when off', () => {
    const cfg: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 2, snaps: 2, screen: { snaps: 0, margin: 0 } } }, tape: Tape = emptyTape(), year = w.franchise.clock.year + 1, teams = w.franchise.league.teams.map((t) => t.id);
    tape.plays['base.fourVerticals'] = [200, 0, 0, 0, 0, 0];
    tape.landings = Object.fromEntries(teams.map((t) => [t, { '3,3': [40, 900, 20, 8, 1, 4000] }]));
    // A bar anyone clears, and few snaps: the plumbing, not what is found.
    const ideas = { ...on, practice: { screen: 2, finalists: 1, snaps: 3, minZ: 0 } };
    const run = (enabled: boolean, memo?: PracticeMemo, only?: string[]) => adaptOffseason(w.franchise, w.adapt!, tape, year, {}, { ...TINY.game, defenseIdeas: { ...ideas, enabled } }, cfg, { ...(memo ? { practice: memo } : {}), ...(only ? { teams: only } : {}) });
    const a = run(true), book = Object.values(a.adapt.staffs).flatMap((s) => s.defenseBook ?? []);
    expect(a.report.defenses!.tried).toBeGreaterThan(0);
    expect(book.length).toBe(a.report.defenses!.kept);
    expect(book.length).toBeGreaterThan(0);
    for (const e of book) expect(a.adapt.defenses!.lore[e.design.id]).toMatchObject({ turns: true, born: year });
    const memo: PracticeMemo = new Map();
    for (const t of teams) run(true, memo, [t]);
    const size = memo.size;
    expect(run(true, memo).adapt).toEqual(a.adapt);
    expect(memo.size).toBe(size);
    const off = run(false);
    expect(off.report.defenses).toBeUndefined();
    expect(off.adapt.defenses).toBeUndefined();
    // The plays the staffs learned are the same either way: their draws are untouched.
    expect(Object.values(a.adapt.staffs).map((s) => s.book)).toEqual(Object.values(off.adapt.staffs).map((s) => s.book));
  }, 120_000);
});

describe('a saved season says how it stood', () => {
  it('stated when taken now; one that says nothing is from before, and off', () => {
    const w = adaptedWorld(), said = snapshotOf(w, TINY), { defenseIdeas, ...game } = said.config.game;
    expect(DEFAULT_DEFENSE_IDEAS.enabled).toBe(true);
    expect(defenseIdeas).toEqual(DEFAULT_DEFENSE_IDEAS);
    expect(configOfSnapshot(said)).toBe(said.config);
    expect(configOfSnapshot({ ...said, config: { ...said.config, game } }).game.defenseIdeas).toEqual({ ...DEFAULT_DEFENSE_IDEAS, enabled: false });
  });

  it('a league with no staffs films no throws for them', () => {
    const f = smallFranchise(), [a, b] = f.league.teams;
    expect(playGame(f, a!.id, b!.id, 7, { config: TINY.game }).tape.landings).toBeUndefined();
  });
});
