import type { SportConfig } from '../config/sport';

export const FOOTBALL: SportConfig = {
  id: 'football',
  label: 'Football',
  // 160 ft wide; hashes 18 ft 6 in apart (pro).
  field: { widthYds: 53.33, lengthYds: 100, endZoneYds: 10, hashFromCenterYds: 3.08 },
  los: { offenseConfinedPresnap: true, defenseConfinedPresnap: true, oneWayAfterSnap: true },
  outcomes: [
    { id: 'catch', label: 'Catch' },
    { id: 'incomplete', label: 'Incomplete' },
    { id: 'interception', label: 'Interception' },
    { id: 'touchdown', label: 'Touchdown' },
    { id: 'sack', label: 'Sack' },
    { id: 'run', label: 'Run' },
    { id: 'fumble', label: 'Fumble lost' },
  ],
  outcomeMapping: {
    byKind: { receiverWins: 'catch', defenderWins: 'interception', noContest: 'incomplete', tipped: 'incomplete', sack: 'sack', run: 'run', fumbleLost: 'fumble' },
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
  series: { downsPerSeries: 4, yardsForFirstDown: 10, startYardsToGoal: 75, kickoffYardsToGoal: 75, touchbackYardsToGoal: 80, safetyPoints: 2 },
  overrides: {},
};
