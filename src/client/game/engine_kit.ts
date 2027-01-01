/**
 * The real players: 3d_engine's football kit (skinned MakeHuman bodies dressed in the team's uniform, shaped by
 * position) driven by its motion library (src/game/motion_pick.ts picks each player's action from the engine's view
 * and events). Loaded on demand; the game shows the stand-ins until it's ready and if it fails.
 */
import * as THREE from 'three';
import { FIGURES, fitFor, gearFor, gearLevel, readFigureAssets, makeFigure, teamCache } from '3d_engine/figures.js';
import { createMotion, readMotionLibrary, twoBoneIK } from '3d_engine/motion.js';
import { FOOTBALL_BALL_HAND, footballMotionTable } from '3d_engine/kits/football/motions.js';
import { withFootballWork } from '3d_engine/kits/football/motion/work.js';
import { createGaze } from '3d_engine/kits/football/gaze.js';
import { createQuickSteps } from '3d_engine/kits/football/steps.js';
import { bakeInto } from '3d_engine/motion_bake.js';
import { keyedClip, mirrorKeyed } from '3d_engine/motion_author.js';
import { footballOutfit } from '3d_engine/kits/football/outfit.js';
import { BODY_MEASURES, bmiOf, bodyOf } from '3d_engine/kits/football/bodies.js';
import { GET_UP, kitContact } from './kit_contact';
import motionsMeta from '3d_engine/kits/football/assets/players/motions.json?raw';
import { DEFAULT_MOVES, type MoveKind } from '../../../engine/src';
import { BLOCK_POSES, ballSideOf, ballSideStep, DEFAULT_MOTION_PICK, newPickState, pickMotion, tuckEase, tuckStep, type MotionPickConfig, type PickState } from '../../game';
import { read, SKINS, NORMAL } from '../faces/assets';
import { kitUniform } from '../faces/plan';
import { personFace } from './looks';
import type { FigureInput, PlayerFigure, PlayerKit, PlayerOptions, TeamLook } from './players';
import type { FigureDetail } from '../../game/figure_detail';
import type { FigureBody } from '../../franchise/bridge';
import { newBallArm, stepBallArm } from '../../game/ball_arm';
import { createBallHold, type HeldBall } from './ball_hold';
import { LEAN_WARM } from '../../game/warm';
import { movedAction } from '../../game/next/mo_move';
import { inHands, swayRate, workAction } from '../../game/next/mo_acts';
import { BZ_DRAW, buildWidth, bzMeasures, girthOf, girthScale, isOrdinary, lyingLift, strideMps } from '../../game/next/bz_draw';

export const ENGINE_KIT_UI = {
  /** Detail level a figure is built at (0 nearest) when the field doesn't say (`PlayerOptions.detail`), until it picks one from how big he is drawn (`detailLevel`). */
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
  /** Bodies drawn at least this big hold the ball in the arm (`ball_hold.ts`); on a smaller one a full-size ball doesn't fit, so it stays at the carry's spot. */
  holdFromScale: 0.75,
  /** How fast the arm comes to the ball or lets go of it, s. */
  holdS: 0.12,
  /** The game's positions in 3d_engine's POSITION_BODY names where they differ (the rest pass as they are). */
  positionAlias: { OT: 'T', OG: 'G' } as Record<string, string>,
};

const BZ_MEASURES = bzMeasures(BODY_MEASURES);

/** The motion library with the carry's own arm taken out of its actions: `ball_hold.ts` bends the arm round the ball instead. */
export function freeArms<L extends { table: { actions: Record<string, any> } }>(lib: L): L {
  const actions = Object.fromEntries(Object.entries(lib.table.actions).map(([n, a]) => [n, a?.ik && (n in FOOTBALL_BALL_HAND || n.endsWith('_carry')) ? { ...a, ik: undefined } : a]));
  return { ...lib, table: { ...lib.table, actions } };
}

