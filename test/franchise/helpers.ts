import { baselineRatings, type Player, type Position } from '../../src/franchise';

/** A plain league-average player at a position (tests only). */
export function testPlayer(position: Position, over: Partial<Player> = {}): Omit<Player, 'id'> {
  return {
    firstName: 'Test', lastName: position, position, jersey: 10, birthYear: 2000, experience: 4, heightIn: 74, weightLb: 230,
    handedness: 'R', origin: 'Test State', ratings: baselineRatings(position), potential: 70, devCurve: 'standard',
    personality: { workEthic: 50, composure: 50, leadership: 50, loyalty: 50, ambition: 50 }, traits: [], draft: null,
    injury: null, contract: null, ...over,
  };
}
