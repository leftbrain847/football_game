/**
 * The real players: 3d_engine's football kit (skinned MakeHuman bodies dressed in the team's uniform, shaped by
 * position) driven by its motion library (src/game/motion_pick.ts picks each player's action from the engine's view
 * and events). Loaded on demand; the game shows the stand-ins until it's ready and if it fails.
 */
import * as THREE from 'three';
import { readFigureAssets, makeFigure, teamCache } from '3d_engine/figures.js';
import { createMotion, readMotionLibrary } from '3d_engine/motion.js';
import { footballMotionTable } from '3d_engine/kits/football/motions.js';
import { footballOutfit } from '3d_engine/kits/football/outfit.js';
import { bodySpec, POSITION_BODY } from '3d_engine/kits/football/bodies.js';
import { CONTACT, pairedContact, placeAt, restAt } from '3d_engine/kits/football/contact.js';
import motionsMeta from '3d_engine/kits/football/assets/players/motions.json?raw';
import { DEFAULT_MOVES, type MoveKind } from '../../../engine/src';
import { DEFAULT_MOTION_PICK, newPickState, pickMotion, type MotionPickConfig, type PickState } from '../../game';
import { read, SKINS, NORMAL } from '../faces/assets';
import { kitUniform } from '../faces/plan';
import type { Contact } from '../../game';
import type { ContactPair, FigureInput, PlayerFigure, PlayerKit, PlayerOptions, Root2, TeamLook } from './players';

export const ENGINE_KIT_UI = {
  /** Detail level for the phone (0 nearest); figures pick their own from the camera when it's known. */
  level: 1,
  /** The get-up each way of lying plays (FOOTBALL_ACTIONS), and the clip whose length it takes. */
  getUp: { down: { action: 'get_up', clip: 'getup' }, down_back: { action: 'get_up_back', clip: 'getup_back' } } as Record<string, { action: string; clip: string }>,
  /** The bone the ball sits in when a contact takes the carrier off his feet (the carry tucks it left). */
  ballBone: 'LeftHand',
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
  const assets = await readFigureAssets({ body: 'players/body.gltf', read, skins: SKINS, normal: NORMAL });
  const meta = JSON.parse(motionsMeta);
  const table = footballMotionTable(meta);
  const lib = await readMotionLibrary('players/motions.gltf', table, { read });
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
    const hand = (fig.skeleton?.bones ?? []).find((b: any) => b.name === ENGINE_KIT_UI.ballBone) ?? null;
    const handAt = new THREE.Vector3();
    return {
      root,
      animate(input: FigureInput, _movedM: number, dtS: number) {
        const r = pickMotion(st, {
          id: input.id ?? '', role: input.role, side: input.side ?? 'offense', action: input.action, playType: input.playType ?? 'pass',
          timeMs: input.timeMs ?? 0, tick: input.tick ?? 0, speedMps: input.speedMps, backward: input.backward ?? false, carrying: input.carrying, events: input.events ?? [], dead: input.dead ?? false,
        }, cfg);
        st = r.state;
        // A contact's half (or lying, getting up) over his own pick; the speed is how fast he's really moving, so planted feet hold.
        const f = input.force;
        if (f) motion.setAction(f.action, { speed: input.speedMps, rate: f.rate ?? 1 });
        else motion.setAction(r.pick.action, { speed: r.pick.speed, rate: r.pick.rate });
        motion.update(dtS);
        if (input.eye) fig.update(eye.set(input.eye.x, input.eye.y, input.eye.z));
      },
      hand() {
        return hand ? hand.getWorldPosition(handAt) : null;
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
    contact(c: Contact, a: Root2, b: Root2): ContactPair | null {
      const pc = pairedContact(c.kind, a, b, { angle: c.angle, speed: c.speedMps, dive: c.dive, meta, cfg: { ...CONTACT, front: c.frontRad } });
      return {
        duration: pc.duration,
        loop: pc.loop,
        align: pc.align,
        action: { a: pc.a.action, b: pc.b.action },
        delayB: pc.b.delay,
        place: (t, from) => placeAt(pc, t, from),
        rest(who) {
          const r = restAt(pc, who, meta);
          const up = r.action ? ENGINE_KIT_UI.getUp[r.action] : undefined;
          return { x: r.x, z: r.z, heading: r.heading, action: r.action, getUp: up?.action ?? null, getUpS: up ? (table.clips[up.clip]?.duration ?? 0) : 0 };
        },
      };
    },
  };
}
