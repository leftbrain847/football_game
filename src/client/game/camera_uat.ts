/**
 * TEMP-UAT (J, 2026-12-13): the "Camera UAT" panel, for J to find new Wide / Tight preset values by hand. It goes once
 * he has. To delete: this file, camera_uat.css, src/game/camera_uat.ts, test/game/camera_uat.test.ts and the mount and
 * the override in screen.ts (search TEMP-UAT camera).
 *
 * A collapsible panel (closed at the start) with a zoom and a height control (coarse and fine steppers, plus a
 * slider), a live readout of the camera's position, look point, fov, preset, orientation and size, Copy values and
 * Reset. The override is session-only (not stored) and defaults to none, so play is unchanged until it is used.
 */
import './camera_uat.css';
import { el } from '../ui';
import { CAM_UAT, CAM_UAT_DEFAULT, clampTo, copyLine, readoutLines, stepValue, type CamReadout, type CamUat } from '../../game/camera_uat';

export interface CameraUatPanel {
  /** The override to apply this frame (both default: no change). */
  value(): CamUat;
  /** Every frame, with the camera as drawn; cheap while the panel is shut. */
  update(r: CamReadout): void;
}

export function mountCameraUat(parent: HTMLElement): CameraUatPanel {
  let cur: CamUat = { ...CAM_UAT_DEFAULT };
  let last: CamReadout | null = null;
  const readout = el('pre', { className: 'cu-readout', text: '' });
  const outs: Record<keyof CamUat, HTMLElement> = { zoom: el('output', { text: '' }), heightM: el('output', { text: '' }) };
  const sliders: Partial<Record<keyof CamUat, HTMLInputElement>> = {};
  const show = (): void => {
    outs.zoom.textContent = `x${cur.zoom.toFixed(2)}`;
    outs.heightM.textContent = `${cur.heightM.toFixed(1)} m`;
    for (const k of ['zoom', 'heightM'] as const) { const s = sliders[k]; if (s) s.value = String(cur[k]); }
  };
  const btn = (text: string, label: string, on: () => void): HTMLButtonElement => {
    const b = el('button', { className: 'ghost small', text, onClick: on });
    b.type = 'button';
    b.setAttribute('aria-label', label);
    return b;
  };
  const control = (key: keyof CamUat, title: string, r: { min: number; max: number; fine: number; coarse: number }): HTMLElement => {
    const move = (d: number) => () => { cur = { ...cur, [key]: stepValue(cur[key], d, r.min, r.max) }; show(); };
    const input = el('input');
    input.type = 'range';
    input.min = String(r.min);
    input.max = String(r.max);
    input.step = String(r.fine);
    input.setAttribute('aria-label', title);
    input.addEventListener('input', () => { cur = { ...cur, [key]: clampTo(Number(input.value), r.min, r.max) }; show(); });
    sliders[key] = input;
    return el('div', { className: 'cu-ctl' }, [
      el('span', { className: 'cu-title', text: title }), outs[key],
      el('div', { className: 'cu-steps' }, [
        btn(`-${r.coarse}`, `${title} down ${r.coarse}`, move(-r.coarse)), btn(`-${r.fine}`, `${title} down ${r.fine}`, move(-r.fine)),
        btn(`+${r.fine}`, `${title} up ${r.fine}`, move(r.fine)), btn(`+${r.coarse}`, `${title} up ${r.coarse}`, move(r.coarse)),
      ]),
      input,
    ]);
  };
  // The steppers read "-coarse -fine +fine +coarse": the big steps are the outer two.
  const status = el('span', { className: 'cu-status', text: '' });
  const copy = btn('Copy values', 'Copy camera values', () => {
    if (!last) return;
    const line = copyLine(last);
    const done = (ok: boolean): void => { status.textContent = ok ? 'Copied' : 'Copy blocked: select the text above'; };
    try { void navigator.clipboard.writeText(line).then(() => done(true), () => done(false)); } catch { done(false); }
  });
  const reset = btn('Reset', 'Reset to the preset', () => { cur = { ...CAM_UAT_DEFAULT }; status.textContent = ''; show(); });
  const panel = el('details', { className: 'cam-uat' }, [
    el('summary', { text: 'Camera UAT' }),
    el('div', { className: 'cu-body' }, [
      readout,
      el('div', { className: 'cu-actions' }, [copy, reset, status]),
      control('zoom', 'Zoom (distance)', CAM_UAT.zoom),
      control('heightM', 'Height', CAM_UAT.height),
    ]),
  ]);
  for (const ev of ['pointerdown', 'pointermove', 'pointerup'] as const) panel.addEventListener(ev, (e) => e.stopPropagation());
  parent.appendChild(panel);
  show();
  return {
    value: () => cur,
    update(r) {
      last = r;
      if (panel.open) readout.textContent = readoutLines(r).join('\n');
    },
  };
}
