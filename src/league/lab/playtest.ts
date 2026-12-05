/**
 * The play test before the draft: Red against Blue, two made-up neutral teams of average men (every man his
 * position's league-average starter, as in the lab) in plain red and plain blue, whatever uniform set the screen
 * picks. The game screen plays them under the league's pending rules (the setup's `layer`). Pure.
 */
import { POSITION_SPECS, type TeamLineup } from '../../franchise';
import { newTeam, type TeamSpec } from '../../teams';
import { DEFAULT_LAB_CONFIG } from './config';
import { labLineup } from './index';

export const PLAY_TEST = {
  red: { id: 'lab_red', city: 'Red', nickname: 'Team', abbreviation: 'RED', primary: '#c8102e', secondary: '#7a0a1c' },
  blue: { id: 'lab_blue', city: 'Blue', nickname: 'Team', abbreviation: 'BLU', primary: '#1d4fbf', secondary: '#0c2a6e' },
  light: '#f4f4f4',
  dark: '#14161a',
};

function team(t: typeof PLAY_TEST.red): TeamSpec {
  const base = newTeam({
    id: t.id, city: t.city, nickname: t.nickname, abbreviation: t.abbreviation,
    'palette.primary': t.primary, 'palette.secondary': t.secondary, 'palette.accent': t.secondary, 'palette.light': PLAY_TEST.light, 'palette.dark': PLAY_TEST.dark,
  });
  // Plain: every set is the home one (the team's colour), so Red is red and Blue is blue home or away.
  const home = base.uniforms.home;
  return { ...base, uniforms: { home, away: home, alternate: home } };
}

/** The two teams. */
export const playTestTeams = (): [TeamSpec, TeamSpec] => [team(PLAY_TEST.red), team(PLAY_TEST.blue)];

/** A side of average men with names of its colour and its own numbers (no two men on a team share one). */
export function playTestLineup(teamId: string, name: string): TeamLineup {
  const l = labLineup(teamId, DEFAULT_LAB_CONFIG), used = new Set<number>();
  const slots = {} as TeamLineup['slots'], seen = new Map<string, TeamLineup['pool'][number]>();
  for (const [s, men] of Object.entries(l.slots) as [keyof TeamLineup['slots'], TeamLineup['pool']][]) {
    slots[s] = men.map((p) => {
      const ranges = POSITION_SPECS[p.position].numbers;
      let jersey = 0;
      for (const [lo, hi] of ranges) { for (let n = lo; n <= hi && !jersey; n++) if (!used.has(n)) jersey = n; if (jersey) break; }
      used.add(jersey);
      const m = { ...p, id: `${teamId}-${p.id}`, firstName: name, jersey };
      seen.set(p.id, m);
      return m;
    });
  }
  return { teamId, slots, pool: l.pool.map((p) => seen.get(p.id)!) };
}

/** Red and Blue, lined up. */
export const playTestLineups = (): readonly [TeamLineup, TeamLineup] => [playTestLineup(PLAY_TEST.red.id, 'Red'), playTestLineup(PLAY_TEST.blue.id, 'Blue')];
