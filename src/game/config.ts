/**
 * The game screen's settings: the camera's shots, the pace of the flow between plays, the length of a game. Plain
 * data with documented defaults; the 3D layer and the rules read them, nothing is hard-coded in logic.
 */

/**
 * The camera is 3d_engine's broadcast rig (src/broadcast.js) framed by its football rule (kits/football/camera.js:
 * runs tight on the carrier, passes wide on the route tree until the throw, then the ball). These are the game's
 * own knobs on top.
 */
export interface CameraConfig {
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
   * Overrides on 3d_engine's broadcast rig (BROADCAST), section by section. A portrait phone is only 390 px across and
   * the route tree is the field's full width (wideouts on both sidelines), so the wide shot can't get closer without
   * losing a receiver: what it can choose is the angle and where the spare height goes. A lower camera stands the
   * players up (they read taller than from overhead); the frame is a hair tighter round the kept points.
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
   * catch): tighter than the rule's run shot, the camera lower and closer behind him, the frame led along his run so
   * you see who's coming. The rig eases into it and back out at the whistle. Passes before the throw keep J's wide shot.
   */
  carry: {
    /** 0 wide - 1 tight (the rig's `frame.tight` at 1). */
    zoom: number;
    /** Frame where he'll be this soon (his velocity times this), in seconds… */
    leadS: number;
    /** …never more than this far ahead of him, in yards. */
    maxLeadYds: number;
    /** The rig's `behind.back` and `behind.height` (metres) for this shot; the other shots use `rig.behind`'s. */
    backM: number;
    heightM: number;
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
   * The player's camera choice (J, 2026-12-04; `withCameraMode`): Auto is the shots above as they are.
   * Tight: the box fills the screen before the snap (the line, the QB and the backs and TEs within `boxYds` of the ball
   * across the field and `boxDeepYds` behind it, `padYds` either side), the look on its middle, the camera low and close
   * (`presnap`: metres behind the box's middle and above the ground); on a carry the carrier and his nearest
   * `carry.threats` defenders fill it from `carry`'s spot. The rig's tightest strip is `frameTightM` across, and the
   * camera never comes nearer the play than `minClearM` (so it can't sit in a player). Other shots: zoom up `zoomUp`.
   * Wide holds the pass shot all play: zoom no more than `wide.zoom`, every player in frame, the rig's own placement.
   *
   * Held sideways (aspect at least `landscapeAspect`; J, 2026-12-11, from his iPhone Home Screen app), both change:
   * - Tight before the snap (`tight.landscape`): the whole offense (both widest receivers) and the box defenders (within
   *   `boxYds` of the ball across and `defDeepYds` past the line), `padYds` either side, fitted into the screen between
   *   the score bar and the controls (`band`, 0 top - 1 bottom), from `backM` behind and `heightM` up. The low, close
   *   box shot above filled a short, wide screen with two backs and cut the defense and a receiver off. On a carry, the
   *   Auto carry shot (`carry`'s keep) from `carry.backM` behind and `carry.heightM` up, not the carrier and three
   *   tacklers from low (players a quarter of the screen tall).
   * - Wide (`wide.broadcast`): the TV all-22 view behind the offense. The camera `heightM` up and `backM` behind the line
   *   (or the ball, once it is `followPastYds` past the line), its look chosen so the ground `behindYds` behind the line
   *   and `aheadYds` past it fit the screen's height evenly, and `acrossM` of ground across at the look (the field's
   *   width and the benches); every player stays in frame. With these the line sits about 60% down a 2.16:1 screen and a
   *   player stands about 4% of its height.
   * Upright, Tight and Wide are as above.
   */
  modes: {
    landscapeAspect: number;
    tight: {
      zoomUp: number; boxYds: number; boxDeepYds: number; padYds: number; frameTightM: number; minClearM: number;
      presnap: { backM: number; heightM: number; aheadM: number };
      carry: { backM: number; heightM: number; aheadM: number; threats: number };
      landscape: { defDeepYds: number; padYds: number; backM: number; heightM: number; band: { top: number; bottom: number }; carry: { backM: number; heightM: number } };
    };
    wide: {
      zoom: number;
      broadcast: { backM: number; heightM: number; behindYds: number; aheadYds: number; acrossM: number; followPastYds: number };
    };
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
   * The catch dots: the wide shot keeps a box `frame.catchPadYds` round each (`FramingInput.catchPoints`); 3.5 since bodies let a receiver run 0.4 yd nearer the sideline (3 left one dot 2 px off on a slant); 4 since the shot fits evenly round the ball (`centerOnBall`; 3.5 left one dot 1 px over the inset on a slant).
   */
  band: { rounds: number; fill: number; minAheadM: number; maxAheadM: number; carryAtX: number | null; sideLeadPerMps: number; carrySteps: number };
}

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
    variant: 'auto',
    landscapeSideline: false,
    padBehindYds: 6,
    padPastYds: 3,
    ballLeadS: 0.35,
    rig: { behind: { back: 40, height: 30, ahead: 6, follow_x: 0.6 }, frame: { tight: 9, wide: 40, margin: 1.03 } },
    aheadM: { formation: 6, routes: -10, ball: 6, carrier: 6, dead: 6 },
    defense: { padBehindYds: 6, padPastYds: 3, liveZoom: 0.45, aheadM: { formation: 2, routes: 2, ball: 6, carrier: 6, dead: 6 } },
    carry: { zoom: 1, leadS: 0.6, maxLeadYds: 5, backM: 26, heightM: 19, threats: 2, threatYds: 9, behindYds: 1, sideYds: 11, aheadYds: 10, pursuitYds: 12 },
    ball: { on: true, leadS: 0.25, deadZoneM: 1.2, minMoveMps: 0.5, maxMps: 40, trimGain: 2, maxTrimM: 6 },
    modes: {
      landscapeAspect: 1,
      tight: {
        zoomUp: 0.3, boxYds: 6, boxDeepYds: 8, padYds: 1, frameTightM: 5, minClearM: 6, presnap: { backM: 9, heightM: 9, aheadM: 6 }, carry: { backM: 11, heightM: 7, aheadM: 2, threats: 3 },
        landscape: { defDeepYds: 8, padYds: 2, backM: 22, heightM: 14, band: { top: 0.14, bottom: 0.74 }, carry: { backM: 18, heightM: 13 } },
      },
      wide: { zoom: 0, broadcast: { backM: 16, heightM: 22, behindYds: 12, aheadYds: 60, acrossM: 60, followPastYds: 15 } },
    },
    frame: { marginYds: 1, padYds: 1, frameTightM: 5, carryAheadM: 2, quickEaseS: 0.12, quickMs: 450, catchPadYds: 4 },
    band: { rounds: 5, fill: 0.9, minAheadM: -30, maxAheadM: 60, carryAtX: 0.4, sideLeadPerMps: 0.5, carrySteps: 14 },
  },
  flow: { drivesPerTeam: 4, resultHoldMs: 1900, downBeatMs: 650, endSeenMs: 900, endSettleMaxMs: 3500, pickerEaseMs: 320, pickerRisePx: 28, theirSpeed: 1, maxPlaysPerDrive: 40, bigPlayYds: 15 },
};
