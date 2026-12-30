import { describe, expect, it } from 'vitest';
import { DEFAULT_FACTS_CONFIG } from '../../../src/league/writer/facts_config';
import { inOrder } from '../../../src/league/writer/facts';
import { FACTS_FIXTURE } from './facts_fixture';

describe('the sample facts', () => {
  it('are three whole seasons of each team, in order, of kinds the finder makes', () => {
    for (const [team, facts] of Object.entries(FACTS_FIXTURE)) {
      expect(facts.every((f) => f.team === team && f.kind in DEFAULT_FACTS_CONFIG.base)).toBe(true);
      expect(facts.filter((f) => f.kind === 'season').map((f) => f.when.year)).toEqual([2027, 2028, 2029]);
      expect(inOrder(facts)).toEqual(facts);
    }
  });
});
