import { describe, expect, it } from 'vitest';
import { DEFAULT_TAKE_CONFIG, DOUBTS, noTakes, onlyPrinted, ownUp, takeRecord, takesThrough, temperOf, type TakeConfig, type TakeState } from '../../../src/league/writer/takes';
import { emptyPress, writeColumn } from '../../../src/league/writer/column';
import type { Column, Fact, Take, When } from '../../../src/league/writer/types';
import { FACTS_FIXTURE } from './facts_fixture';

/** Hand-made facts in the shapes of docs/decisions/writer_facts.md. */
const ME = 'me', MAN = 'p000001', END = 104, SEED = 5;
const CFG: TakeConfig = { ...DEFAULT_TAKE_CONFIG, maxSame: 9, worryAges: [30], patience: [2], lean: 0 };
const at = (year: number, week: number): When => ({ year, week });
let n = 0;
const fact = (when: When, kind: string, data: Fact['data'], player: string | null = null, weight = 0.6): Fact => ({ id: `f${++n}`, when, kind, team: ME, players: player ? [player] : [], data, weight });
/** 17 games, points even with the record unless said. */
const season = (y: number, w = 9, o: Fact['data'] = {}): Fact => fact(at(y, END), 'season', { w, l: 17 - w, t: 0, pf: 100 + 22 * w, pa: 100 + 22 * (17 - w), playoffs: w > 9, ...o });
const year = (y: number, starts: number, o: Fact['data'] = {}, player = MAN): Fact => fact(at(y, END), 'player_season', { starts, of: 17, games: 17, st: 'ry', n: 800, age: 26, ...o }, player);
const kept = (y: number, age: number, years: number): Fact => fact(at(y, 0), 'kept', { years, age, apy: 9000, starts: true, seasons: 3 }, MAN);
const run = (facts: Fact[], until: When = at(2099, 0), from: TakeState = noTakes()) => takesThrough(from, facts, until, ME, SEED, CFG);
const only = (facts: Fact[]): Take => { const t = run(facts).takes.filter((x) => x.about === MAN); expect(t).toHaveLength(1); return t[0]!; };

