/**
 * The league's shared record (src/league/shared_film.ts): what each choice has earned players at a position is the
 * start of every such player's own record, so a choice that pays spreads from the few who try it.
 * `LONG=1` adds the measurement behind it: a small league, 4 seasons, a house rule paying for a hurdle.
 */
import { describe, expect, it } from 'vitest';
import { DECISIONS, RULE_MOVES, shrunkEpaEdges, type CustomRule, type Tendencies } from '../../engine/src';
import { newWorld, setRules, simYears, type LeagueWorld } from '../../src/league';
import { DEFAULT_SHARED_FILM, leagueFilm, lesson, withLeagueFilm, type SharedFilmConfig } from '../../src/league/shared_film';
import { SMALL, smallFranchise } from './fixtures';

const ON: SharedFilmConfig = { ...DEFAULT_SHARED_FILM, enabled: true };
const HURDLE = DECISIONS.move.indexOf('hurdle'), NONE = 0;
/** A `move` record: `none` tried `n0` times for `e0` hundredths, the hurdle `n` times for `e`. */
const rec = (n0: number, e0: number, n = 0, e = 0): Tendencies => { const r = new Array<number>(2 * DECISIONS.move.length).fill(0); r[0] = n0; r[1] = e0; r[2 * HURDLE] = n; r[2 * HURDLE + 1] = e; return { move: r }; };
const LEARN = { enabled: true, priorTries: 12 };

describe('the league\'s shared record', () => {
  const records = { a: rec(400, 0, 10, 5000), b: rec(300, 0), c: rec(50, 0), q: { scramble: [10, 100, 5, 900] } as Tendencies };
  const players = { a: 'RB', b: 'RB', c: 'RB', rookie: 'RB', q: 'QB', wr: 'WR' };

  it('sums every record by position', () => {
    const film = leagueFilm(records, (id) => players[id as keyof typeof players]);
    expect(film.RB!.move![0]).toBe(750);
    expect(film.RB!.move![2 * HURDLE]).toBe(10);
    expect(film.QB!.scramble).toEqual([10, 100, 5, 900]);
    expect(film.WR).toBeUndefined();
  });

  it('a back who never hurdled leans to the hurdle once the league\'s few hurdles have paid', () => {
    const shared = withLeagueFilm(records, players, ON);
    for (const id of ['b', 'c', 'rookie']) {
      const edges = shrunkEpaEdges(shared[id], 'move', LEARN);
      expect(edges[HURDLE]!).toBeGreaterThan(0.5);
      expect(edges[NONE]!).toBeLessThan(0);
    }
    // On his own record alone he has no view of it.
    expect(shrunkEpaEdges(records.b, 'move', LEARN)[HURDLE]).toBe(0);
    // A position with no film of the decision is untouched, and so is another position's decision.
    expect(shared.wr).toBeUndefined();
    expect(shared.q).toEqual(records.q && { scramble: [10 + ON.tries, 100 + Math.round(ON.tries * ((ON.priorTries * (1000 / 15) + 100) / (ON.priorTries + 10))), 5 + ON.tries, 900 + Math.round(ON.tries * ((ON.priorTries * (1000 / 15) + 900) / (ON.priorTries + 5)))] });
  });

  it('a handful of league tries says little, and under `minTries` nothing', () => {
    const few = lesson(rec(700, 0, 2, 1000).move ? rec(700, 0, 2, 1000) : undefined, ON);
    expect(few.move![2 * HURDLE]).toBe(0);
    const some = lesson(rec(700, 0, 4, 2000), ON), many = lesson(rec(700, 0, 80, 40000), ON);
    const per = (t: Tendencies) => t.move![2 * HURDLE + 1]! / t.move![2 * HURDLE]!;
    expect(per(some)).toBeLessThan(per(many) * 0.3);
    expect(per(many)).toBeGreaterThan(350);
  });

  it('his own tries outweigh the league\'s once he has enough of them', () => {
    // The league says hurdles pay; his own 200 hurdles say they cost him.
    const mine = { ...records, d: rec(200, 0, 200, -20000) };
    const edges = shrunkEpaEdges(withLeagueFilm(mine, { ...players, d: 'RB' }, ON).d, 'move', LEARN);
    expect(edges[HURDLE]!).toBeLessThan(0);
  });

  it('on by default; switched off, every record is the player\'s own', () => {
    expect(DEFAULT_SHARED_FILM.enabled).toBe(true);
    const OFF = { ...DEFAULT_SHARED_FILM, enabled: false };
    expect(withLeagueFilm(records, players, OFF)).toBe(records);
    expect(lesson(records.a, OFF)).toEqual({});
  });

  it('changes no record it is given, and keeps the record of a player who left', () => {
    const before = JSON.stringify(records);
    const shared = withLeagueFilm(records, { b: 'RB' }, ON);
    expect(JSON.stringify(records)).toBe(before);
    expect(shared.a).toBe(records.a);
    expect(shared.b).not.toBe(records.b);
  });
});

const LONG = !!process.env.LONG;
describe.skipIf(!LONG)('a rule that pays for hurdles gets hurdles (LONG)', () => {
  it('with the shared record on, hurdles climb season by season; off, they do not', { timeout: 3_600_000 }, () => {
    const RULE_HURDLE = RULE_MOVES.indexOf('hurdle');
    const PAYS: CustomRule = { name: 'Hurdles pay', when: [{ id: 'move', n: RULE_HURDLE }], then: { id: 'offensePoints', n: Number(process.env.PTS ?? 6) } };
    const share = (w: LeagueWorld, was: Record<string, Tendencies>): number => {
      let h = 0, all = 0;
      for (const [id, t] of Object.entries(w.tendencies ?? {})) {
        const r = t.move ?? [], o = was[id]?.move ?? [];
        for (let i = 1; i < DECISIONS.move.length; i++) { const d = (r[2 * i] ?? 0) - (o[2 * i] ?? 0); all += d; if (i === HURDLE) h += d; }
      }
      return +(h / Math.max(1, all)).toFixed(4);
    };
    const curve = (rules: object, shared: boolean): number[] => {
      const cfg = { ...SMALL, game: { ...SMALL.game, rulePoints: true, engine: { clock: { quarterSeconds: 120 } }, sharedFilm: { ...DEFAULT_SHARED_FILM, enabled: shared } } };
      const out: number[] = [];
      let was: Record<string, Tendencies> = {};
      simYears(setRules(newWorld(smallFranchise(11), { adaptive: true }), rules), Number(process.env.YEARS ?? 4), cfg, (x) => { out.push(share(x, was)); was = x.tendencies ?? {}; });
      return out;
    };
    const paysOn = curve({ customRules: { list: [PAYS] } }, true), paysOff = curve({ customRules: { list: [PAYS] } }, false), plainOn = curve({}, true);
    console.log(`hurdles as a share of carriers' moves: pays, shared ${paysOn.join(' → ')}; pays, own records only ${paysOff.join(' → ')}; standard rules, shared ${plainOn.join(' → ')}`);
    expect(paysOn[paysOn.length - 1]!).toBeGreaterThan(2 * paysOff[paysOff.length - 1]!);
    expect(paysOn[paysOn.length - 1]!).toBeGreaterThan(2 * plainOn[plainOn.length - 1]!);
  });
});
