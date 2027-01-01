/** A summer on the new system with its tries shared out over threads (`practiceAhead`) ends in the same league as one worked straight through. */
import { expect, it } from 'vitest';
import { afterSeason, finishYear, newWorld, pendingJobs, playJob, practiceAhead, startYear, withResults } from '../../../src/league';
import { practiceShares } from '../../../src/league/runner';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { smallFranchise } from '../fixtures';
import { TINY } from '../stepper_fixtures';

it('the same league, threads or none', { timeout: 300_000 }, () => {
  const w0 = newWorld(smallFranchise(11), { adaptive: true }), w = applySandbox(w0, { ...sandboxOf(w0.franchise), learning: { system: 'new', matrix: { enabled: true } } });
  let j = startYear(w, TINY);
  while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  const entries = practiceShares(j, 3).flatMap((teams) => practiceAhead(j.start, j.season, j.ruled, teams, j.cfg));
  expect(entries.filter(([k]) => k.startsWith('matrix|')).length).toBeGreaterThan(100);
  const shared = afterSeason(j.start, j.season, j.ruled, j.cfg, undefined, undefined, { practice: entries });
  expect(JSON.stringify(shared)).toBe(JSON.stringify(finishYear(j).world));
});
