/**
 * Breaking Football (J, 2026-12-08, the Reddit entry): the Daily Gauntlet alone, as its own game. Every level bends
 * three things and asks for a first down or a touchdown; unlimited tries; your deepest level is your score. Red
 * against blue on black. A host page (the Reddit post) may set `globalThis.breaking_host` to keep scores.
 */
import { setGauntletHost, setGauntletTeams, showGauntlet, type GauntletHost } from '../src/client/gauntlet/screen';
import { showLicences } from '../src/client/licences';
import { allTeams } from '../src/client/game/pick';
import type { TeamSpec } from '../src/teams/types';
import './look.css';

export const BREAKING = {
  title: 'Breaking Football',
  teams: [
    { abbreviation: 'RED', city: 'Red', nickname: 'Red', palette: { primary: '#d7263d', secondary: '#7a0d1b', accent: '#ffffff', dark: '#1a0508', light: '#ffffff' } },
    { abbreviation: 'BLU', city: 'Blue', nickname: 'Blue', palette: { primary: '#1f5fd6', secondary: '#0b2a6b', accent: '#ffffff', dark: '#050c1f', light: '#ffffff' } },
  ],
} as const;

const recolor = (t: TeamSpec, look: (typeof BREAKING.teams)[number]): TeamSpec => ({ ...t, ...look, palette: { ...look.palette }, id: `breaking-${look.abbreviation.toLowerCase()}` });
setGauntletTeams(() => {
  const { league } = allTeams();
  return [recolor(league[0]!, BREAKING.teams[0]), recolor(league[1]!, BREAKING.teams[1])];
});
setGauntletHost({ score: (...a) => (globalThis as { breaking_host?: GauntletHost }).breaking_host?.score(...a) });
document.title = BREAKING.title;

const home = (): void => showGauntlet(home, 'breaking');
home();

// Third-party notices (three.js and the rest): one small link, always reachable.
const link = document.createElement('button');
link.textContent = 'Licences';
link.className = 'breaking-licences';
link.onclick = () => showLicences(home);
document.body.append(link);
