/**
 * Before kickoff: pick your team, then the opponent, from your saved teams and the made-up league. Then the game.
 */
import { generateFranchise, matchLineups, type FranchiseState } from '../../franchise';
import { generateLeague, teamName, type LeagueSpec, type TeamSpec } from '../../teams';
import { drawLogo } from '../teams/draw';
import { EDITOR } from '../teams/editor';
import { loadTeams, type KeyValue } from '../teams/store';
import { mount } from '../teams/svg';
import { appBar, hero, page, teamBandEl } from '../kit';
import { el, render } from '../ui';
import { setFaceSource } from '../faces';
import { preloadRealPlayers, runGame } from './screen';
import { exhibitionLayer } from '../sandbox/store';
import { askRules } from '../design/ask';
import { loadLibrary } from '../design/library';
import { quickDesigns } from '../design/quick_rules';

const storage = (): KeyValue | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** A team as a button: logo, name, abbreviation (`key` keeps the logo's SVG ids unique on the page). */
export function teamButton(t: TeamSpec, key: string, onClick: () => void): HTMLElement {
  const b = el('button', { className: 'team-btn', onClick });
  const logo = el('span', { className: 'team-btn-logo' });
  logo.appendChild(mount(drawLogo(t, key)));
  for (const c of [logo, el('span', { className: 'team-btn-name', text: teamName(t) }), el('span', { className: 'team-btn-abbr', text: t.abbreviation })]) b.appendChild(c);
  return b;
}

/** Making the rosters waits until the opponent list has been drawn, ms. */
const PICK = { rostersMs: 150 };

let quickLeagueMade: LeagueSpec | null = null;
/** The league behind quick games: always the same one, so it is made once (each picking screen used to make it again). Read only. */
export function quickLeague(): LeagueSpec {
  return (quickLeagueMade ??= generateLeague(EDITOR.leagueSeed));
}

/** Every team you can play as or against: yours first, then the league's. */
export function allTeams(): { mine: TeamSpec[]; league: TeamSpec[] } {
  return { mine: loadTeams(storage()), league: quickLeague().teams };
}

function pickScreen(step: string, title: string, sub: string, skip: TeamSpec | null, onPick: (t: TeamSpec) => void, onBack: () => void): void {
  const { mine, league } = allTeams();
  const list = (teams: TeamSpec[], prefix: string) =>
    el('div', { className: 'team-list pick-list' }, teams.filter((t) => t !== skip && t.id !== skip?.id).map((t) => teamButton(t, `${prefix}-${t.id}`, () => onPick(t))));
  render(
    page(appBar({ kicker: step, title: 'Quick game', back: { label: 'Back', onClick: onBack } }), [
      hero(title, sub),
      ...(skip ? [versus(skip)] : []),
      ...(mine.length ? [el('h2', { text: 'My teams' }), list(mine, 'pm')] : []),
      el('h2', { text: 'League teams' }),
      list(league, 'pl'),
    ]),
  );
  window.scrollTo(0, 0);
}

/** The team you picked, held at the top of the opponent list. */
function versus(t: TeamSpec): HTMLElement {
  const logo = el('span', { className: 'pick-vs-logo' });
  logo.appendChild(mount(drawLogo(t, `vs-${t.id}`)));
  return el('div', { className: 'pick-vs' }, [teamBandEl(t, `vs-${t.id}`), logo, el('span', { className: 'pick-vs-txt' }, [el('span', { className: 'ui-kicker', text: 'Your team' }), el('b', { text: teamName(t) })]), el('span', { className: 'pick-vs-at', text: 'vs' })]);
}

let leagueFranchise: FranchiseState | null = null;
/** The league's teams with their generated rosters (made once; same seed as the league, so always the same players). */
export function leagueRosters(): FranchiseState {
  leagueFranchise ??= generateFranchise(EDITOR.leagueSeed, { leagueSpec: quickLeague() });
  return leagueFranchise;
}

/** Replace the league's rosters (the depth chart screen's edits), so the next game plays them. */
export function setLeagueRosters(s: FranchiseState): void {
  leagueFranchise = s;
}

/** Asked before a quick game is left part-way (Leave was one tap, and the game was gone). */
const LEAVE_QUICK = 'Leave the game? Quick games aren’t saved, so this one ends here.';

/** Pick both teams, then play. League teams field their rosters (ratings, names, numbers); your own teams play neutral. `onExit` goes back to the menu. */
export function startGameFlow(onExit: () => void): void {
  // The real players load while the teams are picked (src/client/game/screen.ts).
  preloadRealPlayers();
  pickScreen('Step 1 of 2', 'Pick your team', 'You call the plays on both sides of the ball.', null, (home) => {
    pickScreen('Step 2 of 2', 'Pick the opponent', 'Any team but yours. Kickoff follows.', home, (away) => {
      // Bent rules are listed and asked about first; closing the question stays on this screen.
      void askRules(storage()).then((rules) => {
        if (!rules) return;
        // Quick play has no portraits: clear a franchise's face source, whose player ids would name other people here.
        setFaceSource(null);
        const bent = rules === 'adjusted' ? { layer: exhibitionLayer(storage()) } : {};
        // Your library's plays that are legal under the rules picked go in your play picker.
        runGame(home, away, onExit, { lineups: matchLineups(leagueRosters(), home.id, away.id), ...bent, designs: quickDesigns(storage(), bent.layer), defenses: loadLibrary(storage()).defenses, clocked: true, leaveWarning: () => LEAVE_QUICK });
      });
    }, () => startGameFlow(onExit));
    // The league's players are made while you look for an opponent, not on the tap that starts the game.
    setTimeout(leagueRosters, PICK.rostersMs);
  }, onExit);
}
