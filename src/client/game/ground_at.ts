/**
 * The field spot under a screen point: the inverse of `World.screenAt` (world.ts). A ray from the camera through the CSS
 * px point to the plane `heightYds` above the turf (0 = the ground; `screenAt` draws at 1), back to the offense's frame
 * in yards. Null when the ray never meets the plane (above the horizon).
 */
import * as THREE from 'three';
import type { Team } from '../../../engine/src';
import { fromWorld, type FieldSize } from '../../game/frame';

const ray = new THREE.Raycaster();

export function groundAt(camera: any, p: { x: number; y: number }, w: number, h: number, offense: Team, size: FieldSize, yardM: number, heightYds = 0): { x: number; y: number } | null {
  ray.setFromCamera(new THREE.Vector2((p.x / w) * 2 - 1, -(p.y / h) * 2 + 1), camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -heightYds * yardM), hit)) return null;
  return fromWorld(hit, offense, size, yardM);
}
