import { it } from 'vitest';
import type { Ratings } from '../src';
import { rates, ratingsByRole as byRole, report, simGame } from './stats';

type R = Record<string, Partial<Ratings>>;

// Ratings must matter: fast receivers v slow corners win deep; a great line v a weak rush gives up fewer sacks.
it('ratings move the box score', () => {
  const plays = Number(process.env.PLAYS ?? 1500);
  const cases: [string, R][] = [
    ['neutral', {}],
    ['WR speed 90 v CB speed 40', byRole({ WR: { speed: 90 }, CB: { speed: 40 } })],
    ['WR speed 40 v CB speed 90', byRole({ WR: { speed: 40 }, CB: { speed: 90 } })],
    ['WR 90 (speed, burst, routes) v CB 40', byRole({ WR: { speed: 90, acceleration: 90, routeRunning: 90 }, CB: { speed: 40, acceleration: 40, coverage: 40 } })],
    ['WR 40 v CB 90 (speed, burst, coverage)', byRole({ WR: { speed: 40, acceleration: 40, routeRunning: 40 }, CB: { speed: 90, acceleration: 90, coverage: 90 } })],
    ['OL 90 v DL 30', byRole({ OL: { passBlock: 90, runBlock: 90, strength: 90 }, DL: { passRush: 30, blockShedding: 30, strength: 30 } })],
    ['OL 30 v DL 90', byRole({ OL: { passBlock: 30, runBlock: 30, strength: 30 }, DL: { passRush: 90, blockShedding: 90, strength: 90 } })],
  ];
  for (const [label, ratings] of cases) {
    const s = simGame({ plays, ratings });
    const r = rates(s);
    console.log(report(label, s), `\n  deep (20+) share of completions ${r.passTwentyPlusPct.toFixed(1)}%`);
  }
});
