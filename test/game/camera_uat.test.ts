import { describe, expect, it } from 'vitest';
import { CAM_UAT, CAM_UAT_DEFAULT, clampTo, copyLine, isDefault, orientationOf, overrideCamera, readoutLines, stepValue, type CamReadout } from '../../src/game/camera_uat';

const pos = { x: 10, y: 30, z: -60 }, look = { x: 10, y: 0, z: 0 };
const r: CamReadout = { preset: 'Wide', orientation: 'landscape', width: 844, height: 390, pos, look, fov: 14, zoom: 1, heightM: 0 };

describe('camera UAT', () => {
  it('defaults leave the camera exactly where it was', () => {
    expect(overrideCamera(pos, look, CAM_UAT_DEFAULT)).toEqual(pos);
    expect(isDefault(CAM_UAT_DEFAULT)).toBe(true);
  });
  it('zoom scales the distance from the look point; height adds metres', () => {
    expect(overrideCamera(pos, look, { zoom: 0.5, heightM: 0 })).toEqual({ x: 10, y: 15, z: -30 });
    expect(overrideCamera(pos, look, { zoom: 1, heightM: 12 })).toEqual({ x: 10, y: 42, z: -60 });
    expect(isDefault({ zoom: 1, heightM: 1 })).toBe(false);
  });
  it('clamps and steps without drift', () => {
    expect(clampTo(NaN, 1, 2)).toBe(1);
    expect(clampTo(9, 1, 2)).toBe(2);
    let z = 1;
    for (let i = 0; i < 3; i++) z = stepValue(z, -CAM_UAT.zoom.fine, CAM_UAT.zoom.min, CAM_UAT.zoom.max);
    expect(z).toBe(0.97);
    expect(stepValue(2.95, CAM_UAT.zoom.coarse, CAM_UAT.zoom.min, CAM_UAT.zoom.max)).toBe(CAM_UAT.zoom.max);
    expect(stepValue(0, -CAM_UAT.height.coarse * 10, CAM_UAT.height.min, CAM_UAT.height.max)).toBe(CAM_UAT.height.min);
    expect(stepValue(0, CAM_UAT.height.fine, CAM_UAT.height.min, CAM_UAT.height.max)).toBe(0.5);
  });
  it('an out-of-range zoom is held in range when applied', () => {
    expect(overrideCamera(pos, look, { zoom: 99, heightM: 0 }).z).toBe(-60 * CAM_UAT.zoom.max);
  });
  it('orientation and text', () => {
    expect(orientationOf(844, 390)).toBe('landscape');
    expect(orientationOf(390, 844)).toBe('portrait');
    expect(copyLine(r)).toBe('camera Wide landscape 844x390 pos=10.00, 30.00, -60.00 look=10.00, 0.00, 0.00 fov=14.00 zoom=1.00 heightM=0.00');
    expect(readoutLines(r)).toHaveLength(4);
    expect(readoutLines(r)[1]).toBe('pos  10.00, 30.00, -60.00');
  });
});