describe('a take is made from facts and settled by later ones', () => {
  it('doubts a long deal for an older man, and is wrong when he still starts in its last year', () => {
    const facts = [kept(2027, 31, 3), season(2027), year(2027, 17), season(2028), year(2028, 16), season(2029), year(2029, 12)];
    const open = run(facts, at(2028, END)).takes[0]!;
    expect(open).toMatchObject({ kind: 'deal_too_long', about: MAN, because: [facts[0]!.id], test: { by: 2029, years: 3, age: 31, age_then: 33 }, settled: null });
    expect(only(facts).settled).toEqual({ when: at(2029, END), right: false, by: [facts[6]!.id] });
  });

  it('is right about the deal when he has lost the job, or is let go, before it ends', () => {
    expect(only([kept(2027, 31, 3), season(2027), year(2027, 17), season(2028), year(2028, 9), season(2029), year(2029, 4)]).settled).toMatchObject({ right: true });
    const gone = fact(at(2029, 0), 'left', { way: 'released' }, MAN);
    expect(only([kept(2027, 31, 3), season(2027), year(2027, 17), season(2028), year(2028, 9), gone]).settled).toEqual({ when: at(2029, 0), right: true, by: [gone.id] });
  });

  it('claims nothing when he was hurt or traded before the answer came', () => {
    const hurt = [...Array.from({ length: 17 }, (_, i) => fact(at(2029, i + 1), 'game', { us: 20, them: 20, w: i + 1, l: 0, t: 0 })), fact(at(2029, 2), 'injury', { seasonEnding: true }, MAN)];
    const a = run([kept(2027, 31, 3), season(2027), year(2027, 17), season(2028), year(2028, 16), ...hurt, season(2029), year(2029, 2)]);
    expect(a.dropped.map((x) => x.why)).toEqual(['hurt']);
    const b = run([kept(2027, 31, 3), season(2027), year(2027, 17), fact(at(2028, 0), 'left', { way: 'traded' }, MAN)]);
    expect(b.dropped.map((x) => x.why)).toEqual(['gone']);
    for (const s of [a, b]) expect(s.takes.filter((t) => t.kind === 'deal_too_long')).toEqual([]);
  });

  it('claims nothing about seasons nobody recorded', () => {
    const r = run([kept(2027, 31, 3), season(2027), year(2027, 17), season(2029), year(2029, 2)]);
    expect(r.dropped.map((x) => x.why)).toEqual(['unknown']);
  });

  it('gives up on a man who waits, and is wrong the year he starts', () => {
    const d = { how: 'drafted', round: 6 };
    const facts = [season(2027), year(2027, 1, { ...d, seasons: 0 }), season(2028), year(2028, 3, { ...d, seasons: 1 }), season(2029), year(2029, 15, { ...d, seasons: 2 })];
    expect(only(facts)).toMatchObject({ kind: 'wont_start', made: at(2028, END), test: { waited: 2, round: 6 }, settled: { when: at(2029, END), right: false } });
    // One of his seasons unrecorded: he can't say "never".
    expect(run(facts.slice(2)).takes.filter((t) => t.made.year === 2028)).toEqual([]);
  });

  it('doubts a hot start from a man who was not among the best, and is wrong when it lasts', () => {
    const big = (w: number): Fact => fact(at(2028, w), 'big_game', { st: 'ry', n: 140, age: 25 }, MAN), hot = [season(2027), year(2027, 17), big(1), big(3), season(2028)];
    expect(only([...hot, year(2028, 17, { rank: 4 })])).toMatchObject({ kind: 'hot_start', made: at(2028, 3), test: { week: 3, top: 10, st: 'ry' }, settled: { right: false } });
    expect(run([...hot, year(2028, 17)]).takes[0]!.settled).toMatchObject({ right: true });
    expect(run([season(2027), year(2027, 17, { rank: 3 }), big(1), big(3)]).takes).toEqual([]);
  });

  it('wonders about a late pick who won a job in the summer, not a first-rounder', () => {
    const won = (round: number): Fact => fact(at(2028, 0), 'won_job', { summer: true, how: 'drafted', round, seasons: 2, age: 24, slot: 'RT' }, MAN);
    expect(only([won(6), season(2028), year(2028, 15)])).toMatchObject({ kind: 'will_keep_job', test: { round: 6, waited: 2 }, settled: { right: true } });
    expect(only([won(6), season(2028), year(2028, 4)]).settled).toMatchObject({ right: false });
    expect(run([won(1)]).takes).toEqual([]);
  });

  it('settles an opinion about a job by what its words say and what the column told since', () => {
    const d = { how: 'drafted', round: 1, pick: 9 }, job = (kind: string, y: number, w: number): Fact => fact(at(y, w), kind, { slot: 'CB1', trial: false }, MAN);
    const pick = [fact(at(2027, 0), 'drafted', { round: 1, pick: 9, starts: false }, MAN), season(2027), year(2027, 1, { ...d, seasons: 0 })], won = job('won_job', 2028, 17);
    // "He will have a job here by the end of 2028": seven starts, and the job is his.
    expect(only([...pick, won, season(2028), year(2028, 7, { ...d, seasons: 1 })])).toMatchObject({ kind: 'pick_will_start', settled: { right: true, by: [won.id] } });
    // Won and lost again: he did have one.
    const early = job('won_job', 2028, 3);
    expect(only([...pick, early, job('lost_job', 2028, 10), season(2028), year(2028, 7, { ...d, seasons: 1 })]).settled).toMatchObject({ right: true, by: [early.id] });
    // "He will not lose his place here before 2029 is over": losing it settles it, though he starts most games or wins it back.
    const lost = job('lost_job', 2028, 12);
    expect(only([kept(2027, 24, 3), season(2027), year(2027, 17), lost, season(2028), year(2028, 12)]).settled).toEqual({ when: at(2028, END), right: false, by: [lost.id] });
    const back = [kept(2027, 24, 3), season(2027), year(2027, 17), season(2028), year(2028, 17), job('lost_job', 2029, 2), job('won_job', 2029, 17), season(2029), year(2029, 2)];
    expect(only(back).settled).toMatchObject({ right: false });
    // "I don't think he will have the job by 2030": he had it for seven weeks.
    const six = { how: 'drafted', round: 6 }, waits = [fact(at(2027, 0), 'drafted', { round: 6 }, MAN), season(2027), year(2027, 0, { ...six, seasons: 0 }), season(2028), year(2028, 0, { ...six, seasons: 1 })];
    expect(only([...waits, job('won_job', 2029, 3), job('lost_job', 2029, 10), season(2029), year(2029, 7, { ...six, seasons: 2 })])).toMatchObject({ kind: 'wont_start', settled: { right: false } });
  });

  it('says in print that he was wrong when the job went over the summer', () => {
    const who = { name: 'Sam Reed', pos: 'WR', how: 'drafted', joined: 2024 }, mine = (f: Fact): Fact => ({ ...f, data: { ...who, ...f.data } });
    const deal = mine(kept(2027, 24, 3)), lost = mine(fact(at(2028, 0), 'lost_job', { summer: true, slot: 'X' }, MAN)), end = season(2028), his = mine(year(2028, 2));
    const facts = [deal, season(2027), mine(year(2027, 17)), lost, end, his], week = { city: 'Harbor', seed: 3, book: null };
    const made = writeColumn({ ...week, when: at(2027, 0), facts: [deal], past: [], takes: run(facts, at(2027, 0)).takes }, emptyPress());
    const told = writeColumn({ ...week, when: at(2028, END), facts: [end, his], past: facts, takes: run(facts).takes }, made.press);
    expect(told.column!.items.find((i) => i.take)!.text).toMatch(/wrong.*He lost the job over the summer\.$/);
  });

  it('counts wins as wins, a tie as none', () => {
    const tied = (w: number, l: number): Fact => fact(at(2028, END), 'season', { w, l, t: 1, pf: 300, pa: 300 });
    expect(run([season(2027, 11, { pf: 340, pa: 360 }), tied(8, 8)]).takes[0]).toMatchObject({ kind: 'will_slip', test: { earned: 8 }, settled: { right: true } });
  });

  it('never doubts again a man who proved him wrong', () => {
    const facts = [kept(2027, 31, 3), season(2027), year(2027, 17), season(2028), year(2028, 17), season(2029), year(2029, 17), kept(2030, 34, 3)];
    expect(run(facts).takes.filter((t) => DOUBTS.has(t.kind))).toHaveLength(1);
    // The same deal for a man who has proved nothing yet is doubted.
    expect(run([season(2029), kept(2030, 34, 3)]).takes).toHaveLength(1);
  });

  it('judges what a man does: once down from the top, or on the way up', () => {
    const peak = year(2027, 17, { rank: 2, age: 30 }), down = [season(2027), peak, season(2028), year(2028, 17, { age: 31, n: 500 })];
    expect(only(down)).toMatchObject({ kind: 'best_behind', test: { peak: 2, peak_year: 2027, top: 10, by: 2030, st: 'ry' }, settled: null });
    expect(only([...down, season(2029), year(2029, 17, { age: 32, rank: 9 })]).settled).toMatchObject({ right: false });
    const up = [season(2027), year(2027, 17, { age: 23, n: 1300, prev: 700 })];
    expect(only([...up, season(2028), year(2028, 17, { age: 24, n: 1301 })])).toMatchObject({ kind: 'next_step', test: { n: 1300, by: 2029 }, settled: { when: at(2028, END), right: true } });
    expect(only([...up, season(2028), year(2028, 17, { age: 24, n: 1300 }), season(2029), year(2029, 17, { age: 25, n: 900 })]).settled).toMatchObject({ right: false });
  });
});