/**
 * A figure's body (3d_engine's `bodyOf`): with measures, his own position's build moved by his height (overall scale)
 * and weight (build); without, his role's neutral build at scale 1, exactly as before.
 * `everySize` (src/game/next/bz_draw.ts): bodies past the ordinary band at their true height, with a `girth`.
 */
export function figureBody(opts: Pick<PlayerOptions, 'role' | 'body' | 'everySize'>): { spec: unknown; scale: number; type: string; bmi: number; girth?: number } {
  const b = opts.body, pos = b?.position ? (ENGINE_KIT_UI.positionAlias[b.position] ?? b.position) : opts.role;
  if (b && opts.everySize && !isOrdinary(b)) {
    const out = bodyOf({ heightIn: b.heightIn, weightLb: b.weightLb, position: pos }, BZ_MEASURES);
    return { ...out, girth: girthOf(opts.role, b, buildWidth(b)) };
  }
  return bodyOf(b ? { heightIn: b.heightIn, weightLb: b.weightLb, position: pos } : { position: pos });
}

/** The engine level a figure starts at: the field's detail for him, else the kit's default. */
function levelOf(opts: Pick<PlayerOptions, 'detail'>): number {
  return opts.detail ? ENGINE_KIT_UI.detailLevel[opts.detail] : ENGINE_KIT_UI.level;
}

