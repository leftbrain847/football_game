import { describe, expect, it } from 'vitest';
import { TRAITS, baselineRatings, draftKnowledge, draftOf, generateFranchise, startFranchise, type Player } from '../../../src/franchise';
import { buildTable, sourceFromFranchise, type Known } from '../../../src/franchise/explore';
import { player, smallSource } from './fixture';

// A draft-pool prospect's development curve and traits are hidden until scouted: for pool prospects the table shows
// them only where the Known from the knowledge provider carries them. (Personality is hidden for rostered players
// too when no provider carries it; curve and traits are not: a rostered player with no provider shows the truth.)

describe('development curve and traits are gated by knowledge (hidden truth)', () => {
  const pool = player('pool', { position: 'WR', devCurve: 'lasting', traits: ['showman'], ratings: baselineRatings('WR') });
  const scouted = player('scouted', { position: 'WR', devCurve: 'early', traits: ['iron_man'], ratings: baselineRatings('WR') });
  const rostered = player('rostered', { position: 'WR', devCurve: 'late', traits: ['mentor'], ratings: baselineRatings('WR') });

  // The scouted provider carries a curve and traits that differ from the truth: the table must show the provider's.
  const knowledge = (p: Player): Known | null => {
    if (p.id === 'pool') return { ratings: {}, potential: { lo: 60, hi: 70 } };
    if (p.id === 'scouted') return { ratings: {}, potential: { lo: 60, hi: 70 }, devCurve: 'late', traits: ['quiet_pro'] };
    return null;
  };
  const table = buildTable(smallSource([pool, scouted, rostered], { knowledge }));
  const row = (id: string): number => table.rowOf.get(id)!;

  it('an unscouted pool prospect has no development curve and no traits (blank text, not the truth)', () => {
    expect(table.text.get('dev')![row('pool')]).toBe('');
    expect(table.text.get('traits')![row('pool')]).toBe('');
  });

  it('a scouted prospect shows the knowledge\'s curve and traits, not the truth', () => {
    expect(table.text.get('dev')![row('scouted')]).toBe('late');
    expect(table.text.get('traits')![row('scouted')]).toBe('Quiet pro');
  });

  it('a rostered player (no knowledge) shows his development curve and traits', () => {
    expect(table.text.get('dev')![row('rostered')]).toBe('late');
    expect(table.text.get('traits')![row('rostered')]).toBe('Mentor');
  });
});

// The real path: a rookie draft's pool through draftKnowledge (draft/known.ts), as the draft room builds its table.
describe('draft room: a rookie pool prospect shows no development curve or traits', () => {
  const ME_SEED = 41;
  const BASE = generateFranchise(ME_SEED, { year: 2026 });
  const ME = BASE.league.teams[3]!.id;
  const PRE = startFranchise(ME_SEED, 'pre_draft', { year: 2026, userTeamId: ME });
  const pool = draftOf(PRE)!.pool;
  const table = buildTable({ ...sourceFromFranchise(PRE, { knowledge: draftKnowledge(PRE) }), players: pool.map((id) => PRE.players[id]!) });
  const vet = PRE.rosters[ME]!.active[0]!;

  it('every pool row has blank development curve and traits', () => {
    expect(pool.length).toBeGreaterThan(20);
    for (let r = 0; r < table.n; r++) {
      expect(table.text.get('dev')![r]).toBe('');
      expect(table.text.get('traits')![r]).toBe('');
    }
  });

  it('the pool has truth to hide (some prospects carry traits)', () => {
    expect(pool.some((id) => PRE.players[id]!.traits.length > 0)).toBe(true);
  });

  it('a veteran on the roster still shows his true development curve and traits', () => {
    const v = PRE.players[vet]!;
    const vt = buildTable({ ...sourceFromFranchise(PRE, { knowledge: draftKnowledge(PRE) }), players: [v] });
    expect(vt.text.get('dev')![0]).toBe(v.devCurve);
    expect(vt.text.get('traits')![0]).toBe(v.traits.map((t) => TRAITS[t].label).join(', '));
  });
});
