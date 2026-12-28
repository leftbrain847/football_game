/**
 * The game screen's settings: the camera's shots, the pace of the flow between plays, the length of a game. Plain
 * data with documented defaults; the 3D layer and the rules read them, nothing is hard-coded in logic.
 */

/**
 * The camera is 3d_engine's broadcast rig (src/broadcast.js) framed by its football rule (kits/football/camera.js:
 * runs tight on the carrier, passes wide on the route tree until the throw, then the ball). These are the game's
 * own knobs on top.
 */
/** Which camera runs (`CameraConfig.style`): the TV broadcast camera, or Classic (main's camera before it, frozen). */
export const CAMERA_STYLES = ['tv', 'classic'] as const;
export type CameraStyle = (typeof CAMERA_STYLES)[number];

export interface CameraConfig {
  /**
   * The camera that runs, through src/game/camera.ts (the one interface): 'tv' (default), the TV all-22 broadcast camera
   * (#253, src/game/camera_tv.ts), or 'classic', the camera as it was before it, frozen (src/game/camera_classic.ts with
   * its own config, `CLASSIC_CAMERA`). This is the default for everyone (flipping it is this one line in a PR); a
   * player can pick Classic in Settings (J, 2026-12-11: "a light for when all other lights go out"; stored on the
   * device, src/client/camera_mode.ts), and `?camera=classic` (or `tv`) in the URL wins over both, for a tester
   * (`cameraFromQuery`). See docs/decisions/camera.md, "Classic beside TV, and removing the TV camera".
   */
  style: CameraStyle;
  /** 'auto': behind the play, held either way up (the sideline shot sideways only with `landscapeSideline`). */
  variant: 'auto' | 'sideline' | 'endzone' | 'behind';
  /**
   * With `variant` 'auto', a landscape screen turns to the rig's sideline shot (`fitCarrySideline` holds the carrier
   * `band.carryAtX` across). Off by default (J, 2026-12-06: "Landscape should not flip to sideline cam"): the camera
   * stays behind the play whichever way the phone is held. The sideline path is kept for a setting or a later look.
   */
  landscapeSideline: boolean;
  /** Ground kept in frame round the route tree, so the score bug and the controls don't cover it: yards behind the line and past the deepest route. */
  padBehindYds: number;
  padPastYds: number;
  /** Look this far ahead (seconds of the ball's flight) when following a pass. */
  ballLeadS: number;
  /**
   * Overrides on 3d_engine's broadcast rig (BROADCAST), section by section. Where the camera stands is `broadcast`'s
   * (every shot hands the rig its own `behind.back` and `behind.height`); these are the rig's other knobs: how far it
   * trails the play across (`behind.follow_x`), the strip it frames at zoom 0 and 1, the margin round the kept points,
   * and its widest lens (`fov.max`, degrees): wide enough that the lens widens rather than the rig dollying back, so the
   * camera stays where `broadcastPlace` put it, in front of the stands.
   */
  rig: RigOverrides;
  /**
   * The rig's look-ahead (`behind.ahead`, metres past the framing's centre) for each shot. The wide pass shot looks a
   * little behind the route tree, so the height the width leaves spare goes to the quiet turf behind the line and the
   * far stands slide up under the score bug; runs and the ball look ahead of the play.
   */
  aheadM: Record<'formation' | 'routes' | 'ball' | 'carrier' | 'dead', number>;
  /**
   * On defense: the formation shot keeps the line and the deepest defender (not their routes: yards behind the line and
   * past him); once it's live, until the ball goes anywhere, the shot sits between the passer and your man at
   * `liveZoom` (0 wide - 1 tight); `aheadM` as above, for defense.
   */
  defense: { padBehindYds: number; padPastYds: number; liveZoom: number; aheadM: Record<'formation' | 'routes' | 'ball' | 'carrier' | 'dead', number> };
  /**
   * The carry shot (J: zoom in further once a player is running with the ball, on a run after the handoff or after a
   * catch): tighter than the rule's run shot (the broadcast camera's lens zooms in: same place, same angle), the frame
   * led along his run so you see who's coming. The rig eases into it and back out at the whistle. Passes before the
   * throw keep J's wide shot.
   */
  carry: {
    /** 0 wide - 1 tight (the rig's `frame.tight` at 1). */
    zoom: number;
    /** Frame where he'll be this soon (his velocity times this), in seconds… */
    leadS: number;
    /** …never more than this far ahead of him, in yards. */
    maxLeadYds: number;
    /**
     * Who's coming: the nearest `threats` defenders ahead of him (no more than `behindYds` behind his shoulder) and
     * within `threatYds` stay in the frame, so a runner can see the man he has to beat and pick his hole. 0 = only him.
     */
    threats: number;
    threatYds: number;
    behindYds: number;
    /**
     * The least the carry shot shows (J, 2026-12-06: "camera zooms too far in post-handoff leaving no view or reaction
     * time on side attacking defenders"): `sideYds` either side of him, `aheadYds` downfield of him (with the ball in
     * the middle, as far behind him too), and every defender within `pursuitYds` of him from any side (`carryKeep`).
     */
    sideYds: number;
    aheadYds: number;
    pursuitYds: number;
  };
  /**
   * The ball in the middle of the screen behind the play (J, 2026-12-06: "ball should always be in the middle of the
   * screen with camera rotation keeping that 1 and downfield 2 as priorities"; `centerOnBall`, `ballTrimStep`): every
   * shot looks at the ball (before the snap, in the QB's hands, in the air, carried), the field running up the screen
   * and the camera turning toward the ball near a sideline (`rig.behind.follow_x`). The rig trails a moving ball, so the
   * look leads it by `leadS` seconds of its speed plus `deadZoneM` (the rig's dead zone) along its way, for speeds from
   * `minMoveMps` to `maxMps` (faster is a jump: a new snap); what that leaves is closed on where it was really drawn,
   * `trimGain` per second, at most `maxTrimM`. `on: false` is the framing rule's own placement (the carrier low, the
   * route tree banded), as before.
   */
  ball: { on: boolean; leadS: number; deadZoneM: number; minMoveMps: number; maxMps: number; trimGain: number; maxTrimM: number };
  /**
   * The broadcast camera (J, 2026-12-11: "Fix cameras to match their height and angle"): the TV's all-22 camera, high
   * and far behind the offense with a long lens, so the field shows mild perspective (the sidelines nearly parallel,
   * the yard lines closing up gently toward the far end zone) and the players read small but clear. Every shot stands
   * the camera here; Auto, Wide and Tight differ only in what the lens frames and how far along the line it stands.
   *
   * `landscape` (aspect at least `landscapeAspect`) is the TV camera: it sees the line of scrimmage from `elevDeg` above
   * the ground, `distM` away (25 deg, 100 m: 42 m up, 91 m behind the line, a press-box / high end-zone camera). Its
   * lens (Wide) holds `acrossYds` of ground across the screen at the line (both sidelines from either hash, and the
   * benches' edge), and it looks so the line sits `losAt` of the way down the screen. At 932 x 430 that is a 14 deg
   * (vertical) lens, about 21 yd behind the line to 58 past it, the field at 30 yd past the line 0.73 as wide as at 10
   * behind, and a player about 7% of the screen tall.
   *
   * `portrait`: the same camera raised, for an upright phone. At 25 deg the field's width across a 0.46 screen leaves
   * the frame's top above the horizon (the dark band J saw over the field); from `elevDeg` 42 the top of the frame is
   * about 16 deg under the horizon, so it meets the far field or the stands, and the line still sits `losAt` down with
   * about three times as much ground past it as behind. Steeper reads players shorter (from above): 42 is as steep as
   * keeps a player at the line 11 px tall (test/game/framing.test.ts). Its lens holds at least `acrossYds` across
   * (Wide also keeps every player, so a split end widens it).
   */
  broadcast: {
    landscape: BroadcastGeometry;
    portrait: BroadcastGeometry;
  };
  /**
   * The stands round the field, as the camera must stay in front of them and see over them (`standsClearM`): the
   * venue's bowl (3d_engine's kits/football/presets/pro_bowl.json through planStadium: the turf runs 9.1 m past each
   * end line and 14.6 m past each sideline, the stands start 3 m further, three tiers to 46.1 m back and 44.9 m up).
   * Modelled as a box round the field (the bowl's rounded corners sit further out, so the box errs on the safe side):
   * the stands start `fromEndLineM` past each end line and `fromSidelineM` past each sideline, and each of `tiers`
   * climbs from `baseM` up at `frontM` (metres past the stands' start) to `topM` at `backM`; behind a tier its back
   * stays solid (the deck above, the concourse under it). The camera's line of sight to the point it frames stays
   * `clearM` over the seats all the way (over the crowd's heads), and the camera stops `frontGapM` short of the first
   * place it wouldn't (in front of a tier's front edge, not under the deck above or among the seats), checked every
   * `stepM` along. `topM` of the last tier, `backM` past the far end line, is also how high the frame's top edge may
   * pass there, `topMarginM` under it (the rig's springs trail a lens that widens fast; `broadcastShot`: over that is
   * the dark over the stands). A test holds these to the plan.
   */
  stands: { fromEndLineM: number; fromSidelineM: number; tiers: StandsTier[]; clearM: number; frontGapM: number; stepM: number; topMarginM: number };
  /**
   * The camera as the player's own view (J, 2026-12-11; src/game/user_view.ts): set before the snap, its angle frozen
   * for the play, the next snap starting from where the player left it, a run and a pass each remembered. `defaults`:
   * the views a device starts with, from the `broadcast` camera's angle and lens. A pass (J, 2026-12-11: flick-to-throw
   * starts from the QB at the bottom middle) anchors on the QB's snap spot, `screenY` 0.9 (10% of the screen from the
   * bottom), the rest of the screen downfield: tilted `tiltDeg` steeper and `zoom` closer than the broadcast camera, as
   * the look tipped up that far would otherwise carry the frame's top over the far stands upright (the dark band); so
   * from every spot the top lands on the field or the stands. A run is `run.zoom` of the distance (a little closer), the line half way
   * down, so the bottom corners stay clear for the run thumbs: `thumbCorners`, for each orientation the share of the
   * width from each side and of the height from the bottom that the stick and the pad cover (measured on the 932 x 430
   * and 390 x 844 screens). `qbBehindYds`: the QB's spot behind the line when the snap spot isn't known (the ball sits
   * there before the snap). `limits`: how far the player can take it (`zoom` min and max, `yawDeg` either way,
   * `tiltDeg` min and max, `panYds` either way, `screenY` min and max, and the focal point never more than
   * `fieldMarginYds` off the field). `centerY`: the screen's middle, where a view with no `screenY` of its own falls
   * back to when read from storage. `lensIterations`: passes fitting the lens to the tilt it needs. `followPastYds`
   * (per view): the focal point follows the ball once it is this far past the line (null: `modes.wide`'s). `triggers`:
   * the only events that change the distance during a play (kept short: a catch zooms in on the carrier, `zoom` of the
   * distance frozen at the snap, the carrier centred whatever the pan).
   *
   * Zoom and tilt are relative to each orientation's `broadcast` camera (its distance, its elevation), so a stored view
   * looks different after the phone turns (the same zoom 1 is 100 m sideways, 120 m upright); yaw and pan are in the
   * field's own terms and read the same either way.
   */
  view: {
    defaults: { run: UserViewConfig; pass: UserViewConfig };
    thumbCorners: { landscape: { across: number; up: number }; portrait: { across: number; up: number } };
    qbBehindYds: number;
    limits: { zoom: [number, number]; yawDeg: number; tiltDeg: [number, number]; panYds: number; screenY: [number, number]; fieldMarginYds: number };
    centerY: number;
    lensIterations: number;
    triggers: Partial<Record<'catch', { zoom: number; onCarrier: boolean }>>;
  };
  /**
   * The player's camera choice (J, 2026-12-04; `withCameraMode`), all three from the `broadcast` camera's angle:
   * - Auto: the shots above (`cameraInput`), the lens framing them from the `broadcast` camera.
   * - Wide: the broadcast shot all play (`broadcastShot`): the `broadcast` lens on the line, held (not re-aimed at the
   *   ball); every player stays in frame, `wide.padYds` either side of him and led `wide.leadS` along his run (the
   *   lens widens for a long run or a deep route), and once the ball is
   *   `wide.followPastYds` past the line the shot follows it.
   * - Tight: Wide zoomed in (J: "same angle and lens, closer"): the camera `tight.distK` of the way along its line of
   *   sight, on the ball across, following it from `tight.followPastYds` past the line. Players outside the frame get
   *   their edge pointers; with `tight.keepOffense` on for the orientation (the #253 review: Tight on a pass is
   *   unplayable without your receivers) the lens widens before the snap to hold your whole offense where it stands
   *   and the box defenders, and all play the catch dots. On sideways (main's Tight test); off upright, where the
   *   splits span the field's width (0.02-0.98 across) and holding them leaves Tight's players Wide's size (1.00x),
   *   so upright Tight frames the box as main's did and the receivers get edge pointers. `tight.boxYds` and `boxDeepYds` are the box (`boxOf`): the line, the QB and the backs and
   *   TEs within `boxYds` of the ball across and `boxDeepYds` behind it (Auto's run shot).
   * - `fit`: how Wide and Tight hand the rig their lens: its tightest strip `frameTightM` (metres) at `margin` (the kept
   *   points are the lens), and the look-ahead searched (false position, at most `maxIterations` tries) between
   *   `aheadLoK` and `aheadHiK` times the camera's distance back plus `aheadHiM` metres: for the line `losAt` down
   *   (within `toleranceY` of the screen's height), and the frame's top no higher than the stands' top (`stands`;
   *   within `toleranceM` metres under it). The line's search starts from `guesses` closed-form guesses (the pitch
   *   that puts the line there for the last guess's lens) and a bracket `bracketM` metres either side of the last.
   */
  modes: {
    landscapeAspect: number;
    fit: { frameTightM: number; margin: number; aheadLoK: number; aheadHiK: number; aheadHiM: number; maxIterations: number; toleranceY: number; toleranceM: number; guesses: number; bracketM: number };
    tight: { boxYds: number; boxDeepYds: number; distK: number; followPastYds: number; keepOffense: { landscape: boolean; portrait: boolean } };
    wide: { followPastYds: number; padYds: number; leadS: number };
  };
  /**
   * J's framing (2026-12-04; Auto, under the modes): frame the players, never the field. Before the snap and on a pass
   * until the throw the shot is the 22 and the called routes (and the pads above) plus `marginYds` round them, from the
   * rig's usual spot: nothing in it reads the field's width or how far a ball can be thrown. A run (your call, before the
   * snap, and until the handoff) is the box (`modes.tight`'s box) plus `padYds` either side, its strip narrowed to
   * `frameTightM` and reached fast: the rig eases in `quickEaseS` (instead of its own) for `quickMs` after the shot turns
   * tight. Once someone carries the ball, the carry shot (`carry.sideYds`, `aheadYds`, `pursuitYds`; J, 2026-12-06: the
   * ±1 yd box "zooms too far in post-handoff"), eased at the rig's own pace; on the sideline shot it looks
   * `carryAheadM` past him.
   */
  frame: { marginYds: number; padYds: number; frameTightM: number; carryAheadM: number; quickEaseS: number; quickMs: number; catchPadYds: number };
  /**
   * Fitting a shot into the part of the screen left free (the tutorial: under the lesson card, over the dial; see
   * `fitBand` in camera.ts). The look-ahead is searched in `minAheadM`..`maxAheadM` so the kept points' middle sits on the
   * band's middle, and the rig's margin grows until they take at most `fill` of the band's height; `rounds` passes of both.
   * Held sideways with the sideline shot on (`landscapeSideline`, `fitCarry`) your carrier stands `carryAtX` of the way
   * across from the side he runs from (null: the rig's own lead), the focus `sideLeadPerMps` m further along per m/s.
   * (Behind the play the ball is in the middle, `ball`; that replaced the carrier held low, `carryAt`, on 2026-12-06.)
   * The catch dots: the wide shot keeps a box `frame.catchPadYds` round each (`FramingInput.catchPoints`); 3.5 since bodies let a receiver run 0.4 yd nearer the sideline (3 left one dot 2 px off on a slant); 4 since the shot fits evenly round the ball (`centerOnBall`; 3.5 left one dot 1 px over the inset on a slant); 5 since a back runs on his real legs (`run.bodies`, 0.8 yd/s faster: his dot leads him further, and 4 left it 6 px past the edge).
   */
  band: { rounds: number; fill: number; minAheadM: number; maxAheadM: number; carryAtX: number | null; sideLeadPerMps: number; carrySteps: number };
}

