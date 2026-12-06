/**
 * Season stages on the page: the stage's league built and its regular season simmed a week at a time (a frame
 * between weeks so the page stays alive, a progress bar), then your standing as the try's result. Measured on the dev
 * box: about 4 s a season (8 teams, 6 games, 1-minute quarters; `DEFAULT_GAUNTLET.season`). The rules are pure in
 * src/league/gauntlet/season.ts.
 */
import { DEFAULT_GAUNTLET } from '../../league/gauntlet';
import { seasonStageGame, seasonStanding, seasonWeeks, standingLine } from '../../league/gauntlet/season';
import { el, render } from '../ui';
import { page } from '../kit';
import { pageHeader } from '../ds/components';
import type { SeasonStageRunner } from './screen';

const S = DEFAULT_GAUNTLET.season;

export const SEASON_STAGE_UI = {
  label: 'Sim the season ▸',
  rule: `Sim a season of a ${S.divisions * S.teamsPerDivision}-team league: finish in the top ${S.playoffTeams} to clear it.`,
  simming: (week: number, weeks: number) => `Week ${week} of ${weeks}`,
};

export const SEASON_RUNNER: SeasonStageRunner = {
  label: SEASON_STAGE_UI.label,
  rule: SEASON_STAGE_UI.rule,
  run: (g, run, stage, seed, done) => {
    const sg = seasonStageGame(g, stage, run.picks, run.spends, seed);
    const it = seasonWeeks(sg);
    const bar = el('progress', { className: 'gauntlet-progress' });
    const line = el('p', { className: 'gauntlet-line', text: 'Kickoff…' });
    render(page(null, [pageHeader({ kicker: `${g.spec.title} · Stage ${stage.index + 1}`, title: 'Simming the season', big: true }), bar, line], 'gauntlet'));
    const step = (): void => {
      const r = it.next();
      if (r.done) {
        const st = seasonStanding(sg, r.value);
        done({ cleared: st.made, outcome: standingLine(st) });
        return;
      }
      bar.max = r.value.weeks;
      bar.value = r.value.week;
      line.textContent = SEASON_STAGE_UI.simming(r.value.week, r.value.weeks);
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  },
};
