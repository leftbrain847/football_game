import { describe, expect, it } from 'vitest';
import { followWords } from '../../src/client/franchise/hub';

describe('what following a man says it does', () => {
  it('promises call-outs and kept plays only where he has plays and numbers of his own', () => {
    for (const pos of ['QB', 'RB', 'WR', 'TE', 'LB', 'CB']) expect(followWords('Jo Roe', pos)).toContain('milestones');
    for (const pos of ['OT', 'OG', 'C', 'K', 'P']) expect(followWords('Jo Roe', pos)).toBe('Following Jo Roe. His story is on Team.');
  });
});
