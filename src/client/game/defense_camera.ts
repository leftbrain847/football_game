/**
 * The defense camera options' storage and their Off / On rows (src/game/defense_camera.ts): Behind the defense in the
 * pause menu on your defense and in the ⚙ sheet, My player in the ⚙ sheet (and on the camera button on defense).
 */
import { DEFENSE_CAMERA, parseOnOff } from '../../game/defense_camera';
import { el } from '../ui';
import type { KeyValue } from '../teams/store';

export const DEFENSE_CAMERA_CHOICE = {
  flip: { key: 'football-game.camera-behind-defense.v1', default: DEFENSE_CAMERA.flip.default, heading: 'Behind the defense', note: 'When you play defense, the camera stands behind your defense and looks at the offense.' },
  player: { key: 'football-game.camera-my-player.v1', default: DEFENSE_CAMERA.player.default, heading: 'My player on defense', note: 'When you play defense, a tight camera stays on the man you control. Also on the camera button while you defend.' },
};
export type DefenseCameraOption = keyof typeof DEFENSE_CAMERA_CHOICE;
const LABELS = { off: 'Off', on: 'On' };

export function loadDefenseCamera(store: KeyValue | null, o: DefenseCameraOption): boolean {
  const c = DEFENSE_CAMERA_CHOICE[o];
  try { return parseOnOff(store?.getItem(c.key) ?? null, c.default); } catch { return c.default; }
}

export function saveDefenseCamera(store: KeyValue | null, o: DefenseCameraOption, on: boolean): void {
  try { store?.setItem(DEFENSE_CAMERA_CHOICE[o].key, on ? '1' : '0'); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** One option as an Off / On row (the radar toggle's look); `paint` reads it again after another control changed it. */
export function defenseCameraRow(o: DefenseCameraOption, now: () => boolean, set: (on: boolean) => void): { row: HTMLElement; paint: () => void } {
  const c = DEFENSE_CAMERA_CHOICE[o];
  const buttons = [false, true].map((v) => {
    const b = el('button', { className: 'diff-opt', text: v ? LABELS.on : LABELS.off, onClick: () => { set(v); paint(); } });
    b.type = 'button';
    b.dataset['on'] = v ? '1' : '0';
    b.setAttribute('role', 'radio');
    return b;
  });
  const paint = () => {
    for (const b of buttons) {
      const on = (b.dataset['on'] === '1') === now();
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
    }
  };
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', c.heading);
  paint();
  return { row: el('div', { className: `diff-row diff-def-camera diff-def-${o}` }, [el('h3', { className: 'diff-label', text: c.heading }), seg, el('p', { className: 'diff-blurb', text: c.note })]), paint };
}
