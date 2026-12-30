/** What a man is weighing before his deal ends, against what he then does; and the words for both (src/league/mind/stay_before.ts, stay_words.ts). */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../../src/franchise';
import { lastYearOf } from '../../../src/franchise/contracts';
import { DEFAULT_LEAGUE_SIM_CONFIG, afterSeason, franchiseOf, newSeason, newWorld, type LeagueSeason, type LeagueWorld } from '../../../src/league';
import { knownMind } from '../../../src/client/franchise/deals';
import { DEFAULT_STAY_CONFIG, STAY_REASONS, answersOf, unpackAnswer, packAnswer, type StayAnswer, type StayPoints } from '../../../src/league/mind/stay';
import { LOOK_AHEAD, previewing, stayPreview, type StayPreview } from '../../../src/league/mind/stay_before';
import { afterWords, beforeWords, shareWords } from '../../../src/league/mind/stay_words';

const ON = { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: { ...DEFAULT_STAY_CONFIG, enabled: true } };
const world = newWorld(generateFranchise(77)), team = world.franchise.league.teams[3]!.id, state = franchiseOf(world, team);
const season = newSeason(state, ON);
season.records[team]!.w = 4; season.records[team]!.l = 13;

describe('before', () => {
  const rows = stayPreview(state, team, season, () => ({}), ON);

  it('names every man whose deal ends, and nobody else', () => {
    const r = state.rosters[team]!, due = [...r.active, ...r.practice, ...r.reserve].filter((id) => lastYearOf(state.players[id]!.contract!) <= season.year);
    expect(rows.map((x) => x.player).sort()).toEqual(due.sort());
    expect(rows.length).toBeGreaterThan(5);
  });

  it('counts the games his team still has, by the week the season is in', () => {
    const at = (week: number): number => stayPreview(state, team, { ...season, week }, () => ({}), ON)[0]!.gamesLeft;
    expect(at(0)).toBe(ON.schedule.gamesPerSeason);
    expect(at(10)).toBe(season.schedule.games.filter((g) => g.week > 10 && [g.home, g.away].includes(team)).length);
    expect(at(10)).toBeLessThan(at(0));
    expect(at(ON.calendar.regularSeasonWeeks)).toBe(0);
  });

  it('gives nothing away: with other scores behind the same knowledge every row reads the same', () => {
    const other = { ...state, players: Object.fromEntries(Object.entries(state.players).map(([id, p]) => [id, { ...p, personality: { ...p.personality, workEthic: 100 - p.personality.workEthic, loyalty: 100 - p.personality.loyalty, ambition: 100 - p.personality.ambition } }])) };
    const read = () => ({ workEthic: { lo: 45, hi: 65 }, loyalty: { lo: 40, hi: 60 }, ambition: { lo: 50, hi: 80 } }), few = { ...LOOK_AHEAD, leagues: 2, summers: 5 };
    const look = (f: typeof state): StayPreview[] => { const run = previewing(f, team, season, read, ON, few); for (;;) { const x = run.next(); if (x.done) return x.value; } };
    // The whole league's work ethic moves the market a little, so only his own team's is changed here.
    const mine = new Set(rows.map((x) => x.player)), both = { ...state, players: { ...state.players, ...Object.fromEntries([...mine].map((id) => [id, other.players[id]!])) } };
    expect(look(both).map((x) => [x.player, x.facts, x.range])).toEqual(look(state).map((x) => [x.player, x.facts, x.range]));
    expect(look(both).filter((x, i) => JSON.stringify(x.odds) !== JSON.stringify(look(state)[i]!.odds)).map((x) => x.player)).toEqual([]);
  });

  it('its chances are of everything that can happen, and it reads the same each time it is opened', () => {
    for (const x of rows) { expect(x.odds.letGo + x.odds.retires).toBeLessThanOrEqual(1 + 1e-9); expect(x.odds.leaves + x.odds.noRoom).toBeLessThanOrEqual(1 + 1e-9); }
    expect(stayPreview(state, team, season, () => ({}), ON)).toEqual(rows);
  });
});

