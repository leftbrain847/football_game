import { describe, expect, it } from 'vitest';
import { CAM_ADJUST, CAM_ADJUST_DEFAULT, clampTo, heightText, isDefault, losProjectionShift, losText, overrideCamera, sliderRange, sliderValue, zoomText } from '../../src/game/camera_adjust';

const pos = { x: 10, y: 30, z: -60 }, look = { x: 10, y: 0, z: 0 };

describe('camera adjust', () => {
  it('defaults leave the camera exactly where it was', () => {
    expect(overrideCamera(pos, look, CAM_ADJUST_DEFAULT)).toEqual(pos);
    expect(isDefault(CAM_ADJUST_DEFAULT)).toBe(true);
  });
  it('zoom scales the distance from the look point; height adds metres', () => {
    expect(overrideCamera(pos, look, { ...CAM_ADJUST_DEFAULT, zoom: 0.5 })).toEqual({ x: 10, y: 15, z: -30 });
    expect(overrideCamera(pos, look, { ...CAM_ADJUST_DEFAULT, heightM: 12 })).toEqual({ x: 10, y: 42, z: -60 });
    expect(isDefault({ ...CAM_ADJUST_DEFAULT, heightM: 1 })).toBe(false);
  });
  it('clamps', () => {
    expect(clampTo(NaN, 1, 2)).toBe(1);
    expect(clampTo(9, 1, 2)).toBe(2);
    expect(overrideCamera(pos, look, { ...CAM_ADJUST_DEFAULT, zoom: 99 }).z).toBe(-60 * CAM_ADJUST.zoom.max);
    expect(overrideCamera(pos, look, { ...CAM_ADJUST_DEFAULT, heightM: 999 }).y).toBe(30 + CAM_ADJUST.height.max);
  });
  it('the sliders print their value above them', () => {
    expect(zoomText(1)).toBe('x1.00');
    expect(zoomText(1.234)).toBe('x1.23');
    expect(heightText(0)).toBe('0.0 m');
    expect(heightText(12.5)).toBe('12.5 m');
    expect(heightText(-3)).toBe('-3.0 m');
  });
  it('the zoom and height sliders keep the first third of their current range', () => {
    expect(sliderRange(CAM_ADJUST.zoom)).toEqual({ min: 0.1, max: 0.1 + 2.9 / 3, step: 0.01 });
    expect(sliderRange(CAM_ADJUST.height)).toEqual({ min: -30, max: 30, step: 0.5 });
    expect(sliderValue(CAM_ADJUST.height, 0)).toBe(-30);
    expect(sliderValue(CAM_ADJUST.height, 1)).toBe(30);
    expect(sliderValue(CAM_ADJUST.height, 0.5)).toBe(0);
    expect(sliderValue(CAM_ADJUST.height, 9)).toBe(30);
    // the defaults (zoom 1, height 0) are still on the sliders
    expect(CAM_ADJUST_DEFAULT.zoom).toBeLessThanOrEqual(sliderRange(CAM_ADJUST.zoom).max);
    // a value above the slider's top still draws as saved (the bound is the full range)
    expect(overrideCamera(pos, look, { ...CAM_ADJUST_DEFAULT, zoom: 2 }).z).toBe(-120);
    expect(overrideCamera(pos, look, { ...CAM_ADJUST_DEFAULT, heightM: 100 }).y).toBe(130);
  });
  it('the line of scrimmage defaults to 33% and maps 0..100 to the screen', () => {
    expect(CAM_ADJUST_DEFAULT.losPct).toBe(33);
    expect(isDefault({ ...CAM_ADJUST_DEFAULT, losPct: 50 })).toBe(false);
    expect(losProjectionShift(50)).toBe(0);
    expect(losProjectionShift(0)).toBe(1);
    expect(losProjectionShift(100)).toBe(-1);
    expect(losProjectionShift(33)).toBeCloseTo(0.34, 10);
    expect(losProjectionShift(-5)).toBe(1);
    expect(losProjectionShift(500)).toBe(-1);
    expect(losText(33)).toBe('33%');
    expect(losText(0)).toBe('0%');
  });
});