/** Triangles under each of a figure's levels (its body meshes and the rigid pieces hung on its bones there). */
export function levelTris(fig: { levels?: readonly (readonly any[])[]; pieces?: readonly (readonly any[])[] }): number[] {
  const count = (o: any): number => {
    let n = 0;
    o?.traverse?.((m: any) => {
      // (A mesh another draws for, one_draw.ts, is counted there.)
      if (!m.isMesh || m.layers?.mask === 0) return;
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

  // Next gameplay's Movement: the football work set, baked over the library the first time a man needs it.
  let work: typeof lib | null = null;
  const workLib = (): typeof lib => (work ??= withFootballWork(lib, (assets as { skeleton: unknown }).skeleton, { bakeInto, keyedClip, mirrorKeyed }));
  // The same two for a man who holds the ball in his arm.
  const free = new Map<unknown, typeof lib>();
  const freed = (l: typeof lib): typeof lib => free.get(l) ?? (free.set(l, freeArms(l)), free.get(l)!);
  // Which gear is sewn: body, outfit shape and level, as 3d_engine caches it.
  const sewn = new Set<string>();
  /** The measured bodies sewn, by level and outfit shape: what a man whose own isn't yet can borrow. */
  const wardrobe = new Map<string, Map<string, { type: string; bmi: number; position: string }>>();
  const sew = (opts: PlayerOptions, body: { spec: unknown; type: string; bmi: number }, outfit: any, level: number): void => {
    const key = gearKey(body.spec, outfit, level), rack = `${level}|${outfit.key}`;
    if (sewn.has(key)) return;
    sewn.add(key);
    if (!opts.body?.position) return;
    let on = wardrobe.get(rack);
    if (!on) wardrobe.set(rack, (on = new Map()));
    on.set(key, { type: body.type, bmi: body.bmi, position: opts.body.position });
  };
  const asked = new WeakMap<object, { spec: unknown; outfit: unknown; keys: Partial<Record<FigureDetail, string>> }>();
  const gearKey = (spec: unknown, outfit: any, level: number): string => `${level}|${outfit.key}|${JSON.stringify((spec as { values: unknown }).values)}`;
  const outfitOf = (t: unknown, opts: PlayerOptions) => footballOutfit((t as EngineTeam).uniform, { number: opts.number });

  function player(t: unknown, opts: PlayerOptions): PlayerFigure {
    const team = t as EngineTeam;
    const body = figureBody(opts);
    // His face, for the one man a replay's close look follows: baked on his body, hair strands off (headless Chromium threw on them).
    const outfit = outfitOf(t, opts);
    const face = opts.closeFace && opts.look?.personId ? personFace(opts.look.personId) : null;
    // Lazy levels: only the level he is drawn at is built now (`opts.detail`); the rest the first time he is drawn at them.
    // A level built later can lower his soles a millimetre: 3d_engine reports the new ground (`onGround`).
    const fig = makeFigure(assets, {
      spec: body.spec,
      ...(face ? { face, faceDetail: ENGINE_KIT_UI.closeFaceDetail, hairStrands: false } : {}),
      skin: toneOf(opts.skin),
      outfit,
      team: team.cache,
      device: 'phone',
      level: levelOf(opts),
      ...(LEAN_WARM.lazyLevels ? { lazyLevels: true, onGround: (g: number) => { fig.root.position.y = g; } } : {}),
    });
    sew(opts, body, outfit, levelOf(opts));
    // What each detail costs; a level not built yet counts its bare body (a lower bound) until it is built.
    const tris: Partial<Record<FigureDetail, number>> = {};
    const countTris = (): void => {
      const perLevel = levelTris(fig);
      for (const [d, k] of Object.entries(ENGINE_KIT_UI.detailLevel) as [FigureDetail, number][]) if (perLevel[k] !== undefined) tris[d] = perLevel[k];
    };
    countTris();
    const built = (k: number): boolean => (typeof fig.hasLevel === 'function' ? fig.hasLevel(k) : true);
    // His size: the whole figure (gear and helmet with it) scales about his feet; the game places `root` on the turf.
    const size = new THREE.Group();
    size.scale.setScalar(body.scale);
    fig.root.position.y = fig.ground;
    size.add(fig.root);
    const root = new THREE.Group();
    root.add(size);
    const sized = body.girth !== undefined, girth = body.girth ?? 1;
    // The motion measures his hips' height in the world, scale and all, and `size` then scales it again: a body far from
    // its type's height would float or sink by that much (a 7'0" receiver stood 0.17 m up). With every body size on he is
    // measured at scale 1; off, everyone stays as he has always been drawn.
    const holds = body.scale >= ENGINE_KIT_UI.holdFromScale;
    if (opts.everySize) size.scale.setScalar(1);
    const motion = createMotion(fig, holds ? freed(opts.movement ? workLib() : lib) : opts.movement ? workLib() : lib, { facing: false, ...(sized && body.scale < BZ_DRAW.plantFromScale ? { plant: false } : {}) });
    size.scale.setScalar(body.scale);
    const stride = (mps: number): number => (sized ? strideMps(mps, body.scale) : mps / body.scale);
    const gaze = opts.movement ? createGaze(fig.skeleton) : null;
    // A foot his body has turned or slid away from picks up and steps instead of dragging.
    const steps = opts.movement ? createQuickSteps(fig.skeleton, { twoBoneIK }) : null;
    let st: PickState = newPickState();
    let playing = '';
    const bone = (name: string) => (fig.skeleton?.bones ?? []).find((b: any) => b.name === name) ?? null;
    const hands = { left: bone(ENGINE_KIT_UI.ballBone.left), right: bone(ENGINE_KIT_UI.ballBone.right) };
    const handAt = new THREE.Vector3();
    // Every body size: his girth goes across his body's own axis (hips to neck) as he stands, stoops or lies.
    const spine = { hips: bone('Hips'), neck: bone('Neck') }, axis = new THREE.Vector3(), low = new THREE.Vector3();
    // His head keeps its own shape: the neck gives back some of the girth, the head the rest.
    if (girth !== 1) {
      const neckK = girth ** -BZ_DRAW.neckKeeps, headK = girth ** (BZ_DRAW.neckKeeps - BZ_DRAW.headKeeps);
      bone('Neck')?.scale.set(neckK, 1, neckK);
      bone('Head')?.scale.set(headK, 1, headK);
    }
    const widen = (): void => {
      if (!spine.hips || !spine.neck) return;
      size.updateWorldMatrix(true, true);
      size.worldToLocal(spine.neck.getWorldPosition(axis)).sub(size.worldToLocal(spine.hips.getWorldPosition(low))).normalize();
      const k = girthScale(girth, axis);
      size.scale.set(k.x * body.scale, k.y * body.scale, k.z * body.scale);
      size.position.y = lyingLift(girth, axis) * body.scale;
    };
    // The arm with the ball (+1 his left): what his action tucks it in, held through actions that don't say.
    let ballTo = 1, ballSide = 1;
    // How tucked the ball is after a catch (0 out in his hands, 1 in the carry) and where his hands hold it.
    let tucked = 1;
    // Next gameplay's Movement: how far the ball has gone to his carrying hand (0 the carry's spot, 1 the hand), for a cut or a stop that swings it.
    let swung = 0;
    // The ball held to his ribs, arm and all: which arm, how much of the way there, and where it is this frame.
    // (His uniform is outside his body wherever the ball can touch, so where he wears one it alone is watched.)
    const drawn = (): any[] => {
      const skins = (fig.levels?.[fig.level ?? 0] ?? []).filter((m: any) => m.isSkinnedMesh && m !== fig.meshes?.eyes), worn = skins.filter((m: any) => /_gear$/.test(m.name));
      return worn.length ? worn : skins;
    };
    const holder = holds ? createBallHold({ skeleton: fig.skeleton, meshes: drawn, twoBoneIK: twoBoneIK as never }) : null;
    let lastBall = { radiusM: 0.088, halfLengthM: 0.15 };
    let ballArm = newBallArm(), holding = 0, inArm: HeldBall | null = null;
    const handsAt = new THREE.Vector3(), otherHand = new THREE.Vector3();
    return {
      root,
      animate(input: FigureInput, _movedM: number, dtS: number) {
        const r = pickMotion(st, {
          id: input.id ?? '', role: input.role, side: input.side ?? 'offense', action: input.action, playType: input.playType ?? 'pass',
          timeMs: input.timeMs ?? 0, tick: input.tick ?? 0, speedMps: input.speedMps, backward: input.backward ?? false, carrying: input.carrying, events: input.events ?? [], dead: input.dead ?? false, shifting: input.shifting ?? false, catchAt: input.catchAt, throwDueMs: input.throwDueMs,
        }, cfg);
        st = r.state;
        // A contact's half (or lying, getting up) over his own pick; the speed is how fast he's really moving, so planted feet hold.
        // Clips are the neutral body's: a bigger body covers more ground a stride, so its clips play at speed / scale.
        const f = r.pick.overBlock && input.force && BLOCK_POSES.includes(input.force.action) ? null : input.force, mv = input.move3d;
        // The engine leans a body into the turn of `fig.root`, but the field turns `root`, outside it, so nobody ever leaned.
        // Movement on: his lean heading goes on the inner root and comes off the group round it, so he faces the same way.
        const turn = f ? fig.root.rotation.y : mv?.leanTo ?? 0;
        fig.root.rotation.y = turn;
        size.rotation.y = -turn;
        size.updateWorldMatrix(false, false); // the feet and the lean below read it this frame
        const acts = opts.movement && !f ? mv?.acts : undefined, act = acts?.act ?? null;
        const loop = f ? f.action : movedAction(acts ? workAction(r.pick.action, acts, mv!.way, { loop: !st.cue, speedMps: input.speedMps }) : r.pick.action, mv?.way);
        if (f) motion.setAction(f.action, { speed: stride(input.speedMps), rate: f.rate ?? 1, ...(f.from ? { from: f.from } : {}), ...(input.fade !== undefined ? { fade: input.fade } : {}) });
        else if (act && loop.startsWith(act.name)) motion.setAction(loop, { speed: input.speedMps / body.scale, rate: act.rate, ...(acts!.fresh ? { restart: true, ...(act.from ? { from: act.from } : {}) } : {}) });
        else motion.setAction(loop, { speed: stride(r.pick.speed), rate: loop === 'ready' || loop === 'qb_set' ? swayRate(input.id ?? '') : r.pick.rate, ...(r.pick.restart ? { restart: true } : {}), ...(r.pick.from ? { from: r.pick.from } : {}), ...(input.fade !== undefined ? { fade: input.fade } : {}) });
        playing = f ? `${f.action} (forced)` : r.pick.action;
        // (Let go of, it stays that arm's until the arm has come away.)
        if (input.ball) ballArm = stepBallArm(ballArm, f ? f.action : loop, input.nearMan ?? null, dtS);
        else if (holding <= 0) ballArm = newBallArm();
        ballTo = ballSideOf(FOOTBALL_BALL_HAND[f ? f.action : r.pick.action], ballTo);
        ballSide = holder ? ballArm.side : ballSideStep(ballSide, ballTo, dtS, cfg.ballSwapS);
        // A catch's finish has it in his hands at once (it arrived there); a passer brings it up to his chest.
        tucked = acts && inHands(loop, act) ? (act?.over ? 0 : Math.max(0, tucked - dtS / cfg.catchTuckS)) : tuckStep(tucked, f ? f.action : act && loop === act.name && act.over ? loop : r.pick.action, dtS, cfg.catchTuckS);
        swung = Math.min(1, Math.max(0, swung + (act && !act.over && loop.endsWith('_carry') ? dtS : -dtS) / cfg.ballSwapS));
        // Laid out for the line it is in his hand, not his arm.
        const inTheArm = !!input.ball && !st.tripped;
        holding = Math.min(1, Math.max(0, holding + ((inTheArm ? 1 : -1) * dtS) / ENGINE_KIT_UI.holdS));
        if (input.ball) lastBall = input.ball;
        holder?.release();
        gaze?.release();
        steps?.release();
        motion.update(dtS);
        if (steps && !f && (fig.level ?? 0) < 2) steps.step(motion.feet, dtS);
        // Too far off to see a face turn, he keeps his clip's head.
        if (gaze && (fig.level ?? 0) < 2) gaze.look(f ? null : (mv?.look ?? null), dtS);
        if (girth !== 1) widen();
        inArm = holder && holding > 0 ? holder.hold(ballArm.side, tuckEase(holding) * tuckEase(tucked), lastBall) : null;
      },
      // The field picks his level from how big he is drawn (src/game/figure_detail.ts), not 3d_engine's metres from the eye.
      detail: {
        tris,
        set(d: FigureDetail, o?: { build?: boolean }) {
          const k = ENGINE_KIT_UI.detailLevel[d], fresh = !built(k);
          const ok = fig.setLevel(k, o) !== false;
          if (ok && fresh) {
            countTris();
            sew(opts, body, outfit, k);
          }
          return ok;
        },
        // Each built level's own meshes, the gear last; the eyes serve several levels, so they stay their own.
        get sets() {
          return (fig.levels ?? []).flatMap((ms: any[], k: number) => {
            const skinned = ms.filter((m) => m.isSkinnedMesh && m !== fig.meshes?.eyes);
            return built(k) && /_gear$/.test(skinned.at(-1)?.name ?? '') ? [{ skinned, pieces: fig.pieces?.[k] ?? [] }] : [];
          });
        },
        // The built levels' meshes and pieces (a lazy figure's grow as levels are built).
        get parts() {
          return [...new Set([...(fig.levels ?? []).flatMap((ms: unknown[], k: number) => (built(k) ? ms : [])), ...(fig.pieces ?? []).flatMap((ps: unknown[], k: number) => (built(k) ? ps : []))])];
        },
      },
      hand(side?: 'left' | 'right') {
        const hand = side ? hands[side] : ballSide < 0 ? hands.right : hands.left;
        return hand ? hand.getWorldPosition(handAt) : null;
      },
      throwHand: () => (hands.right ? hands.right.getWorldPosition(handAt) : null),
      ballSide: () => ballSide,
      playing: () => playing,
      held: () => (inArm ? { ...inArm, share: tuckEase(tucked), grip: tuckEase(holding) } : null),
      caught() {
        // Winding up: it is in his throwing hand.
        if (playing === 'throw' && hands.right) return { at: hands.right.getWorldPosition(handsAt), tucked: 0 };
        // Laid out for the line (next gameplay), it is out in his ball hand, not tucked at a standing man's ribs.
        const out = !!st.tripped;
        if (out && hands.left && hands.right) return { at: (ballSide < 0 ? hands.right : hands.left).getWorldPosition(handsAt), tucked: 0 };
        if (!holder && swung > 0 && tucked >= 1) {
          const hand = ballSide < 0 ? hands.right : hands.left;
          return hand ? { at: hand.getWorldPosition(handsAt), tucked: 1 - tuckEase(swung) } : null;
        }
        if (tucked >= 1 || !hands.left || !hands.right) return null;
        hands.left.getWorldPosition(handsAt);
        handsAt.add(hands.right.getWorldPosition(otherHand)).multiplyScalar(0.5);
        return { at: handsAt, tucked: tuckEase(tucked) };
      },
      scale: body.scale,
      ...(sized ? { girth } : {}),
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
    // The first half of `warm` on its own: his body's shape and the head box his helmet is fitted to.
    warmBody(_t: unknown, opts: PlayerOptions) { fitFor(assets, figureBody(opts).spec); },
    // What is left after `warm`: his helmet (cached on the team by body and detail) and each mesh's bounds, by building him once.
    warmPieces(t: unknown, opts: PlayerOptions) {
      const f = player(t, opts);
      f.root.traverse((o: any) => { if (o.isMesh && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); });
      f.dispose();
    },
    // The slow part of a figure: his body's shape and the gear sewn to it (cached on the assets by body and uniform, so
    // `player` reuses it). Lazy levels with a detail: only that level's gear and the helmet's fit.
    warm(t: unknown, opts: PlayerOptions) {
      if (opts.movement) workLib(); // baked here (about 0.1 s on a desktop), not on the first line-up
      const body = figureBody(opts), spec = body.spec, outfit = outfitOf(t, opts);
      if (LEAN_WARM.lazyLevels && opts.detail) {
        gearLevel(assets, spec, outfit, FIGURES.levels.phone![levelOf(opts)]!);
        fitFor(assets, spec);
        sew(opts, body, outfit, levelOf(opts));
      } else gearFor(assets, spec, outfit);
    },
    ready(t: unknown, opts: PlayerOptions, detail: FigureDetail) {
      if (!LEAN_WARM.lazyLevels) return true;
      // Asked every frame while men wait: his outfit and body are read once (`opts` is his for as long as his figure is).
      let man = asked.get(opts);
      if (!man) asked.set(opts, (man = { spec: figureBody(opts).spec, outfit: outfitOf(t, opts), keys: {} }));
      return sewn.has((man.keys[detail] ??= gearKey(man.spec, man.outfit, levelOf({ detail }))));
    },
    closestBuilt(t: unknown, opts: PlayerOptions, detail: FigureDetail) {
      const own = opts.body;
      if (!own || !(own.heightIn > 0)) return null;
      const him = figureBody(opts), on = [...(wardrobe.get(`${levelOf({ detail })}|${(outfitOf(t, opts) as { key: string }).key}`)?.values() ?? [])];
      const near = on.filter((b) => b.type === him.type).sort((a, b) => Math.abs(a.bmi - him.bmi) - Math.abs(b.bmi - him.bmi))[0];
      // The same build at his own height: the weight that gives it (3d_engine reads builds as weight for height).
      return near ? { heightIn: own.heightIn, weightLb: near.bmi / bmiOf(own.heightIn, 1), position: near.position as FigureBody['position'] } : null;
    },
    disposeTeam() {},
    movement() { workLib(); },
    contact: kitContact(meta, cfg.clipSec),
  };
}
