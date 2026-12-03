/**
 * The real players: 3d_engine's football kit (skinned MakeHuman bodies dressed in the team's uniform, shaped by
 * position) driven by its motion library (src/game/motion_pick.ts picks each player's action from the engine's view
 * and events). Loaded on demand; the game shows the stand-ins until it's ready and if it fails.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadFigureAssets, makeFigure, teamCache } from '3d_engine/figures.js';
import { createMotion, loadMotionLibrary } from '3d_engine/motion.js';
import { footballMotionTable } from '3d_engine/kits/football/motions.js';
import { footballOutfit } from '3d_engine/kits/football/outfit.js';
import { bodySpec, POSITION_BODY } from '3d_engine/kits/football/bodies.js';
import motionsGltf from '3d_engine/kits/football/assets/players/motions.gltf?raw';
import motionsBin from '3d_engine/kits/football/assets/players/motions.bin?inline';
import motionsMeta from '3d_engine/kits/football/assets/players/motions.json?raw';
import { DEFAULT_MOVES, type MoveKind } from '../../../engine/src';
import { DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionPickConfig, type PickState } from '../../game';
import { read, SKINS, NORMAL } from '../faces/assets';
import { kitUniform } from '../faces/plan';
import type { FigureInput, PlayerFigure, PlayerKit, PlayerOptions, TeamLook } from './players';

export const ENGINE_KIT_UI = {
  /** Detail level for the phone (0 nearest); figures pick their own from the camera when it's known. */
  level: 1,
};

/** A stand-in skin tone (#hex) as the kit's nearest tone. */
export function toneOf(hex: string): 'light' | 'medium' | 'dark' {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum > 170 ? 'light' : lum > 110 ? 'medium' : 'dark';
}

interface EngineTeam {
  cache: unknown;
  uniform: Record<string, unknown>;
}

/** Load the bodies and the motion library, and build the kit. */
export async function loadEngineKit(): Promise<PlayerKit> {
  const assets = await loadFigureAssets({ body: 'players/body.gltf', read, skins: SKINS, normal: NORMAL });
  const json = JSON.parse(motionsGltf) as { buffers: { uri?: string }[] };
  for (const b of json.buffers) b.uri = motionsBin;
  const gltf = await new GLTFLoader().parseAsync(JSON.stringify(json), '');
  const table = footballMotionTable(JSON.parse(motionsMeta));
  const lib = await loadMotionLibrary(gltf, table);
  const moveMs: Partial<Record<MoveKind, number>> = {};
  for (const [k, m] of Object.entries(DEFAULT_MOVES.moves)) moveMs[k as MoveKind] = m.durationMs;
  const cfg: MotionPickConfig = { ...DEFAULT_MOTION_PICK, clipSec: Object.fromEntries(Object.entries(table.clips).map(([k, c]) => [k, c.duration])), moveMs };

  function player(t: unknown, opts: PlayerOptions): PlayerFigure {
    const team = t as EngineTeam;
    const fig = makeFigure(assets, {
      spec: bodySpec(POSITION_BODY[opts.role] ?? 'big'),
      skin: toneOf(opts.skin),
      outfit: footballOutfit(team.uniform, { number: opts.number }),
      team: team.cache,
      device: 'phone',
      level: ENGINE_KIT_UI.level,
    });
    const root = new THREE.Group();
    fig.root.position.y = fig.ground;
    root.add(fig.root);
    const motion = createMotion(fig, lib, { facing: false });
    let st: PickState = newPickState();
    const eye = new THREE.Vector3();
    return {
      root,
      animate(input: FigureInput, _movedM: number, dtS: number) {
        const r = pickMotion(st, {
          id: input.id ?? '', role: input.role, side: input.side ?? 'offense', action: input.action, playType: input.playType ?? 'pass',
          timeMs: input.timeMs ?? 0, tick: input.tick ?? 0, speedMps: input.speedMps, backward: input.backward ?? false, carrying: input.carrying, events: input.events ?? [],
        }, cfg);
        st = r.state;
        motion.setAction(r.pick.action, { speed: r.pick.speed, rate: r.pick.rate });
        motion.update(dtS);
        if (input.eye) fig.update(eye.set(input.eye.x, input.eye.y, input.eye.z));
      },
      dispose() {
        motion.dispose();
        fig.dispose();
        root.removeFromParent();
      },
    };
  }

  return {
    name: '3d_engine',
    team(look: TeamLook): EngineTeam {
      return { cache: teamCache(), uniform: look.team ? kitUniform(look.uniform, look.team) : (look.uniform as unknown as Record<string, unknown>) };
    },
    player,
    disposeTeam() {},
  };
}
