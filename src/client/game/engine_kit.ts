/**
 * The real players: 3d_engine's football kit (skinned MakeHuman bodies dressed in the team's uniform, shaped by
 * position) driven by its motion library (src/game/motion_pick.ts picks each player's action from the engine's view
 * and events). Loaded on demand; the game shows the stand-ins until it's ready and if it fails.
 */
import * as THREE from 'three';
import { gearFor, gearLevel, fitFor, readFigureAssets, makeFigure, teamCache } from '3d_engine/figures.js';
import { createMotion, readMotionLibrary } from '3d_engine/motion.js';
import { FOOTBALL_BALL_HAND, footballMotionTable } from '3d_engine/kits/football/motions.js';
import { footballOutfit } from '3d_engine/kits/football/outfit.js';
import { bodyOf } from '3d_engine/kits/football/bodies.js';
import { GET_UP, kitContact } from './kit_contact';
import motionsMeta from '3d_engine/kits/football/assets/players/motions.json?raw';
import { DEFAULT_MOVES, type MoveKind } from '../../../engine/src';
import { ballSideOf, ballSideStep, DEFAULT_MOTION_PICK, newPickState, pickMotion, tuckEase, tuckStep, type MotionPickConfig, type PickState } from '../../game';
import { read, SKINS, NORMAL } from '../faces/assets';
import { kitUniform } from '../faces/plan';
import { personFace } from './looks';
import type { FigureInput, PlayerFigure, PlayerKit, PlayerOptions, TeamLook } from './players';
import type { FigureDetail } from '../../game/figure_detail';

export const ENGINE_KIT_UI = {
  /** Detail level a figure is built at (0 nearest), until the field picks one from how big he is drawn (`detailLevel`). */
  level: 1,
  /**
   * 3d_engine's level (its body LODs: 0 `body`, 1 `body_lod1`, 2 `body_lod2`) for each of the field's details. `close` is
   * `near` until the close-zoom PR builds his face there (`makeFigure({ face, faceDetail })`, see the area notes).
   */
  detailLevel: { close: 0, near: 0, mid: 1, far: 2 } as Record<FigureDetail, number>,
  /** The close-up face bake (finer mesh for folds: ~3 s and ~60 MB more a face on SwiftShader); off, the face is the standard bake. */
  closeFaceDetail: false,
  /** The get-up each way of lying plays (FOOTBALL_ACTIONS), and the clip whose length it takes. */
  getUp: GET_UP,
  /** The bone the ball sits in when a contact takes the carrier off his feet, by the arm that has it (the carry tucks it left). */
  ballBone: { left: 'LeftHand', right: 'RightHand' },
  /** The game's positions in 3d_engine's POSITION_BODY names where they differ (the rest pass as they are). */
  positionAlias: { OT: 'T', OG: 'G' } as Record<string, string>,
};

/**
 * A figure's body (3d_engine's `bodyOf`): with measures, his own position's build moved by his height (overall scale)
 * and weight (build); without, his role's neutral build at scale 1, exactly as before.
 */
export function figureBody(opts: Pick<PlayerOptions, 'role' | 'body'>): { spec: unknown; scale: number; type: string } {
  const b = opts.body, pos = b?.position ? (ENGINE_KIT_UI.positionAlias[b.position] ?? b.position) : opts.role;
  return bodyOf(b ? { heightIn: b.heightIn, weightLb: b.weightLb, position: pos } : { position: pos });
}