describe('a league some summers old', () => {
  // Whole years without a game played: everyone active is counted, half the league loses.
  const played = (w: LeagueWorld): LeagueSeason => {
    const s = newSeason(w.franchise, ON);
    w.franchise.league.teams.forEach((t, i) => { const r = s.records[t.id]!; r.w = i % 2 ? 13 : 4; r.l = 17 - r.w; for (const id of w.franchise.rosters[t.id]!.active) s.players[id] = { team: t.id, gp: 17, line: {} }; });
    return { ...s, week: 18 };
  };
  let w = world;
  const lived = new Map<string, { team: string; years: number }>();
  // A season on nobody's roster ends a run: a man let go who signs back a year later is new here again.
  const live = (): void => {
    const was = new Map(lived);
    lived.clear();
    for (const [t, r] of Object.entries(w.franchise.rosters)) for (const id of [...r.active, ...r.practice, ...r.reserve]) { const l = was.get(id); lived.set(id, { team: t, years: l?.team === t ? l.years + 1 : 1 }); }
  };
  const vets = new Set(Object.values(world.franchise.players).filter((p) => p.experience > 0).map((p) => p.id));
  const said: { player: string; years: number; real: number; year: number; vet: boolean }[] = [], rows: { before: StayPreview; real: number; team: string }[] = [], ahead: { before: StayPreview; asked: number | null; left: boolean }[] = [];
  for (let y = 0; y < 7; y++) {
    live();
    const s = played(w), at = franchiseOf(w, team), real = new Map([...lived].map(([id, l]) => [id, l.years]));
    const looked = y > 3 ? w.franchise.league.teams.slice(0, 6).flatMap((t) => { const f = { ...at, userTeamId: t.id }; return stayPreview(f, t.id, s, (id) => knownMind(f, id), ON).map((before) => ({ before, real: real.get(before.player)!, team: t.id })); }) : [];
    rows.push(...looked);
    w = afterSeason(w, s, ON, ON);
    for (const x of looked) { const a = answersOf(w.franchise, x.team).find((q) => q.player === x.before.player); ahead.push({ before: x.before, asked: a && a.outcome !== 'left' ? a.asked : null, left: a?.outcome === 'left' }); }
    for (const t of w.franchise.league.teams) for (const a of answersOf(w.franchise, t.id)) said.push({ player: a.player, years: a.years, real: real.get(a.player)!, year: y + 1, vet: vets.has(a.player) });
  }

  it('says a man’s seasons here as they were, before and after, and nothing where it can’t know', () => {
    const stated = rows.filter((r) => !r.before.facts.atLeast), after = said.filter((a) => a.years);
    expect(stated.length).toBeGreaterThan(30);
    expect(after.length).toBeGreaterThan(200);
    expect(stated.filter((r) => r.before.facts.years !== r.real).map((r) => [r.before.player, r.before.facts.years, r.real])).toEqual([]);
    expect(after.filter((a) => a.years !== a.real).map((a) => [a.player, a.years, a.real])).toEqual([]);
    // Long stays are among them (his career, past the moves the league keeps), and men of the league's first roster are not called new.
    expect(after.some((a) => a.years >= 5)).toBe(true);
    // A man already a pro when the league began, here ever since: how long is not known, so nothing is stated, his second year included.
    const founders = said.filter((a) => a.vet && a.real === a.year);
    expect(founders.length).toBeGreaterThan(100);
    expect(founders.filter((a) => a.years)).toEqual([]);
  });

  // Measured over whole leagues in test/realism/stay_ahead.tune.ts: about four in five land inside.
  it('shows ranges the summer lands in, and chances that come true about as often as they say', () => {
    const priced = ahead.filter((x) => x.asked !== null && x.before.odds.asked), inside = priced.filter((x) => x.asked! >= x.before.odds.asked!.lo && x.asked! <= x.before.odds.asked!.hi);
    expect(priced.length).toBeGreaterThan(80);
    expect(inside.length / priced.length).toBeGreaterThan(0.68);
    // Not by being so wide that they say nothing.
    expect(priced.reduce((a, x) => a + x.before.odds.asked!.hi / x.before.odds.asked!.lo, 0) / priced.length).toBeLessThan(1.6);
    const back = (lo: number, hi: number): number[] => ahead.filter((x) => { const c = 1 - x.before.odds.letGo - x.before.odds.retires; return c >= lo && c <= hi; }).map((x) => (x.asked !== null || x.left ? 1 : 0));
    const share = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    expect(share(back(0, 0.1))).toBeLessThan(0.05);
    expect(share(back(0.9, 1))).toBeGreaterThan(0.9);
  });

  it('never quotes a price past the most any team pays', () => {
    const over = rows.filter((x) => x.before.odds.share);
    expect(over.length).toBeGreaterThan(50);
    for (const x of over) expect(x.before.odds.share!.hi).toBeLessThan(ON.stay.leaveAt + 1);
  });
});

