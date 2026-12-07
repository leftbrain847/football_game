/**
 * Season stages on the page: the stage's league built and its regular season simmed a week at a time (a frame
 * between weeks so the page stays alive, a progress bar), then your standing as the try's result. Measured on the dev
 * box: about 8–10 s a season (8 teams, 8 games, 5-minute quarters; `DEFAULT_GAUNTLET.season`). The rules are pure in
 * src/league/gauntlet/season.ts.
 */
import { DEFAULT_GAUNTLET } from '../../league/gauntlet';
import { seasonStageGame, seasonStanding, seasonWeeks, standingLine } from '../../league/gauntlet/season';
import { draftBoard, otherFives } from '../../league/gauntlet/draft';
import { el, render } from '../ui';
import { page } from '../kit';
import { pageHeader } from '../ds/components';
import type { SeasonStageRunner } from './screen';

const S = DEFAULT_GAUNTLET.season;

/** "a" or "an" before a number said aloud: an 8, an 11, an 18, an 80; a 6, a 12. */
export function articleFor(n: number): 'a' | 'an' {
  const d = String(Math.abs(Math.trunc(n)));
  return d.startsWith('8') || (d.length % 3 === 2 && d.startsWith('11')) || (d.length % 3 === 2 && d.startsWith('18')) ? 'an' : 'a';
}

export const SEASON_STAGE_UI = {
  label: 'Sim the season ▸',
  rule: `Sim a season of ${articleFor(S.divisions * S.teamsPerDivision)} ${S.divisions * S.teamsPerDivision}-team league: finish in the top ${S.playoffTeams} to clear it.`,
  simming: (week: number, weeks: number) => `Week ${week} of ${weeks}`,
};

export const SEASON_RUNNER: SeasonStageRunner = {
  label: SEASON_STAGE_UI.label,
  rule: SEASON_STAGE_UI.rule,
  run: (g, run, stage, seed, plan, done) => {
    const others = run.draft ? otherFives(g, draftBoard(g, run.draft)) : undefined;
    const sg = seasonStageGame(g, stage, run.picks, run.spends, seed, { ...(others ? { others } : {}), plan });
    const it = seasonWeeks(sg);
    const bar = el('progress', { className: 'gauntlet-progress' });
    const line = el('p', { className: 'gauntlet-line', text: 'Kickoff…' });
    render(page(null, [pageHeader({ kicker: `${g.spec.title} · Stage ${stage.index + 1}`, title: 'Simming the season', big: true }), bar, line], 'gauntlet'));
    const step = (): void => {
      // Left the page mid-season (the nav or the browser's back): stop, and the try doesn't count.
      if (!bar.isConnected) return;
      const r = it.next();
      if (r.done) {
        const st = seasonStanding(sg, r.value);
        done({ cleared: st.made, outcome: standingLine(st), plan });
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
