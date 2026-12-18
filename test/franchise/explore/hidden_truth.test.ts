import { describe, expect, it } from 'vitest';
import { baselineRatings, type Player } from '../../../src/franchise';
import { buildTable, type Known } from '../../../src/franchise/explore';
import { player, smallSource } from './fixture';

// A draft-pool prospect's development curve and traits are hidden until scouted, the same gate as personality:
// a knowledge provider that returns a range for him but no curve or traits leaves both blank. Rostered players
// (no knowledge: the provider returns null) and scouted prospects (knowledge carries them) show the truth.
describe('development curve and traits are gated by knowledge (hidden truth)', () => {
  const pool = player('pool', { position: 'WR', devCurve: 'lasting', traits: ['showman'], ratings: baselineRatings('WR') });
  const scouted = player('scouted', { position: 'WR', devCurve: 'early', traits: ['iron_man'], ratings: baselineRatings('WR') });
  const rostered = player('rostered', { position: 'WR', devCurve: 'late', traits: ['mentor'], ratings: baselineRatings('WR') });

  const knowledge = (p: Player): Known | null => {
    if (p.id === 'pool') return { ratings: {}, potential: { lo: 60, hi: 70 } };
    if (p.id === 'scouted') return { ratings: {}, potential: { lo: 60, hi: 70 }, devCurve: 'early', traits: ['iron_man'] };
    return null;
  };
  const table = buildTable(smallSource([pool, scouted, rostered], { knowledge }));
  const row = (id: string): number => table.rowOf.get(id)!;

  it('an unscouted pool prospect has no development curve and no traits (blank text, not the truth)', () => {
    expect(table.text.get('dev')![row('pool')]).toBe('');
    expect(table.text.get('traits')![row('pool')]).toBe('');
  });

  it('a scouted prospect shows his development curve and traits', () => {
    expect(table.text.get('dev')![row('scouted')]).toBe('early');
    expect(table.text.get('traits')![row('scouted')]).toBe('Iron man');
  });

  it('a rostered player (no knowledge) shows his development curve and traits', () => {
    expect(table.text.get('dev')![row('rostered')]).toBe('late');
    expect(table.text.get('traits')![row('rostered')]).toBe('Mentor');
  });
});
