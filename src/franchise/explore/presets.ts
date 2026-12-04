/**
 * Preset views: starting points for combing the league. Each is an ordinary saved view (data), so a player can open
 * one, change it and save his own. Thresholds here are the presets' tuning.
 */
import { VIEW_VERSION, type View } from './view';

export interface Preset { id: string; blurb: string; view: View }

const view = (name: string, o: Partial<View>): View => ({ v: VIEW_VERSION, name, columns: [], filters: [], sort: null, formulas: [], scope: 'league', ...o });

export const PRESETS: readonly Preset[] = [
  {
    id: 'all', blurb: 'Every player in the league, best first.',
    view: view('Whole league', { columns: ['pos', 'team', 'age', 'ovr', 'pot', 'height', 'weight', 'speed', 'strength', 'bestPos'], sort: { by: 'col', col: 'ovr', dir: 'desc' } }),
  },
  {
    id: 'big_fast', blurb: 'Men over 270 lb, ranked by size and speed together.',
    view: view('Biggest men who can run', {
      columns: ['pos', 'team', 'age', 'height', 'weight', 'speed', 'acceleration', 'strength', 'bestPos'],
      filters: [{ kind: 'range', col: 'weight', min: 270 }],
      sort: { by: 'blend', terms: [{ col: 'weight', weight: 1 }, { col: 'speed', weight: 1.5 }], dir: 'desc' },
    }),
  },
  {
    id: 'truckers', blurb: 'Anyone heavy and quick enough to run people over, by a truck score you can edit.',
    view: view('Trucking backs', {
      columns: ['pos', 'team', 'age', 'height', 'weight', 'speed', 'strength', 'ballSecurity', 'fitRB', 'truck'],
      filters: [{ kind: 'range', col: 'weight', min: 220 }, { kind: 'range', col: 'speed', min: 78 }],
      formulas: [{ id: 'truck', label: 'Truck', expr: 'strength * weight / 250 + speed + ballSecurity / 4' }],
      sort: { by: 'col', col: 'truck', dir: 'desc' },
    }),
  },
  {
    id: 'speedsters', blurb: 'Top-15% speed at positions that rarely use it.',
    view: view('Hidden speedsters', {
      columns: ['pos', 'team', 'age', 'speed', 'acceleration', 'agility', 'weight', 'bestPos', 'bestFit'],
      filters: [{ kind: 'set', col: 'pos', values: ['WR', 'CB', 'RB', 'S'], not: true }, { kind: 'range', col: 'speed', min: 85, scale: 'pct' }],
      sort: { by: 'col', col: 'speed', dir: 'desc' },
    }),
  },
  {
    id: 'switch', blurb: 'Players who would rate higher somewhere else once they learn it (kickers and punters left out: they swap freely).',
    view: view('Position switch candidates', {
      columns: ['pos', 'team', 'age', 'fitHere', 'learnPos', 'learnFit', 'learnGain', 'fitGain'],
      filters: [{ kind: 'range', col: 'learnGain', min: 1 }, { kind: 'set', col: 'pos', values: ['K', 'P'], not: true }],
      sort: { by: 'col', col: 'learnGain', dir: 'desc' },
    }),
  },
  {
    id: 'moves', blurb: 'Ball carriers by tackles broken with a move over their careers (sims and games): which move, how often it wins.',
    view: view('Move masters', {
      columns: ['pos', 'team', 'weight', 'mvTries', 'mvBroken', 'mvPct', 'jukeWon', 'spinWon', 'stiffArmWon', 'truckWon', 'hurdleWon'],
      filters: [{ kind: 'range', col: 'mvTries', min: 1 }],
      sort: { by: 'col', col: 'mvBroken', dir: 'desc' },
    }),
  },
  {
    id: 'move_stoppers', blurb: 'Defenders by the carrier moves they stopped (and the ones that beat them).',
    view: view('Move stoppers', {
      columns: ['pos', 'team', 'weight', 'tackling', 'mvStopped', 'mvBeaten', 'mvStopPct'],
      filters: [{ kind: 'range', col: 'mvStopped', min: 1 }],
      sort: { by: 'col', col: 'mvStopped', dir: 'desc' },
    }),
  },
  {
    id: 'veterans', blurb: 'Good players 29 and up who came cheap: late picks and low salaries first.',
    view: view('Undervalued veterans', {
      columns: ['pos', 'team', 'age', 'ovr', 'draftRound', 'salary', 'yearsLeft'],
      filters: [{ kind: 'range', col: 'age', min: 29 }, { kind: 'range', col: 'ovr', min: 70, scale: 'pct' }],
      sort: { by: 'blend', terms: [{ col: 'ovr', weight: 1 }, { col: 'draftRound', weight: 0.6 }, { col: 'salary', weight: 0.8 }], dir: 'desc' },
      scope: 'position',
    }),
  },
];