/** A user view (src/game/user_view.ts `UserView`): distance factor, degrees round and up, the focal point's offset in yards. */
export interface UserViewConfig { zoom: number; yawDeg: number; tiltDeg: number; panYds: { x: number; y: number }; anchor: 'line' | 'qb'; screenY: number | null; followPastYds: number | null }

/** The broadcast camera for one orientation (`CameraConfig.broadcast`): degrees, metres, yards, screen fraction (0 top - 1 bottom). */
export interface BroadcastGeometry { elevDeg: number; distM: number; losAt: number; acrossYds: number }

/** One tier of the stands (`CameraConfig.stands`): metres past where the stands start, metres up. */
export interface StandsTier { frontM: number; backM: number; baseM: number; topM: number }

/** Partial sections of 3d_engine's BROADCAST (metres, degrees): `behind`, `frame`, `fov`, `ease`, ... */
export type RigOverrides = Record<string, Record<string, number>>;

export interface FlowConfig {
  /** Each team gets this many possessions; the game ends after the last. */
  drivesPerTeam: number;
  /** The other team's possessions, if not `drivesPerTeam` (0: the game ends when your drive does, as in the Daily Drive). */
  theirDrives?: number;
  /**
   * A clocked game (J, 2026-12-06): the engine's game clock (`clock` in the base config: quarters, play clock,
   * timeouts) run by the league's rules, the AI's timeouts and tempo included; the game ends at the final whistle and
   * `drivesPerTeam` no longer ends it. Absent: the drive-count game.
   */
  clocked?: boolean;
  /** The game ends after this many snaps of your current drive (the Daily Drive's budget); none = no limit. */
  snapLimit?: number;
  /** The result stays on screen this long before the play picker comes back, in ms. */
  resultHoldMs: number;
  /**
   * After the result, on a down other than first (J, 2026-12-06: "the immediate jump into the play menu is too fast
   * and jarring"): the next snap lines up with nothing over it for `downBeatMs`, then the picker eases in over
   * `pickerEaseMs` (rising `pickerRisePx`). First downs, scores, tries and a new drive keep their own flow (`callBeat`).
   */
  downBeatMs: number;
  /**
   * The ending seen (J, 2026-12-07: "Some tackles still spawn the playbook immediately — like before I even know what
   * happened"): after any whistle (first downs included) no tap or key goes on, and the picker doesn't come, until
   * `endSeenMs` have passed and the whistle's tackle or pile clip has played out, waiting for the clip at most
   * `endSettleMaxMs`. Both are game time: at 0.5× they last twice as long (`endingSeen`).
   */
  endSeenMs: number;
  endSettleMaxMs: number;
  pickerEaseMs: number;
  pickerRisePx: number;
  /** The other team's plays run this many times faster than real time (1: you play defense in real time; Sim drive skips). */
  theirSpeed: number;
  /** Their drive gives up after this many plays (a safety net; the engine always ends a drive long before). */
  maxPlaysPerDrive: number;
  /** A big play gets the crowd on its feet: gains of at least this many yards. */
  bigPlayYds: number;
}

