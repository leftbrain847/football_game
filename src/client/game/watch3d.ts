/**
 * "Watch in 3D ▸": the button beside a logged snap's disk film (the League snap page, Play of the week, Worth a look)
 * that opens the snap on the 3D field (./replay3d.ts). Light on purpose: the replay, three.js and the players load
 * only when it's tapped (their own chunks). The host says who the teams and players are (`franchiseLook`); without
 * one, the two sides wear the play test's plain red and blue and neutral builds by each man's body.
 */
import type { FranchiseState } from '../../franchise/types';
import type { ReelPerson } from '../../game/replay_reel';
import type { Warehouse } from '../../league/playlog';
import type { TeamSpec } from '../../teams';
import { el } from '../ui';

/** What the host knows of the teams and players in a logged snap. */
export interface Watch3dLook {
  team(id: string): TeamSpec | undefined;
  person(playerId: string): ReelPerson | undefined;
}

/** A franchise's teams (their uniforms) and players (position and jersey). */
export function franchiseLook(state: () => Pick<FranchiseState, 'league' | 'players'>): Watch3dLook {
  return {
    team: (id) => state().league.teams.find((t) => t.id === id),
    person: (id) => { const p = state().players[id]; return p ? { position: p.position, jersey: p.jersey } : undefined; },
  };
}

export const WATCH_3D_WORDS = { open: 'Watch in 3D ▸', opening: 'Setting up the field…', failed: 'The 3D replay couldn\'t be set up' };

/** The button for row `row` of `wh`; `title` is the line shown over the field. */
export function watch3dButton(wh: Warehouse, row: number, look?: Watch3dLook, title?: string): HTMLButtonElement {
  const b = el('button', { className: 'ui-chip r3d-open', text: WATCH_3D_WORDS.open });
  b.addEventListener('click', () => {
    b.disabled = true;
    b.textContent = WATCH_3D_WORDS.opening;
    void Promise.all([import('../../game/replay_reel'), import('./replay3d'), import('../../league/lab/playtest')]).then(([{ replayReel }, { openReplay3d }, { playTestTeams }]) => {
      const reel = replayReel(wh, row, look ? (id) => look.person(id) : undefined);
      const [red, blue] = playTestTeams();
      const home = look?.team(reel.home) ?? red, away = look?.team(reel.away) ?? blue;
      const other = away.id === home.id ? blue : away;
      const onSaveVideo = (): void => { void import('../film/export').then(({ openVideoExport }) => openVideoExport([{ reel: () => reel, home, away: other, caption: title ?? '' }], title ?? '')); };
      openReplay3d(reel, { home, away: other, ...(title ? { title } : {}), onSaveVideo, onClose: () => { b.disabled = false; b.textContent = WATCH_3D_WORDS.open; } });
    }).catch((e: unknown) => {
      b.disabled = false;
      b.textContent = WATCH_3D_WORDS.open;
      const why = el('p', { className: 'ui-note', text: `${WATCH_3D_WORDS.failed}: ${e instanceof Error ? e.message : String(e)}` });
      b.parentNode?.insertBefore(why, b.nextSibling);
    });
  });
  return b;
}