describe('the words', () => {
  it('a share reads the way it goes', () => {
    expect(shareWords({ lo: 0.2, hi: 0.4 })).toBeNull();
    expect(shareWords({ lo: 5.2, hi: 5.4 })).toBe('5% more');
    expect(shareWords({ lo: -8, hi: -3 })).toBe('3% to 8% less');
    expect(shareWords({ lo: 0, hi: 6 })).toBe('up to 6% more');
    expect(shareWords({ lo: -4, hi: 6 })).toBe('4% less to 6% more');
  });

  const preview: StayPreview = {
    player: 'p', facts: { years: 1, atLeast: false, won: 4, lost: 13, tied: 0, starts: false, wouldStart: true, age: 27, pct: 0.7 }, staff: 'wants', gamesLeft: 6, open: true, blind: false,
    odds: { retires: 0, letGo: 0.02, leaves: 0.3, noRoom: 0, asked: { lo: 8400, hi: 9200 }, share: { lo: 5, hi: 12 } },
    range: { points: { years: { lo: 4, hi: 6 }, record: { lo: 3, hi: 5 }, late: { lo: 0, hi: 0 }, job: { lo: 5, hi: 8 }, money: { lo: -2, hi: 2 }, star: { lo: 0, hi: 0 } }, total: { lo: 5, hi: 15 }, leaves: 'maybe' },
  };
  it('before: his price, the reasons largest first with their sizes, and what would change it', () => {
    const w = beforeWords(preview);
    expect(w.headline).toBe('Might leave. Would ask $8.4M to $9.2M a season');
    expect(w.lines.map((l) => l.text)).toEqual(['Sits here, and would start on most teams: 5% to 8% more', 'Has only been here a season: 4% to 6% more', 'Your record is 4-13: 3% to 5% more', 'How much money matters to him: 2% less to 2% more']);
    expect(w.act).toBe('If he is your starter when the season ends, 5% to 8% comes off what he asks.');
    // `age` is his age in the new deal's first season.
    const late = beforeWords({ ...preview, facts: { ...preview.facts, age: 32 }, range: { ...preview.range, points: { ...preview.range.points, late: { lo: 2, hi: 3 } } } });
    expect(late.lines.map((l) => l.text)).toContain('He will be 32, with few seasons left to win: 2% to 3% more');
    // Nothing about winning once the games that count are played, and nothing to do once the season is over.
    const noJob = { ...preview, range: { ...preview.range, points: { ...preview.range.points, job: { lo: 0, hi: 0 } } } };
    expect(beforeWords(noJob).act).toBe('Every win brings his price down.');
    expect(beforeWords({ ...noJob, gamesLeft: 0 }).act).toBe('You can still trade him before the season ends.');
    expect(beforeWords({ ...preview, gamesLeft: 0, open: false }).act).toBeNull();
const odds = (o: Partial<StayPreview['odds']>, more: Partial<StayPreview> = {}) => beforeWords({ ...preview, ...more, odds: { ...preview.odds, leaves: 0, ...o } });
    expect(odds({ letGo: 1, asked: null }, { staff: 'tooOld' })).toMatchObject({ headline: 'Will likely be let go', likely: false, lines: [], act: null, staff: 'Your staff lets men go once they are past 33.' });
    expect(odds({}).headline).toBe('Would ask $8.4M to $9.2M a season');
    expect(odds({ letGo: 0.4 })).toMatchObject({ headline: 'Might be let go. Would ask $8.4M to $9.2M a season', likely: true });
    expect(odds({ retires: 0.3, letGo: 0.3, leaves: 0.2 })).toMatchObject({ headline: 'Might retire, be let go or leave. Would ask $8.4M to $9.2M a season', likely: false });
    expect(odds({ leaves: 0.9, asked: null }).headline).toBe('Will likely leave');
    expect(odds({ retires: 0.9, letGo: 0.1, asked: null }).headline).toBe('Will likely retire');
  });

  it('after: what he did, and shares that are the ones he acted on', () => {
    const points: StayPoints = { years: -11.2, record: 3.1, late: 0, job: 0, money: 2.4, star: 0 };
    const a: StayAnswer = { player: 'p', team: 't', outcome: 'signed', market: 10000, asked: 9430, years: 7, points };
    expect(unpackAnswer(packAnswer(a))).toEqual(a);
    expect(afterWords(a)).toEqual({ headline: 'Stayed for $9.4M a season, 6% less than the market', lines: [{ reason: 'years', text: '7 seasons here: 11% less' }, { reason: 'record', text: 'Your losing season: 3% more' }, { reason: 'money', text: 'Ambitious about money: 2% more' }] });
    const gone = afterWords({ ...a, outcome: 'left', years: 3, points: { ...points, years: 9, job: 10 } });
    expect(gone.lines[1]!.text).toBe('3 seasons here: 9% more');
    expect(gone.headline).toBe(`Left. He wanted 25% over the market to stay, and no team pays more than ${DEFAULT_STAY_CONFIG.leaveAt}%`);
    expect(STAY_REASONS.length).toBe(6);
  });
});
