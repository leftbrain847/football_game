/** What the stand hears of a kick drawn on the field (lane KI), against the same kick told by a banner. */
import { describe, expect, it } from 'vitest';
import type { KickResult } from '../../../engine/src';
import { kickHeard } from '../../../src/game/feel/crowd';
import { kickToHear } from '../../../src/game/next/ki_sound';

const kick = (k: Partial<KickResult>): KickResult => ({ kind: 'fieldGoal', team: 0, good: true, blocked: false, distanceYds: 40, returnYds: 0, touchback: false, returnTd: false, points: 3, scoredBy: 0, ...k });
const heard = (k: Partial<KickResult>) => { const r = kickToHear(kick(k)); return r && kickHeard(r, 0); };
const told = (offense: 0 | 1, playId: string, headline: string, detail = '') => kickHeard({ offense, playId, headline, detail }, 0);

describe('a drawn kick', () => {
  it('sounds as its banner did', () => {
    for (const team of [0, 1] as const) {
      expect(heard({ team })).toEqual(told(team, 'fieldGoal', 'Field goal good'));
      expect(heard({ team, good: false })).toEqual(told(team, 'fieldGoal', 'Field goal no good'));
      expect(heard({ team, kind: 'extraPoint' })).toEqual(told(team, 'extraPoint', 'Extra point good'));
      expect(heard({ team, kind: 'extraPoint', good: false, blocked: true })).toEqual(told(team, 'extraPoint', 'Extra point blocked'));
      expect(heard({ team, kind: 'punt' })).toEqual(told(team, 'punt', 'Punt', '44 yards'));
      expect(heard({ team, kind: 'punt', good: false, blocked: true })).toEqual(told(team, 'punt', 'Punt blocked'));
      expect(heard({ team, kind: 'punt', returnTd: true })).toEqual(told(team, 'punt', 'Punt', '44 yards, returned for a touchdown'));
    }
    expect(heard({ team: 0 })!.reaction).not.toEqual(heard({ team: 0, good: false })!.reaction);
  });
  it('a kickoff is not one of them', () => expect(heard({ kind: 'kickoff' })).toBeNull());
});
