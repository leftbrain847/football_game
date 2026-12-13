import { describe, expect, it } from 'vitest';
import { CAM_ADJUST, CAM_ADJUST_DEFAULT, clampTo, heightText, isDefault, overrideCamera, zoomText } from '../../src/game/camera_adjust';

const pos = { x: 10, y: 30, z: -60 }, look = { x: 10, y: 0, z: 0 };

describe('camera adjust', () => {
  it('defaults leave the camera exactly where it was', () => {
    expect(overrideCamera(pos, look, CAM_ADJUST_DEFAULT)).toEqual(pos);
    expect(isDefault(CAM_ADJUST_DEFAULT)).toBe(true);
  });
  it('zoom scales the distance from the look point; height adds metres', () => {
    expect(overrideCamera(pos, look, { zoom: 0.5, heightM: 0 })).toEqual({ x: 10, y: 15, z: -30 });
    expect(overrideCamera(pos, look, { zoom: 1, heightM: 12 })).toEqual({ x: 10, y: 42, z: -60 });
    expect(isDefault({ zoom: 1, heightM: 1 })).toBe(false);
  });
  it('clamps', () => {
    expect(clampTo(NaN, 1, 2)).toBe(1);
    expect(clampTo(9, 1, 2)).toBe(2);
    expect(overrideCamera(pos, look, { zoom: 99, heightM: 0 }).z).toBe(-60 * CAM_ADJUST.zoom.max);
    expect(overrideCamera(pos, look, { zoom: 1, heightM: 999 }).y).toBe(30 + CAM_ADJUST.height.max);
  });
  it('the sliders print their value above them', () => {
    expect(zoomText(1)).toBe('x1.00');
    expect(zoomText(1.234)).toBe('x1.23');
    expect(heightText(0)).toBe('0.0 m');
    expect(heightText(12.5)).toBe('12.5 m');
    expect(heightText(-3)).toBe('-3.0 m');
  });
});