export interface ScreenConfig {
  /** Metres in a yard: the engine plays in yards, the 3D field is in metres. */
  yardM: number;
  camera: CameraConfig;
  flow: FlowConfig;
}

export const DEFAULT_SCREEN: ScreenConfig = {
  yardM: 0.9144,
  camera: {
    style: 'tv',
    variant: 'auto',
    landscapeSideline: false,
    padBehindYds: 6,
    padPastYds: 3,
    ballLeadS: 0.35,
    rig: { behind: { ahead: 6, follow_x: 0.6 }, frame: { tight: 9, wide: 40, margin: 1.03 }, fov: { max: 100 } },
    aheadM: { formation: 6, routes: -10, ball: 6, carrier: 6, dead: 6 },
    defense: { padBehindYds: 6, padPastYds: 3, liveZoom: 0.45, aheadM: { formation: 2, routes: 2, ball: 6, carrier: 6, dead: 6 } },
    carry: { zoom: 1, leadS: 0.6, maxLeadYds: 5, threats: 2, threatYds: 9, behindYds: 1, sideYds: 11, aheadYds: 10, pursuitYds: 12 },
    ball: { on: true, leadS: 0.25, deadZoneM: 1.2, minMoveMps: 0.5, maxMps: 40, trimGain: 2, maxTrimM: 6 },
    broadcast: {
      landscape: { elevDeg: 25, distM: 100, losAt: 0.6, acrossYds: 60 },
      portrait: { elevDeg: 42, distM: 120, losAt: 0.6, acrossYds: 40 },
    },
    stands: {
      fromEndLineM: 12.1,
      fromSidelineM: 17.6,
      tiers: [{ frontM: 0, backM: 18.7, baseM: 1.4, topM: 8.6 }, { frontM: 13.7, backM: 32.4, baseM: 16, topM: 25.1 }, { frontM: 27.4, backM: 46.1, baseM: 32.5, topM: 44.9 }],
      clearM: 2.5,
      frontGapM: 3,
      stepM: 0.5,
      topMarginM: 8,
    },
    view: {
      defaults: {
        run: { zoom: 0.8, yawDeg: 0, tiltDeg: 0, panYds: { x: 0, y: 0 }, anchor: 'line', screenY: 0.5, followPastYds: null },
        pass: { zoom: 0.8, yawDeg: 0, tiltDeg: 5, panYds: { x: 0, y: 0 }, anchor: 'qb', screenY: 0.9, followPastYds: null },
      },
      thumbCorners: { landscape: { across: 0.2, up: 0.42 }, portrait: { across: 0.37, up: 0.22 } },
      qbBehindYds: 5,
      limits: { zoom: [0.35, 1.6], yawDeg: 60, tiltDeg: [-15, 25], panYds: 30, screenY: [0.1, 0.95], fieldMarginYds: 5 },
      centerY: 0.5,
      lensIterations: 3,
      triggers: { catch: { zoom: 0.65, onCarrier: true } },
    },
    modes: {
      landscapeAspect: 1,
      fit: { frameTightM: 1, margin: 1, aheadLoK: -0.9, aheadHiK: 2, aheadHiM: 100, maxIterations: 16, toleranceY: 0.0005, toleranceM: 0.25, guesses: 2, bracketM: 1.5 },
      tight: { boxYds: 6, boxDeepYds: 8, distK: 0.65, followPastYds: 5, keepOffense: { landscape: true, portrait: false } },
      wide: { followPastYds: 15, padYds: 1, leadS: 0.5 },
    },
    frame: { marginYds: 1, padYds: 1, frameTightM: 5, carryAheadM: 2, quickEaseS: 0.12, quickMs: 450, catchPadYds: 5 },
    band: { rounds: 5, fill: 0.9, minAheadM: -30, maxAheadM: 60, carryAtX: 0.4, sideLeadPerMps: 0.5, carrySteps: 14 },
  },
  flow: { drivesPerTeam: 4, resultHoldMs: 1900, downBeatMs: 650, endSeenMs: 900, endSettleMaxMs: 3500, pickerEaseMs: 320, pickerRisePx: 28, theirSpeed: 1, maxPlaysPerDrive: 40, bigPlayYds: 15 },
};
