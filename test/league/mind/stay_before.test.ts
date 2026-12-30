/** What a man is weighing before his deal ends, against what he then does; and the words for both (src/league/mind/stay_before.ts, stay_words.ts). */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../../src/franchise';
import { lastYearOf } from '../../../src/franchise/contracts';
import { DEFAULT_LEAGUE_SIM_CONFIG, franchiseOf, newSeason, newWorld } from '../../../src/league';
import { expireContracts } from '../../../src/league/cap';
import { DEFAULT_STAY_CONFIG, STAY_REASONS, stayFacts, unpackAnswer, packAnswer, type StayAnswer, type StayPoints } from '../../../src/league/mind/stay';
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

describe('the words', () => {
  it('a share reads the way it goes', () => {
    expect(shareWords({ lo: 0.2, hi: 0.4 })).toBeNull();
    expect(shareWords({ lo: 5.2, hi: 5.4 })).toBe('5% more');
    expect(shareWords({ lo: -8, hi: -3 })).toBe('3% to 8% less');
    expect(shareWords({ lo: 0, hi: 6 })).toBe('up to 6% more');
    expect(shareWords({ lo: -4, hi: 6 })).toBe('4% less to 6% more');
  });

  const preview: StayPreview = {
    player: 'p', facts: { years: 1, atLeast: false, won: 4, lost: 13, tied: 0, starts: false, wouldStart: true, age: 27, pct: 0.7 }, market: 8000, asked: { lo: 8400, hi: 9200 }, staff: 'wants',
    range: { points: { years: { lo: 4, hi: 6 }, record: { lo: 3, hi: 5 }, late: { lo: 0, hi: 0 }, job: { lo: 5, hi: 8 }, money: { lo: -2, hi: 2 }, star: { lo: 0, hi: 0 } }, total: { lo: 5, hi: 15 }, leaves: 'maybe' },
  };
  it('before: his price, the reasons largest first with their sizes, and what would change it', () => {
    const w = beforeWords(preview);
    expect(w.headline).toBe('Might leave. If not, would ask $8.4M to $9.2M a season');
    expect(w.lines.map((l) => l.text)).toEqual(['Sits here, and would start on most teams: 5% to 8% more', 'Has only been here a season: 4% to 6% more', 'Your record is 4-13: 3% to 5% more', 'How much money matters to him: 2% less to 2% more']);
    expect(w.act).toBe('Starting him takes 5% to 8% off what he asks.');
    expect(beforeWords({ ...preview, staff: 'tooOld' })).toMatchObject({ headline: 'Will be let go', lines: [], act: null, staff: 'Your staff lets men go once they are past 33.' });
  });

  it('after: what he did, and shares that are the ones he acted on', () => {
    const points: StayPoints = { years: -11.2, record: 3.1, late: 0, job: 0, money: 2.4, star: 0 };
    const a: StayAnswer = { player: 'p', team: 't', outcome: 'signed', market: 10000, asked: 9430, points };
    expect(unpackAnswer(packAnswer(a))).toEqual(a);
    expect(afterWords(a)).toEqual({ headline: 'Stayed for $9.4M a season, 6% less than the market', lines: [{ reason: 'years', text: 'His years here: 11% less' }, { reason: 'record', text: 'Your losing season: 3% more' }, { reason: 'money', text: 'Ambitious about money: 2% more' }] });
    const gone = afterWords({ ...a, outcome: 'left', points: { ...points, years: 9, job: 10 } });
    expect(gone.headline).toBe('Left. He wanted 25% over the market to stay, and no team pays more than 15%');
    expect(STAY_REASONS.length).toBe(6);
  });
});
