/** What a man is weighing before his deal ends, against what he then does; and the words for both (src/league/mind/stay_before.ts, stay_words.ts). */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../../src/franchise';
import { lastYearOf } from '../../../src/franchise/contracts';
import { DEFAULT_LEAGUE_SIM_CONFIG, afterSeason, franchiseOf, newSeason, newWorld, type LeagueSeason, type LeagueWorld } from '../../../src/league';
import { expireContracts } from '../../../src/league/cap';
import { DEFAULT_STAY_CONFIG, STAY_REASONS, answersOf, stayFacts, unpackAnswer, packAnswer, type StayAnswer, type StayPoints } from '../../../src/league/mind/stay';
import { stayPreview, type StayPreview } from '../../../src/league/mind/stay_before';
import { afterWords, beforeWords, shareWords } from '../../../src/league/mind/stay_words';

const ON = { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: { ...DEFAULT_STAY_CONFIG, enabled: true } };
const world = newWorld(generateFranchise(77)), team = world.franchise.league.teams[3]!.id, state = franchiseOf(world, team);
const season = newSeason(state, ON);
season.records[team]!.w = 4; season.records[team]!.l = 13;
const exact = (id: string) => { const m = state.players[id]!.personality; return { loyalty: { lo: m.loyalty, hi: m.loyalty }, ambition: { lo: m.ambition, hi: m.ambition } }; };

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

  it('knowing him exactly, it says what he does if the summer came today', () => {
    const facts = stayFacts({ franchise: world.franchise, careers: world.careers, ledger: world.ledger, season: season.year, records: season.records, starters: ON.trades.starters }, season.year + 1);
    const did = new Map(expireContracts(world.franchise, season.year + 1, ON.contracts, undefined, undefined, { cfg: ON.stay, facts }).answers!.filter((a) => a.team === team).map((a) => [a.player, a]));
    const known = stayPreview(state, team, season, exact, ON), wanted = known.filter((p) => p.staff === 'wants' || p.staff === 'noRoom');
    expect(wanted.map((p) => p.player).sort()).toEqual([...did.keys()].sort());
    for (const p of wanted) {
      const a = did.get(p.player)!;
      expect(p.market, p.player).toBe(a.market);
      expect(p.asked, p.player).toEqual({ lo: a.asked, hi: a.asked });
      expect(p.range.leaves, p.player).toBe(a.outcome === 'left' ? 'yes' : 'no');
    }
  });

  it('gives nothing away: with other scores behind the same knowledge every row reads the same', () => {
    const other = { ...state, players: Object.fromEntries(Object.entries(state.players).map(([id, p]) => [id, { ...p, personality: { ...p.personality, loyalty: 100 - p.personality.loyalty, ambition: 100 - p.personality.ambition } }])) };
    const read = () => ({ loyalty: { lo: 40, hi: 60 }, ambition: { lo: 50, hi: 80 } });
    expect(stayPreview(other, team, season, read, ON)).toEqual(stayPreview(state, team, season, read, ON));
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
  const said: { player: string; years: number; real: number; year: number; vet: boolean }[] = [], rows: { before: StayPreview; real: number }[] = [];
  for (let y = 0; y < 7; y++) {
    live();
    const s = played(w), at = franchiseOf(w, team), real = new Map([...lived].map(([id, l]) => [id, l.years]));
    if (y > 3) for (const t of w.franchise.league.teams.slice(0, 8)) for (const before of stayPreview({ ...at, userTeamId: t.id }, t.id, s, () => ({}), ON)) rows.push({ before, real: real.get(before.player)! });
    w = afterSeason(w, s, ON, ON);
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

  it('never quotes a price past the most any team pays', () => {
    const maybe = rows.filter((r) => r.before.range.leaves === 'maybe');
    expect(maybe.length).toBeGreaterThan(5);
    for (const r of maybe) expect(r.before.asked.hi / r.before.market).toBeLessThan(1 + ON.stay.leaveAt / 100 + 0.01);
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
    player: 'p', facts: { years: 1, atLeast: false, won: 4, lost: 13, tied: 0, starts: false, wouldStart: true, age: 27, pct: 0.7 }, market: 8000, asked: { lo: 8400, hi: 9200 }, staff: 'wants', gamesLeft: 6, open: true, summers: { signed: 0.72, left: 0.08, noRoom: 0, gone: 0.2, retired: 0, asked: { lo: 6100, hi: 9800 } },
    range: { points: { years: { lo: 4, hi: 6 }, record: { lo: 3, hi: 5 }, late: { lo: 0, hi: 0 }, job: { lo: 5, hi: 8 }, money: { lo: -2, hi: 2 }, star: { lo: 0, hi: 0 } }, total: { lo: 5, hi: 15 }, leaves: 'maybe' },
  };
  it('before: his price, the reasons largest first with their sizes, and what would change it', () => {
    const w = beforeWords(preview);
    expect(w.headline).toBe('Stays in about 7 of 10 summers. Would ask $6.1M to $9.8M a season');
    expect(w.else).toBe('In about 2 of 10, your staff lets him go. In about 1 of 10, he wants more than any team pays, and leaves.');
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
    expect(beforeWords({ ...preview, staff: 'tooOld', summers: { signed: 0, left: 0, noRoom: 0, gone: 1, retired: 0, asked: null } })).toMatchObject({ headline: 'Will be let go', lines: [], act: null, staff: 'Your staff lets men go once they are past 33.' });
  });

  it('sure either way, or neither: said as often as it happened', () => {
    const say = (signed: number, left: number, gone: number, retired = 0): [string, string | null] => { const w = beforeWords({ ...preview, summers: { signed, left, noRoom: 0, gone, retired, asked: signed + left >= 0.36 ? { lo: 6100, hi: 9800 } : null } }); return [w.headline, w.else]; };
    expect(say(1, 0, 0)).toEqual(['Very likely stays, for $6.1M to $9.8M a season', null]);
    expect(say(0, 0, 1)).toEqual(['Will very likely be let go', null]);
    expect(say(0, 1, 0)).toEqual(['Will very likely leave', null]);
    expect(say(0.04, 0.76, 0.2)).toEqual(['Hardly ever stays. Would ask $6.1M to $9.8M a season', 'In about 8 of 10, he wants more than any team pays, and leaves. In about 2 of 10, your staff lets him go.']);
    // Too seldom asked for a price; and a man who retires was not let go.
    expect(say(0.2, 0, 0.28, 0.52)).toEqual(['Stays in about 2 of 10 summers', 'In about 5 of 10, he retires. In about 3 of 10, your staff lets him go.']);
    expect(say(0.5, 0, 0.5)).toEqual(['Stays in about 5 of 10 summers. Would ask $6.1M to $9.8M a season', 'In about 5 of 10, your staff lets him go.']);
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