describe('the team', () => {
  /** `w` wins then losses, by the scores given. */
  const games = (y: number, results: [number, number][]): Fact[] => {
    let w = 0, l = 0;
    return results.map(([us, them], i) => { if (us > them) w++; else l++; return fact(at(y, i + 1), 'game', { us, them, w, l, t: 0 }); });
  };
  const lucky: [number, number][] = [[3, 30], [10, 20], [20, 17], [20, 17], [20, 17], [20, 17], [20, 17]];

  it('says a record flatters when the points do not back it, and counts only the games after', () => {
    const facts = [season(2027), ...games(2028, lucky)];
    const t = run(facts).takes.at(-1)!;
    expect(t).toMatchObject({ kind: 'record_flatters', about: null, made: at(2028, 7), test: { w: 5, l: 2, points: -22, left: 10 } });
    expect(run([...facts, season(2028, 9)]).takes.find((x) => x.id === t.id)!.settled).toMatchObject({ right: true });
    expect(run([...facts, season(2028, 12)]).takes.find((x) => x.id === t.id)!.settled).toMatchObject({ right: false });
  });

  it('has a view in the first month, before he has seen a season end', () => {
    const three = games(2027, [[20, 10], [20, 10], [10, 20], [20, 10]]), out = (made: boolean): Fact => fact(at(2027, 18), 'playoffs', { made, w: 9, l: 8, t: 0 });
    const said = { kind: 'playoffs_yes', made: at(2027, 4), test: { games: 4, w: 3, l: 1, t: 0, by: 2027 } };
    expect(run([...three, out(true)]).takes).toMatchObject([{ ...said, settled: { when: at(2027, 18), right: true } }]);
    expect(run([...three, out(false)]).takes).toMatchObject([{ ...said, settled: { right: false } }]);
    const one = games(2027, [[10, 20], [20, 10], [10, 20], [10, 20]]);
    expect(run([...one, out(false)]).takes).toMatchObject([{ kind: 'playoffs_no', settled: { right: true } }]);
    // No news in a playoff team starting well again.
    expect(run([season(2026, 12), ...three]).takes).toEqual([]);
  });

  it('says a run ends within two games, and answers within two games', () => {
    const W: [number, number] = [30, 10], L: [number, number] = [10, 30], late = [W, L, L, W, W, W, W];
    const streak = fact(at(2028, 7), 'streak', { won: true, n: 4, over: false }), start = [season(2027, 12), ...games(2028, late), streak];
    const next = (results: [number, number][]): Take => run([...start, ...games(2028, [...late, ...results]).slice(late.length)]).takes.at(-1)!;
    expect(next([])).toMatchObject({ kind: 'run_ends', made: at(2028, 7), test: { n: 4, next: 2, w: 5, l: 2 }, settled: null });
    expect(next([W, L]).settled).toMatchObject({ when: at(2028, 9), right: true });
    expect(next([W, W]).settled).toMatchObject({ when: at(2028, 9), right: false });
  });

  it('says nothing about points when a game is missing from the facts', () => {
    expect(run([season(2027), ...games(2028, lucky).slice(1)]).takes).toEqual([]);
  });

  it('expects a lucky year not to come twice', () => {
    const t = run([season(2027, 13, { pf: 350, pa: 350 }), season(2028, 8)]).takes[0]!;
    expect(t).toMatchObject({ kind: 'will_slip', test: { w: 13, points: 0, by: 2028, earned: 9 }, settled: { right: true } });
    // Fewer wins than last year is not enough: he said what the points were worth.
    expect(run([season(2027, 13, { pf: 350, pa: 350 }), season(2028, 12)]).takes[0]!.settled).toMatchObject({ right: false });
    expect(run([season(2027, 4, { pf: 350, pa: 350 }), season(2028, 9)]).takes[0]).toMatchObject({ kind: 'will_climb', settled: { right: true } });
  });
});