/** Triangles under each of a figure's levels (its body meshes and the rigid pieces hung on its bones there). */
export function levelTris(fig: { levels?: readonly (readonly any[])[]; pieces?: readonly (readonly any[])[] }): number[] {
  const count = (o: any): number => {
    let n = 0;
    o?.traverse?.((m: any) => {
      if (!m.isMesh) return;
      const g = m.geometry;
      n += (g.index ? g.index.count : (g.attributes?.position?.count ?? 0)) / 3;
    });
    return n;
  };
  return (fig.levels ?? []).map((ms, k) => Math.round([...ms, ...(fig.pieces?.[k] ?? [])].reduce((s, o) => s + count(o), 0)));
}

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
    const body = figureBody(opts);
    // His face, for the one man a replay's close look follows: baked on his body, hair strands off (headless Chromium threw on them).
    const face = opts.closeFace && opts.look?.personId ? personFace(opts.look.personId) : null;
    const fig = makeFigure(assets, {
      spec: body.spec,
      ...(face ? { face, faceDetail: ENGINE_KIT_UI.closeFaceDetail, hairStrands: false } : {}),
      skin: toneOf(opts.skin),
      outfit: footballOutfit(team.uniform, { number: opts.number }),
      team: team.cache,
      device: 'phone',
      level: (opts as { level?: number }).level ?? ENGINE_KIT_UI.level,
    });
    const perLevel = levelTris(fig);
    const parts = [...new Set([...(fig.levels ?? []).flat(), ...(fig.pieces ?? []).flat()])];
    const tris: Partial<Record<FigureDetail, number>> = {};
    for (const [d, k] of Object.entries(ENGINE_KIT_UI.detailLevel) as [FigureDetail, number][]) if (perLevel[k] !== undefined) tris[d] = perLevel[k];
    // His size: the whole figure (gear and helmet with it) scales about his feet; the game places `root` on the turf.
    const size = new THREE.Group();
    size.scale.setScalar(body.scale);
    fig.root.position.y = fig.ground;
    (fig as { onGround?: () => void }).onGround = () => { fig.root.position.y = fig.ground; };
    size.add(fig.root);
    const root = new THREE.Group();
    root.add(size);
    const motion = createMotion(fig, lib, { facing: false });
    let st: PickState = newPickState();
    const bone = (name: string) => (fig.skeleton?.bones ?? []).find((b: any) => b.name === name) ?? null;
    const hands = { left: bone(ENGINE_KIT_UI.ballBone.left), right: bone(ENGINE_KIT_UI.ballBone.right) };
    const handAt = new THREE.Vector3();
    // The arm with the ball (+1 his left): what his action tucks it in, held through actions that don't say.
    let ballTo = 1, ballSide = 1;
    // How tucked the ball is after a catch (0 out in his hands, 1 in the carry) and where his hands hold it.
    let tucked = 1;
    const handsAt = new THREE.Vector3(), otherHand = new THREE.Vector3();
    return {
      root,
      animate(input: FigureInput, _movedM: number, dtS: number) {
        const r = pickMotion(st, {
          id: input.id ?? '', role: input.role, side: input.side ?? 'offense', action: input.action, playType: input.playType ?? 'pass',
          timeMs: input.timeMs ?? 0, tick: input.tick ?? 0, speedMps: input.speedMps, backward: input.backward ?? false, carrying: input.carrying, events: input.events ?? [], dead: input.dead ?? false, catchAt: input.catchAt,
        }, cfg);
        st = r.state;
        // A contact's half (or lying, getting up) over his own pick; the speed is how fast he's really moving, so planted feet hold.
        // Clips are the neutral body's: a bigger body covers more ground a stride, so its clips play at speed / scale.
        const f = input.force;
        if (f) motion.setAction(f.action, { speed: input.speedMps / body.scale, rate: f.rate ?? 1 });
        else motion.setAction(r.pick.action, { speed: r.pick.speed / body.scale, rate: r.pick.rate, ...(r.pick.restart ? { restart: true } : {}), ...(r.pick.from ? { from: r.pick.from } : {}) });
        ballTo = ballSideOf(FOOTBALL_BALL_HAND[f ? f.action : r.pick.action], ballTo);
        ballSide = ballSideStep(ballSide, ballTo, dtS, cfg.ballSwapS);
        tucked = tuckStep(tucked, f ? f.action : r.pick.action, dtS, cfg.catchTuckS);
        motion.update(dtS);
      },
      // The field picks his level from how big he is drawn (src/game/figure_detail.ts), not 3d_engine's metres from the eye.
      detail: { tris, set: (d: FigureDetail) => fig.setLevel(ENGINE_KIT_UI.detailLevel[d]), parts },
      hand() {
        const hand = ballSide < 0 ? hands.right : hands.left;
        return hand ? hand.getWorldPosition(handAt) : null;
      },
      ballSide: () => ballSide,
      caught() {
        if (tucked >= 1 || !hands.left || !hands.right) return null;
        hands.left.getWorldPosition(handsAt);
        handsAt.add(hands.right.getWorldPosition(otherHand)).multiplyScalar(0.5);
        return { at: handsAt, tucked: tuckEase(tucked) };
      },
      scale: body.scale,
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
    // The slow part of a figure: his body's shape and the gear sewn to it (cached on the assets by body and uniform, so `player` reuses it).
    warm(t: unknown, opts: PlayerOptions) {
      const lvl = (opts as { level?: number }).level;
      if ((globalThis as { __lazyLod?: boolean }).__lazyLod && lvl !== undefined) {
        const n = ['body', 'body_lod1', 'body_lod2'][lvl]!;
        gearLevel(assets, figureBody(opts).spec, footballOutfit((t as EngineTeam).uniform, { number: opts.number }), n);
        fitFor(assets, figureBody(opts).spec);
        return;
      }
      gearFor(assets, figureBody(opts).spec, footballOutfit((t as EngineTeam).uniform, { number: opts.number }));
    },
    disposeTeam() {},
    contact: kitContact(meta, cfg.clipSec),
  };
}
