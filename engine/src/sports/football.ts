import type { SportConfig } from '../config/sport';

export const FOOTBALL: SportConfig = {
  id: 'football',
  label: 'Football',
  field: { widthYds: 53.3, lengthYds: 100, endZoneYds: 10 },
  los: { offenseConfinedPresnap: true, defenseConfinedPresnap: true, oneWayAfterSnap: true },
  outcomes: [
    { id: 'catch', label: 'Catch' },
    { id: 'incomplete', label: 'Incomplete' },
    { id: 'interception', label: 'Interception' },
    { id: 'touchdown', label: 'Touchdown' },
  ],
  outcomeMapping: {
    byKind: { receiverWins: 'catch', defenderWins: 'interception', noContest: 'incomplete', tipped: 'incomplete' },
    receiverWinsInGoal: 'touchdown',
  },
  scoring: { touchdown: 6 },
  conversion: {
    mode: 'tiered',
    tiered: [
      { points: 1, yardsToGoal: 2 },
      { points: 2, yardsToGoal: 5 },
      { points: 3, yardsToGoal: 10 },
    ],
    single: { points: 2, yardsToGoal: 2 },
  },
  series: { downsPerSeries: 4, yardsForFirstDown: 10, startYardsToGoal: 20 },
  overrides: {},
};