describe('how he goes about it', () => {
  const many = [season(2026), ...Array.from({ length: 12 }, (_, i) => fact(at(2027, 0), 'kept', { years: 4, age: i % 2 ? 24 : 32, apy: 5000, starts: true }, `p1${i}`)), ...Array.from({ length: 12 }, (_, i) => fact(at(2027, i + 1), 'signed', { years: 4, age: 33, apy: 5000, starts: true }, `p2${i}`))];

  it('says one thing at a time, leaves room between, and holds his tongue when enough is open', () => {
    const { takes } = run(many);
    expect(takes.length).toBeGreaterThan(1);
    expect(takes.length).toBeLessThanOrEqual(CFG.maxOpen);
    expect(takes.filter((t) => DOUBTS.has(t.kind)).length).toBeLessThanOrEqual(CFG.maxOpenDoubts);
    for (let i = 1; i < takes.length; i++) expect(takes[i]!.made.week - takes[i - 1]!.made.week).toBeGreaterThanOrEqual(CFG.gapWeeks);
  });

  it('has room for what the season will settle when his long questions are full', () => {
    const deals = [season(2026, 6), ...Array.from({ length: 2 }, (_, i) => fact(at(2027, i * 4), 'kept', { years: 5, age: i ? 24 : 33, apy: 9000, starts: true }, `p3${i}`))];
    const start = [0, 1, 2, 3].map((i) => fact(at(2027, 5 + i), 'game', { us: 20, them: 10, w: i + 1, l: 0, t: 0 })), full = { ...CFG, maxOpen: 2 };
    expect(takesThrough(noTakes(), [...deals, ...start], at(2027, 10), ME, SEED, full).takes.map((t) => t.kind)).toEqual(['deal_too_long', 'deal_will_pay', 'playoffs_yes']);
  });

  it('keeps to one of a kind at a time, the biggest deal first', () => {
    const deal = (id: string, apy: number): Fact => fact(at(2027, 0), 'kept', { years: 4, age: 32, apy, starts: true }, id);
    const later = fact(at(2027, 9), 'signed', { years: 4, age: 33, apy: 50000, starts: true }, 'p4');
    const { takes } = takesThrough(noTakes(), [deal('p1', 4000), deal('p2', 20000), deal('p3', 9000), later], at(2028, 0), ME, SEED, { ...CFG, maxSame: 1 });
    expect(takes.map((t) => t.about)).toEqual(['p2']);
  });

  it('worries later about a quarterback or a kicker than about a back', () => {
    const at31 = (pos: string): string[] => run([fact(at(2027, 0), 'kept', { years: 3, age: 31, apy: 9000, starts: true, pos }, MAN)]).takes.map((t) => t.kind);
    expect([at31('RB'), at31('QB'), at31('K')]).toEqual([['deal_too_long'], ['deal_will_pay'], ['deal_will_pay']]);
  });

  it('comes out the same a week at a time, years at once, in any order, and leaves its input alone', () => {
    const facts = [...many, season(2027), season(2028), season(2029), season(2030)], before = JSON.stringify(facts), whole = run(facts);
    let s: TakeState = noTakes();
    for (let y = 2026; y <= 2030; y++) for (let w = 0; w <= END; w++) { const r = run(facts, at(y, w), s); s = JSON.parse(JSON.stringify({ takes: r.takes, through: r.through })) as TakeState; }
    expect(s.takes).toEqual(whole.takes);
    expect(run([...facts].reverse()).takes).toEqual(whole.takes);
    expect(JSON.stringify(facts)).toBe(before);
    expect(run(facts, at(2099, 0), s).takes).toEqual(whole.takes);
  });

  it('reads only his own team', () => {
    expect(run(many.map((f) => ({ ...f, team: 'them' }))).takes).toEqual([]);
  });

  it('has a character that lasts', () => {
    expect(temperOf(9)).toEqual(temperOf(9));
    expect(new Set(Array.from({ length: 40 }, (_, i) => temperOf(i).worryAge)).size).toBe(DEFAULT_TAKE_CONFIG.worryAges.length);
  });
});

describe('until it runs', () => {
  const d = { how: 'drafted', round: 6 }, END2 = at(2028, END);
  const waiting = [fact(at(2027, 0), 'drafted', { round: 6 }, MAN), season(2027), year(2027, 1, { ...d, seasons: 0 }), season(2028), year(2028, 3, { ...d, seasons: 1 })];
  const summer = (...players: string[]): Fact => ({ ...fact(at(2029, 0), 'roster', {}, null, 0), players });
  /** The season's end had no room for it. */
  const unsaid = (): TakeState => onlyPrinted(run(waiting, END2), []);

  it('says in the summer what the season\'s last column had no room for, if the man is still here', () => {
    expect(run(waiting, END2).takes.map((t) => t.kind)).toEqual(['wont_start']);
    expect(run([...waiting, summer(MAN)], at(2029, 0), unsaid()).takes).toMatchObject([{ kind: 'wont_start', made: at(2029, 0), about: MAN, test: { by: 2030, waited: 2 } }]);
    expect(run([...waiting, summer('p9')], at(2029, 0), unsaid()).takes).toEqual([]);
    // He won the job that summer: there is nothing left to doubt.
    const won = fact(at(2029, 0), 'won_job', { summer: true, ...d, seasons: 2, age: 25, slot: 'RT' }, MAN);
    expect(run([...waiting, summer(MAN), won], at(2029, 0), unsaid()).takes.map((t) => t.kind)).toEqual(['will_keep_job']);
  });

  it('says in the first weeks what the summer had no room for, until the weeks have answered it', () => {
    const pick = fact(at(2029, 0), 'drafted', { round: 1, pick: 9, starts: false }, MAN), game = fact(at(2029, 1), 'game', { us: 20, them: 10, w: 1, l: 0, t: 0 });
    const quiet = onlyPrinted(run([pick], at(2029, 0)), []);
    const here = { ...fact(at(2029, 1), 'roster', {}, null, 0), players: [MAN] };
    expect(run([pick, game, here], at(2029, 1), quiet).takes).toMatchObject([{ kind: 'pick_will_start', made: at(2029, 1) }]);
    expect(run([pick, game, here, fact(at(2029, 1), 'first_start', {}, MAN)], at(2029, 1), quiet).takes).toEqual([]);
    // Cut or traded before the first game: a backup leaves no fact, only a list without him.
    expect(run([pick, game, { ...here, players: ['p9'] }], at(2029, 1), quiet).takes).toEqual([]);
    expect(run([pick, { ...game, when: at(2029, 5) }, { ...here, when: at(2029, 5) }], at(2029, 5), quiet).takes).toEqual([]);
  });
});

describe('owning up', () => {
  const facts = [kept(2027, 31, 3), season(2027), year(2027, 17), season(2028), year(2028, 16), season(2029), year(2029, 12)];
  const state = run(facts), take = state.takes.find((t) => t.about === MAN)!;
  const item = (text: string, t?: string) => ({ text, facts: [], players: [], ...(t ? { take: t } : {}) });
  const column = (when: When, text: string, t?: string): Column => ({ when, headline: item('A week'), items: [item(text, t)] });

  it('quotes the line as it was first printed', () => {
    const columns = [column(at(2026, 3), 'Older'), column(at(2027, 0), 'Three years is a year too many.', take.id), column(at(2028, 5), 'I said it was too long.', take.id)];
    expect(ownUp(take, columns)).toEqual({ take, line: 'Three years is a year too many.', printed: at(2027, 0), right: false, years: 2 });
  });

  it('owns up to nothing that never ran, ran too late, or is still open', () => {
    expect(ownUp(take, [column(at(2027, 0), 'Something else')])).toBeNull();
    expect(ownUp(take, [column(at(2029, END), 'I always knew.', take.id)])).toBeNull();
    expect(ownUp({ ...take, settled: null }, [column(at(2027, 0), 'x', take.id)])).toBeNull();
    expect(onlyPrinted(state, []).takes).toEqual([]);
    expect(onlyPrinted(state, [column(at(2027, 0), 'x', take.id)]).takes).toEqual([take]);
  });

  it('counts his record', () => {
    expect(takeRecord([take, { ...take, settled: null }, { ...take, settled: { ...take.settled!, right: true } }])).toEqual({ right: 1, wrong: 1, open: 1 });
  });
});

describe('on real seasons', () => {
  const real = Object.entries(FACTS_FIXTURE).flatMap(([team, facts]) => [1, 2, 3, 4, 5].map((seed) => ({ team, facts, seed, takes: takesThrough(noTakes(), facts, at(2099, 0), team, seed).takes })));

  it('finds things to say, and settles some of them', () => {
    for (const r of real) expect(r.takes.length, `${r.team} ${r.seed}`).toBeGreaterThan(1);
    expect(real.flatMap((r) => r.takes).some((t) => t.settled)).toBe(true);
  });

  it('stands every take on facts from before it, and every verdict on facts from after', () => {
    for (const { facts, takes } of real) {
      const byId = new Map(facts.map((f) => [f.id, f]));
      const order = (w: When): number => w.year * 1000 + w.week;
      for (const t of takes) {
        expect(t.because.length).toBeGreaterThan(0);
        for (const id of t.because) expect(order(byId.get(id)!.when)).toBeLessThanOrEqual(order(t.made));
        if (t.about) expect(byId.get(t.because[0]!)!.players[0]).toBe(t.about);
        for (const id of t.settled?.by ?? []) expect(order(byId.get(id)!.when)).toBeGreaterThan(order(t.made));
      }
    }
  });

  it('says the same a season at a time', () => {
    for (const { team, facts, seed, takes } of real) {
      let s: TakeState = noTakes();
      for (const y of [2027, 2028, 2029, 2030]) s = takesThrough(s, facts, at(y, END), team, seed);
      expect(s.takes).toEqual(takes);
    }
  });
});
