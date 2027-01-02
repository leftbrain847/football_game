/**
 * The game screen: you against the AI in a 3D stadium. Pick a play (5 runs, 5 passes), line up (tap a receiver to
 * change his route), hike, play it with RedZone's controls, read the result, next play. When the AI has the ball you
 * watch its plays at speed (Skip sims the rest of the drive). The rules are the engine's; the flow, camera, view flip
 * and controls are the pure modules in src/game; this file wires them to the DOM, the clock and three.js.
 */
import * as THREE from 'three';
import { perfInfo, perfPlay, perfRun, startPerfOverlay } from './debug_perf';
import { EDITOR } from '../teams/editor';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import {
  isQbPlay,
  qbPlays,
  canMove,
  reachReady,
  stumbleOf,
  canPump,
  applyHumanInputs,
  applyPresnapInputs,
  canRun,
  canKeepIn,
  keptIn,
  defaultDefender,
  defenderAction,
  type DefenderAction,
  canGetOff,
  nextFloat,
  duBallCue,
  duInTheAir,
  duRushCue,
  duSwitchTo,
  nearestDefenderToBall,
  catchPlan,
  createPlay,
  DEFAULT_GAME_CONFIG,
  deepMerge,
  resolveConfig,
  applyPlay,
  houseRuling,
  isReceiver,
  runDefOf,
  renderView,
  clockPlaySnap,
  type ClockPlayKind,
  type PlayDef,
  type PlaySetup,
  type ResolvedConfig,
  step,
  type DeepPartial,
  type GameConfig,
  type LayeredConfig,
  type PlayState,
  type PlayerInput,
  type RenderView,
  type SimEvent,
  type DefenseCall,
  type ThrowStyle,
  type Vec,
  callContext,
  type FourthDownCall,
} from '../../../engine/src';
import {
  advance,
  actionLabel,
  calloutFor,
  coverageLines,
  cuesFor,
  cycleDefender,
  DEFAULT_DEFENSE_CONTROLS,
  defenseDial,
  describePlay,
  type DefenseControlsConfig,
  DEFAULT_DEFENSE_CALLS,
  DEFAULT_SOUND,
  playSeed,
  yourDefenseCall,
  yourDefenseLayers,
  yourDefenses,
  type DefensivePlay,
  type YourCall,
  type YourDefense,
  type CoverageLine,
  type DefenseCallsConfig,
  ballOn,
  dimsOf,
  blendDots,
  cameraInput,
  aimShot,
  ballTrimStep,
  NO_OFFSET,
  type GroundOffset,
  withCameraMode,
  toWorld,
  type CameraMode,
  controlsHelp,
  catchDots,
  classifyGesture,
  dealReceiverKeys,
  DEFAULT_MOVE_CONTROLS,
  moveCue,
  looseLive,
  moveInput,
  headingOnScreen,
  moveCallout,
  motionOf,
  moveShown,
  newStick,
  stickStep,
  stickTick,
  type StickMove,
  DEFAULT_CONTROLS,
  DEFAULT_SCREEN,
  dialSteer,
  digitOfCode,
  downAndDistance,
  aiTry,
  aiKick,
  aiPlayOf,
  aiSnapOf,
  type AiCaller,
  type AiCallers,
  type AiPlay,
  clockNoteWords,
  canCallTimeout,
  canHurry,
  DEFAULT_YOUR_CLOCK,
  quickCalls,
  setHurry,
  timeoutLabel,
  yourTimeout,
  chooseTry,
  kickDown,
  kickTry,
  type KickTaken,
  tryChoices,
  finishPlay as finishGamePlay,
  resultTone,
  LiveLog,
  fromWorld,
  keyAction,
  marksShown,
  momentOf,
  newGame,
  nextOf,
  nextPlay,
  pickAt,
  receiverTints,
  rigConfig,
  rigFor,
  cameraFromQuery,
  quickFor,
  rigVariantFor,
  shotVariantFor,
  simTheirDrive,
  slingRelease,
  slingSpot,
  snapToDot,
  steerFromKeys,
  throwFor,
  type CatchDot,
  type ControlsConfig,
  type FieldSize,
  type GameState,
  type MoveControlsConfig,
  type Lineups,
  type NextPlay,
  type PlayRecord,
  type ReceiverKeys,
  type Sample,
  type ScreenConfig,
  type SoundConfig,
  type Stage,
  lessonBase,
  ballAt,
  demoAim,
  demoFrame,
  demoStart,
  demoFor,
  flickGhost,
  pullFor,
  lessonWords,
  lessonHikeWords,
  lessonWaitsForHike,
  lessonKeep,
  lessonPlay,
  drillKick,
  drillOwn,
  type ScreenBand,
  lessonVerdict,
  theirLessonThrow,
  nextLesson,
  afterSkip,
  type SkipChoice,
  coachFacts,
  coachNote,
  DEFAULT_COACH,
  trackOpen,
  type TestSetup,
  withTestSetup,
  addRep,
  DEFAULT_TEST_SETUP,
  EMPTY_TEST_SETUP,
  lineupOfTestTeam,
  REP_CONFIG,
  repLine,
  repMark,
  repPlayId,
  repPlayType,
  repSlots,
  repSnap,
  repSummary,
  repWon,
  type RepSide,
  type RepSpec,
  type RepTally,
  type TestSetupConfig,
  type CoachConfig,
  type CoachInput,
  type OpenTrack,
  type LessonConfig,
  type TutorialConfig,
  runSlice,
  canSwapKit,
  callBeat,
  endingSeen,
  mayGoOn,
  DEFAULT_WARM,
  LEAN_WARM,
  sliceDue,
  rosterWarmList,
  SPREAD_WARM,
  type LeanWarmConfig,
  type SpreadWarmConfig,
  type WarmConfig,
} from '../../game';
import type { LearnedRun } from './learned_run';
import { backBy, cameraView, carryShift, drawnView, drawShift, endRep, OKLAHOMA, oklahomaSnap, onBy, repPoints, scoreEvents, startOklahoma, type OklahomaSession } from '../../game/oklahoma';
import { ageOf, DEFAULT_MILESTONE_CONFIG, figureBodiesOf, jerseysOf, kickersOf, milestoneText, pickMilestone, shortName, snapMilestones, withoutPlayers, type GameBox, type GameMilestones, type Milestone, type LineupPlayer, type PlayerId, type Position, type TeamLineup } from '../../franchise';
import { axisOfPlay, difficultyLayer, edgeOf, guideOpacity, levelLabel, readsOf, type DifficultySide } from '../../game/difficulty';
import { tryBanner, trySituation } from '../../game/try_words';
import { runHoleDots, type RunHoleDot } from '../../game/run_guide';
import { DEFAULT_AD_IDEAS } from '../../game/next/ad_ideas';
import { AdMemory } from '../../game/next/ad_plan';
import type { ScoutLevel } from '../../game/scout_report';
import { NEXT_PB } from '../../game/next/pb';
import { pbAiPlay } from '../../game/next/pb_ai';
import { guidedRun, optionCue, pbHint, OPTION_CUE, pbAxis, pbGuideOf, pbKind, pickerBook } from '../../game/next/pb_screen';
import { closest, CUE_GAP, GLANCES, KICK_CUE } from '../../game/glance';
import { sideWords, thumbSides, thumbsLine } from '../../game/two_thumbs';
import { POCKET_IDLE, pocketStep, pocketTick, type PocketStickState } from '../../game/pocket_stick';
import { DEFAULT_SLING_RING, ringGeometry, ringPull } from '../../game/sling_ring';
import { snapFaded } from '../../game/hud_fade';
import { bugClock, bugDown } from '../../game/score_bug';
import { controlSpots, DEFAULT_CONTROLS_LAYOUT, DEFAULT_FLICK_PAD, DEFAULT_STICK_LOOK, POCKET_STICK_LOOK, padArmOf, padLitAt, PAD_ARMS, type ControlsLayout, type FlickPadConfig, type PadArm } from '../../game/flick_pad';
import { DIFFICULTY_COPY, difficultyPanel, loadDifficulty, saveDifficulty, storage } from '../difficulty';
import { loadTries, triesLayer } from '../tries';
import { openingSpeed, saveSpeed, speedPanel } from '../game_speed';
import { loadPace, pacePanel, savePace } from '../pace';
import { controlsSidePanel, loadControlsSide, saveControlsSide } from '../controls_side';
import { CONTROL_PLACES, loadLayouts, resetLayouts, saveLayout } from './control_places';
import { DEFAULT_TAP_THROW, dotUnder, tapHold, tapRelease, tapsAway, tapThrowInput, type TapDot } from '../../game/tap_throw';
import { blendShare, DEFAULT_INPUT_RESPONSE, responseNow, sameHold, tickEarly, viewBetween, type InputResponseConfig } from '../../game/input_response';
import { groundAt } from './ground_at';
import { FeelImpact } from './feel_impact';
import { feelOn, feelRows, FEEL_FEATURES } from '../../game/feel/settings';
import { controlsOff, THROW_METHOD, throwMethod, throwStickOn } from '../../game/throw_method';
import { loadThrowControl, saveThrowControl, throwControlPanel } from './throw_control';
import { mountThrowTuning } from './throw_tuning'; // TEMP-UAT
import { mountCameraAdjust } from './camera_adjust';
import { applyLosShift } from './los_shift';
import { freeCamHands } from './free_cam';
import { overrideCamera, type CamAdjust } from '../../game/camera_adjust';
import { BL_GO, BL_WORDS } from '../../game/next/bl';
import { drawHike, drawHoldDial, drawPadCalls, drawMarks, drawPlacing, drawStartRing, drawTrail } from './flick_draw';
import { padPick, type PadDirection, type PadPlay } from '../../game/pad_plays';
import { carryOn, countRush, DEFAULT_AFTER_WHISTLE, inTail, rushCounting, rushKey, rushOffer, rushWay, stillCarrying, type CarryRun, type RushCount, type RushKind } from '../../game/after_whistle';
import { DEFAULT_PITCH_PAD, onPitch, pitchAwake, pitchMen, pitchTo } from '../../game/pitch_pad';
import { DEFAULT_PAD_SWIPE, padGesture, padWay, PAD_WAYS } from '../../game/pad_swipe';
import { HOLD_LOCK, DEFAULT_PRESNAP_CAMERA, holdDialCentre, holdStep, scrollHold, startHold, stickTurn, type CameraHold } from '../../game/presnap_camera';
import { attackSign } from '../../game/frame';
import { fixedCamera, type FixedCameraHeld } from '../../game/camera_fixed';
import { between as framingBetween, CAMERA_HANDS, grounded, midOf, pairKind, type PairKind, pulled, raised, slid, spreadOf, swipeAxis } from '../../game/camera_hands';
import { DEFAULT_CAMERA_DIAL, dialedPos, screenSampleToField, screenToField, stickHeading, swipeYaw, turnYaw } from '../../game/camera_dial';
import { DEFENSE_CAMERA, followStep, nextDefenseView, shotOn, sideLine, turnedRadar, type Follow } from '../../game/defense_camera';
import { defenseCameraRow, loadDefenseCamera, saveDefenseCamera } from './defense_camera';
import { flickArmOf, DEFAULT_FLICK_THROW, DEFAULT_FLICK_TUNING, flickLabel, flickMarkWords, flickMph, flickRelease as releaseRule, flickSpeed, dpadHike, presnapPress, reachYds, trimTrail, within } from '../../game/flick_throw';
import { CONTROLS_GONE, controlAt, DEFAULT_CONTROL_PLACES, dropControl, picksUpOnLongPress, resolvePlaces, shownPlaces, withHudTop, type ControlId, type LayoutKind } from '../../game/control_places';
import { loadRunRealism, runRealismPanel, saveRunRealism } from '../run_realism';
import { KickPlay, type KickAsk } from './next/kick';
import type { KickCall } from '../../game/next/ki_scene';
import { fieldGoalDistance, ratingDelta, type KickPress, type SeriesState, type Team } from '../../../engine/src';
import { finishReturn, kickOnside, kickoffDue, onsideTime, kickoffToReturn, puntToReturn, RETURN_PLAY_ID, returnPlay, type KickToReturn } from '../../game/next/ki_return_game';
import { ENGINE_FOURTH, kickOffers, type KickOffer } from '../../game/next/ki_offer';
import { runRealismLayer } from '../../game/run_realism';
import { NEXT_NONE, nextHas, NEXT_FEATURES, nextLayers } from '../../game/next';
import { catchCallout, catchPadWords, catchWay, DEFAULT_CATCH_PAD } from '../../game/next/ct_pad';
import { mikeCall, mikeWords, type MikeCall } from '../../game/next/mike_note';
import { DEFAULT_DU_PAD, duArms, duCallout, duChoices, duHelp, duInput, duOnWord, duPress, duSwipe, duWords } from '../../game/next/du_pad';
import { drawDuBall, drawDuCue, drawDuTap } from './next/du_draw';
import { CLEAR_SKY, skyFor, skyLayers, skyWords, slantOf, type GameSky } from '../../game/next/wx_weather';
import { drawPrecip } from './next/weather';
import { nextHelp } from '../../game/next/next_help';
import { luminance } from '../../game/team_paint';
import { qbBodyCue, qbBodyNote } from '../../game/next/qb_cue';
import { biteLayer, leagueCheck, leagueKickNow, smartLeaguePlay, theirCheckOf, theirKicks, theirPlayOf } from '../../game/next/ao_calls';
import { DEFAULT_PLACEMENT_DRAG, placementOffset, placementSpot, placementWords, PLACEMENT_HINT } from '../../game/next/placement_drag';
import { StaminaTrack, windedWord } from '../../game/next/wx_stamina';
import { barOpacity, ENERGY_BAR, EnergyMeter, NO_ENERGY, sinceSnapS, type KeepClear } from '../../game/next/energy_bar';
import { drawHas } from '../../game/next/drawing';
import { DEFAULT_PUMP_CONTROL as PUMP, pumpAim, pumpShown } from '../../game/next/qb_pump';
import { UndrawnEvents } from '../../game/undrawn_events';
import { DEFAULT_LINE_CONTROLS as LC, defensePad, defensePadWords, flickKeeps, hotRoute, jobMove, jobOf, keepMove, lineHelp, lineKey, lineManOf, mikeMove, protectionMarks, showMove, slideMove, snapAfterCall, caughtJumping, countMove, type LineMan, type LineMove } from '../../game/next/ps_controls';
import { QUICK_REPLAY_WORDS, QuickReplay, type SavedReplay } from './presentation/quick_replay';
import { topPlayScore, DEFAULT_TOP_PLAY } from '../../game/presentation/top_play';
import { cardEl, CardDeck } from './presentation/deck';
import { replayCaption } from '../../game/presentation/replay_caption';
import { DEFAULT_KNEEL as KN, kneelOffer } from '../../game/kneel';
import { betweenPlays, DEFAULT_BETWEEN_PLAYS, noteSnap, startBetween } from '../../game/presentation/between_plays';
import { NO_READS, readPlay, readsOn, readsShown, type Reads } from '../../game/next/rd';
import { FeelSound } from './feel_sound';
import { kickHeard, type KickRecord } from '../../game/feel/crowd';
import { kickToHear } from '../../game/next/ki_sound';
import { catchLook, CATCH_CAMERA } from '../../game/next/pl_catch_camera';
import { MQ_OFF } from '../../game/next/mq';
import { FieldFx } from './next/field_fx';
import { surfaceOf } from '../../game/next/fx_field';
import { loadNext, nextPanel, saveNext } from './next/panel';
import { BC_GAUGE, BC_NO_DOWNS, BC_WORDS, chainWord, freezeCallout, stumbleCallout } from '../../game/next/bc';
import { loadTipsOn, saveTipsOn, tipsPanel } from '../tips_choice';
import { lookedOff, Tips, TIPS, tipsUsed, type TipWhen } from '../../game/next/tips';
import { drawBalance } from './next/bc_draw';
import { moveEnergy } from '../../game/next/move_energy';
import { STAR_TAG, edgeTag, starCallout, starTags } from '../../game/next/st';
import { drawStarTags } from './next/st_draw';
import { bzTestSetup, heldSetup, keepStored } from '../../game/next/bz_setup';
import { carrierZoom, zoomShot, zoomStep } from '../../game/next/bz_draw';
import { tkCallout, type TkTold } from '../../game/next/tk';
import { sharedLevel, sharedLevelWords } from '../../game/shared_level';
import { DEFAULT_STICK_PACE, autoPaceLayer, paceStep, paceZone, type PaceZone } from '../../game/pace';
import { loadTestSetup, saveTestSetup, TEST_SETUP_COPY, testSetupPanel, type PlayerSource } from '../test_setup';
import { CAMERA_CHOICE, loadCameraMode, loadCameraStyle, loadRadar, radarPanel, saveCameraMode, saveRadar } from '../camera_mode';
import { CUSTOM_VIEWS, leaveForStandard, nextView, openingView, pickCustomView, pickedView, saveCustomView, viewAdjust, type CustomView } from '../../game/custom_views';
import { loadCustomViews, saveCustomViews, viewPickerPanel } from './custom_views';
import { adjustFrom, CAMERA_PRESETS, presetFraming, viewBase } from '../../game/camera_presets';
import { POINTERS, RADAR, aimAtPointer, edgePointers, radarPick, radarView, type EdgeMarker, type RadarView } from '../../game/pointers';
import type { TeamSpec } from '../../teams';
import type { Warehouse } from '../../league/playlog';
import type { GameRun, PeekedStep } from '../../league/match';
import { DEFAULT_FOURTH_ASK, fourthAsk, type FourthAsk } from '../../game/fourth_ask';
import { isRefused, LeagueGame, TakenInputs, type Banner, type LayersFor, type LeagueKick, type SnapPlayback, type YourLineup } from '../../game/league_game';
import { drawLogo } from '../teams/draw';
import { mount, type SvgNode } from '../teams/svg';
import { carrierIdOf, compileProgram, type PlayProgram } from '../../league/adapt/program';
import { baseProgram } from '../../league/match';
import type { LineChange } from '../../league/adapt/legality/line_change';
import { carrierChoices, carrierLayers, carrierRowShown, defaultCarrierId, motionChoices, routeChoices, whyRefused, CARRIER_CHOICES, type LineChoice, type LineContext } from '../../game/line_choices';
import { staffCaller, type LiveStaff } from '../../game/staff_calls';
import { coachSuggestions, pickerIdOf } from '../../game/coach_suggest';
import { STILL_LABEL, StillCamera } from '../../game/still_camera';
import { learnedNote, pickerTag } from '../../league/adapt/know';
import { bookPrograms, staffBookPlays } from '../../game/staff_book';
import { DEFAULT_PRESNAP, audibleCalls, audibleOfKey } from '../../game/presnap';
import { flipLayers, flipOnEnter, flippedConfig } from '../../game/flip';
import type { TeamStaff } from '../../league/adapt/staff';
import { evolved } from '../../league/adapt/defense_evo';
import type { DefenseDesign } from '../../league/adapt/defense_design';
import type { EpModel } from '../../league/adapt/epa';
import { loadSuggest, saveSuggest, suggestPanel } from '../coach_suggest';
import { addSnap, endedQuarter, quarterReport, type QuarterSnap, type QuarterTally } from '../../game/quarter_report';
import { loadQuarterReport, quarterReportPanel, saveQuarterReport } from '../quarter_report';
import { quarterCard } from './quarter_card';
import { el } from '../ui';
import { Sound } from './audio';
import { BUILD_WORDS } from '../build_stamp';
import { DEFAULT_DIAGRAM, defenseDiagram, playDiagram, routeLines, runArrow } from './diagram';
import { Hud, type PickerCard } from './hud';
import { glanceSvg } from './glance';
import { twoThumbsSvg } from './thumbs';
import { STAND_IN_KIT, type PlayerKit } from './players';
import { loadRealPlayers } from './real_players';
import { DEFAULT_STAGE, Stage as Venue, type StageConfig } from './stage';
import { FieldPlay } from './world';
import { looksOf } from './looks';
import { facePortrait, faceSource } from '../faces';
import { toyColour } from '../../game/toy';
import { loadToyLook, saveToyLook, toyLookPanel } from './toy';
import { lookFor, endlessLook, lookForRep, lookPaint, lookTints, type FigurePaint } from '../../game/field_look';
import { figureMarks, HIGHLIGHT, involvedIds, tagText, uniformIds } from '../../game/highlight';
import { highlightPanel, loadHighlight, saveHighlight } from './highlight';
import { fieldLookPanel, loadFieldLook, saveFieldLook } from '../field_look';
import { hikeSpots as hikeSpotEls } from './hike_spots';
import { BUTTON_PLACES, menuButtons, onScreen, pickerButtons, type HudButton, type MenuState } from '../../game/hud_buttons';
import { DEFAULT_GAME_DEPTH, DEPTH_STRINGS, DEPTH_UNITS, depthChanges, depthOnLeave, depthSlotRows, GAME_CHART, InGameDepth, isGameChart, savedOrders, withStart, withString, type DepthString, type DepthUnit, type GameDepth, type SlotOrder, type Youth } from '../../game/game_depth';
import { NEXT_PT, ptIn } from '../../game/next/pt';
import { boxScore, depthRows, DEFAULT_PAUSE_MENU, FrameBuffer, pauseReel, playByPlay, ReplayGate, type PauseMenuConfig, type PbpLine } from '../../game/pause_menu';
import type { ReplayReel } from '../../game/replay_reel';
import { throwWithin } from '../../game/passer_facing';
import { playOn } from './live_play';
import { DEFAULT_MOTION_PICK } from '../../game/motion_pick';
import './game.css';

/** The run arrow's id among the drawn lines (its color is the play card's, `DEFAULT_DIAGRAM.colors.run`). */
const RUN_MARK = 'run:arrow';

export interface GameScreenConfig {
  /** A fresh press doesn't wait for its tick (src/game/input_response.ts): off, or on with Next gameplay. */
  response: InputResponseConfig;
  screen: ScreenConfig;
  controls: ControlsConfig;
  stage: StageConfig;
  /** Receiver tints, left to right (RedZone: each receiver wears his own muted colour). */
  tints: string[];
  /** The AI's plays line up for this long before the snap, ms (real time). */
  theirPresnapMs: number;
  /** Hints show for your first this many plays. */
  hintPlays: number;
  /** Where the steering stick (bottom left) and the d-pad (bottom right) sit (src/game/flick_pad.ts `controlSpots`). */
  layout: ControlsLayout;
  /** The flick pad: its rings, how long a move's arm stays lit, its colours. */
  pad: FlickPadConfig;
  /** Turn the crowd up for this long after a big play, ms. */
  cheerMs: number;
  /** RedZone's cues and the crowd bed (src/game/sound.ts). */
  sound: SoundConfig;
  /** Ball-carrier moves: gestures, keys, the hint and the tackler cue (src/game/moves.ts). */
  moves: MoveControlsConfig;
  /** Your defensive calls and how the coverage is drawn (src/game/defense.ts). */
  defense: DefenseCallsConfig;
  /** Playing a defender: keys, the action button's labels, callouts (src/game/defense_controls.ts). */
  defenseControls: DefenseControlsConfig;
  /** Swap in 3d_engine's real players (skinned bodies, uniforms, motion clips) once they load; off = the stand-ins. */
  realPlayers: boolean;
  /** The coaching note after your snaps (src/game/coach.ts): always in the tutorial, in games when `inGames`. */
  coach: CoachConfig;
  /** Warming the real players in slices between frames once they load (src/game/warm.ts). */
  warm: WarmConfig;
  /** Lean warm-up: only the men on the field, each at the detail he is drawn at; the incoming units pre-built at a change of possession (src/game/warm.ts `LEAN_WARM`). */
  lean: LeanWarmConfig;
  /** Where the warm-up's slices go: split, spaced out, never while the ball is live (src/game/warm.ts `SPREAD_WARM`). */
  spread: SpreadWarmConfig;
  /** The pause menu: how many snaps keep their drawn frames, how long the play-by-play is, its keys (src/game/pause_menu.ts). */
  pause: PauseMenuConfig;
}

export const DEFAULT_GAME_SCREEN: GameScreenConfig = {
  screen: DEFAULT_SCREEN,
  controls: DEFAULT_CONTROLS,
  stage: DEFAULT_STAGE,
  tints: ['#ff8a5c', '#5cc8ff', '#c38bff', '#7be08a', '#ffd166'],
  theirPresnapMs: 2600,
  hintPlays: 3,
  layout: DEFAULT_CONTROLS_LAYOUT,
  pad: DEFAULT_FLICK_PAD,
  cheerMs: 2600,
  sound: DEFAULT_SOUND,
  moves: DEFAULT_MOVE_CONTROLS,
  defense: DEFAULT_DEFENSE_CALLS,
  defenseControls: DEFAULT_DEFENSE_CONTROLS,
  realPlayers: true,
  coach: DEFAULT_COACH,
  warm: DEFAULT_WARM,
  lean: LEAN_WARM,
  spread: SPREAD_WARM,
  pause: DEFAULT_PAUSE_MENU,
  response: DEFAULT_INPUT_RESPONSE,
};

/** The first-run tutorial on this screen (src/game/tutorial.ts): its lessons, and where to go after (`skip` or the end card's Play). */
export interface TutorialRun {
  config: TutorialConfig;
  /** Finished or skipped (marks it done): `play` from the end card's Play, `menu` from Skip or the ‹ button. */
  onDone: (then: 'play' | 'menu') => void;
  /** The last lesson passed (the end card is up): mark it done even if they leave another way. */
  onFinish: () => void;
  /** Players the Test setup can pick from (league teams, your franchise); loaded on first need. */
  players?: () => Promise<PlayerSource[]>;
}

/**
 * Play rep (src/game/rep.ts): one play snapped again and again from the same spot, from either side of the ball, by
 * average players unless the test setup brings others in. No clock, no drive, no score; nothing is saved.
 */
export interface RepRun {
  play: PlayProgram | string;
  /** The play's name, for the top line. */
  name: string;
  /** The side you start on (Change side flips it). */
  side: RepSide;
  /** On offense, the defenses offered (the calls the play faced most, most first): the first is the default. None: the engine's coordinator calls it. */
  calls: readonly { label: string; call: DefenseCall }[];
  /** Players and teams the test setup can bring in; loaded on first need. */
  players?: () => Promise<PlayerSource[]>;
}

/** Play rep's test setup is stored apart from the tutorial's (its spots are every spot of a play). */
export const REP_TEST_SETUP: TestSetupConfig = { ...DEFAULT_TEST_SETUP, storageKey: 'football-game.rep-test.v1' };

/** The Coach's suggestion row's words. */
export const SUGGEST_WORDS = { head: 'Coach' };

export const REP_COPY = {
  next: 'Next rep ▸',
  changeSide: 'Change side',
  back: 'Play page',
  runInstead: 'Run it instead ▸',
  vs: 'vs',
  coordinator: 'AI call',
  reps: (n: number) => `${n} rep${n === 1 ? '' : 's'}`,
};

// 3d_engine's real players load once a page (./real_players.ts); `preloadRealPlayers` starts it early (the quick game's
// team picker), so a game's first snap isn't waiting on the download and parse.
export function preloadRealPlayers(): void {
  if (DEFAULT_GAME_SCREEN.realPlayers) void loadRealPlayers().catch(() => undefined);
}

/** When they change the play at the line against the look you show (Smarter offense): up until their snap. */
const CHECK_WORDS = 'They check the play';

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;

/** The levels a game opened now would be played at, for the staff report on you (src/client/franchise/scout.ts): this screen alone reads the difficulty. */
export function yourLevels(): ScoutLevel {
  const at = loadDifficulty(storage());
  return { names: { run: levelLabel(at.run), pass: levelLabel(at.pass) }, reads: readsOf(at) };
}

/** Start a game between `home` (you) and `away` (the AI) in the `#app` element. Returns a stop function. */
export function runGame(
  home: TeamSpec, away: TeamSpec, onExit: () => void,
  /** `onFinal`: each game that reaches the final whistle, with its box score (franchise reps and careers) and its play log (src/game/live_log.ts; null in the tutorial). */
  opts: {
    seed?: number; config?: GameScreenConfig; kit?: PlayerKit; base?: GameConfig; lineups?: Lineups; onFinal?: (score: readonly [number, number], box: GameBox, log: Warehouse | null, overtime?: boolean) => void; tutorial?: TutorialRun;
    /** Replace the final card (the Daily Drive's result). `again` replays the same seed; `menu` leaves. */
    finalCard?: (game: GameState, again: () => void, menu: () => void) => HTMLElement;
    /** Your team's designed plays (the play designer), each with how cleanly your staff runs it: extra cards in your play picker. */
    designs?: readonly { program: PlayProgram; mastery: number }[];
    /** Your designed defenses, where no staff's book has them (quick games): extra cards when you call the defense. */
    defenses?: readonly DefenseDesign[];
    /** Engine settings on top of the tries setting when `base` isn't given: quick play passes the sandbox's exhibition
     *  settings (`exhibitionLayer`), a franchise game its league's sandbox. None: the standard game (the tutorial). */
    layer?: DeepPartial<GameConfig>;
    /**
     * A league game (Exhibition or a season game): `layer` is the league's whole rule set, so the device's tries
     * setting doesn't apply, and under the standard try the scorer kicks the extra point or goes for two
     * (`GameState.kickTries`), as the league's simmed games do.
     */
    leagueRules?: boolean;
    /** Play rep: one play over and over (the League play page's Play rep). `base` should be the league's. */
    rep?: RepRun;
    /**
     * Oklahoma Run (src/game/oklahoma.ts, docs/decisions/oklahoma_run.md): endless reps of a direct snap to your back
     * through the engine's drill rows; tackled, he gets up and the next rep snaps from the spot. Runs as a rep (no clock,
     * no drive) with its own snaps, points and auto next rep. `onEnd`: the session when you leave (its best for the menu).
     */
    drill?: { seed?: number; onEnd?: (s: OklahomaSession) => void };
    /** The learned Oklahoma drill (src/client/game/learned_run.ts, docs/decisions/learned_matchups.md): one back, one tackler, brains for whoever you aren't. Runs as a rep. */
    learned?: LearnedRun;
    /**
     * A shared score (the Daily Drive, a Daily Gauntlet snap): everyone plays it at the same level, so the stored
     * difficulty, run realism and auto patience are not read; the defaults play (`sharedLevel`), and the gear sheet says
     * so. The name of the mode, for the sheet's words.
     */
    sharedScore?: string;
    /** No Watch ▸ or Sim ▸▸ (a gauntlet snap stage: the AI never plays your snap). */
    noWatch?: boolean;
    /** A clocked game (`FlowConfig.clocked`): quarters, timeouts and tempo run by the league's clock rules (franchise and quick play). */
    clocked?: boolean;
    /**
     * The AI's staff (a franchise game against a team of an adaptive league: src/game/staff_calls.ts `liveStaffOf`): it
     * calls the AI's plays, defenses, fourth downs and tries as in a simmed league game. None: the engine's callers.
     */
    staff?: LiveStaff | null;
    /**
     * Your team's staff (a franchise game in an adaptive league, `liveStaffOf` from your side): while you watch or Sim
     * drive, it calls your plays (with their programs), your defenses, your fourth downs and your tries, as in a simmed
     * league game. Snaps you play yourself are yours. None: the engine's callers, as before.
     */
    yourStaff?: LiveStaff | null;
    /** Each snap you played with the ball, once it is over, as Smarter defense sees it (tries, watched and simmed snaps are none). */
    onYourSnap?: (end: PlayState, events: readonly SimEvent[], np: NextPlay, playId: string) => void;
    /** Your team's staff (its film, your snaps included): the Coach's suggestion in your play picker. None: no suggestion. */
    coach?: TeamStaff | null;
    /** The expected-points model your snaps' EPA is measured with in the play log (the league's). */
    ep?: EpModel;
    /**
     * A league game run by the league's stepper (`startJob`/`startGame` with its play log on; src/game/league_game.ts,
     * docs/decisions/one_game_loop.md): the screen plays, watches and sims it (Sim ▸▸), step by step, as `playGame`
     * plays it; the snaps you play are its rows (with your inputs and layers). Its rules are the run's; `base` is ignored.
     */
    run?: GameRun;
    /** Ask you on your fourth downs in `run` (src/game/fourth_ask.ts). Absent: as shipped (`DEFAULT_FOURTH_ASK.enabled`). */
    fourthAsk?: boolean;
    /**
     * Your team in `run`: 0, its home team (the default), or 1, its away team (an away game). `home` is still you on the
     * screen (team 0 of what it draws, `LeagueGame.seated`); `lineups`, if given, are yours first. `onFinal`'s score is
     * yours first; its log is the run's (home first).
     */
    seat?: 0 | 1;
    /**
     * Milestones (a franchise game: players have careers; `gameMilestones` in src/franchise/career/milestones.ts): a
     * caption after the whistle when a followed player, or anyone for a big one, reaches a counted milestone. None: no captions.
     */
    milestones?: GameMilestones;
    /**
     * Leaving before the final whistle (‹ or Menu): words to confirm it with (a franchise game: what leaving does to
     * it), read when you leave; null or absent: you leave at once, as before.
     */
    leaveWarning?: () => string | null;
    /**
     * Save this game's depth chart as your team's (the pause menu's Save to team depth chart, after a second confirm):
     * the slots it reordered, per package (src/game/game_depth.ts `savedOrders`). None: no Save button; changes made
     * in the pause menu are this game's only either way.
     */
    saveDepth?: (orders: SlotOrder[]) => Promise<void>;
  } = {},
): () => void {
  const C = opts.config ?? DEFAULT_GAME_SCREEN;
  // The camera (src/game/camera.ts): the config's style, or `?camera=classic` in the URL for a tester comparing
  // (read once, here; the pure camera gets it through the config).
  // Oklahoma Run's camera: close behind the back (`OKLAHOMA.camera`) on top of the game's.
  const CAM = opts.drill ? deepMerge(cameraFromQuery(C.screen.camera, globalThis.location?.search ?? '', loadCameraStyle(storage())), OKLAHOMA.camera as typeof C.screen.camera) : cameraFromQuery(C.screen.camera, globalThis.location?.search ?? '', loadCameraStyle(storage()));
  const QUICK = quickFor(CAM);
  const K = C.controls;
  const T = K.touch;
  const F = opts.clocked && !opts.rep && !opts.tutorial ? { ...C.screen.flow, clocked: true } : C.screen.flow;
  // Your own Timeout and Hurry-up (clocked games): keys and words.
  const YC = DEFAULT_YOUR_CLOCK;
  const PS = DEFAULT_PRESNAP;
  const AW = DEFAULT_AFTER_WHISTLE;
  // The try after a touchdown (../tries.ts): the stored setting, unless the caller set the rules (the Daily Drive).
  // What the play log stores as this game's engine layer: the base on top of the defaults (with the tries setting).
  // With the caller's sandbox layer (`layer`: physics, house rules), if any.
  const engineLayer: DeepPartial<GameConfig> = opts.base ?? (opts.leagueRules ? opts.layer ?? {} : deepMerge<GameConfig>(triesLayer(loadTries(storage())) as GameConfig, (opts.layer ?? {}) as GameConfig));
  const base: GameConfig = opts.run ? opts.run.view().base : opts.base ?? deepMerge(DEFAULT_GAME_CONFIG, engineLayer);
  const sport = base.sport;
  // Oklahoma Run draws its own field (no end zones, no posts) and shows each rep on it (`drawnView`).
  const drawnField = opts.drill ? OKLAHOMA.drawn : dimsOf(sport.field);
  const size: FieldSize = { widthYds: drawnField.widthYds, totalYds: drawnField.lengthYds + 2 * drawnField.endZoneYds };
  const yardM = C.screen.yardM;
  const sides: [TeamSpec, TeamSpec] = [home, away];

  let stopped = false;
  const hud = new Hud(() => quit());
  const app = document.getElementById('app');
  app?.replaceChildren(hud.root);
  // The drawn field is the engine's (a sandbox's width, length, end zones): one field (src/game/field_spec.ts).
  // The field look (src/game/field_look.ts): the field, venue, paint and marks; every mode, changed live from the gear.
  // A matchup look (Toy, the default) draws the board these two teams' kits read on (`lookFor`).
  let fieldLook = loadFieldLook(storage());
  // Play rep's toy colors (fixed by side) take a board they read on (`lookForRep`): read straight from storage here, as
  // the rep's own choice (`toyLook`, below) is set up after the venue.
  const repColours = (): Record<'offense' | 'defense', string | null> | null => {
    if (!opts.rep) return null;
    const t = toyLookNow ? toyLookNow() : loadToyLook(storage());
    return { offense: toyColour(t, 'offense'), defense: toyColour(t, 'defense') };
  };
  let toyLookNow: (() => ReturnType<typeof loadToyLook>) | null = null;
  const drawnLook = () => { const look = lookForRep(lookFor(fieldLook, [home.palette, away.palette]), repColours()); return opts.drill ? endlessLook(look) : look; };
  const venue = new Venue(hud.canvas, home, away, opts.drill || opts.learned ? { ...C.stage, noGoals: true } : C.stage, drawnField, drawnLook());
  // The stadium's and field's shaders link before its first frame (in parallel where the browser can: drawn at once,
  // they held the page for seconds as the play picker came up), at most `warm.venueWaitMs`; the HUD works meanwhile.
  let venueReady = false;
  {
    const ready = (): void => { venueReady = true; };
    window.setTimeout(ready, C.warm.venueWaitMs);
    void Promise.resolve().then(() => venue.renderer.compileAsync(venue.scene, venue.camera)).then(ready, ready);
  }
  const sound = new Sound(C.sound);
  const feelSound = new FeelSound(sound, C.sound);
  // The tap that started the game is a gesture: audio can start now (and any later tap resumes it).
  sound.unlock();
  // The Controls sheet (the pause menu's Controls, "?" on the screen in Learn to play, or the ? key): the game holds still while it's open.
  let helpAt: number | null = null;
  // The difficulty sheet holds the game the same way.
  let sheetAt: number | null = null;
  // Which opening of the pause menu is up (null: none). Work that finishes later (a replay loading, a depth chart save)
  // only draws over the same one, never over Settings or a menu opened since.
  let pauseSheet: object | null = null;
  // The Adjust camera mode (./camera_adjust.ts) holds it too.
  let adjustAt: number | null = null;
  const paused = (): boolean => helpAt !== null || sheetAt !== null || adjustAt !== null;
  // Once nothing holds the game, timers that run on the clock (the result's hold, their snap count) pick up where
  // they stopped: shifted by how long it was held, counted once when both were open.
  function resumeTimers(): void {
    if (paused()) return;
    const held = performance.now() - heldSince;
    if (whistledAt !== null) whistledAt += held;
    if (theirSnapAt !== null) { theirSnapAt += held; theirSnapDue += held; }
    if (drillSnapAt !== null) drillSnapAt += held;
  }
  let heldSince = 0;
  function hold(): number {
    if (!paused()) heldSince = performance.now();
    return performance.now();
  }
  function openHelp(): void {
    if (helpAt !== null) return;
    hud.clearHelpHighlight();
    blur();
    helpAt = hold();
    const line = nextHas(nextGame, 'ps') && !tut && !drillRun ? [lineHelp(coarse)] : [];
    const sheet = controlsHelp(coarse ? 'touch' : 'keys', undefined, undefined, undefined, { twoSpeed: pace.stick, clocked: !!game.clock && !repRun, side: controlsSide, throwControl, placement: placementOn() });
    const full = nextHelp(cfg().next.du.enabled ? duHelp(sheet, coarse) : sheet, cfg(), { touch: coarse, twoSpeed: pace.stick, side: controlsSide, fakes: !tut });
    // Calls at the line come right after the rest of what you do before the snap.
    hud.showHelp([...full.slice(0, 1), ...line, ...full.slice(1)], coarse ? '' : 'Press ? to open this any time.', closeHelp, (id) => (id === 'twoThumbs' ? twoThumbsSvg(thumbSides(landscape(), controlsSide)) : null));
  }
  function closeHelp(): void {
    if (helpAt === null) return;
    helpAt = null;
    resumeTimers();
    hud.hideHelp();
  }
  hud.onHelpPress(() => (helpAt === null ? openHelp() : closeHelp()));
  // Settings (the pause menu's ⚙): difficulty and the rest in a sheet over the game; a change holds from the next snap.
  function closeSheet(): void {
    if (sheetAt === null) return;
    sheetAt = null;
    pauseSheet = null;
    resumeTimers();
    hud.hideSheet();
  }
  /** The tutorial's Test setup (src/client/test_setup.ts), in the same sheet: who plays each spot, from the next snap. */
  function openTestSetup(): void {
    // Every body size widens the sheet's limits; without it the sheet and the snap hold what is stored to today's, and
    // an edit leaves the others' stored sizes alone (src/game/next/bz_setup.ts).
    const wide = nextHas(nextGame, 'bz');
    if (repRun) {
      const spots = repSlots(np, repPlayId(repRun.play));
      const c: TestSetupConfig = {
        ...bzTestSetup(REP_TEST_SETUP, wide),
        labels: { ...REP_TEST_SETUP.labels, ...Object.fromEntries(spots.map((x) => [x.slot, x.label])) },
        customPosition: { ...REP_TEST_SETUP.customPosition, ...Object.fromEntries(spots.map((x) => [x.slot, x.position])) },
      };
      let shown = heldSetup(repTest, c);
      return hud.showSheet(TEST_SETUP_COPY.title, [
        testSetupPanel(shown, (s) => {
          repTest = keepStored(repTest, shown, s);
          shown = s;
          saveTestSetup(diffStore, repTest, REP_TEST_SETUP);
        }, repRun.players ?? (() => Promise.resolve([])), c, { slots: spots.map((x) => x.slot), teams: true }),
      ], closeSheet);
    }
    const t = opts.tutorial;
    if (!t) return;
    const c = bzTestSetup(DEFAULT_TEST_SETUP, wide);
    let shown = heldSetup(testSetup, c);
    hud.showSheet(TEST_SETUP_COPY.title, [
      testSetupPanel(shown, (s) => {
        testSetup = keepStored(testSetup, shown, s);
        shown = s;
        saveTestSetup(diffStore, testSetup);
      }, t.players ?? (() => Promise.resolve([])), c),
    ], closeSheet);
  }
  function openSettings(): void {
    if (sheetAt !== null) return closeSheet();
    blur();
    sheetAt = hold();
    const playerRow = defenseCameraRow('player', () => myPlayer, (on) => { stepFrom = null; setMyPlayer(on); });
    hud.showSheet(DIFFICULTY_COPY.settings, [
      shared ? el('p', { className: 'sheet-foot shared-level', text: sharedLevelWords(shared) }) : difficultyPanel(difficulty, (s) => {
        difficulty = s;
        saveDifficulty(diffStore, s);
      }, undefined, defenseRate),
      el('p', { className: 'sheet-foot', text: `${DIFFICULTY_COPY.inGame} ${DIFFICULTY_COPY.scope}` }),
      el('p', { className: 'build-stamp', text: BUILD_WORDS }),
      // Game speed applies at once (the next frame), unlike difficulty.
      speedPanel(gameSpeed, (s) => {
        gameSpeed = s;
        if (opening.saves) saveSpeed(diffStore, s);
      }),
      // The stick's side: at once (the next frame draws both controls where they now sit).
      controlsSidePanel(controlsSide, (c) => {
        controlsSide = c;
        saveControlsSide(diffStore, c);
      }),
      // The controls' places: Place controls (closes the sheet; before your snap) and Reset.
      el('div', { className: 'diff-panel control-places-panel' }, [
        el('p', { className: 'diff-blurb', text: CONTROL_PLACES.note }),
        el('div', { className: 'hike-row' }, [
          el('button', { className: 'ghost small', text: CONTROL_PLACES.place, onClick: () => { closeSheet(); startPlacing(); } }),
          el('button', { className: 'ghost small', text: CONTROL_PLACES.reset, onClick: () => { layouts = resetLayouts(diffStore); } }),
        ]),
      ]),
      // The throw control, only while there is a choice (src/game/throw_method.ts): from the next touch.
      ...(THROW_METHOD.choose ? [throwControlPanel(throwControl, (c) => {
        throwControl = c;
        saveThrowControl(diffStore, c);
      })] : []),
      // Pace: the stick from the next touch, auto patience from the next snap.
      pacePanel(pace, (p) => {
        pace = shared ? { ...p, auto: false } : p;
        savePace(diffStore, p);
      }),
      // Run realism (test): from the next snap.
      ...(shared ? [] : [runRealismPanel(realism, (r) => {
        realism = r;
        saveRunRealism(diffStore, r);
      })]),
      // Next gameplay (test): from the next snap.
      ...(shared ? [] : [nextPanel(nextGame, (n) => {
        nextGame = n;
        field.setMovement(drawHas(n, 'mo'));
        saveNext(diffStore, n);
        applyFieldFx();
      }, [...NEXT_FEATURES, NEXT_PT, ...feelRows(typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')])]),
      // The camera choice applies at once (the rig eases to the new shot), with the saved Custom views and their save row.
      viewPickerPanel({ mode: () => camPreset, views: () => customViews, pickMode: (m) => { stepFrom = null; setCamMode(m); playerRow.paint(); }, pickSlot: (i) => { stepFrom = null; setCustomView(i); playerRow.paint(); }, save: (i) => { saveCustom(i); playerRow.paint(); }, adjust: () => { closeSheet(); openAdjust(); } }),
      // The defense's camera options (./defense_camera.ts); Classic has neither.
      ...(CAM.style === 'classic' ? [] : [behindRow().row, playerRow.row]),
      // The Coach's suggestion (franchise games): on or off from the next picker.
      ...(opts.coach ? [suggestPanel(suggestOn, (on) => {
        suggestOn = on;
        saveSuggest(diffStore, on);
      })] : []),
      // Moves to try: from the next line-up.
      ...(opts.tutorial || opts.rep || opts.drill || opts.learned ? [] : [tipsPanel(tipsOn, (on) => {
        tipsOn = on;
        saveTipsOn(diffStore, on);
      })]),
      // The quarter report (clocked games): from the next quarter's end.
      ...(F.clocked ? [quarterReportPanel(qrOn, (on) => {
        qrOn = on;
        saveQuarterReport(diffStore, on);
      })] : []),
      // The all-22 radar: on or off at once.
      radarPanel(radarOn, (on) => {
        radarOn = on;
        saveRadar(diffStore, on);
      }),
      // The field look: field, venue, paint and marks at once (receiver tints from the next snap).
      fieldLookPanel(fieldLook, (l) => {
        fieldLook = l;
        saveFieldLook(diffStore, l);
        venue.setLook(drawnLook());
        field.setLook(drawnLook());
        paintFigures();
      }),
      // Highlight on the painted looks (src/game/highlight.ts): followed players and the men in the play, at once.
      highlightPanel(highlight, (hs) => {
        highlight = hs;
        saveHighlight(diffStore, hs);
        applyUnpainted();
      }),
      // Play rep: the toy colours or the uniforms, at once.
      ...(repRun ? [toyLookPanel(toyLook, (l) => {
        toyLook = l;
        saveToyLook(diffStore, l);
        venue.setLook(drawnLook());
        field.setLook(drawnLook());
        paintFigures();
      })] : []),
      // The tutorial only: J's test setup, kept out of a first-time player's way at the foot of the sheet.
      ...(opts.tutorial || opts.rep ? [el('button', { className: 'ghost small ts-open', text: TEST_SETUP_COPY.open, onClick: openTestSetup })] : []),
    ], closeSheet);
  }
  // --- the pause menu (src/game/pause_menu.ts; docs/decisions/pause_menu.md) ------------------------------------------
  // Open, the game holds still (the sheet's hold: no engine step, no league step, timers stopped). Its play-by-play
  // watches any snap again on the 3D replay (./replay3d.ts, its own layer over the page): the latest snaps from the
  // frames the screen drew (`frames`), older ones from their row (`replayPlay`). Reading or replaying changes nothing.
  type PauseTab = 'plays' | 'box' | 'depth';
  let pauseTab: PauseTab = 'plays';
  // One replay at a time (`ReplayGate`): loading or up over the menu (its sheet hidden, the game still held).
  const replay = new ReplayGate();
  const PAUSE_WORDS = {
    actions: {
      takeOver: 'Take over', sim: 'Sim ▸▸', simDrive: 'Sim drive ▸▸', watch: 'Watch ▸', changeDefense: 'Change defense', changePlay: 'Change play', skipTutorial: 'Skip tutorial',
      help: '? Controls', soundOn: '♪ Sound on', soundOff: '♪ Sound off', settings: '⚙ Settings', leave: '‹ Leave game',
    },
    title: 'Paused', resume: 'Resume', tabs: { plays: 'Play-by-play', box: 'Box score', depth: 'Depth chart' } as Record<PauseTab, string>,
    note: 'Newest first. Watch ▸ plays a snap again: the same snap, exactly as it was played. Kicks are in words only.',
    none: 'No play-by-play here: lessons and play reps keep no play log.', empty: 'No snaps yet.',
    watch: 'Watch ▸', save: 'Save to reel', exact: 'as drawn', fromLog: 'from log', opening: 'Opening…', failed: 'The replay couldn\'t open',
    noBox: 'No box score: this game has no rosters.', noDepth: 'No depth charts: this game has no rosters.',
    depthNote: 'As this game lines up (healthy players, in order). Change it in the franchise hub between games.',
    depth: {
      note: 'This game only: your team\'s depth chart stays as it is. Changes go in when the next snap is set up (Change play, in the pause menu before the snap, sets this one up again with them).',
      units: { offense: 'Offense', defense: 'Defense' } as Record<DepthUnit, string>, team: 'Whole team',
      strings: { first: '1st', second: '2nd', third: '3rd', development: 'Dev' } as Record<DepthString, string>,
      stringsNote: `2nd and 3rd: a different man heads each spot, from the healthy men behind the starters (and the 2nd string); the men ahead sit and play only if a spot runs dry. Dev: young players first (${DEFAULT_GAME_DEPTH.development.maxAge} or under, or ${DEFAULT_GAME_DEPTH.development.maxSeasons} seasons played or fewer), highest potential first.`,
      noDev: 'Dev needs a franchise\'s players (ages and potential).',
      swapNote: 'Tap a name to start him there.',
      reset: 'Back to the chart the game began with',
      save: 'Save to team depth chart (replaces your chart)',
      theirs: 'Their depth chart (read only)',
      confirmTitle: 'Replace your depth chart?',
      confirmLead: 'Your team\'s depth chart changes for good, from your next game on (this game already plays it):',
      confirmEnd: 'You can change it again in the franchise hub.',
      confirmYes: 'Yes, replace my depth chart', confirmNo: 'Cancel',
      saving: 'Saving…', saved: 'Saved: this is now your team\'s depth chart.', failed: 'Not saved',
    },
  };
  // A league kick still in the air is in the run's log already: the menu doesn't tell how it ends.
  let untold: number | null = null;
  const pauseLog = (): Warehouse | null => {
    const wh = lg ? lg.view().log : liveLog?.wh ?? null;
    return wh && untold !== null && (kick.inAir || lgPat) ? { ...wh, plays: wh.plays.slice(0, untold) } : wh;
  };
  // --- Save to reel (src/client/film/save_play.ts, loaded on the tap): a snap of this game's log, onto the device's shelf.
  // While its sheet is up the game is held and the keys are the sheet's.
  let saving = false, closeSave: (() => void) | null = null;
  function savePlay(wh: Warehouse, row: number): void {
    if (saving) return;
    saving = true;
    const held = sheetAt === null;
    if (held) sheetAt = hold();
    const done = (): void => {
      saving = false;
      closeSave = null;
      if (held && sheetAt !== null) closeSheet();
    };
    void import('../film/save_play').then(({ openSavePlay }) => {
      if (stopped) return;
      closeSave = openSavePlay(wh, row, logSides(), done);
    }).catch((e: unknown) => { done(); callout(e instanceof Error ? e.message : String(e)); });
  }
  // Yours first, as the screen draws them (a league run's are home first).
  const pauseLineups = (): readonly [TeamLineup, TeamLineup] | null => (lg ? lg.seated(lg.view().lineups) : lineups);
  // The play log's teams (a league run's: home first; the screen's own log: you first).
  const logSides = (): [TeamSpec, TeamSpec] => (lg ? lg.seated([home, away]) : [home, away]);
  // A replay drawn as the field drew it live: you are team 0 (the direction your drives go, your uniform), so a seated
  // run's reel (its log's teams) is turned round the same way as the snap was (`LeagueGame.side`).
  const seatedReel = (reel: ReplayReel): ReplayReel => (lg && lg.seat !== 0 ? { ...reel, offense: lg.side(reel.offense) } : reel);
  function pausePerson(id: string): { position?: Position; jersey?: number } | undefined {
    const ls = pauseLineups();
    for (const l of ls ?? []) {
      const p = l.pool.find((x) => x.id === id) ?? Object.values(l.slots).flat().find((x) => x.id === id);
      if (p) return { position: p.position, jersey: p.jersey };
    }
    return undefined;
  }
  function openPause(): void {
    if (replay.busy) return;
    if (sheetAt !== null) return closeSheet();
    blur();
    sheetAt = hold();
    pauseSheet = {};
    showPause();
  }
  function showPause(): void {
    const tabs = el('div', { className: 'pm-tabs' });
    tabs.setAttribute('role', 'tablist');
    for (const t of ['plays', 'box', 'depth'] as const) {
      const b = el('button', { className: 'pm-tab', text: PAUSE_WORDS.tabs[t], onClick: () => { pauseTab = t; showPause(); } });
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(t === pauseTab));
      tabs.appendChild(b);
    }
    hud.showSheet(PAUSE_WORDS.title, [pauseActions(), ...(onDefense() ? [behindRow().row] : []), tabs, ...(pauseTab === 'plays' ? pausePlays() : pauseTab === 'box' ? pauseBox() : pauseDepth())], closeSheet, PAUSE_WORDS.resume);
  }
  /** Where the game is, for the menu's buttons (src/game/hud_buttons.ts). */
  function menuState(): MenuState {
    // A kick on the screen: on the meter it is a call you can change; struck, it plays out.
    const at = onsideOpen ? 'tryPick' : kick.active ? (kick.waiting ? 'presnap' : 'live') : stage.kind === 'theirs' ? (({ call: 'theirsCall', presnap: 'theirsPresnap', live: 'theirsLive', result: 'theirsResult' }) as const)[stage.step]
      : stage.kind === 'call' ? (game.try && !game.try.option && !watching ? 'tryPick' : 'call')
      : stage.kind === 'presnap' || stage.kind === 'live' || stage.kind === 'result' ? stage.kind : 'final';
    return {
      tutorial: !!tut, rep: !!repRun, drill: !!drillRun, league: !!lg, noWatch: !!opts.noWatch, clocked: !!game.clock, watching, takingOver: lgTakeOver, at,
      busy: pickerAt !== null || qrGo !== null || placing !== null, over: game.over, trying: !!game.try, canHurry: canHurry(game),
      defenses: !!repRun && repSide === 'offense' && repRun.calls.length > 1,
    };
  }
  /** The menu's buttons that apply now, a compact group over the tabs. */
  function pauseActions(): HTMLElement {
    const W = PAUSE_WORDS.actions, s = menuState();
    const make = (id: HudButton): HTMLButtonElement => {
      const label: Record<HudButton, string> = {
        pause: '', camera: '', changePlay: W.changePlay,
        takeOver: W.takeOver, sim: s.at === 'theirsCall' && !watching ? W.simDrive : W.sim, watch: W.watch,
        timeout: game.clock ? timeoutLabel(game.clock.timeouts[0], YC) : YC.words.timeout, hurry: game.hurry ? YC.words.hurryOff : YC.words.hurryOn,
        changeDefense: W.changeDefense, nextDefense: repRun ? `${REP_COPY.vs} ${repRun.calls[repCallIx]?.label ?? REP_COPY.coordinator} ▸` : '',
        changeSide: s.at === 'theirsCall' ? REP_COPY.runInstead : REP_COPY.changeSide, skipTutorial: W.skipTutorial,
        help: W.help, sound: sound.isMuted ? W.soundOff : W.soundOn, settings: W.settings, leave: repRun && !drillRun && !learned ? REP_COPY.back : W.leave,
      };
      const run: Record<HudButton, () => void> = {
        pause: () => {}, camera: () => {}, changePlay: recall,
        takeOver, sim: () => (watching ? leagueSim() : skipDrive()), watch: startWatching, timeout: pressTimeout, hurry: toggleHurry,
        changeDefense: recall, nextDefense, changeSide, skipTutorial: openSkip, help: openHelp, settings: openSettings,
        sound: () => {
          sound.unlock();
          sound.toggleMute();
          // Its own label flips in place, so it keeps the focus.
          b.textContent = sound.isMuted ? W.soundOff : W.soundOn;
        },
        leave: () => hud.leave(),
      };
      const b: HTMLButtonElement = el('button', { className: `pm-act pm-act-${id}`, text: label[id], onClick: () => {
        if (BUTTON_PLACES[id].closes) closeSheet();
        // A kick on the screen is settled before the game is moved under it.
        if (kick.active && !['pause', 'camera', 'help', 'sound', 'settings', 'leave'].includes(id)) {
          const wasWaiting = kick.waiting;
          kick.settle();
          // Change play is the kick put away; and nothing is left to do in a game the kick just ended.
          if (wasWaiting || stage.kind === 'final') return;
        }
        run[id]();
      } });
      // Shown but not pressable at the whistle and in the beat before your picker: it takes a timeout once that is up.
      if (id === 'timeout' && !(!s.busy && (s.at === 'call' || s.at === 'theirsCall') && canCallTimeout(game))) b.disabled = true;
      if (id === 'hurry') b.setAttribute('aria-pressed', String(!!game.hurry));
      return b;
    };
    return el('div', { className: 'pm-actions' }, menuButtons(s).map(make));
  }
  function pausePlays(): Node[] {
    const wh = pauseLog();
    if (!wh) return [el('p', { className: 'pm-empty', text: PAUSE_WORDS.none })];
    const [h, a] = logSides();
    const lines = playByPlay(wh, [h.abbreviation, a.abbreviation], (row) => !!frames.frames(row), C.pause);
    if (lines.length === 0) return [el('p', { className: 'pm-empty', text: PAUSE_WORDS.empty })];
    const list = el('ul', { className: 'pm-list' }, lines.map((l) => pauseLine(wh, l)));
    return [el('p', { className: 'pm-note', text: PAUSE_WORDS.note }), list];
  }
  function pauseLine(wh: Warehouse, l: PbpLine): HTMLElement {
    const what = el('div', { className: 'pm-what' }, [el('div', { className: 'pm-sit', text: l.situation }), el('div', { className: 'pm-text', text: l.text })]);
    const kids: Node[] = [what];
    if (l.replay !== 'none') {
      const b = el('button', { className: 'pm-watch', onClick: () => watchAgain(wh, l, b) }, [document.createTextNode(PAUSE_WORDS.watch), el('span', { className: 'pm-src', text: l.replay === 'frames' ? PAUSE_WORDS.exact : PAUSE_WORDS.fromLog })]);
      kids.push(b, el('button', { className: 'pm-watch pm-save', text: PAUSE_WORDS.save, onClick: () => savePlay(wh, l.row) }));
    }
    return el('li', { className: l.big ? 'pm-play big' : 'pm-play' }, kids);
  }
  /** Watch row `l.row` again over the held game; closing it comes back to the menu. */
  function watchAgain(wh: Warehouse, l: PbpLine, b: HTMLButtonElement): void {
    // A second tap while one is loading or up does nothing: only one replay ever exists.
    if (!replay.start()) return;
    b.disabled = true;
    b.textContent = PAUSE_WORDS.opening;
    const opened = pauseSheet;
    void import('./replay3d').then(({ openReplay3d }) => {
      const r = pauseReel(wh, l.row, frames, pausePerson);
      // The menu went away while it loaded (Resume, quit): no replay.
      if (!r || sheetAt === null || stopped) return replay.ended();
      // Another sheet since (Settings from the menu): no replay over it.
      if (pauseSheet !== opened) return replay.ended();
      replay.opened();
      hud.hideSheet();
      const title = `${l.situation} · ${l.text}`;
      openReplay3d(seatedReel(r.reel), { home, away, title, screen: { ...C.screen, camera: CAM }, realPlayers: C.realPlayers, nextContacts: nextGame.on, onClose: () => {
        replay.ended();
        if (sheetAt !== null && !stopped) showPause();
      } });
    }).catch((e: unknown) => {
      replay.ended();
      b.disabled = false;
      b.textContent = `${PAUSE_WORDS.failed}: ${e instanceof Error ? e.message : String(e)}`;
    });
  }
  function pauseBox(): Node[] {
    const teams = boxScore(game.box, pauseLineups());
    if (teams.length === 0) return [el('p', { className: 'pm-empty', text: PAUSE_WORDS.noBox })];
    return teams.flatMap((t) => {
      const side = t.team === 0 ? home : away;
      const head = el('h3', { className: 'pm-team', text: `${side.abbreviation} ${game.series.score[t.team]}` });
      if (t.rows.length === 0) return [head, el('p', { className: 'pm-empty', text: PAUSE_WORDS.empty })];
      return [head, el('dl', { className: 'pm-rows' }, t.rows.flatMap((r) => [el('dt', { text: r.name }), el('dd', { text: r.words })]))];
    });
  }
  function pauseDepth(): Node[] {
    const ls = pauseLineups();
    if (!ls) return [el('p', { className: 'pm-empty', text: PAUSE_WORDS.noDepth })];
    const theirs = [el('h3', { className: 'pm-team', text: `${away.abbreviation} · ${PAUSE_WORDS.depth.theirs}` }), el('dl', { className: 'pm-rows' }, depthRows(ls[1]).flatMap((r) => [el('dt', { text: r.slot }), el('dd', { text: r.names })]))];
    if (!gameDepth) {
      return [el('p', { className: 'pm-note', text: PAUSE_WORDS.depthNote }), ...ls.flatMap((l, t) => [
        el('h3', { className: 'pm-team', text: (t === 0 ? home : away).abbreviation }),
        el('dl', { className: 'pm-rows' }, depthRows(l).flatMap((r) => [el('dt', { text: r.slot }), el('dd', { text: r.names })])),
      ])];
    }
    return [...yourDepth(), ...theirs];
  }
  /** A new chart for this game: shown at once, in the game from the next new snap. */
  function setDepth(d: GameDepth): void {
    gameDepth?.set(d);
    depthNote = '';
    showPause();
  }
  /** Your team's chart for this game: a string per unit (or the whole team), a tap to start a man, Save to team. */
  function yourDepth(): Node[] {
    const W = PAUSE_WORDS.depth, youth = youthOf(), gd = gameDepth!, hurt = depthHurt(), now = gd.lineup(hurt), cur = gd.depth;
    // The hurt (a league run's) are out of the game: not listed.
    const shown = withoutPlayers(now, hurt);
    const stringRow = (label: string, units: readonly DepthUnit[]): HTMLElement => {
      const btns = DEPTH_STRINGS.map((str) => {
        const on = units.every((u) => cur[u] === str);
        const b = el('button', { className: 'pm-str', text: W.strings[str], onClick: () => setDepth(withString(cur, units, str)) });
        b.setAttribute('aria-pressed', String(on));
        if (str === 'development' && !youth) b.disabled = true;
        return b;
      });
      return el('div', { className: 'pm-strs' }, [el('span', { className: 'pm-str-label', text: label }), ...btns]);
    };
    const out: Node[] = [
      el('h3', { className: 'pm-team', text: home.abbreviation }),
      el('p', { className: 'pm-note', text: W.note }),
      ...DEPTH_UNITS.map((u) => stringRow(W.units[u], [u])),
      stringRow(W.team, DEPTH_UNITS),
      el('p', { className: 'pm-note', text: youth ? W.stringsNote : `${W.stringsNote} ${W.noDev}` }),
    ];
    for (const u of DEPTH_UNITS) {
      out.push(el('h4', { className: 'pm-unit', text: `${W.units[u]} · ${W.swapNote}` }));
      out.push(el('ul', { className: 'pm-slots' }, depthSlotRows(shown, u).map((r) => el('li', { className: 'pm-slot' }, [
        el('span', { className: 'pm-slot-name' }, [document.createTextNode(r.label), ...(r.pkg ? [el('small', { text: r.pkg })] : [])]),
        el('span', { className: 'pm-men' }, r.men.slice(0, DEFAULT_GAME_DEPTH.shown).map((m, i) => {
          const b = el('button', { className: i === 0 ? 'pm-man starts' : 'pm-man', text: m.name, onClick: () => { if (i > 0) setDepth(withStart(cur, r.slot, m.id)); } });
          b.setAttribute('aria-pressed', String(i === 0));
          return b;
        })),
      ]))));
    }
    const changes = depthChanges(gd.base, now);
    if (!isGameChart(cur)) out.push(el('button', { className: 'ghost small pm-reset', text: W.reset, onClick: () => setDepth(GAME_CHART) }));
    if (opts.saveDepth && changes.length) out.push(el('button', { className: 'pm-save', text: W.save, onClick: () => confirmSaveDepth() }));
    if (depthNote) out.push(el('p', { className: 'pm-note pm-saved', text: depthNote }));
    return out;
  }
  /** The second step of Save to team: what changes for good, and a plain yes or no. */
  function confirmSaveDepth(): void {
    const W = PAUSE_WORDS.depth, gd = gameDepth, save = opts.saveDepth;
    if (!gd || !save) return;
    const now = gd.lineup(depthHurt()), base = gd.base, changes = depthChanges(base, now);
    const yes = el('button', { className: 'pm-save danger', text: W.confirmYes });
    const no = el('button', { className: 'ghost small', text: W.confirmNo, onClick: () => showPause() });
    yes.addEventListener('click', () => {
      const opened = pauseSheet;
      yes.disabled = true;
      no.disabled = true;
      yes.textContent = W.saving;
      save(savedOrders(base, now)).then(() => {
        // The saved chart is the team's now: this game's chart starts again from it (the same men, nothing pending).
        gd.rebase(now);
        depthNote = W.saved;
      }, (e: unknown) => {
        depthNote = `${W.failed}: ${e instanceof Error ? e.message : String(e)}`;
      }).finally(() => { if (pauseSheet === opened && !stopped) showPause(); });
    });
    hud.showSheet(W.confirmTitle, [
      el('p', { className: 'pm-note', text: W.confirmLead }),
      ...[...new Set(changes.map((c) => c.group))].flatMap((g) => [
        el('h4', { className: 'pm-unit', text: g }),
        el('ul', { className: 'pm-changes' }, changes.filter((c) => c.group === g).map((c) => el('li', {}, [el('strong', { text: `${c.label}: ` }), document.createTextNode(c.text)]))),
      ]),
      el('p', { className: 'pm-note', text: W.confirmEnd }),
      el('div', { className: 'pm-confirm' }, [yes, no]),
    ], () => showPause(), W.confirmNo);
  }
  hud.onPausePress(openPause);
  if (onScreen('help', !!opts.tutorial)) hud.showHelpButton();

  // The close-up: on the carry shot, the ball carrier's face under his helmet (franchise players only).
  const faceCam = el('div', { className: 'facecam' });
  hud.phone.appendChild(faceCam);
  // The frame overlay, with #debug only (debug_perf.ts).
  startPerfOverlay(hud.root);
  let faceCamId: string | null = null;
  const field = new FieldPlay(venue.scene, opts.kit ?? STAND_IN_KIT, sides, ['home', 'away'], size, yardM, sport.field.endZoneYds);
  // Each man built at the detail he is drawn at, other levels when first needed but never mid-snap (src/game/warm.ts `LEAN_WARM`).
  field.lean = C.lean;
  field.splitWarm = C.spread.split;
  field.levelRest = C.spread.levelRestFrames;
  field.sewnAtOnce = C.spread.sewnAtOnce;
  field.buildAtLineUp = C.spread.buildAtLineUp;
  // Every new figure's detail levels go up to the GPU as he is built, so a level switch later never stalls (FieldPlay.prewarmLevels).
  field.warmDraw = () => venue.drawOffscreen();
  // The real players load in the background (their own chunk); the stand-ins play until then, or if it fails. Not in
  // the Play build yet: three's glTF loader carries fetch code the offline check refuses (as for the portraits).
  // Once loaded, each figure's gear is sewn a slice at a time between frames (src/game/warm.ts: built all at once, it
  // froze the play picker for seconds on first load), then the real players come in while the play is lined up, or at
  // the next snap's line-up (`kitReady`).
  let kitReady: { kit: PlayerKit; teams: [unknown, unknown] } | null = null;
  let framesDrawn = 0;
  // Slices run when the page is idle (a tap or a frame goes first), at the latest `idleWaitMs` after the last.
  const later = (f: () => void): void => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => f(), { timeout: C.warm.idleWaitMs });
    else window.setTimeout(f, C.warm.gapMs);
  };
  // At a change of possession (J, 2026-12-19, lean-lod): the incoming units' starters, each at the detail most men are
  // drawn at, are built during the break, a slice an animation frame (`C.lean.incomingSliceMs`; the frame loop runs them, none
  // while a snap is live), so the turnover line-up builds (almost) nothing. No other roster warm-up: a man the list
  // didn't cover is built when he lines up, at the detail he is drawn at.
  let incoming: (() => void)[] = [];
  /** The frame the last slice that built something ran in. */
  let incomingAt = -Infinity;
  let incomingRest = C.spread.turnoverRestFrames;
  const preBuildIncoming = (nextOffense: 0 | 1, rest = C.spread.turnoverRestFrames): void => {
    incomingRest = rest;
    const lu = pauseLineups();
    incoming = lu ? field.incomingJobs(rosterWarmList(lu, nextOffense, C.lean.incoming), C.lean.incomingDetail) : [];
  };
  /** The other units, from the moment the real players are in: spread over the pauses, so the break has little left to build. */
  const preBuildEarly = (): void => {
    if (C.spread.early) preBuildIncoming(np.offense === 0 ? 1 : 0, C.spread.incomingRestFrames);
  };
  const warmKit = (kit: PlayerKit): void => {
    const { jobs, teams } = field.warmJobs(kit);
    let slicedAt = -Infinity;
    const slice = (): void => {
      if (stopped) return;
      // Not before the field's own first frames (its shaders link then): wait for `afterFrames` of them.
      if (framesDrawn < C.warm.afterFrames || !sliceDue(curr.phase, framesDrawn - slicedAt, drillRun ? [] : C.spread.holdPhases, C.spread.restFrames)) return later(slice);
      slicedAt = framesDrawn;
      perfRun('warm', () => runSlice(jobs, () => performance.now(), C.warm));
      if (jobs.length) return later(slice);
      // Then its shaders, linked off the field, before the players come in.
      void perfRun('precompile', () => field.precompile(kit, teams, (g) => venue.renderer.compileAsync(g, venue.camera, venue.scene)))
        .catch(() => undefined)
        .then(() => {
          if (stopped) return;
          if (canSwapKit(curr.phase)) {
            perfRun('kit swap', () => field.useKit(kit, true, teams));
            preBuildEarly();
          } else kitReady = { kit, teams };
        });
    };
    later(slice);
  };
  if (!opts.kit && C.realPlayers)
    void loadRealPlayers()
      .then((kit) => { if (!stopped) warmKit(kit); })
      .catch((e) => console.warn('real players unavailable, keeping the stand-ins', e));

  let cfg0Memo: ReturnType<typeof resolveConfig> | null = null;
  // A league game on the stepper (`opts.run`): the screen draws the steps it takes. None: the screen's own loop.
  if (opts.run && (opts.tutorial || opts.rep)) throw new Error('a league run is a game: not the tutorial or play rep');
  const lg: LeagueGame | null = opts.run ? new LeagueGame(opts.run, [home.abbreviation, away.abbreviation], opts.seat ?? 0) : null;
  // The snap being drawn: the row played back on the field (its step already taken).
  let lgPlay: SnapPlayback | null = null;
  // A snap you play in a league game: the snap you called, lined up (`LeagueGame.lineUp`; its step not yet taken),
  // the inputs the engine was given tick by tick (`TakenInputs`), your picker's id for it, and your try once you scored.
  let lgMine: YourLineup | null = null;
  const taken = new TakenInputs();
  /** What you did on this snap, any game: their defense runs it back in practice (`AdMemory.saw`). Its own list: the league's holds only its own snaps. */
  const filmed = new TakenInputs();
  let lgPick: string | undefined;
  // The man you named to carry a run before the snap (Carrier chips): null = the design's own, else the first back.
  let carrier: { id: string; role: string; play: string } | null = null;
  // Your call flipped (src/game/flip.ts): set in the picker or at the line, for this snap only.
  let flip = false;
  // Change play pressed: the next `enter` is this snap's picker again, so the flip holds.
  let recalled = false;
  let lgTry: ReturnType<LeagueGame['tryOf']> | undefined;
  // Your extra point struck (`strikeLeagueTry`): its step is taken as you let go, and the whistle finds its record here.
  let lgTaken: { record: PlayRecord; pat: LeagueKick | null } | null = null;
  // An extra point the league's step has taken, not yet shown (Next gameplay's Kicking): drawn once the touchdown's result is over.
  let lgPat: LeagueKick | null = null;
  // Take over pressed during a watched league snap: that snap is the sim's (its step is taken), so yours start after it.
  let lgTakeOver = false;
  // Your try picker is up (your touchdown's whistle): the play is over, so the engine isn't stepped and nothing is taken down.
  let lgTryOpen = false;
  let game: GameState = lg ? lg.state() : newGame(opts.seed ?? randomSeed(), base, F.clocked, !!opts.leagueRules);
  perfInfo(() => `league seed ${EDITOR.leagueSeed} · game seed ${game.seed}\nhome ${home.id} ${home.city} ${home.nickname}\naway ${away.id} ${away.city} ${away.nickname}`);
  // The game's play log (src/game/live_log.ts): every snap played or simmed here, handed over at the final whistle.
  let liveLog: LiveLog | null = null;
  // The frames the screen drew of its latest snaps, by play-log row: the pause menu watches them again exactly.
  const frames = new FrameBuffer(C.pause.bufferPlays);
  let stage: Stage = { kind: 'call' };
  // Game-day presentation (src/game/next/pt.ts): the quick replay after a big play, on this field, from those frames.
  const ptOn = (): boolean => ptIn(nextGame);
  let replayer: QuickReplay | null = null;
  /** Fingers down while a top play is shown: it doesn't end under one, or its click would land on the card coming back. */
  const topPress = new Set<number>();
  // The best snap drawn so far, to show again at the half and at the end.
  let top: { score: number; saved: SavedReplay; seed: number } | null = null;
  // The cards between plays (src/game/presentation/between_plays.ts): followed all game, shown only while it's on.
  let between = startBetween(game.log, game.series.plays);
  const deck = new CardDeck();
  // Whether this game's final whistle has been reported (`onFinal` fires once per game).
  let credited = false;
  // Every event of the play under way (each step's), for the franchise box score.
  let tape: SimEvent[] = [];
  // Franchise rosters (league teams): their players' ratings, names and numbers. Null = quick play (neutral players).
  let lineups: Lineups = opts.lineups ?? null;
  // This game's depth chart (the pause menu; src/game/game_depth.ts, docs/decisions/in_game_depth_chart.md): your
  // lineup as the game began (`depthBase`), the strings and starts picked, and whether the game has them yet. A change
  // goes in at the next snap boundary (`applyDepth`, at `enter` of a new snap or Sim ▸▸), never mid-snap: a league run
  // takes it as `relineup` between steps, so its rows log the men who played and replay bit for bit.
  // Who is developing (Development): a franchise's players, from the franchise open (none in quick play).
  const youthOf = (): ((id: PlayerId) => Youth | undefined) | null => {
    const st = faceSource();
    return st ? (id) => { const p = st.players[id]; return p ? { age: ageOf(p, st.clock.year), seasons: p.experience, potential: p.potential } : undefined; } : null;
  };
  const depthBase0: TeamLineup | null = lg ? lg.seated(lg.view().lineups)[0] : lineups?.[0] ?? null;
  const gameDepth: InGameDepth | null = depthBase0 ? new InGameDepth(depthBase0, youthOf, DEFAULT_GAME_DEPTH) : null;
  let depthNote = '';
  /** Your men hurt in this game (a league run's; the screen's own loop has none): out of a string's count. */
  const depthHurt = (): Set<PlayerId> => new Set(lg && gameDepth ? lg.view().injuries.filter((x) => x.team === gameDepth.base.teamId).map((x) => x.id) : []);
  /** This game's chart into the game, at a snap boundary (nothing is lined up, no step open). */
  function applyDepth(): void {
    const now = gameDepth?.take(depthHurt());
    if (!now) return;
    if (lg) lg.relineup(now);
    else if (lineups) lineups = [now, lineups[1]];
  }
  /** Kicks on the screen (Next gameplay, ./next/kick.ts): one at a time, holding the game while it is up. */
  const kick = new KickPlay({
    hud, field, venue, size, yardM, viewport: () => viewport(), dpr: () => dpr(),
    thump: () => (feelOn(nextGame, 'feel-sound') ? feelSound.boot() : sound.play([{ kind: 'noise', spec: C.sound.whoosh.bullet, ms: 180, gain: 1 }])),
    cheer: (good) => {
      if (good) venue.stadium.cheer(1);
      hearDrawn();
    },
  });
  let np: NextPlay = nextPlay(game, base, null, lineups);
  // Difficulty (src/game/difficulty.ts): your running and passing settings, read at each call. Only this screen turns
  // them into a layer, and only for snaps played here: Sim drive and every AI-vs-AI game never see one.
  const diffStore = storage();
  const shared = opts.sharedScore ?? null;
  let difficulty = shared ? sharedLevel.difficulty : loadDifficulty(diffStore);
  // Game speed (../game_speed.ts): the sim, the animation and the camera all run at this share of real time. The
  // tutorial opens at its own (0.5×) whatever is saved; changed in its gear sheet, it holds for that run, never saved.
  const opening = openingSpeed(diffStore, opts.tutorial ? opts.tutorial.config.speed : null);
  let gameSpeed = opening.speed;
  // Pace (../pace.ts, src/game/pace.ts): the two-speed stick and auto patience, both off unless stored on. The stick's
  // zone and the share last sent to the engine (a new snap starts at full speed).
  let pace = shared ? { ...loadPace(diffStore), auto: false } : loadPace(diffStore);
  // The stick's side (../controls_side.ts): stick left and d-pad right, or mirrored; every mode, either way up. It mirrors
  // the corner defaults; a control the player placed (./control_places.ts) sits where he put it.
  let controlsSide = loadControlsSide(diffStore);
  // A run's layout and a pass's, each its own (src/game/control_places.ts `LayoutKind`).
  let layouts = loadLayouts(diffStore);
  // The camera's turn (src/game/camera_dial.ts): how far round it is, and the finger swiping the open field.
  const DIAL = DEFAULT_CAMERA_DIAL;
  let camYaw = 0;
  // `on`: it has swiped, so it turns the camera; until then it may be a tap, which goes through to the field.
  let camTouch: { id: number; last: Vec; on: boolean; axis: 'turn' | 'height'; spent?: true } | null = null;
  // Two fingers on open field (src/game/camera_hands.ts): `a` was turning or resting, `b` landed after it. `kind`: what they turned out to do.
  // `busy`: one landed on a man or a dot; `waits`: `b`'s tap is read as it lifts; `man`: who you were playing on defense when it landed.
  let pair: { a: number; b: number; from: [Vec, Vec]; now: [Vec, Vec]; kind: PairKind | null; was: CamAdjust; busy: boolean; waits: boolean; man: string | null } | null = null;
  // The framing the hands have set (zoom, height, line, as the screen shows them); null: the picked view's own. After the
  // snap it holds for the seconds dial, then goes back by `camShare`, as the turn does.
  let camSet: CamAdjust | null = null;
  let camShare = 1;
  let setHold: CameraHold | null = null;
  /** How high the camera stood last frame with no height added, metres: nothing takes it into the ground. */
  let camRestM = 20;
  // The turn the camera shows now (none while watching): the sticks read their thumbs by it, so stick up is up on the screen.
  const yawNow = () => (watching ? 0 : camYaw + flipDeg());
  // The defense's camera options (src/game/defense_camera.ts): behind the defense, and on the man you control. Your
  // defense only, never watching or under Classic; My player waits while the Adjust camera sliders are open.
  let behindDefense = loadDefenseCamera(diffStore, 'flip');
  let myPlayer = loadDefenseCamera(diffStore, 'player');
  let camFollow: Follow | null = null;
  let catchFollow: Follow | null = null;
  const onDefense = () => stage.kind === 'theirs' && !watching && CAM.style !== 'classic';
  const flipDeg = () => (behindDefense && onDefense() ? DEFENSE_CAMERA.flip.turnDeg : 0);
  const onPlayer = () => myPlayer && onDefense() && adjustAt === null;
  /** The line position for the side the camera is on (its own inverse, so the sliders show and save it right). */
  const lined = (a: CamAdjust): CamAdjust => ({ ...a, losPct: sideLine(a.losPct, flipDeg() !== 0, onPlayer()) });
  const behindRow = () => defenseCameraRow('flip', () => behindDefense, (on) => {
    // What the hands set keeps its place on the screen as the camera changes sides.
    const set = camSet && lined(camSet);
    behindDefense = on;
    if (set) camSet = lined(set);
    saveDefenseCamera(diffStore, 'flip', on);
    // A held stick steers by the new side at once.
    applyYaw(camYaw);
  });
  function setMyPlayer(on: boolean): void {
    if (on === myPlayer) return;
    myPlayer = on;
    saveDefenseCamera(diffStore, 'player', on);
    // Over a Custom view: its own turn goes and comes back with it.
    if (onDefense() && customViews.pick !== null) setCamYaw(centerYaw());
  }
  /** A preset or a Custom view picked on your defense replaces My player; picked on offense it leaves the defense's choice. */
  const leavePlayer = () => { if (onDefense()) setMyPlayer(false); };
  // Before the snap the run stick turns the camera (src/game/presnap_camera.ts): the thumb doing it (a receiver under it
  // waits for a tap), the seconds the turn holds after this snap, the thumb scrolling them, whether the dial has popped
  // up, and the hold running since the snap.
  const PRE = DEFAULT_PRESNAP_CAMERA;
  const SWIPE = DEFAULT_PAD_SWIPE;
  /** The route card's Block chip (a kept-in man, `next.ps`). */
  const KEEP_IN = 'keep-in';
  let turnTouch: { id: number; knob: Vec; hit: string | null; dragged: boolean } | null = null;
  let holdS = PRE.holdS;
  let holdTouch: { id: number; y: number; from: number } | null = null;
  let turned = false;
  let camHold: CameraHold | null = null;
  // Change play is the same snap: the turn and the number stay through its picker.
  let sameSnap = false;
  // How you throw (src/game/throw_method.ts): tap. The flick and slingshot branches below are reached only if that
  // config offers them again (docs/decisions/tap_only.md), as is the flick's Throw tuning panel.
  let throwControl = throwMethod(() => loadThrowControl(diffStore));
  let flickTuning = DEFAULT_FLICK_TUNING;
  let paceNow: PaceZone = 'free';
  let sentPace = 1;
  /** Auto patience's engine layer for a snap you play (none while watching or when it's off). */
  const paceLayers = (): DeepPartial<LayeredConfig>[] => (pace.auto && !watching ? [autoPaceLayer(true) as DeepPartial<LayeredConfig>] : []);
  // Run realism (test) (../run_realism.ts, src/game/run_realism.ts): the gear sheet's sliders, on every snap the screen
  // plays (Watch too, and Sim drive: `simLayers`), from the next snap.
  let realism = shared ? sharedLevel.realism : loadRunRealism(diffStore);
  // Tackling's hints shown so far this game.
  let tkTold: TkTold = { held: 0, grabbed: 0 };
  // Next gameplay (src/game/next/): the same snaps as run realism; never where scores are shared at one level.
  let nextGame = shared ? NEXT_NONE : loadNext(diffStore);
  field.setMovement(drawHas(nextGame, 'mo'));
  // Smarter defense (lane AD): what it has seen you call this game. Read only while its switch is on.
  /** How fast this league's defenses learn (no league: as ever). */
  const defenseRate = (opts.run?.view().staffs?.[0].rates ?? opts.staff?.rates)?.defense ?? 1;
  const adMemory = new AdMemory(DEFAULT_AD_IDEAS, opts.ep, defenseRate);
  /**
   * Your drive is over (a score, a turnover, a kick, whatever ended it): they practice what to do about you (src/game/next/ad_ideas.ts), a slice at a time when the page
   * is idle and never while a ball is live or a kick is on its meter, so the picture never waits for it. Not done by your next snap, it goes on
   * between them and is played once it is. One still going at the next break is finished, not started over: a slow
   * phone would never get to the end of one.
   */
  let practicing: Generator<void, void> | null = null;
  /** A drive of yours has gone on film since they last practiced. */
  let practiceOwed = false;
  /** At every new snap's first stage: is the ball theirs, or yours again on a new drive? */
  const practiceForYou = (): void => {
    if (!practiceOwed || practicing || (game.series.drive.offense === 0 && game.series.drive.plays > 0) || !nextHas(nextGame, 'ad')) return;
    practiceOwed = false;
    const run = (practicing = adMemory.practice(game.seed));
    let at = -Infinity;
    const slice = (): void => {
      if (stopped || practicing !== run || !run) return;
      if (kick.active || !sliceDue(curr.phase, framesDrawn - at, C.spread.holdPhases, C.spread.restFrames)) return later(slice);
      at = framesDrawn;
      perfRun('their practice', () => {
        const t0 = performance.now();
        do if (run.next().done) { practicing = null; return; } while (performance.now() - t0 < C.warm.sliceMs);
      });
      if (practicing) later(slice);
    };
    if (run) later(slice);
  };
  /** Your snap is over: on their film, and to whoever asked for it. */
  const sawYours = (end: PlayState): void => {
    adMemory.saw(end, tape, np, playId, filmed.all);
    practiceOwed = true;
    opts.onYourSnap?.(end, tape, np, playId);
  };
  const adBoard = () => ({ secondsLeft: game.clock ? callContext(game.clock, cfg0Of()).secondsLeft : null, lead: game.series.score[0] - game.series.score[1], try: !!game.try });
  // Field effects (lane FX) follow their switch at once.
  let fieldFxOn = false;
  const applyFieldFx = (): void => {
    const on = nextHas(nextGame, 'fx');
    if (on === fieldFxOn) return;
    fieldFxOn = on;
    field.setFx(on ? (look) => new FieldFx(venue.scene, look) : null);
    field.fx?.warm((g) => venue.compileAhead(g));
  };
  const realismLayers = (): DeepPartial<LayeredConfig>[] => {
    const l = runRealismLayer(realism);
    return [...(Object.keys(l).length ? [l] : []), ...nextLayers(nextGame)];
  };
  // This game's weather (src/game/next/wx_weather.ts): games only, never a lesson, a rep or a shared level.
  // Worked out once a game (and again when the switch turns), as is whether the board is light (drops are dark on it).
  let skyMemo: { seed: number; on: boolean; sky: GameSky } | null = null;
  const skyNow = (): GameSky => {
    if (shared || opts.tutorial || opts.rep || opts.drill || opts.learned) return CLEAR_SKY;
    // A league game that plays its own conditions: its sky, whatever the switch here says (the league's games have it).
    if (lg?.sky) return lg.sky;
    const on = nextHas(nextGame, 'wx');
    if (skyMemo?.seed !== game.seed || skyMemo.on !== on) skyMemo = { seed: game.seed, on, sky: skyFor(on, game.seed, base) };
    return skyMemo.sky;
  };
  /**
   * What a simmed drive of theirs (Sim drive in a quick game) is played under: what a watched snap of theirs gets (run
   * realism, Next gameplay, the weather), so a game is the same football played, watched or simmed (J, 2026-12-26). No
   * pace layer (nobody is playing it). A shared level's simmed drive stays the plain game, as do lessons.
   */
  const simLayers = (): DeepPartial<LayeredConfig>[] => (shared || opts.tutorial ? [] : [...realismLayers(), ...skyLayers(skyNow(), 1, base)]);
  let boardMemo: { look: typeof fieldLook; light: boolean } | null = null;
  const lightBoard = (): boolean => (boardMemo?.look === fieldLook ? boardMemo : (boardMemo = { look: fieldLook, light: luminance(drawnLook().venue.background) > 0.4 })).light;
  // Stamina (lane WX, src/game/next/wx_stamina.ts): games only, never a shared level, the tutorial or reps.
  const stamina = new StaminaTrack(() => !shared && !opts.tutorial && !opts.rep && !opts.drill && nextHas(nextGame, 'wx'));
  // The bar over a tired man (src/game/next/energy_bar.ts), read off the snap's own config: your snaps, theirs, watched ones.
  const energy = new EnergyMeter();
  // The weather in a line over the picker until this drive's first hike under it (the wind turns round with the ball).
  let skySaid = '';
  const skyKey = (): string => `${game.seed}:${game.series.drive.offense}:${game.drives[game.series.drive.offense]}:${skyNow().sky}`;
  // After that hike the sky stays up in a word ("Rain", "Windy · 19 mph into the throw"), so a snap is never picked without it.
  const skyHint = (): string => (watching ? '' : skyWords(skyNow(), game.series.drive.offense, base, skyKey() === skySaid));
  // The tutorial's test setup: who plays each spot of the lessons (stored, so a scenario runs again).
  let testSetup = loadTestSetup(diffStore, bzTestSetup(DEFAULT_TEST_SETUP, true));
  /** What a snap plays of a stored setup: held to today's limits unless every body size is on. */
  const setupNow = (s: TestSetup): TestSetup => heldSetup(s, bzTestSetup(DEFAULT_TEST_SETUP, nextHas(nextGame, 'bz')));
  // Play rep: the play, your side, the rep under way, the reps so far, the defense (offense side: which call it faces;
  // defense side: your call, kept from rep to rep until you change it), and its own test setup (teams and spots).
  // Oklahoma Run plays as a rep of its own play (src/game/oklahoma.ts): same flow, its own snaps and whistle.
  const drillRun = opts.drill ?? null;
  const learned = opts.learned ?? null;
  const repRun: RepRun | null = opts.rep ?? (learned ? { play: learned.playId, name: learned.title, side: learned.seat() === 'tackle' ? 'defense' : 'offense', calls: [] } : drillRun ? { play: OKLAHOMA.playId, name: OKLAHOMA.words.title, side: 'offense', calls: [] } : null);
  let drillSession: OklahomaSession | null = drillRun ? startOklahoma(drillRun.seed ?? randomSeed()) : null;
  let repSide: RepSide = repRun?.side ?? 'offense';
  let repN = 1;
  let repTally: RepTally = { reps: [] };
  let repCallIx = 0;
  let repDefId: string | null = null;
  let repTest = repRun ? loadTestSetup(diffStore, bzTestSetup(REP_TEST_SETUP, true)) : EMPTY_TEST_SETUP;
  // Play rep's look (src/game/toy.ts): each side one solid colour, like toy soldiers (brought-in players too), unless
  // the gear's Players row puts the uniforms back. Only reps are painted.
  let toyLook = loadToyLook(diffStore);
  toyLookNow = () => toyLook;
  const toyColours = () => ({ offense: toyColour(toyLook, 'offense'), defense: toyColour(toyLook, 'defense') });
  // Painted figures: a rep's own toy choice, else the field look's paint (team colors lifted against its turf, fixed
  // colors, or none: uniforms).
  let figurePaint: FigurePaint = null;
  const paintFigures = () => {
    figurePaint = lookPaint(fieldLook, repRun && !drillRun ? toyColours() : null, [home.palette, away.palette]);
    field.setSolid(figurePaint);
  };
  field.setLook(drawnLook());
  applyFieldFx();
  paintFigures();
  // Highlights on a painted look (src/game/highlight.ts): players you follow (the franchise's follow list, by the spot
  // each plays this snap) and the men in the play. `devFollow` (dev hook): spots to treat as followed in any game.
  let highlight = loadHighlight(diffStore);
  let devFollow: Set<string> | null = null;
  function followedSpots(): Set<string> {
    if (devFollow) return devFollow;
    const f = opts.milestones?.followed;
    const out = new Set<string>();
    if (f && f.size) for (const [spot, p] of Object.entries(np.onField)) if (f.has(p.id)) out.add(spot);
    return out;
  }
  /**
   * Who keeps his uniform (the Uniform highlight), now unless a snap is live: changing it rebuilds the figures (and
   * resets the contacts), so mid-play it waits for the next snap's `setPlay`.
   */
  function applyUnpainted(): void {
    if (curr.phase !== 'live') field.setUnpainted(drillRun ? new Set() : uniformIds(highlight, followedSpots()));
  }
  const painted = () => !!figurePaint && ('team' in figurePaint || !!figurePaint.offense || !!figurePaint.defense);
  // The camera choice (../camera_mode.ts): Tight, Medium or Wide (src/game/camera_presets.ts); the gear, the HUD button and C change it.
  let camPreset = loadCameraMode(diffStore);
  // The player's saved views (./custom_views.ts, src/game/custom_views.ts): Custom 1-3, each with its own framing, turn
  // and values. A picked one sets them all; the stored preset is left as it was, for when he goes back to it. The
  // tutorial and play reps always open square on the preset (the stored pick stays stored).
  const openingCam = openingView(loadCustomViews(diffStore), presetFraming(camPreset, CAM.style).mode, !!opts.tutorial || !!opts.rep || !!opts.drill || !!opts.learned);
  let customViews = openingCam.views;
  // The rig's framing under the view: the preset's (`presetFraming`: under Classic, its own shot), or the picked Custom view's own.
  // (`drawnOn`: a Custom view dialed with the sliders is drawn on the fixed camera, like the presets.)
  const drawnOn = (v: CustomView) => viewBase(v.mode, viewAdjust(v), CAM.style);
  const openedOn = pickedView(openingCam.views);
  let fixedHeld: FixedCameraHeld | null = null;
  // Which side the last frame was drawn from: a camera that changes sides cuts, it doesn't glide through the stands.
  let sideDrawn = 0;
  let stepFrom: { preset: typeof camPreset; pick: number | null } | null = null;
  let camMode = openedOn ? drawnOn(openedOn) : openingCam.mode;
  // Oklahoma Run opens on its own framing (its carry shot follows the back, `OKLAHOMA.camera`); the camera button still changes it.
  if (opts.drill) {
    camPreset = CAMERA_PRESETS.drill;
    camMode = presetFraming(camPreset, CAM.style).mode;
  }
  // A learned drill with a throw opens wide, so the men out wide are in the picture (not stored; the camera button still changes it).
  if (opts.learned?.wide) {
    camPreset = 'wide';
    camMode = presetFraming(camPreset, CAM.style).mode;
  }
  camYaw = openingCam.yawDeg;
  // The full play is watched from a camera that stands still with everyone in the picture; the camera button goes on to the others and back.
  const stillCamera = learned?.still ? new StillCamera() : null;
  let stillOn = !!stillCamera;
  const camLabel = () => (stillOn ? STILL_LABEL : onPlayer() ? DEFENSE_CAMERA.player.label : customViews.pick !== null ? CUSTOM_VIEWS.labels[customViews.pick]! : CAMERA_CHOICE.labels[camPreset]);
  /** The zoom, height and line position in force: the picked Custom view's, else the preset's (never one on top of the other). */
  const camValues = (): CamAdjust => {
    if (onPlayer()) return DEFENSE_CAMERA.player;
    const view = pickedView(customViews);
    return view ? viewAdjust(view) : presetFraming(camPreset, CAM.style).adjust;
  };
  /** What the camera shows now: the hands' framing over the picked view's (`camShare` of the way), sides and all. */
  const camShows = (): CamAdjust => { const rest = lined(camValues()); return camSet ? framingBetween(rest, camSet, camShare) : rest; };
  /** The hands' framing let go: the picked view's own again. */
  function dropSet(): void {
    camSet = null;
    camShare = 1;
    setHold = null;
  }
  /** The hands are on the camera: what it shows now is theirs from here, and nothing eases back until the next snap. */
  function takeCamera(): CamAdjust {
    camSet = camShows();
    camShare = 1;
    setHold = camHold = null;
    if (canTurn()) turned = true;
    return camSet;
  }
  /** The framing in force: My player is on the fixed camera whatever is picked under it. */
  const camModeNow = () => (onPlayer() ? 'fixed' : camMode);
  /** A preset picked (Tight, Medium or Wide). Leaving a Custom view squares the camera (its turn was the view's). */
  function setCamMode(m: typeof camPreset): void {
    dropSet();
    leavePlayer();
    const left = leaveForStandard(customViews, camYaw);
    if (left.left) {
      customViews = left.views;
      saveCustomViews(diffStore, customViews);
      setCamYaw(left.yawDeg);
      // The lock was the view's.
      if (holdS === HOLD_LOCK) holdS = PRE.holdS;
    }
    camPreset = m;
    camMode = presetFraming(m, CAM.style).mode;
    saveCameraMode(diffStore, m);
    hud.setCamera(camLabel());
  }
  /** Custom slot `i` picked: its camera choice and turn (an empty slot: nothing). */
  function setCustomView(i: number): void {
    customViews = pickCustomView(customViews, i);
    const v = pickedView(customViews);
    if (!v || customViews.pick !== i) return;
    leavePlayer();
    dropSet();
    holdS = v.lock ? HOLD_LOCK : PRE.holdS;
    camMode = drawnOn(v);
    setCamYaw(v.yawDeg);
    saveCustomViews(diffStore, customViews);
    hud.setCamera(camLabel());
  }
  /** The camera as dialed now saved into slot `i` (replacing what it held), and picked. */
  function saveCustom(i: number, adjust0?: CamAdjust): void {
    // My player is left first: its line is measured from the other side, so what shows is read before and saved for the view it becomes.
    const shows = camShows(), mode = camModeNow(), yaw = camYaw;
    leavePlayer();
    setCamYaw(yaw);
    const adjust = adjust0 ?? lined(shows);
    camHold = null;
    stepFrom = null;
    customViews = saveCustomView(customViews, i, { mode, yawDeg: camYaw, zoom: adjust.zoom, heightM: adjust.heightM, losPct: adjust.losPct, lock: holdS === HOLD_LOCK });
    camMode = mode;
    dropSet();
    saveCustomViews(diffStore, customViews);
    hud.setCamera(camLabel());
  }
  /** The HUD button and C: Tight → Medium → Wide → (on your defense, My player) → each used Custom slot → Tight. */
  function stepView(): void {
    if (stillCamera) {
      // Everyone, then Tight, Medium and Wide, and round again.
      const all = CAMERA_CHOICE.options, i = all.indexOf(camPreset);
      if (!stillOn && i === all.length - 1) stillOn = true;
      else { const next = all[stillOn ? 0 : i + 1]!; stillOn = false; setCamMode(next); }
      watchCam.reset();
      hud.setCamera(camLabel());
      return;
    }
    // On your defense, what was picked before the first press: reaching My player puts it back (it only passed through the rest).
    const was = onDefense() ? (stepFrom ?? { preset: camPreset, pick: customViews.pick }) : null;
    const n = onDefense() ? nextDefenseView(camPreset, customViews, onPlayer()) : nextView(camPreset, customViews);
    if (n.kind === 'player') {
      if (was) {
        camPreset = was.preset;
        saveCameraMode(diffStore, camPreset);
        customViews = { ...customViews, pick: was.pick };
        saveCustomViews(diffStore, customViews);
        const v = pickedView(customViews);
        camMode = v ? drawnOn(v) : presetFraming(camPreset, CAM.style).mode;
      }
      setMyPlayer(true);
    }
    else if (n.kind === 'mode') setCamMode(n.mode);
    else setCustomView(n.slot);
    stepFrom = n.kind === 'player' ? null : was;
  }
  hud.setCamera(camLabel(), stepView);
  const pressView = (i: number, save: boolean): void => {
    stepFrom = null;
    const name = CUSTOM_VIEWS.labels[i]!;
    if (save) {
      saveCustom(i);
      hud.setHint(`${CAMERA_HANDS.words.saved} ${name}`);
    } else if (customViews.slots[i]) setCustomView(i);
    else hud.setHint(`${name} ${CAMERA_HANDS.words.empty}`);
  };
  hud.onViewPress(pressView);
  // The camera button's words as last drawn: they change by themselves as you go on and off defense with My player on.
  let camShown = camLabel(), viewsShown = '';
  // Seeing the whole play when the camera is close (src/game/pointers.ts): an arrow at the screen's edge for every
  // eligible receiver off it (always on), and the all-22 radar (a gear-sheet toggle, stored).
  let radarOn = loadRadar(diffStore);
  // The Coach's suggestion in your picker (franchise games): on unless stored off.
  let suggestOn = loadSuggest(diffStore);
  // One move you haven't used, at the line (src/game/next/tips.ts): your own snaps in games, never a lesson, a drill or a rep.
  let tipsOn = loadTipsOn(diffStore);
  const tips = new Tips(diffStore);
  // The quarter report (src/game/quarter_report.ts): clocked games, on unless stored off. The snaps you played this
  // game by quarter, and the last quarter already reported (or passed over while watching).
  let qrOn = loadQuarterReport(diffStore);
  let qrTally: QuarterTally = {};
  // On the snap they are lined up on: they saw your loaded box and changed the play.
  let theySwitched = false;
  /** What they changed because of you on the snap just played, for the quarter report. Your kneel or spike is no play of yours for them to answer. */
  const theyDid = (): Pick<QuarterSnap, 'answered' | 'checked'> => ({ answered: np.offense === 0 && !np.config.clockPlays.call ? adMemory.answered() : null, checked: np.offense === 1 && theySwitched });
  let qrShown = 0;
  /** The quarter card's Continue while it shows (keys go to it and nothing else). */
  let qrGo: (() => void) | null = null;
  let radarNow: RadarView | null = null;
  let markers: EdgeMarker[] = [];
  const pbOn = (): boolean => nextLayers(nextGame).some((l) => l.next?.pb?.enabled);
  /** The difficulty layer for a snap whose offense called `id`: the setting for its kind of play, from your side of the ball. */
  const difficultyFor = (id: string, side: DifficultySide): DeepPartial<LayeredConfig>[] => {
    const type = base.plays.entries.find((x) => x.id === id)?.type ?? qbPlays(cfg()).find((x) => x.id === id)?.type ?? pbAxis(id, (k) => edgeOf(difficulty, axisOfPlay(k), side)) ?? designOf(id)?.program.kind ?? (aiPlay?.playId === id ? aiPlay.entry?.program.kind : undefined) ?? (repRun && repPlayId(repRun.play) === id ? repPlayType(repRun.play, base) : undefined);
    // New plays switched off since this one was offered (a picker was up): it is still played, the next snap is without.
    const late = pbKind(id) && !pbOn() ? [NEXT_PB.layer] : [];
    return [...(type ? [difficultyLayer(base, difficulty, axisOfPlay(type), side)] : []), ...late];
  };
  /** The screen's layers on a league snap you play (`LeagueGame.lineUp`), as on any snap played here: difficulty, pace, run realism. */
  const leagueLayers: LayersFor = (type, side) => [...(type ? [difficultyLayer(base, difficulty, axisOfPlay(type), side)] : []), ...paceLayers(), ...realismLayers()];
  // Conditions (lane WX) go on every league snap you play, whatever lines it up: the picker's peek, a call, a card.
  // The tired men of the snap just peeked go with the weather's layer (stamina).
  if (lg) lg.conditions = (side, peeked) => [...skyLayers(skyNow(), side === 'offense' ? 0 : 1, base),
    ...(peeked.kind === 'snap' ? stamina.layers({ offense: lg.side(peeked.snap.offense), config: peeked.snap.config, onField: peeked.snap.onField }, lg.state(peeked)) : [])];
  /** Your named carrier on a league snap: a non-back needs `run.carrierRoles` (a layer, logged in `dim_layer`), unless the design already adds it. Only a chosen non-back adds anything, so default snaps stay as they were. */
  /** The picker's id of the play being lined up (set by `call`). */
  let calling = '';
  const carrierLeagueLayers: LayersFor = (type, side) => [...leagueLayers(type, side), ...(side === 'offense' ? carrierLayers(carrier?.role ?? null, carrierIdOf(designOf(calling)?.program)) : [])];
  let playId = '';
  // The AI's brain: its staff's (franchise games), else the engine's callers. Never in the tutorial or reps.
  const ai: AiCaller | null = opts.staff && !opts.tutorial && !opts.rep ? staffCaller(opts.staff) : null;
  // Your staff's brain: it calls your side only while you watch or Sim drive (J, 2026-12-11). None: the engine's callers.
  const yourCaller: AiCaller | null = opts.yourStaff && !opts.tutorial && !opts.rep ? staffCaller(opts.yourStaff) : null;
  /** Loaded boxes they have seen on this snap (`checkPlay`): each one, and their next lineup is a fresh call. */
  let looks = { seed: -1, n: 0 };
  const looksNow = (): number => (looks.seed === playSeed(game) ? looks.n : 0);
  /** The AI's play on its ball: with Smarter offense on (src/game/next/ao.ts) it reads this game's log, else its usual caller. */
  const theirPlay = (): AiPlay => theirNext(theirPlayOf(tut ? NEXT_NONE : nextGame, game, base, ai, opts.staff && !opts.rep ? opts.staff : null, liveLog?.wh ?? null, lineups, looksNow()));
  if (lg) lg.theirCaller = (p, again) => (nextHas(nextGame, 'ao') ? smartLeaguePlay(lg.view(), p, again) : null);
  if (lg) lg.theirKicker = (p) => nextHas(nextGame, 'ao') && leagueKickNow(lg.view(), p);
  if (lg) lg.theirLayers = (s) => (nextHas(nextGame, 'ao') ? biteLayer(s.playId, s.config, lg.view().base, lg.view().log, s.offense) : []);
  if (lg) lg.theirChecker = (p, again) => (nextHas(nextGame, 'ao') ? leagueCheck(lg.view(), p, again) : { saw: false, play: null });
  /** The same on a snap of the screen's own loop: their play action, bitten on as hard as their runs have earned. */
  const theirBite = (id: string): DeepPartial<LayeredConfig>[] => (nextHas(nextGame, 'ao') && !repRun && !game.try ? biteLayer(id, aiPlay?.layer ? resolveConfig(base, aiPlay.layer) : base, base, game.series.plays ? liveLog?.wh ?? null : null, 1) : []);
  /** Who calls each side of this snap: your staff only while watching (you call your own snaps), theirs always. */
  const callers = (): AiCallers => [watching ? yourCaller : null, ai];
  // The AI's play for the snap on its ball (its staff's program and layer, or an engine play); watching, your staff's on yours.
  /** Their play. In a quick game with New plays on, some of their calls are new ones too (src/game/next/pb_ai.ts). */
  const theirNext = (play: AiPlay): AiPlay => (pbOn() && !lg && !tut && !repRun && !ai ? pbAiPlay(play, game, base) : play);
  let aiPlay: AiPlay | null = null;
  // Your designed plays: a called one lines up in its own formation (its program's layer, how your staff runs it).
  // Your staff's book (src/game/staff_book.ts, Q4): in a franchise game your picker is the book your staff calls from
  // in its simmed games (the run's own staff, else your coach's): its standard plays, its own and copied plays, your
  // designs, in its order for the situation. None (quick play and the rest): the engine's plays and `opts.designs`.
  const yourBook: TeamStaff | null = opts.tutorial || opts.rep ? null : ((lg ? lg.yourStaff() : opts.coach) ?? null);
  const bookOn = !!yourBook?.book.length;
  const engineIdSet = (): Set<string> => new Set(cfg0Of().plays.entries.map((p) => p.id));
  // Every program card: with a book, its plays the engine doesn't have (designs, the staff's own and copied plays).
  const designs = bookOn ? bookPrograms(yourBook!, base, engineIdSet()) : opts.designs ?? [];
  function designOf(id: string): { program: PlayProgram; mastery: number } | undefined { return designs.find((x) => x.program.id === id); }
  // Your defense cards: the standard calls, then the defenses in your book, less the ones your staff evolves for itself (quick games: your library's). Reps and lessons have the standard calls.
  const defenseCards: readonly (DefensivePlay | YourDefense)[] = opts.tutorial || opts.rep ? C.defense.plays
    : [...C.defense.plays, ...yourDefenses(yourBook ? (yourBook.defenseBook ?? []).filter((e) => !evolved(e)) : (opts.defenses ?? []).map((design) => ({ design })), base, C.defense)];
  const defenseCard = (id: string | null): DefensivePlay | YourDefense | undefined => defenseCards.find((x) => x.id === id);
  const designLayer = (id: string): DeepPartial<LayeredConfig>[] => {
    const d = designOf(id);
    return d ? [compileProgram(d.program, d.mastery, playSeed(game) ^ 0x2545f491)] : [];
  };
  /** The picker's cards for your designs, each drawn in its own formation. */
  const designCards = (): { play: PlayDef; diagram: SvgNode }[] => designs.flatMap((d) => {
    const dc = resolveConfig(cfg(), compileProgram(d.program, 1, 0), ...flipLayers(flip));
    const play = dc.plays.entries.find((x) => x.id === d.program.id);
    return play ? [{ play: { ...play, label: `✎ ${d.program.name}` }, diagram: playDiagram(createPlay(dc, np.setup), play.id, dc, undefined, undefined, carrierIdOf(d.program)) }] : [];
  });
  // Watching AI v AI (Watch ▸ in either picker): both sides are the AI's until you take over.
  let watching = false;
  // This game's milestones so far (none said twice) and the caption the last snap earned.
  const mileSeen: Milestone[] = [];
  let mileNow: Milestone | null = null;
  let curr: PlayState = createPlay(np.config, np.setup);
  let prev = curr;
  // What the field draws: the engine's view, or Oklahoma Run's on its drawn field (src/game/oklahoma.ts `drawnView`).
  // Oklahoma Run: how far down the field this rep is drawn (`carryShift` moves it on during a long run).
  let drillShift: number | null = null;
  // How far (metres along the field) the drawing has moved on this rep. The camera rig runs in the ground he has really covered,
  // this much further on than what is drawn, so its springs never see the drawing move.
  let drillRigZ = 0;
  function viewOf(s: PlayState, c: Parameters<typeof renderView>[1]): RenderView {
    if (!opts.drill) return renderView(s, c);
    if (drillShift === null || s.phase === 'presnap') drillShift = drawShift(s.losY);
    return drawnView(renderView(s, c), drillShift);
  }
  let currV: RenderView = viewOf(curr, np.config);
  let prevV = currV;
  // One-off events (hits, catches, moves) of ticks a late frame skipped, kept for the next one drawn.
  const undrawn = new UndrawnEvents();
  // A throw the engine is about to make (src/game/passer_facing.ts `throwWithin`): the passer turns to it and winds up.
  let throwDue: { atMs: number; target: { x: number; y: number } } | null = null;
  let pending: PlayerInput[] = [];
  let acc = 0;
  const feel = new FeelImpact();
  // Input to response (src/game/input_response.ts): after an early tick, what the picture blends from until the next one
  // (where it was drawn, and the clock then), and what the camera frames while the tick is owed (the plain clock's).
  type CamSees = { state: PlayState; view: RenderView; prev: RenderView; dots: CatchDot[] };
  let lead: { view: RenderView; dots: CatchDot[]; fromMs: number; cam: CamSees } | null = null;
  let keys: ReceiverKeys = {};
  let tints: Record<string, string> = {};
  let dots: { prev: CatchDot[]; curr: CatchDot[] } = { prev: [], curr: [] };
  /** Reading the play (next gameplay, ../../game/next/rd.ts): this tick's reads on your ball; none while it is off. */
  let reads: Reads = NO_READS;
  let routes: { id: string; points: Vec[] }[] = [];
  /** The run's arrow, from the carrier through the hole: read while the men line up, then dissolved with the routes. */
  let runMark: { id: string; points: Vec[]; head: true }[] = [];
  // Your defense: the call's coverage drawn on the field while they line up.
  let coverage: CoverageLine[] = [];
  let defCallId: string | null = null;
  // The defender you play on their ball, and the one you picked last (kept from snap to snap when he's on the field).
  let humanId: string | null = null;
  let lastPick: string | null = null;
  let actionBtn: HTMLButtonElement | null = null;
  let calloutTimer = 0;
  const D = C.defenseControls;
  // Play-testing (dev server): their next call, forced.
  let forcedPlay: string | null = null;
  let devPaused = false;
  let camScale = 1;
  let bodyZoom = 1;
  let camOn: { id: string; dist: number; yaw: number; height: number } | null = null;
  let snapMs: number | null = null;
  let selectedId: string | null = null;
  /** The route and motion changes made on this snap, in order (reset by each call): the league checks the next against them. */
  let lineMade: LineChange[] = [];
  let whistledAt: number | null = null;
  let theirSnapAt: number | null = null;
  // Calls at the line (src/game/next/ps_controls.ts): a finger on a man, or on the d-pad on defense; when their snap was due.
  let lineTouch: { id: number; man: string; kind: LineMan | 'defender'; w: number; h: number } | null = null;
  let linePad: { id: number; start: Vec; centre: Vec; w: number; h: number } | null = null;
  let theirSnapDue = 0;
  // Oklahoma Run: the next rep's auto snap once he's lined up (`OKLAHOMA.snapDelayMs`).
  let drillSnapAt: number | null = null;
  /** The learned drill, watching: when the next rep snaps itself (null: it waits for Snap). */
  let learnedSnapAt: number | null = null;
  // Oklahoma Run: the camera's last live shot, held while a rep's result is up.
  let drillHeldShot: ReturnType<typeof rig.update> | null = null;
  // The rig reads its settings each frame; the look-ahead and the carry shot's placement are set per shot (src/game/config.ts) and eased by the rig.
  const rigCfg = rigConfig(BROADCAST, { ease: {}, ...rigFor(CAM) }) as { behind: Record<string, number>; frame: Record<string, number>; ease: Record<string, number> };
  const rigTight = rigCfg.frame['tight']!;
  const rigMargin = rigCfg.frame['margin']!;
  // A tight shot (a run's box, a carry) is reached fast: the rig's own easing, swapped for `frame.quickEaseS` a moment.
  const rigEase = { ...rigCfg.ease };
  let quickUntil = 0;
  let wasQuick = false;
  // The ball-centering correction (m on the ground), from where the rig really looked last frame (`ballTrimStep`).
  let ballTrim: GroundOffset = NO_OFFSET;
  const rig = createBroadcast({ variant: rigVariantFor(CAM), field: venue.field.plan, stadium: venue.stadium.plan, cfg: rigCfg });
  let rigOffense: number | null = null;
  let tab: 'run' | 'pass' = 'pass';
  let yourPlays = 0;
  let defPlays = 0;
  let cheerUntil = 0;
  // Input state.
  const held = new Set<string>();
  let aiming: { id: string; since: number; key: string | null } | null = null;
  let sling: { id: number; start: Sample; samples: Sample[]; pull: Vec } | null = null;
  // The flick (src/game/flick_throw.ts): the thumb's samples while it flicks; the last throw's marks (field yd) for a
  // moment after; and a touch on HIKE before the snap (a tap there snaps).
  let flick: { id: number; start: Sample; samples: Sample[] } | null = null;
  let flickMark: { aim: Vec; land: Vec; short: boolean; words: string; at: number } | null = null;
  // The fingers on the d-pad before the snap (src/game/pad_swipe.ts), each its own: where it landed, the receiver under it,
  // and where the d-pad and the screen's size were then (either changed: the finger does nothing).
  const padTouches = new Map<number, { start: Vec; hit: string | null; centre: Vec; w: number; h: number; fake?: true }>();
  // What the d-pad picks from: the picker's plays and the lineup they were offered on, kept from the first call of a snap.
  let padOffer: { config: ResolvedConfig; setup: PlaySetup; plays: PadPlay[] } | null = null;
  // The d-pad after the whistle (src/game/after_whistle.ts): the presses so far, your last call, and the snap being spiked.
  let rushes: RushCount | null = null;
  // Carry moves pressed in a run, and the mashing that brought the hurry-up (its way and last press).
  let carryRun: CarryRun | null = null, rushTail: { kind: RushKind; at: number } | null = null;
  let lastCall: { id: string; flip: boolean } | null = null;
  let spikeOf: NextPlay | null = null;
  // Placing the controls (src/game/control_places.ts; ⚙ › Place controls, or a long press on one before the snap):
  // the one being dragged and where the finger is; null when not placing.
  let placing: { drag: { id: ControlId; pointerId: number; at: Vec } | null } | null = null;
  const pressTimers = new Map<number, ReturnType<typeof setTimeout>>();
  const clearPress = (id?: number) => {
    for (const [k, t] of pressTimers) if (id === undefined || k === id) {
      clearTimeout(t);
      pressTimers.delete(k);
    }
  };
  /** Before the snap, a press held still on control `id` for `longPressMs` picks it up to move it (the finger stays down: drag it). */
  const armLongPress = (pointerId: number, id: ControlId) => {
    clearPress(pointerId);
    pressTimers.set(pointerId, setTimeout(() => {
      pressTimers.delete(pointerId);
      const t = touches.get(pointerId);
      if (t && t.moved < PL.longPressMovePx && stage.kind === 'presnap' && !placing) startPlacing({ id, pointerId, at: { x: t.x, y: t.y } });
    }, PL.slowLongPressMs?.[id] ?? PL.longPressMs));
  };
  /** A swipe on open field turns the camera: lined up and live (yours or theirs), not while watching or after the whistle. */
  const dialOn = () => !watching && !hud.thumbsOpen && (stage.kind === 'presnap' || stage.kind === 'live' || (stage.kind === 'theirs' && (stage.step === 'presnap' || stage.step === 'live')));
  let snapThrow: { spot: Vec; style: ThrowStyle } | null = null;
  // Tap to throw: the finger down on the field (its landing point and time), and whether its hold already threw the bullet.
  const TAP = DEFAULT_TAP_THROW;
  let tapDown: { id: number; start: Sample; fired: boolean; /** The dot it landed on, while ball placement is on, and where the finger is. */ place?: { receiverId: string; at: Vec } } | null = null;
  let steerTouch: number | null = null;
  let thumb: { heading: Vec; knob: Vec } | null = null;
  // The steering thumb's gestures: carrier moves from the stick itself (src/game/stick_moves.ts).
  let stick = newStick();
  // In the pocket the same thumb on the stick moves the QB (src/game/pocket_stick.ts); `null` when it isn't.
  let pocket: PocketStickState | null = null;
  // The pocket stick's last thumb sample on the screen (before the camera dial's turn): a turn re-reads it.
  let pocketRaw: { x: number; y: number; at: number } | null = null;
  const pocketIn = (r: { state: PocketStickState; inputs: PlayerInput[] }) => {
    pocket = r.state;
    pending.push(...r.inputs);
  };
  const stickAt = (p: { x: number; y: number }, now: number) => {
    const c = dialCentre();
    return { x: (p.x - c.x) / T.dial.radiusPx, y: (p.y - c.y) / T.dial.radiusPx, at: now };
  };
  const stickMoves = (moves: StickMove[]) => {
    if ((curr.yac || looseLive(curr)) && yours() && !defending()) for (const m of moves) queueMove(m);
  };
  let mouseSteer: Vec | null = null;
  let sentSteer: Vec = { x: 0, y: 0 };
  let lateralTaps: { count: number; at: number } | null = null;
  // Pitch, in the d-pad's middle: who can take it now, and when the ball was snapped (a double tap on HIKE is no pitch).
  const PITCH = DEFAULT_PITCH_PAD;
  let ballSnappedAt = -Infinity;
  const pitchNow = (): string[] => (!watching && yours() ? pitchMen(curr, cfg(), PITCH) : []);
  const touches = new Map<number, { x: number; y: number; at: number; moved: number; samples: Sample[] }>();
  const MV = C.moves;
  let carries = 0;
  // A phone or tablet: touch words only, never keys (a key pressed there doesn't switch the hints to keys).
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  let touchFirst = coarse;
  // The tutorial: which lesson, whether the last try missed (and how), and whether this carry has juked.
  const tut = opts.tutorial ?? null;
  let lessonIx = 0;
  let missed = false;
  let ranIt = false;
  let juked = false;
  // How far behind the line he let this play's throw go (null: not thrown), for a drill that asks.
  let thrownFrom: number | null = null;
  // The ghost thumb shows on a ghost lesson until your first attempt at the throw.
  let attempted = false;
  // The demo throws (src/game/throw_demo.ts): once a run of the tutorial, the first ghost lesson's field holds while a
  // ghost thumb throws to the glowing dot (`demoMs`: how far into it, null when it isn't playing). Then the live ghost
  // (`ghostMs`, its own clock) repeats the gesture until your first attempt.
  const DEMO_BASE = opts.tutorial?.config.demo ?? null;
  /** The demo as the throw control in use plays it (the flick's beats and words, or the slingshot's). */
  const demoC = () => (DEMO_BASE ? demoFor(DEMO_BASE, throwControl) : null);
  let demoShown = false;
  let demoMs: number | null = null;
  let demoCaption = '';
  let ghostMs = 0;
  // The lessons whose card has shown this run of the tutorial, and what a tap on the one that is up does.
  const cardsSeen = new Set<number>();
  let cardGo: (() => void) | null = null;
  // The coaching note: this snap's facts (src/game/coach.ts) and how open each receiver has been.
  const COACH = C.coach;
  let coachIn: CoachInput[] = [];
  let openTrack: OpenTrack = {};
  const lesson = () => (tut ? lessonPlay(tut.config, lessonIx).lesson : null);
  if (repRun) hud.root.classList.add('rep');
  const say = (h: { touch: string; keys: string }) => (touchFirst ? h.touch : h.keys);
  if (tut) {
    hud.root.classList.add('tutorial');
    // Where every control is explained: pulsing, with a callout, until it's opened or the first lesson is passed.
    hud.highlightHelp(tut.config.helpCallout);
  }
  // The see-through HIKEs' hit targets (first on the pad, so a button over one still wins).
  const hikeEls = hikeSpotEls(() => { if (hikeNow().length > 0) snapNow(); });
  hud.pad.insertBefore(hikeEls.root, hud.pad.firstChild);
  // TEMP-UAT (J, 2026-12-11): the Throw tuning panel, in game and in Learn to play. Its one mount: delete this line,
  // its import and ./throw_tuning.ts (+ .css) after user testing.
  if (THROW_METHOD.choose && !opts.drill) flickTuning = mountThrowTuning(hud.pad, diffStore, (t) => { flickTuning = t; });
  // The Adjust camera mode (J, 2026-12-13): full-screen zoom and height sliders, saved into a Custom view.
  const camAdjust = mountCameraAdjust(hud.pad, {
    views: () => customViews,
    save: (i, v) => saveCustom(i, lined(v)),
    done: () => closeAdjust(),
  });
  function openAdjust(): void {
    if (adjustAt !== null) return;
    // The camera being adjusted is the game's, not a replay's.
    if (replayer?.showing) replayer.finish();
    else replayer?.stop();
    blur();
    adjustAt = hold();
    hud.root.classList.add('cam-adjust-on');
    // The sliders always measure from one reference shot, whatever view is picked.
    const from = adjustFrom(camMode, camValues(), CAM.style);
    camMode = from.mode;
    camAdjust.open(lined(from.adjust));
  }
  function closeAdjust(): void {
    if (adjustAt === null) return;
    adjustAt = null;
    camAdjust.close();
    // Nothing saved: back to the picked view's own framing.
    const was = pickedView(customViews);
    camMode = was ? drawnOn(was) : presetFraming(camPreset, CAM.style).mode;
    hud.root.classList.remove('cam-adjust-on');
    resumeTimers();
  }

  const cfg = () => np.config;
  const yours = () => stage.kind !== 'theirs';
  /** Their ball, lined up or live: you play a defender. */
  // Watching: nobody is yours to steer, on either side of the ball.
  const defending = () => !watching && stage.kind === 'theirs' && stage.step !== 'call';
  /** Your pass is in the air and you may say how it is caught (feature `ct`, src/game/next/ct_pad.ts); else null. */
  const catchNow = () => (!watching && yours() && !(curr.ball.status === 'inFlight' && curr.ball.tip) ? catchPlan(curr, cfg()) : null);
  /** Fingers on the d-pad during the flight, and where they landed. Lifted after the catch, a tap is not a pitch and a swipe made in the air (`swiped`) is not a move. */
  const catchTouches = new Map<number, { from: Vec; swiped: boolean }>();
  // Your defender (src/game/next/du_pad.ts): the d-pad on defense. The fingers off the stick: whether each has made its move, or acted as it landed.
  const DU = DEFAULT_DU_PAD;
  const duOn = () => defending() && curr.phase === 'live' && cfg().next.du.enabled;
  const duTouches = new Map<number, { start: Vec; onPad: boolean; action: DefenderAction | null; arm: { way: PadArm; move: string } | null; fired: boolean; acted: boolean }>();
  let duBlocks = 0;
  /** The linebacker you named on this snap, and whether he came (src/game/next/mike_note.ts). */
  let mikeNow: MikeCall | null = null;
  // What a tap on the pad is for now; blocked, a rush move even while the next one isn't ready (it will be when the ring closes).
  const duAction = (): DefenderAction | null => (duRushCue(yourMan(), cfg()) ? 'rushMove' : defenderAction(yourMan(), cfg()));
  const dpr = () => Math.min(window.devicePixelRatio || 1, C.stage.maxPixelRatio);
  // The field's box: the 3D canvas (the overlay matches it). On a phone held sideways the play picker docks beside the
  // field and the canvas narrows to the rest (game.css), so the camera frames the play in what's left uncovered.
  const viewport = () => ({ w: hud.canvas.clientWidth || hud.phone.clientWidth, h: hud.canvas.clientHeight || hud.phone.clientHeight });
  /** A phone held sideways (the controls sit a little further in: `controlSpots`). */
  const landscape = () => {
    const v = viewport();
    return v.w > v.h;
  };
  /** The run stick: bottom left (`controlSpots`), or where the player put it (`placesNow`). */
  const dialCentre = () => placesNow().run;
  /** The moves pad (the d-pad): bottom right, or where the player put it. */
  const padCentre = () => placesNow().moves;
  /** The screen's height left free for the play (fractions): under the HUD and the lesson card, over the bottom row (the run stick and the pad on a run; on a pass the run stick and the throw stick, with the upper two at the sides). */
  const freeBand = (h: number): ScreenBand => {
    const top = hud.coveredTop() - hud.canvas.getBoundingClientRect().top;
    const low = layoutKind() === 'pass' ? throwCentre().y - PL.radiusPx.throw : padCentre().y - C.pad.outerR;
    const bottom = Math.min(dialCentre().y - T.dial.radiusPx, low);
    return { top: Math.min(0.5, Math.max(0, top / h)), bottom: Math.max(0.55, Math.min(1, bottom / h)) };
  };
  // The pad's arm of the last move that fired, and when (`padLit`).
  let padLast: { arm: PadArm; at: number } | null = null;
  const qbOf = () => curr.disks.find((d) => d.role === 'QB');
  const qbHolds = () => curr.ball.status === 'held' && curr.ball.carrierId === qbOf()?.id;
  /** A learned drill's man without the ball (a blocker, a receiver): the stick is his from snap to whistle. */
  const learnedStick = (): boolean => !!learned?.stick && curr.phase === 'live';
  const canThrow = () => yours() && !(learned && !learned.throws) && curr.phase === 'live' && curr.call.type === 'pass' && qbHolds() && !pending.some((i) => i.type === 'throw' || i.type === 'throwAt' || i.type === 'throwAway');
  const canAim = () => yours() && curr.call.type === 'pass' && ((stage.kind === 'presnap' && selectedId === null) || canThrow());
  const FT = DEFAULT_FLICK_THROW;
  /** The QB on the screen (px), if he's on it. */
  const qbScreen = (): Vec | null => {
    const qb = qbOf();
    if (!qb) return null;
    const { w, h } = viewport();
    return field.screenOf(venue.camera, currV, [qb.id], w, h)[0]?.at ?? null;
  };
  /** Your pass, played with the flick. */
  const flickPass = () => throwControl === 'flick' && curr.call.type === 'pass';
  /** HIKE before the snap (your ball, lined up, nothing picked): where it sits and its size (`hikeSpot`); null when there's none. */
  /** Which layout the controls take: a pass's on your pass (lined up or live), a run's otherwise (defense too). */
  const layoutKind = (): LayoutKind => (yours() && curr.call.type === 'pass' ? 'pass' : 'run');
  /** The four controls now (src/game/control_places.ts): placed, or at this kind of play's defaults. */
  const PL0 = { ...DEFAULT_CONTROL_PLACES, layout: C.layout, off: [...controlsOff(), ...CONTROLS_GONE] };
  /** The places' config now: `PL0`, its safe bottom raised while the Carrier row lies over the field (`clearOfCard`). */
  let PL: typeof PL0 = PL0;
  // Upright a chips card lies over the bottom of the field: the Carrier row (it stays up) lifts the controls, the
  // d-pad's words with them, clear of it; a picked receiver's route card is a sheet, and they are not drawn under it.
  const cardCover = (): number => (stage.kind === 'presnap' && curr.phase === 'presnap' ? hud.cardCover() : 0);
  const underRoutes = (): boolean => selectedId !== null && cardCover() > 0;
  const clearOfCard = (): typeof PL0 => {
    const cover = selectedId === null ? cardCover() : 0;
    if (cover <= 0) return PL0;
    const low = cover + PL0.gapPx + Math.max(0, SWIPE.labelPx + SWIPE.labelTallPx / 2 - PL0.radiusPx.moves);
    const lift = (s: { top: number; side: number; bottom: number }) => ({ ...s, bottom: Math.max(s.bottom, low) });
    return { ...PL0, safe: { portrait: lift(PL0.safe.portrait), landscape: lift(PL0.safe.landscape) } };
  };
  /** What places and drops go by: `PL` as it stands (lifted over the Carrier row), its safe tops moved down under a notch (the top HUD, ❚❚ included, moves down by it). */
  const plNow = () => withHudTop(PL, hud.hudTop());
  const placesNow = (): Record<ControlId, Vec> => {
    PL = clearOfCard();
    const v = viewport();
    const kind = layoutKind(), places = layouts[kind];
    const at = resolvePlaces(places, v.w, v.h, qbScreen(), controlsSide, plNow(), kind);
    // While one is dragged it follows the finger.
    return placing?.drag ? { ...at, [placing.drag.id]: placing.drag.at } : at;
  };
  /** Placing starts (before your snap only: the play holds still): Done and Reset in the controls row. */
  function startPlacing(drag: { id: ControlId; pointerId: number; at: Vec } | null = null): void {
    if (!(stage.kind === 'presnap' && yours() && !watching)) return void hud.setHint(CONTROL_PLACES.before);
    placing = { drag };
    padTouches.clear();
    duTouches.clear();
    camTouch = pair = null;
    turnTouch = holdTouch = null;
    // A slingshot press on HIKE that became a long press: no pull left hanging (a new one could never start).
    sling = null;
    const reset = el('button', { className: 'ghost small', text: CONTROL_PLACES.reset, onClick: () => { layouts = resetLayouts(diffStore); } });
    const done = el('button', { className: 'small', text: CONTROL_PLACES.done, onClick: () => endPlacing() });
    hud.controls(el('div', { className: 'their-row place-row' }, [el('span', { className: 'their-label', text: CONTROL_PLACES.placing }), reset, done]));
    hud.setHint(CONTROL_PLACES.placing, true);
  }
  function endPlacing(): void {
    if (!placing) return;
    placing = null;
    hud.setHint('');
    // A lesson's own pre-snap screen (no audibles or Change play: they would swap the lesson's play), else the game's.
    if (stage.kind === 'presnap') tut ? lessonPresnap() : presnapControls();
  }
  // Skip or leave is taking the kick lesson off the screen: backing out of its kick doesn't put it up again.
  let kickLeaving = false;
  /** A kick lesson: the meter comes up over the line; good is a pass, else the same kick again. */
  function showLessonKick(l: LessonConfig): void {
    newSnap();
    const layers = nextLayers(nextGame), look = drillKick(tut!.config, lessonIx, null, layers), cfgNow = resolveConfig(lessonBase(tut!.config, lessonIx), ...layers, ...drillOwn(l)), T = cfgNow.specialTeams.punt;
    let k: KickTaken | null = null;
    refreshScore();
    kick.start({
      call: 'fieldGoal', offense: 0, from: look.from, base: currV, config: cfgNow, yours: true,
      title: `${Math.round(fieldGoalDistance(look.from.drive.yardsToGoal, cfgNow))}-yard field goal`, accuracy: 0, grossYds: T.grossYds,
      decide: (press) => {
        k = drillKick(tut!.config, lessonIx, press, layers);
        return { done: k, config: resolveConfig(cfgNow, { next: { ki: { press } } }), ret: { yds: 0 } };
      },
      onDone: () => {
        if (!k) return;
        lessonHint = '';
        missed = !(k.kick.kind !== 'punt' && k.kick.good);
        ranIt = false;
        const W = tut!.config.words;
        hud.showBanner(missed ? W.miss : W.pass, missed && !glancing() ? l.retry : '', missed ? 'bad' : 'good', tut!.config.verdictMs);
        if (!missed && hud.helpHighlighted) hud.clearHelpHighlight();
        whistledAt = performance.now();
        stage = { kind: 'result' };
      },
      // Backed out before the kick (Escape, or the pause menu and then Keep going): the same kick again, there is nothing else here.
      onBack: () => { if (!kickLeaving) enter({ kind: 'call' }); },
    }, !coarse);
    hint(missed ? l.retry : say(l.hint));
  }
  /** A lesson on defense: their play lined up, you on your man, and they snap it after a moment. */
  function lessonDefense(l: LessonConfig): void {
    stage = { kind: 'theirs', step: 'call' };
    playId = l.playId;
    newSnap();
    callNow(l.playId);
    takeDefender(l.defend!);
    stage = advance(stage, { type: 'called' });
    const ready = (): void => {
      theirSnapAt = theirSnapDue = performance.now() + theirCadenceMs();
      hint(missed ? l.retry : say(l.hint));
    };
    theirSnapAt = null;
    hud.controls();
    if (!lessonCard(l, ready)) ready();
  }
  /** A lesson is taught by its card and a few words in play (src/game/glance.ts): a thumb, and tap to throw. Else by the hint line. */
  const glancing = (): boolean => !!tut && touchFirst && throwControl === 'tap';
  /**
   * A lesson's card over the held field, before its first try and after every miss (the deciding touch lit): one idea, and
   * where the thumbs go. False when it has none to show now; else `go` runs when it is tapped away.
   */
  function lessonCard(l: LessonConfig, go: () => void): boolean {
    if (!tut || !touchFirst || (cardsSeen.has(lessonIx) && !(missed && glancing()))) return false;
    const card = GLANCES[l.id].card, W = tut.config.thumbs;
    if (card ? !glancing() : !l.thumbs) return false;
    cardsSeen.add(lessonIx);
    cardGo = go;
    if (card) hud.showThumbs({ title: missed ? tut.config.words.miss : l.title, line: card.line, more: '', go: W.go }, glanceSvg(card, controlsSide, missed), closeCard);
    else {
      const sides = thumbSides(landscape(), controlsSide);
      hud.showThumbs({ title: missed ? tut.config.words.miss : W.title, line: missed ? W.again : thumbsLine(sides, W), more: missed ? '' : sideWords(W.more, controlsSide), go: W.go }, twoThumbsSvg(sides, W, missed), closeCard);
    }
    // The card says it: no demo throws over the held field after it (the ghost thumb still taps along), and no line behind it.
    if (glancing()) demoShown = true;
    hint('');
    return true;
  }
  function closeCard(): void {
    hud.hideThumbs();
    const go = cardGo;
    cardGo = null;
    go?.();
  }
  /** A lesson waiting for HIKE: no controls row, and its HIKE hint (`lessonHikeWords`). */
  function lessonPresnap(): void {
    if (!tut) return;
    hud.controls();
    hint(lesson()?.hike ?? lessonHikeWords(lessonIx, missed, tut.config.words, throwControl));
  }
  const throwCentre = (): Vec => placesNow().throw;
  /** Your ball, lined up, the snap not asked for: the run stick turns the camera. */
  const canTurn = () => !watching && !placing && !hud.thumbsOpen && yours() && stage.kind === 'presnap' && curr.phase === 'presnap' && !pending.some((i) => i.type === 'snap');
  /** The camera's own turn under this view: a picked Custom view's saved one, else square. */
  const centerYaw = () => (onPlayer() ? 0 : pickedView(customViews)?.yawDeg ?? 0);
  const holdCentre = (): Vec => holdDialCentre(dialCentre(), PL.radiusPx.run, plNow().safe[landscape() ? 'landscape' : 'portrait'].top, PRE, {
    screen: viewport(),
    // The d-pad with its words.
    others: [{ at: padCentre(), r: SWIPE.labelPx + SWIPE.labelTallPx / 2 }],
  });
  /** Each frame: the thumb on the stick turns the camera before the snap; after it, the turn holds and then eases back. */
  function presnapCamStep(dtS: number, now: number): void {
    if (turnTouch && canTurn() && (turnTouch.hit === null || turnTouch.dragged)) {
      const rate = stickTurn(turnTouch.knob.x, T.dial.radiusPx, T.dial.deadZonePx);
      if (rate !== 0) {
        turned = true;
        setCamYaw(turnYaw(camYaw, (rate * PRE.turnDegPerS * dtS * Math.PI) / 180, { ...DIAL, gain: 1 }), now);
      }
    }
    if (setHold) {
      const r = holdStep(setHold, dtS, PRE);
      setHold = r.hold;
      camShare = r.offsetDeg;
      if (!setHold) dropSet();
    }
    if (camHold) {
      const r = holdStep(camHold, dtS, PRE);
      camHold = r.hold;
      // Nothing to move while it holds: re-reading a held stick only when the camera really turns.
      const y = centerYaw() + r.offsetDeg;
      if (Math.abs(y - camYaw) > 1e-9) applyYaw(y, now);
    }
  }
  /**
   * HIKE before the snap (your ball, lined up, a pass or a run; a receiver picked for routes too): small, see-through, in
   * the middle of the d-pad (`dpadHike`); none otherwise.
   */
  const hikeNow = (): ReturnType<typeof dpadHike> => {
    if (drillRun || placing || watching || !yours() || stage.kind !== 'presnap' || curr.phase !== 'presnap' || hud.thumbsOpen || underRoutes()) return [];
    if (pending.some((i) => i.type === 'snap')) return [];
    return dpadHike(placesNow().moves, FT);
  };

  // --- the HUD ------------------------------------------------------------------------------------------------------
  function refreshScore(): void {
    const at = bugDown(game), off = at.offense;
    hud.score([
      { abbr: home.abbreviation, score: game.series.score[0], logo: drawLogo(home, 'bug-home'), color: home.palette.primary, you: true, ball: off === 0 && stage.kind !== 'final' },
      { abbr: away.abbreviation, score: game.series.score[1], logo: drawLogo(away, 'bug-away'), color: away.palette.primary, you: false, ball: off === 1 && stage.kind !== 'final' },
    ]);
    const d = game.series.drive;
    const own = sides[d.offense].abbreviation;
    const theirs = sides[d.offense === 0 ? 1 : 0].abbreviation;
    if (drillRun && drillSession) {
      const W = OKLAHOMA.words;
      // While a rep's result is up it is still that rep (the session already counts the next).
      const shown = stage.kind === 'result' ? Math.max(1, drillSession.rep - 1) : drillSession.rep;
      return hud.setSituation(`${W.rep(shown)} · ${drillSession.total.toLocaleString()} ${W.pts}${drillSession.bestRep > 0 ? ` · ${W.best} ${drillSession.bestRep.toLocaleString()}` : ''}`);
    }
    if (learned) return hud.setSituation(learned.score());
    if (repRun) {
      const side = repSide === 'offense' ? REP_CONFIG.words.offense : REP_CONFIG.words.defense;
      // On offense, the defense you face: in the clock's cell, which is never cut short (a rep has no clock), before every
      // rep, since the hint line goes quiet after the first few and the button for it is in the pause menu.
      const vs = repSide === 'offense' ? `${REP_COPY.vs} ${repRun.calls[repCallIx]?.label ?? REP_COPY.coordinator}` : '';
      return hud.setSituation(`${REP_CONFIG.words.heading} · ${side} · Rep ${repN} · ${repRun.name}`, vs);
    }
    if (tut) {
      const l = lesson();
      return hud.setSituation(`${tut.config.words.heading} · ${lessonIx + 1}/${tut.config.lessons.length}${l ? ` · ${l.title}` : ''}`);
    }
    // The bug's clock cell: the game clock (timeouts as pips), else the snap or drive count.
    const clock = F.snapLimit !== undefined ? `Snap ${Math.min(d.plays + 1, F.snapLimit)} of ${F.snapLimit}` : game.clock ? bugClock(game.series, game.clock, cfg0Of(), game.hurry ? YC.words.hurryLine : null) : `Drive ${game.drives[d.offense]}/${F.drivesPerTeam}`;
    if (stage.kind === 'final') hud.setSituation('Final');
    else hud.setSituation(trySituation(game) ?? downAndDistance(d.down, d.distance, d.yardsToGoal), clock, game.try && !game.try.option ? '' : ballOn(d.yardsToGoal, own, theirs, sport.field.lengthYds));
    venue.drawBoards({ left: `${home.abbreviation} ${game.series.score[0]}`, right: `${away.abbreviation} ${game.series.score[1]}`, mid: stage.kind === 'final' ? 'FINAL' : trySituation(game) ?? downAndDistance(d.down, d.distance, d.yardsToGoal) });
  }

  // A lesson's words now: back after a callout has said its piece (none once the play has moved past them).
  let lessonHint = '';
  function hint(text: string): void {
    if (tut) {
      // At a glance: the card, then a few words beside what they are about (`drawCue`), never a paragraph over the field.
      lessonHint = glancing() ? '' : text;
      return hud.setHint(lessonHint, true);
    }
    if (watching) return hud.setHint('');
    hud.setHint(newHere(yours()) ? text : '');
  }

  /** Your first few plays on this side of the ball, when no earlier game of yours got that far: the help line says how. */
  const newHere = (mine: boolean): boolean => (mine ? yourPlays : defPlays) < C.hintPlays && !(tipsOn && tips.knew(mine ? 'throw' : 'defend'));
  /** The move to try on this snap, once your first few plays' help is over ('' for none). */
  function tipLine(): string {
    if (!tipsOn || tut || repRun || watching || cfg().clockPlays.call) return '';
    const mine = stage.kind === 'presnap', d = game.series.drive;
    if (!(mine || (stage.kind === 'theirs' && stage.step === 'presnap')) || newHere(mine)) return '';
    const when: TipWhen = mine ? curr.call.type : 'defense';
    return tips.line(String(yourPlays + defPlays), when, { config: cfg(), touch: touchFirst, side: controlsSide, twoSpeed: pace.stick, down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal });
  }
  /** The help line at the line of scrimmage after your first few plays: what their defense is sitting on, then a move to try. */
  const restLine = (): string => [stage.kind === 'presnap' ? adMemory.words() : '', tipLine()].filter(Boolean).join(' · ');

  /** " · QB #7 G. Name" when the passer is a franchise player. */
  function passerLine(): string {
    const qb = curr.disks.find((d) => d.side === 'offense' && d.role === 'QB'), p = qb ? np.onField[qb.id] : undefined;
    return p ? ` · QB ${shortName(p)}` : '';
  }

  /**
   * The plays in your picker now, in its order: your staff's book (a franchise game: src/game/staff_book.ts), else the
   * engine's plays then your designs. The hurry-up and Coach rows and the audible keys read it; the cards and number keys read
   * `pickerCards()`, the same list less any play that can't be drawn. Worked out once per snap and situation.
   */
  /** The engine's plays on offer: with New plays on (src/game/next/), a quick game's picker has those too. */
  const enginePlays = () => { const quick = !lg && !tut && !repRun; return [...pickerBook(cfg(), quick), ...(quick && !opts.leagueRules ? qbPlays(cfg()) : [])]; };
  type PickerPlay = { id: string; type: 'run' | 'pass'; label: string; note: string; known?: { word: string; good: boolean } };
  let pickerMemo: { np: NextPlay; key: string; list: PickerPlay[] } | null = null;
  const situationKey = (): string => { const d = game.series.drive; return `${d.offense}|${d.down}|${d.distance}|${d.yardsToGoal}|${game.try?.option ? 'try' : ''}`; };
  function pickerPlays(): PickerPlay[] {
    const key = situationKey();
    if (pickerMemo && pickerMemo.np === np && pickerMemo.key === key) return pickerMemo.list;
    let list: PickerPlay[];
    if (bookOn && yourBook) {
      const labels = (id: string): string | undefined => cfg0Of().plays.entries.find((p) => p.id === id)?.label;
      list = staffBookPlays(yourBook, game, base, engineIdSet(), labels).map((b) => {
        // What their defense makes of it, and how well your team runs it (src/league/adapt/know.ts).
        const known = pickerTag(lg?.theyKnow(b.entry.program.id) ?? null);
        // A standard play on the screen's own loop is the engine's, clean whatever the book says.
        const learned = lg || b.pickerId === b.entry.program.id ? learnedNote(b.entry) : '';
        return { id: b.pickerId, type: b.kind, label: b.label, note: [b.note, learned].filter(Boolean).join(' · '), ...(known ? { known } : {}) };
      });
    } else {
      list = [
        ...enginePlays().map((p) => ({ id: p.id, type: p.type, label: p.label, note: '' })),
        ...(tut ? [] : designs.map((d) => ({ id: d.program.id, type: d.program.kind, label: `✎ ${d.program.name}`, note: '' }))),
      ];
    }
    pickerMemo = { np, key, list };
    return list;
  }
  /** Your picker's cards, in `pickerPlays()` order, each drawn as it will run (flipped or not): what the cards and the number keys both read. */
  let cardsMemo: { np: NextPlay; key: string; flip: boolean; cards: PickerCard[] } | null = null;
  function pickerCards(): PickerCard[] {
    const key = situationKey();
    if (cardsMemo && cardsMemo.np === np && cardsMemo.key === key && cardsMemo.flip === flip) return cardsMemo.cards;
    // Flipped (src/game/flip.ts), every card is drawn as it will run: to the other side.
    const fc = flip ? flippedConfig(cfg()) : cfg(), fresh = createPlay(fc, np.setup);
    const drawn = new Map([...enginePlays().map((play) => ({ play, diagram: playDiagram(fresh, play.id, fc) })), ...(tut ? [] : designCards())].map((c) => [c.play.id, c] as const));
    const cards = pickerPlays().flatMap((p): PickerCard[] => {
      const c = drawn.get(p.id);
      return c ? [{ play: { ...c.play, label: p.label }, diagram: c.diagram, ...(p.note ? { note: p.note } : {}), ...(p.known ? { known: p.known } : {}) }] : [];
    });
    cardsMemo = { np, key, flip, cards };
    return cards;
  }
  /** A play's name in the hurry-up and Coach rows: as its picker card says. */
  const playName = (id: string): string => pickerPlays().find((p) => p.id === id)?.label ?? cfg0Of().plays.entries.find((p) => p.id === id)?.label ?? id;

  /** The kneel, last of your runs, when the clock makes one worth a look (src/game/kneel.ts): what it does is on its card. */
  function kneelCard(): PickerCard | null {
    const offer = canFlip() && !drillRun ? kneelOffer(game, cfg0Of(), !!lg, KN) : null;
    if (!offer) return null;
    const c = resolveConfig(cfg(), clockPlaySnap('kneel', cfg()).layer);
    return { play: { id: 'kneel', type: 'run', label: KN.words.label } as PlayDef, diagram: playDiagram(createPlay(c, np.setup), 'kneel', c), note: offer.note };
  }

  function showPicker(easeMs = 0): void {
    if (fourthOpen()) return showFourth(easeMs);
    const cards = pickerCards(), kneelNow = kneelCard();
    hud.controls(
      hud.easeIn(easeMs, F.pickerRisePx, hud.picker(
        `Call a play${passerLine()}`,
        kneelNow ? [...cards, kneelNow] : cards,
        tab,
        (t) => {
          tab = t;
          showPicker();
        },
        (id) => void (id === 'kneel' ? callClock('kneel') : call(id)),
        tut ? null : suggestRow(),
        [...kickRow(), ...(fourth ? [fourthRow(false)] : []), ...flipRow(), ...hurryRow()],
      )),
    );
    hud.setHint(skyHint());
  }

  // --- flip play (src/game/flip.ts): your call to the other side, from the picker or at the line --------------------
  /** Whether you can flip your call now: your ball, not watching, not a lesson or a rep (their plays are set). */
  const canFlip = (): boolean => !tut && !repRun && !watching;
  /** The flip button: pressed, your call runs mirrored. */
  function flipButton(onClick: () => void): HTMLElement {
    const b = el('button', { className: `ghost small clock-btn flip-btn${flip ? ' on' : ''}`, text: PS.words.flip, onClick });
    b.setAttribute('aria-pressed', String(flip));
    return b;
  }
  // --- the d-pad at the line (src/game/pad_plays.ts): a way calls a play, left and right flip it ----------------------
  /** The plays the d-pad picks from: the picker's cards, a program card lined up in its own formation, unflipped. */
  const offerNow = (): NonNullable<typeof padOffer> => ({
    config: cfg(),
    setup: np.setup,
    plays: pickerCards().map(({ play }): PadPlay => {
      const d = designOf(play.id);
      return { id: play.id, type: play.type, ...(d ? { config: resolveConfig(cfg(), compileProgram(d.program, 1, 0)) } : {}) };
    }),
  });
  /** Whether the d-pad calls plays now: your line, a game with a picker (not a lesson's or a rep's set play). */
  const padCalls = (): boolean => canFlip() && !cfg().clockPlays.call && !drillRun && !!padOffer && stage.kind === 'presnap' && curr.phase === 'presnap' && !pending.some((i) => i.type === 'snap');
  /** The call a d-pad way asks for, lined up as an audible is (nothing has moved): the same path as the picker's. */
  function padCall(way: PadDirection): void {
    if (!padCalls()) return;
    const now = (lg ? lgPick : playId) || null;
    const pick = padPick(way, padOffer!, padOffer!.plays, { playId: now, flip });
    if (!pick) return;
    const side = way === 'left' || way === 'right';
    // Every call is named: the hint line is blank after your first few plays.
    const named = `${playName(pick.playId)}${pick.flip ? ` · ${PS.words.flipped}` : side ? ` · ${PS.words.unflipped}` : ''}`;
    // Already the call: left as it is, with any routes changed at the line.
    if (pick.playId === now && pick.flip === flip) return callout(named);
    const had = { flip, carrier, calling, stage };
    flip = pick.flip;
    stage = advance(stage, { type: 'recall' });
    const refused = call(pick.playId, side);
    if (refused === undefined) {
      selectedId = null;
      presnapControls();
      return callout(named);
    }
    // Refused (a league's book no longer has it): nothing was lined up, so the call you had stands as it was, its named
    // carrier and your route and motion changes with it.
    ({ flip, carrier, calling, stage } = had);
    presnapControls();
    callout(refused);
  }

  // --- your fourth down in a league game (src/game/fourth_ask.ts) ----------------------------------------------------
  // The question on the snap lined up now (null: none), and the step you have answered "go" to.
  let fourth: FourthAsk | null = null, fourthGo = 0;
  const fourthOpen = (): boolean => !!fourth && !watching && fourthGo !== lg!.view().n + 1;
  /** Go / Field goal / Punt, with your staff's say and the odds. Go is the play picker, its kicks still on offer over it. */
  function showFourth(easeMs = 0): void {
    const d = game.series.drive;
    hud.controls(hud.easeIn(easeMs, F.pickerRisePx, el('div', { className: 'picker fourth-ask' }, [
      el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: `${downAndDistance(d.down, d.distance, d.yardsToGoal)} · ${ballOn(d.yardsToGoal, home.abbreviation, away.abbreviation, sport.field.lengthYds)}` })]),
      el('p', { className: 'fourth-staff', text: fourth!.staff }),
      fourthRow(true),
      el('p', { className: 'fourth-odds', text: fourth!.odds }),
      ...pickerActsRow(),
    ])));
    hud.setHint(skyHint());
  }
  function fourthRow(withGo: boolean): HTMLElement {
    return el('div', { className: 'kick-offers' }, fourth!.buttons.filter((b) => withGo || b.call !== 'go').map((b) => {
      const e = el('button', { className: `try-opt${withGo && b.staff ? ' staff' : ''}`, onClick: () => answerFourth(b.call) }, [el('b', { text: b.label }), ...b.lines.map((text) => el('span', { text }))]);
      e.dataset['fourth'] = b.call;
      return e;
    }));
  }
  function answerFourth(call: FourthDownCall): void {
    if (!fourth || stage.kind !== 'call' || watching || kick.active) return;
    if (call === 'go') {
      fourthGo = lg!.view().n + 1;
      return showPicker();
    }
    const p = lg!.yourKick(call);
    // Not expected (the question was drawn for this step).
    if (!p || p.kind !== 'kick') return showPicker();
    if (leagueKicks()) return strikeLeagueKick(p, showPicker);
    leagueNext(p);
  }

  /** Over your picker, Flip (src/game/flip.ts): pressed, the cards are drawn again to the side you'll run them. */
  function flipRow(): HTMLElement[] {
    const row = [...(canFlip() ? [flipButton(() => { flip = !flip; showPicker(); })] : []), ...pickerActs()];
    return row.length ? [el('div', { className: 'clock-row' }, row)] : [];
  }
  /** Watch ▸ and Sim drive ▸▸ in a picker (src/game/hud_buttons.ts `pickerButtons`): what the pause menu's do. */
  function pickerActs(): HTMLElement[] {
    const W = PAUSE_WORDS.actions;
    const acts = { watch: { text: W.watch, run: startWatching }, sim: { text: W.simDrive, run: skipDrive } };
    return pickerButtons(menuState()).flatMap((id) => {
      if (id !== 'watch' && id !== 'sim') return [];
      const b = el('button', { className: `picker-act ghost small clock-btn picker-${id}`, text: acts[id].text, onClick: acts[id].run });
      b.dataset['act'] = id;
      return [b];
    });
  }
  const pickerActsRow = (): HTMLElement[] => { const a = pickerActs(); return a.length ? [el('div', { className: 'clock-row' }, a)] : []; };
  /** With the hurry-up on: your last calls, one tap each (newest first). */
  function hurryRow(): HTMLElement[] {
    if (!game.hurry || watching || tut || repRun) return [];
    const ids = new Set(pickerPlays().map((p) => p.id));
    const list = quickCalls(game.log, (id) => ids.has(id), YC.quickCalls);
    if (!list.length) return [];
    const name = playName;
    return [el('div', { className: 'hurry-row' }, [
      el('span', { className: 'hurry-head', text: YC.words.quickHead }),
      ...list.map((id) => {
        const b = el('button', { className: 'hurry-pick', text: name(id), onClick: () => call(id) });
        b.dataset['play'] = id;
        return b;
      }),
    ])];
  }
  /** The audibles (src/game/presnap.ts): with your play lined up, the plays a digit switches to without leaving the line. */
  function audibleList(): string[] {
    if (stage.kind !== 'presnap' || watching || tut || repRun || cfg().clockPlays.call) return [];
    const engineIds = new Set(cfg0Of().plays.entries.map((p) => p.id)), designIds = new Set(designs.map((d) => d.program.id));
    const inPicker = new Set(pickerPlays().map((p) => p.id)), callable = (id: string): boolean => inPicker.has(id);
    const suggested = opts.coach && suggestOn && !game.try ? coachSuggestions(opts.coach, game.series.drive, base, (pid) => { const id = pickerIdOf(pid, engineIds, designIds); return id && callable(id) ? id : null; }).map((x) => x.playId) : [];
    return audibleCalls(game.log, suggested, playId, callable, PS.audibles);
  }
  /** Audible: line up again with another play (its own layers, as if picked from the picker), still before the snap. */
  function audible(id: string): void {
    if (stage.kind !== 'presnap' || curr.phase !== 'presnap' || pending.some((i) => i.type === 'snap')) return;
    const had = stage;
    stage = advance(stage, { type: 'recall' });
    // Refused (it says why): the call you had stands.
    if (call(id) !== undefined) return void (stage = had);
    callout(PS.words.audibleCalled);
  }
  // --- your clock (src/game/your_clock.ts): Timeout and Hurry-up in clocked games, from the pause menu (or O and H) ----
  /** Your timeout: the clock stops as the AI's timeouts stop it (session.ts `yourTimeout`); the picker stays up. */
  function pressTimeout(): void {
    const onCall = stage.kind === 'call' || (stage.kind === 'theirs' && stage.step === 'call');
    if (!onCall || !canCallTimeout(game)) return;
    if (lg) {
      // A league game: the gap before the step runs again with your timeout (`SnapOverride.timeout`).
      lg.callTimeout();
      // The picker is drawn again from the snap lined up after your timeout.
      leagueYours(true);
      callout(YC.words.timeoutCalled);
      return;
    } else game = yourTimeout(game, cfg0Of());
    refreshScore();
    callout(YC.words.timeoutCalled);
  }
  /** Your hurry-up on or off (on your ball): on, this snap comes fast and the quick row shows your last calls. */
  function toggleHurry(): void {
    if (stage.kind !== 'call') return;
    const on = !game.hurry;
    if (on && !canHurry(game)) return;
    if (lg) {
      lg.setHurry(on);
      leagueYours(true);
      if (on) callout(YC.words.hurryCalled);
      return;
    } else game = setHurry(game, cfg0Of(), on);
    refreshScore();
    if (on) callout(YC.words.hurryCalled);
    showPicker();
  }
  // --- the d-pad after the whistle (src/game/after_whistle.ts): up up the hurry-up, down down a spike -----------------
  const rushNow = () => rushOffer({
    over: stage.kind === 'result' && whistledAt !== null && !watching && !tut && !repRun,
    canHurry: canHurry(game), clockRuns: !!game.clock?.running, lastDown: game.series.drive.down >= sport.series.downsPerSeries,
  }, AW);
  /** A press up or down, landed at `at`. */
  function rushPress(kind: RushKind, at: number): void {
    const offer = rushNow();
    if (!offer.hurry || whistledAt === null) return;
    if (stillCarrying(carryRun, at, AW)) return void (carryRun = carryOn(carryRun, at, AW));
    carryRun = null;
    const r = countRush(rushes, kind, at, whistledAt, AW);
    if (r.fired || r.count !== rushes) padLast = { arm: kind === 'hurry' ? 'up' : 'down', at: performance.now() };
    rushes = r.count;
    if (r.fired === 'spike' && offer.noSpike) return callout(offer.noSpike);
    if (!r.fired) return;
    rush(r.fired);
    rushTail = { kind: r.fired, at };
  }
  /** On at once with the hurry-up on: your last play lined up, or a pass snapped and spiked. A play that can't be called leaves the picker. */
  function rush(kind: RushKind): void {
    if (lg) lg.setHurry(true);
    else game = setHurry(game, cfg0Of(), true);
    goOn();
    // The gap may have gone elsewhere: a quarter's card, your staff's kick, the half.
    if (stage.kind !== 'call' || qrGo || fourthOpen()) return;
    const plays = pickerPlays(), has = (id: string) => plays.some((p) => p.id === id);
    if (kind === 'hurry') {
      if (lastCall && has(lastCall.id)) {
        flip = lastCall.flip;
        if (call(lastCall.id) !== undefined) {
          flip = false;
          return showPicker();
        }
      }
      return callout(YC.words.hurryCalled);
    }
    // Your coach's timeout in the gap stopped it already.
    if (!game.clock?.running) return callout(AW.words.stopped);
    if (callClock('spike') !== undefined) return;
    spikeOf = np;
    snapNow();
  }
  // The beat before a picker after a whistle on a down past first (`callBeat`): when it shows, and how it eases in.
  let pickerAt: { at: number; easeMs: number } | null = null;
  let afterWhistle = false;
  /** A picker now, or after the beat. */
  function pickerSoon(show: (easeMs: number) => void): void {
    const d = game.series.drive;
    // No huddle: your picker comes straight up.
    if (game.hurry && d.offense === 0 && !watching) {
      afterWhistle = false;
      return show(0);
    }
    const b = callBeat({ down: d.down, tryPending: !!game.try && !game.try.option, afterWhistle }, F);
    afterWhistle = false;
    if (b.beatMs <= 0) return show(0);
    hud.controls();
    hud.setHint('');
    pickerAt = { at: performance.now() + b.beatMs, easeMs: b.easeMs };
  }

  /** Your try: XFL's 1, 2 or 3 points, each from its own spot, or the extra point or two; a snap is called as usual, a kick is kicked. */
  function showTryPicker(): void {
    const cfg0 = resolveConfig(base);
    const options = tryChoices(cfg0).map((o, i) => el('button', { className: 'try-opt', onClick: () => { game = chooseTry(game, cfg0, i); if (!tryKicked()) enter(stage); } }, [
      el('b', { text: `${o.points} pt${o.points === 1 ? '' : 's'}` }), el('span', { text: o.kick ? 'kick it' : `from the ${o.yardsToGoal}` }),
    ]));
    hud.controls(el('div', { className: 'picker try-picker' }, [el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: 'Touchdown! Go for…' })]), el('div', { className: 'try-grid' }, options)]));
    hud.setHint('');
  }

  /** Watch: both sides are the AI's (calls, QB, carrier, defenders) until you take over. No difficulty layer. */
  function startWatching(): void {
    if (tut || watching) return;
    watching = true;
    // Watching hands your clock back to your coach's rule: no hurry-up of yours carries on.
    if (lg) lg.setHurry(false);
    else if (game.hurry) game = setHurry(game, cfg0Of(), false);
    enter(stage);
  }

  /** Take over: the play under way finishes as the AI's; your next call is yours. */
  function takeOver(): void {
    if (!watching) return;
    // A league snap being drawn is the sim's, its step already taken: it plays out, and yours start after its whistle.
    if (lg && lgPlay && whistledAt === null) {
      lgTakeOver = true;
      return callout('Yours from the next snap');
    }
    watching = false;
    pickerAt = null;
    if (curr.phase === 'presnap' && (stage.kind === 'presnap' || (stage.kind === 'theirs' && stage.step === 'presnap'))) {
      theirSnapAt = null;
      stage = advance(stage, { type: 'recall' });
      enter(stage);
    } else if (stage.kind === 'result' || (stage.kind === 'theirs' && stage.step === 'result')) {
      // Taken over at the whistle: Next goes on to your call (your try, if that was a touchdown).
      hud.controls(el('button', { className: 'next', text: 'Next ▸', onClick: () => goOn() }));
    } else hud.controls();
  }

  function watchControls(afterWhistle = false, easeMs = 0): void {
    // Take over and Sim ▸▸ (a league game: the drive to its end, as the stepper takes it) are in the pause menu.
    const next = afterWhistle ? [el('button', { className: 'small watch-next', text: 'Next ▸', onClick: () => goOn() })] : [];
    hud.controls(hud.easeIn(easeMs, F.pickerRisePx, el('div', { className: 'their-row' }, [el('span', { className: 'their-label', text: `Watching · ${home.abbreviation} v ${away.abbreviation}` }), ...next])));
    hud.setHint('');
  }

  /** Watching, the next snap lined up: the same beat as the pickers after a down past first (`callBeat`), then the
   *  Watching row eases in, and the snap comes `theirPresnapMs` after the beat. */
  function watchSoon(): void {
    const d = game.series.drive;
    const b = callBeat({ down: d.down, tryPending: false, afterWhistle }, F);
    afterWhistle = false;
    theirSnapAt = performance.now() + b.beatMs + C.theirPresnapMs;
    if (b.beatMs <= 0) return watchControls();
    hud.controls();
    hud.setHint('');
    pickerAt = { at: performance.now() + b.beatMs, easeMs: b.easeMs };
  }

  /** The carrier chips for the called run (`src/game/line_choices.ts` `carrierChoices`), or none: a pass, or no man but the back may carry here. */
  function carrierRow(): { label: string; choices: LineChoice[]; chosen: string | null; onPick: (id: string) => void } | undefined {
    if (curr.call.type !== 'run' || stage.kind !== 'presnap') return undefined;
    const list = carrierChoices(lineCtx(), (id, role) => `${role} ${Object.keys(keys).find((k) => keys[k] === id)?.toUpperCase() ?? ''}`.trim());
    const first = defaultCarrierId(curr);
    if (!carrierRowShown(list, first)) return undefined;
    const chosen = carrierFor(playId) ?? first ?? null;
    return { label: CARRIER_CHOICES.head, choices: list.map((c) => ({ id: c.id, label: c.label, reason: c.reason })), chosen, onPick: pickCarrier };
  }

  /** Name who carries this run: the snap is lined up again with him (and, for a non-back in a league game, the layer that lets him), as Flip does. */
  function pickCarrier(id: string): void {
    if (stage.kind !== 'presnap' || curr.phase !== 'presnap' || pending.some((i) => i.type === 'snap')) return;
    const d = curr.disks.find((x) => x.id === id && x.side === 'offense');
    const pid = lg ? lgPick : playId;
    if (!d || !pid) return;
    carrier = id === defaultCarrierId(curr) && carrierIdOf(designOf(pid)?.program) === undefined ? null : { id, role: d.role, play: playId };
    const had = stage;
    stage = advance(stage, { type: 'recall' });
    if (call(pid, true) !== undefined) stage = had;
  }

  function presnapControls(): void {
    if (learned) return learnedControls();
    // Oklahoma Run snaps itself (`drillSnapAt`): nothing to pick or press before it.
    if (drillRun) {
      hud.controls();
      // The first rep says how; after that the field stays clear.
      return hint(drillSession && drillSession.rep === 1 ? 'Steer · flick for moves' : '');
    }
    // A kneel or a spike has nothing to change at the line.
    if (cfg().clockPlays.call) {
      hud.controls();
      return hud.setHint(KN.words.hike);
    }
    const sel = selectedId ? curr.disks.find((d) => d.id === selectedId) : null;
    const car = carrierRow();
    if (sel) {
      const choices = routeChoices(lineCtx(), sel.id, cfg().routes.entries.filter((r) => canRun(sel, r.id)).map((r) => ({ id: r.id, label: r.label })));
      const key = Object.keys(keys).find((k) => keys[k] === sel.id)?.toUpperCase() ?? '';
      const who = np.onField[sel.id];
      // Kept in to block (`next.ps`): one more choice at the end, so the digits keep their routes.
      const kept = keptIn(curr, sel.id);
      if (lineCallsOn() && canKeepIn(curr, sel.id)) choices.push({ id: KEEP_IN, label: LC.words.keepChip, reason: null });
      hud.controls(hud.routeChips([`Route for ${key}`, ...(who ? [shortName(who)] : []), windedWord(cfg(), sel.id)].filter(Boolean).join(' · '), choices, kept ? KEEP_IN : sel.routeId, (id) => (id === KEEP_IN ? kept || lineMove(keepMove(curr, sel.id, cfg(), LC)) : setRoute(sel.id, id)), () => select(null), { label: 'Motion', choices: motionChoices(lineCtx(), sel.id, cfg().motions.entries), chosen: sel.motionId, onPick: (id) => setMotion(sel.id, id) }, callout, car));
    // No audible chips (J, 2026-12-21): the d-pad calls plays here; the digits still audible, and every play is in Change play.
    } else hud.controls(...(car ? [hud.routeChips('', [], null, () => {}, () => {}, undefined, callout, car)] : []));
    // Where the d-pad calls plays, the call is named (it changes under your thumb), and ⇄ when it is flipped.
    const called = canFlip() ? `${playName(lg ? (lgPick ?? playId) : playId)}${flip ? ' ⇄' : ''} · ` : '';
    const read = adMemory.words();
    // The help fades after a few plays; what the defense is sitting on doesn't.
    if (!newHere(true) && !tut && !watching) hud.setHint(restLine());
    else hint((read ? `${read} · ` : '') + called + (pbHint(curr, cfg(), pbGuide()) ?? (lineCallsOn() && curr.call.type === 'pass' && yourPlays > 0 ? LC.words.hintPass : curr.call.type === 'run' ? 'Tap HIKE · then steer with the run stick' : throwControl === 'tap' ? 'Tap HIKE · then tap the field or a dot to throw · hold for a bullet · tap a receiver for routes' : throwControl === 'flick' ? 'Tap HIKE · then flick from the throw stick · tap a receiver for routes' : 'Tap HIKE · then pull back to throw · tap a receiver for routes')));
  }

  // --- the flow -----------------------------------------------------------------------------------------------------
  /** Set up the next snap. `extra`: its difficulty layer, once the offense's play is known (none in the tutorial). */
  function newSnap(yourCall: DefenseCall | null = null, extra: DeepPartial<LayeredConfig>[] = [], yourOffense: DeepPartial<LayeredConfig> = {}): void {
    if (returning) np = returning.np;
    else if (kickingUnit) np = kickingUnit;
    else if (tut) {
      // The lesson, with your difficulty (the same layer as in a game, on the lesson's own settings) and the test setup's players.
      const l = tut.config.lessons[lessonIx];
      const lb = lessonBase(tut.config, lessonIx);
      const type = l ? resolveConfig(lb).plays.entries.find((x) => x.id === l.playId)?.type : undefined;
      const lp = lessonPlay(tut.config, lessonIx, [...(type ? [difficultyLayer(lb, difficulty, axisOfPlay(type), l?.defend ? 'defense' : 'offense')] : []), ...paceLayers(), ...realismLayers(), BC_NO_DOWNS]);
      const t = withTestSetup(createPlay(lp.config, lp.setup), lp.setup, setupNow(testSetup));
      np = { offense: l?.defend ? 1 : 0, setup: t.setup, config: lp.config, onField: t.onField };
      juked = false;
      thrownFrom = null;
    } else if (drillRun && drillSession) np = oklahomaSnap(base, drillSession, [...extra, ...paceLayers(), ...realismLayers(), BC_NO_DOWNS]);
    else if (learned) np = learned.snap();
    else if (repRun) np = repSnap(base, repSpec(yourCall), repN, [...extra, ...paceLayers(), ...realismLayers()]);
    else if (lg && lgNext) np = lgNext;
    else {
      // A new game: the defense has seen nothing yet.
      if (game.series.plays === 0) { adMemory.clear(); practicing = null; practiceOwed = false; }
      const aiSnap = aiSnapOf(game, base, callers(), aiPlay, yourOffense);
      // (A new play offered before its switch went off is still played: its late layer goes after the switches', `difficultyFor`.)
      const layers = [...(watching ? realismLayers() : [...extra, ...paceLayers(), ...realismLayers(), ...extra.filter((l) => l === NEXT_PB.layer)]), ...skyLayers(skyNow(), game.series.drive.offense, base)];
      const up = (defense = aiSnap.defense, last: readonly DeepPartial<LayeredConfig>[] = []) => stamina.lineUp((more) => nextPlay(game, base, yourCall, lineups, [...layers, ...more, ...last], watching, defense ? { ...aiSnap, defense } : aiSnap), game);
      np = watching ? up() : adMemory.lineUp(up(), (n) => n, base, up, adBoard(), readsOf(difficulty));
    }
    stamina.begin();
    energy.begin(np.config);
    paceNow = 'free';
    sentPace = 1;
    // A new game (first snap) starts a new log (reps keep none).
    if (!tut && !repRun && !lg && (!liveLog || (game.series.plays === 0 && game.log.length === 0))) liveLog = new LiveLog({ seed: game.seed, home: home.id, away: away.id, engine: [engineLayer], ...(opts.ep ? { ep: opts.ep } : {}) });
    liveLog?.begin();
    // A league snap of yours is lined up again (a new call, an audible): nothing pressed for the last one counts.
    taken.begin();
    filmed.begin();
    lgMine = null;
    lgTry = undefined;
    lgTryOpen = false;
    coachIn = [];
    openTrack = {};
    coverage = [];
    humanId = null;
    actionBtn = null;
    curr = prev = createPlay(cfg(), np.setup);
    frames.begin(curr);
    tape = [];
    undrawn.clear();
    currV = prevV = viewOf(curr, cfg());
    pending = [];
    acc = 0;
    feel.reset();
    lead = null;
    snapMs = null;
    selectedId = null;
    whistledAt = null;
    routes = [];
    runMark = [];
    dots = { prev: [], curr: [] };
    reads = NO_READS;
    snapThrow = null;
    sling = null;
    flick = null;
    tapDown = null;
    flickMark = null;
    padTouches.clear();
    duTouches.clear();
    clearPress();
    placing = null;
    aiming = null;
    lateralTaps = null;
    sentSteer = { x: 0, y: 0 };
    keys = dealReceiverKeys(curr, K);
    tints = receiverTints(keys, K, lookTints(C.tints, drawnLook()));
    const kitIn = !!kitReady;
    if (kitReady) {
      const ready = kitReady;
      perfRun('kit swap', () => field.useKit(ready.kit, false, ready.teams));
      kitReady = null;
    }
    // Every body size: bodies past the ordinary limits at their true size, on the snaps the engine plays them so.
    field.everySize = np.config.next.bz.enabled;
    field.setUnpainted(drillRun ? new Set() : uniformIds(highlight, followedSpots()), false);
    field.setNextContacts(nextGame.on);
    // The field is as wet or as white as this game's sky (lane WX).
    field.fx?.setSurface(surfaceOf(skyNow().sky));
    perfRun('line-up', () => field.setPlay(currV, np.offense, jerseysOf(np.onField), figureBodiesOf(np.setup, np.onField), looksOf(Object.fromEntries(Object.entries(np.onField).map(([spot, p]) => [spot, p.id])))));
    // Once they stand on the field: the pre-build takes the detail most of them are drawn at.
    if (kitIn) preBuildEarly();
    // Men lent a body for this line-up: their own first, for the next.
    const lent = field.takeBorrowed();
    if (lent.length) incoming = [...field.incomingJobs(lent, field.lineUpLevel), ...incoming];
  }

  // The lined-up snap a league step hands `newSnap`.
  let lgNext: NextPlay | null = null;

  /** A league banner (src/game/league_game.ts words), held as long as a result's. */
  function leagueBanner(b: Banner | null): void {
    if (b) hud.showBanner(b.headline, b.detail, b.tone, F.resultHoldMs);
  }

  /** Milestones reached since `before` (a simmed or kicked step): the caption, as after a whistle. */
  function leagueMilestones(before: GameState): void {
    const M = opts.milestones;
    if (!M) return;
    const hits = snapMilestones(M.start, before.box, game.box, mileSeen);
    mileSeen.push(...hits);
    const m = pickMilestone(hits, M.followed);
    if (m) hud.milestone(milestoneText(m, M.name(m.id), M.seed), DEFAULT_MILESTONE_CONFIG.captionMs);
  }

  /**
   * A league game's next step (`opts.run`, `LeagueGame.next`): taken whole, then drawn. Its scrimmage snap lines up as
   * the row has it and the field plays the row's replay back (held at tick 1 until the snap shows); a step with no snap
   * is a banner and the game goes on.
   */
  function leagueNext(lined: PeekedStep | null = null): void {
    const g = lg!, before = game;
    untold = g.view().log!.plays.length;
    const d = g.next(lined, leagueKicks());
    if (d.kind === 'banner' && d.kick && leagueKicks()) return showLeagueKick(d.kick, before);
    if (d.kind !== 'snap') {
      game = g.state();
      leagueMilestones(before);
      if (d.kind === 'banner') { leagueBanner(d.banner); hearKick(d.records[0]); }
      stage = d.kind === 'over' ? { kind: 'final' } : advance(stage, { type: 'skipped', next: nextOf(game) });
      return enter(stage);
    }
    stage = d.stage;
    lgNext = d.snap.next;
    newSnap();
    lgNext = null;
    lgPlay = d.playback;
    curr = prev = d.playback.first;
    frames.begin(curr);
    undrawn.clear();
    currV = prevV = viewOf(curr, cfg());
    lead = null;
    playId = d.snap.playId;
    callNow(playId);
    stage = advance(stage, { type: 'called' });
    watchSoon();
  }

  /**
   * A league game's quarter mostly ends in the run-off to the next snap, which only the peek of that step knows: its
   * card is asked for here, so it comes before the next quarter's first snap and not after it.
   */
  function leagueQuarterCard(): boolean {
    const g = lg!, c = g.view().clock;
    if (c.secondsLeft > c.playClock) return false;
    const l = g.lineUp({}, leagueLayers), at = !l || isRefused(l) ? null : 'ov' in l ? l.peeked : l;
    if (!at || at.kind === 'over') return false;
    const was = game;
    game = g.state(at);
    if (quarterCardBefore(stage)) return true;
    game = was;
    return false;
  }

  /**
   * A league game, your next snap (not watching): lined up by the stepper (`LeagueGame.lineUp`: a peek, nothing taken)
   * with the sim's calls for now, and the picker (your ball) or the defense picker (theirs) over it. A kick or the end
   * of the game in the gap is a step with no snap of yours: taken and drawn as a watched step is (`leagueNext`).
   */
  function leagueYours(now = false): void {
    const g = lg!;
    if (!now && leagueQuarterCard()) return;
    lgPlay = null;
    aiPlay = null;
    theirSnapAt = null;
    // Your fourth down: the snap you would go for it on is lined up, and the question goes over it.
    const f = opts.fourthAsk ?? DEFAULT_FOURTH_ASK.enabled ? g.yourFourth() : null;
    fourth = f && fourthAsk(f, !!g.view().clock.overtime);
    if (fourth) g.goForIt();
    const l = g.lineUp({}, leagueLayers);
    if (leagueKicks() && l && !isRefused(l) && !('ov' in l) && l.kind === 'kick' && g.side(l.team) === 0) {
      game = g.state(l);
      return strikeLeagueKick(l);
    }
    if (!l || isRefused(l) || !('ov' in l)) {
      // Not expected: a refused lineup is the sim's step instead, and you're told why.
      if (isRefused(l)) callout(l.refused);
      return leagueNext(isRefused(l) ? null : l);
    }
    game = g.state(l.peeked);
    const ours = l.snap.offense === 0;
    stage = ours ? { kind: 'call' } : { kind: 'theirs', step: 'call' };
    // Your ball: the picker draws every play on the league's own config (a staff's program config holds only its play).
    lgNext = ours ? { ...l.next, config: cfg0Of(), layers: [] } : l.next;
    newSnap();
    lgNext = null;
    lgPick = undefined;
    // `now`: a picker already up (a timeout, the hurry-up) is drawn again at once, no beat.
    if (now) {
      pickerAt = null;
      refreshScore();
      return ours ? showPicker() : showDefensePicker();
    }
    pickerSoon(ours ? showPicker : showDefensePicker);
  }

  /** A snap you called in a league game, lined up as its step will run it: on the field now, nothing moved yet. */
  function lineUpYours(l: YourLineup): void {
    game = lg!.state(l.peeked);
    lgNext = l.next;
    newSnap();
    lgNext = null;
    lgMine = l;
    playId = l.snap.playId;
    callNow(playId);
  }

  /** Sim ▸▸ in a league game (`LeagueGame.sim`): the drive to its end, a banner, and on from the next step. */
  function leagueSim(): void {
    if (stage.kind === 'live' || (stage.kind === 'theirs' && stage.step === 'live')) return;
    const before = game;
    if (lgTakeOver) {
      lgTakeOver = false;
      watching = false;
    }
    lgPlay = null;
    lgMine = null;
    // An extra point still to be drawn is told in words instead.
    const pat = lgPat;
    lgPat = null;
    theirSnapAt = null;
    pickerAt = null;
    applyDepth();
    const r = lg!.sim();
    game = lg!.state();
    leagueMilestones(before);
    leagueBanner(pat ? { ...r.banner, detail: `${pat.banner.headline} · ${r.banner.detail}` } : r.banner);
    stage = advance({ kind: 'theirs', step: 'call' }, { type: 'skipped', next: nextOf(game) });
    enter(stage);
  }

  function enter(s: Stage): void {
    // Any stage entered is a new snap (yours, theirs, watched, after a kick or a change of sides) unless Change play
    // brought you back to this snap's picker: only then does a flip hold (src/game/flip.ts `flipOnEnter`).
    flip = flipOnEnter(flip, recalled);
    recalled = false;
    if (quarterCardBefore(s)) return;
    returning = null;
    onsideOpen = false;
    kick.drop();
    stage = s;
    // What they changed on the last snap is not this one's (a snap you watch is lined up without a read).
    adMemory.unread();
    theySwitched = false;
    // Every new snap starts centered, the dial back at its default (Change play is the same snap).
    if (!sameSnap && (s.kind === 'call' || (s.kind === 'theirs' && s.step === 'call'))) {
      holdS = !onPlayer() && pickedView(customViews)?.lock ? HOLD_LOCK : PRE.holdS;
      turned = false;
      dropSet();
      turnTouch = holdTouch = null;
      // The d-pad's plays are this snap's: taken at its first call.
      padOffer = null;
      setCamYaw(centerYaw());
      stepFrom = null;
    }
    sameSnap = false;
    // A new snap (yours, theirs, watched): this game's depth chart goes in before it is lined up.
    if (s.kind === 'call' || (s.kind === 'theirs' && s.step === 'call')) { applyDepth(); practiceForYou(); }
    if (lg && watching && (s.kind === 'call' || (s.kind === 'theirs' && s.step === 'call'))) {
      leagueNext();
    } else if (lg && (s.kind === 'call' || (s.kind === 'theirs' && s.step === 'call'))) {
      leagueYours();
    } else if (repRun && (s.kind === 'call' || (s.kind === 'theirs' && s.step === 'call'))) {
      repEnter();
    } else if (s.kind === 'call' && tut && lesson()?.kick) {
      hud.hideThumbs();
      const l = lesson()!;
      if (!lessonCard(l, () => showLessonKick(l))) showLessonKick(l);
    } else if (s.kind === 'call' && tut && lesson()?.defend) {
      hud.hideThumbs();
      lessonDefense(lesson()!);
    } else if (s.kind === 'call' && tut) {
      // A lesson: its play is called and snapped at once, so the field is live from the start. On touch its card comes
      // first (`lessonCard`): a tap on it snaps the play, or leaves you to tap HIKE where the lesson teaches it.
      hud.hideThumbs();
      newSnap();
      call(lesson()?.playId ?? '');
      hud.controls();
      const l = lesson();
      if (l && lessonCard(l, () => (lessonWaitsForHike(l, throwControl) ? lessonPresnap() : snapNow()))) {
        // Up until it is tapped.
      } else if (l && (lessonWaitsForHike(l, throwControl) || (l.thumbs && missed && touchFirst))) {
        // The run again after a miss waits too: it used to snap itself over and over, thumbs down or not.
        // With the flick, a throwing lesson waits for HIKE (the real snap): the lesson teaches it.
        lessonPresnap();
      } else snapNow();
    } else if ((s.kind === 'call' || (s.kind === 'theirs' && s.step === 'call')) && !tut && kickoffRunBack()) {
      // It has the screen until the return is over.
    } else if (s.kind === 'call' && game.try && !game.try.option && !watching) {
      showTryPicker();
    } else if (s.kind === 'call' && watching) {
      // Watching: the AI calls your play (as it calls theirs), and your try, and snaps it after a moment. With your
      // staff: its play (program and all), its try, and its fourth down (a punt or field goal is kicked now).
      if (game.try && !game.try.option) game = aiTry(game, base, yourCaller);
      if (tryKicked() || aiKicks()) return;
      aiPlay = aiPlayOf(game, base, yourCaller);
      newSnap();
      playId = aiPlay.playId;
      callNow(playId);
      stage = advance(stage, { type: 'called' });
      watchSoon();
    } else if (s.kind === 'call') {
      aiPlay = null;
      newSnap();
      pickerSoon(showPicker);
    } else if (s.kind === 'theirs' && s.step === 'call' && watching) {
      // Watching: the AI calls the defense too (and their try), and nobody plays a defender.
      if (game.try && !game.try.option) game = aiTry(game, base, ai);
      if (tryKicked() || aiKicks()) return;
      aiPlay = forcedPlay ? { playId: forcedPlay } : theirPlay();
      newSnap();
      playId = aiPlay.playId;
      callNow(playId);
      stage = advance(stage, { type: 'called' });
      watchSoon();
    } else if (s.kind === 'theirs' && s.step === 'call') {
      // Their XFL try: the AI picks it, then you call the defense as on any snap. Fourth down: its staff may kick.
      if (game.try && !game.try.option) game = aiTry(game, base, ai);
      if (tryKicked() || aiKicks()) return;
      aiPlay = repRun ? null : forcedPlay ? { playId: forcedPlay } : theirPlay();
      newSnap();
      theirSnapAt = null;
      pickerSoon(showDefensePicker);
    } else if (s.kind === 'final' && lg) {
      if (!credited) {
        const res = lg.finish();
        game = lg.state();
        opts.onFinal?.(lg.seated(res.score), res.box, res.log ?? null, res.overtime);
      }
      credited = true;
      showFinal();
    } else if (s.kind === 'final') {
      if (!credited) opts.onFinal?.([game.series.score[0], game.series.score[1]], game.box, liveLog?.wh ?? null, game.clock?.overtime != null);
      credited = true;
      showFinal();
    }
    refreshScore();
    showBetween();
  }

  /** The card rules under this league's quarters and downs. */
  const betweenCfg = () => ({ ...DEFAULT_BETWEEN_PLAYS, story: { ...DEFAULT_BETWEEN_PLAYS.story, quarters: cfg0Of().clock.quarters, lastDown: sport.series.downsPerSeries } });

  /** The cards for the snap being called (none in the hurry-up, a lesson or a rep). */
  function showBetween(): void {
    const calling = stage.kind === 'call' || (stage.kind === 'theirs' && stage.step === 'call') || (watching && (stage.kind === 'presnap' || stage.kind === 'theirs'));
    // Watching a league game, the log runs a step ahead of the picture: a card would tell the play before it is drawn.
    if (!calling || tut || repRun || qrGo || (lg && watching)) return deck.clear();
    if (game.log.length === 0 && between.snaps > 0) between = startBetween();
    // The men as they line up today, the hurt left out.
    const hurt = new Set(lg ? lg.view().injuries.map((x) => x.id) : []);
    const ls = ptOn() ? pauseLineups() : null;
    const b = betweenPlays(between, game, ls && [withoutPlayers(ls[0], hurt), withoutPlayers(ls[1], hurt)], betweenCfg());
    // The same snap again (Change play): what is up stays up.
    if (b.next === between) return;
    between = b.next;
    if (!ptOn() || game.hurry || b.cards.length === 0) return deck.clear();
    // Over the field, under the HUD's sheets.
    if (!deck.root.isConnected) hud.phone.insertBefore(deck.root, hud.pad);
    const colors = [home.palette.primary, away.palette.primary] as const;
    deck.play(b.cards.map((c) => ({ ms: c.ms, make: () => cardEl(c, colors) })));
  }

  /**
   * A quarter ended since the last card: before the next call (or the final) its report, counted from the snaps you
   * played in it; Continue goes on to `s`. Watching passes the quarter over; the tutorial and reps have no clock.
   */
  function quarterCardBefore(s: Stage): boolean {
    // First thing on any stage entered (`enter`): whatever brought it, a replay never outlives its result, nor a card its snap.
    replayer?.stop();
    deck.clear();
    if (!game.clock || tut || repRun || !(s.kind === 'call' || s.kind === 'final' || (s.kind === 'theirs' && s.step === 'call'))) return false;
    const q = endedQuarter(game.clock, qrShown);
    if (q === null) return false;
    qrShown = q;
    const r = qrOn && !watching ? quarterReport(qrTally, q, cfg0Of().clock.quarters) : null;
    if (!r) return false;
    stage = s;
    hud.setHint('');
    qrGo = () => {
      qrGo = null;
      enter(s);
    };
    const card = quarterCard(r, () => qrGo?.());
    // The half's report offers its top play too.
    if (q === cfg0Of().clock.quarters / 2) for (const b of topPlayButton(() => {
      hud.controls(card);
      card.querySelector<HTMLElement>('.qr-go')?.focus({ preventScroll: true });
    })) card.appendChild(b);
    hud.controls(card);
    return true;
  }

  /** The Coach's suggestion (src/game/coach_suggest.ts): your staff's top calls here, each a tap to call it, with its counted reason. */
  function suggestRow(): HTMLElement | null {
    if (!opts.coach || !suggestOn || watching || game.try) return null;
    const engineIds = new Set(cfg().plays.entries.map((p) => p.id)), designIds = new Set(designs.map((d) => d.program.id));
    const inPicker = new Set(pickerPlays().map((p) => p.id));
    const list = coachSuggestions(opts.coach, game.series.drive, base, (pid) => { const id = pickerIdOf(pid, engineIds, designIds); return id && inPicker.has(id) ? id : null; });
    if (!list.length) return null;
    const name = playName;
    return el('div', { className: 'coach-suggest' }, [
      el('span', { className: 'coach-suggest-head', text: SUGGEST_WORDS.head }),
      ...list.map((s) => {
        const b = el('button', { className: 'coach-suggest-pick', onClick: () => call(s.playId) }, [el('span', { className: 'coach-suggest-name', text: name(s.playId) }), el('span', { className: 'coach-suggest-why', text: s.reason })]);
        b.dataset['play'] = s.playId;
        return b;
      }),
    ]);
  }

  /** Your call against their ball: each card drawn on the formation it will line up in. */
  function showDefensePicker(easeMs = 0): void {
    const d = game.series.drive;
    const cards = defenseCards.map((p) => {
      const call = yourDefenseCall(p, np.setup, base, defSeed());
      const n = repRun ? repSnap(base, repSpec(call), repN) : lg ? leagueCard(call) : nextPlay(game, base, call, null, yourDefenseLayers(p), false, aiPlay ? { offense: aiPlay } : {});
      return { id: p.id, label: p.label, blurb: p.blurb, diagram: defenseDiagram(createPlay(n.config, n.setup), n.config, undefined, C.defense.marks) };
    });
    if (repRun) {
      hud.controls(hud.defensePicker(`Defense · ${repRun.name}`, cards, callDefense));
      return hint('Pick your call: they run it at you');
    }
    hud.controls(hud.easeIn(easeMs, F.pickerRisePx, hud.defensePicker(`Defense · ${trySituation(game) ?? downAndDistance(d.down, d.distance, d.yardsToGoal)} · ${ballOn(d.yardsToGoal, away.abbreviation, home.abbreviation, sport.field.lengthYds)}`, cards, callDefense, pickerActsRow())));
    const sky = skyHint();
    if (sky) hud.setHint(newHere(false) ? `Pick a defense · ${sky}` : sky);
    else hint('Pick a defense');
  }

  /** A defense card in a league game: their snap as the stepper would line it up against this call. */
  function leagueCard(call: YourCall): NextPlay {
    const l = lg!.lineUp({ defense: call, card: true });
    return l && !isRefused(l) && 'ov' in l ? l.next : np;
  }

  /** Line up in your call; they call theirs and snap after a moment to read it. */
  function callDefense(id: string): void {
    if (stage.kind !== 'theirs' || stage.step !== 'call') return;
    const p = defenseCard(id);
    if (!p) return;
    theySwitched = false;
    if (lg) {
      // A league game: their play is their staff's (or the engine caller's), your call and layers go on the step's snap.
      const l = lg.lineUp({ defense: yourDefenseCall(p, np.setup, base, defSeed()) }, leagueLayers);
      // They kick after all (Smarter offense turned on while you picked): no snap of yours, the step is taken.
      if (l && !isRefused(l) && !('ov' in l) && l.kind === 'kick') return leagueNext(l);
      if (!l || isRefused(l) || !('ov' in l)) return callout(isRefused(l) ? l.refused : 'No snap to defend');
      defCallId = id;
      lineUpYours(l);
      coverage = coverageLines(curr, cfg(), C.defense.marks);
      takeDefender(lastPick && curr.disks.some((d) => d.id === lastPick && d.side === 'defense') ? lastPick : defaultDefender(curr, cfg()));
      stage = advance(stage, { type: 'called' });
      theirSnapAt = theirSnapDue = performance.now() + theirCadenceMs();
      theirPresnapControls();
      return l.checked ? theyChecked() : undefined;
    }
    defCallId = id;
    if (repRun) repDefId = id;
    // Their call sets which difficulty applies (the setting for their kind of play, from your side: defending).
    playId = repRun ? repPlayId(repRun.play) : (aiPlay ?? (aiPlay = forcedPlay ? { playId: forcedPlay } : theirPlay())).playId;
    newSnap(yourDefenseCall(p, np.setup, base, defSeed()), [...yourDefenseLayers(p), ...difficultyFor(playId, 'defense'), ...theirBite(playId)]);
    callNow(playId);
    // Smarter offense: a run called into a loaded box may be checked at the line, once they see how you line up.
    const look = repRun || tut || forcedPlay || !aiPlay ? null : theirCheckOf(nextGame, game, base, opts.staff && !opts.rep ? opts.staff : null, liveLog?.wh ?? null, lineups, aiPlay, curr, looksNow());
    if (look?.saw) looks = { seed: playSeed(game), n: looksNow() + 1 };
    const check = look?.play ?? null;
    if (check) {
      aiPlay = check;
      playId = check.playId;
      newSnap(yourDefenseCall(p, np.setup, base, defSeed()), [...yourDefenseLayers(p), ...difficultyFor(playId, 'defense'), ...theirBite(playId)]);
      callNow(playId);
    }
    coverage = coverageLines(curr, cfg(), C.defense.marks);
    takeDefender(lastPick && curr.disks.some((d) => d.id === lastPick && d.side === 'defense') ? lastPick : defaultDefender(curr, cfg()));
    stage = advance(stage, { type: 'called' });
    theirSnapAt = theirSnapDue = performance.now() + theirCadenceMs();
    theirPresnapControls();
    if (check) theyChecked();
  }

  /** How long they take at the line: with your defender on, never quite the same (from the snap's own seed). */
  const theirCadenceMs = (): number => C.theirPresnapMs + (cfg().next.du.enabled ? (nextFloat(defSeed()).value * 2 - 1) * DU.snapVaryMs : 0);

  function theirPresnapControls(): void {
    const label = defenseCard(defCallId)?.label ?? 'Defense';
    // Change defense and Sim ▸▸ are in the pause menu.
    hud.controls(el('div', { className: 'their-row' }, [el('span', { className: 'their-label', text: label })]));
    if (!newHere(false) && !tut && !watching) hud.setHint(tipLine());
    else hint(lineCallsOn() ? LC.words.hintDefense : 'Tap a defender to play him');
  }

  /**
   * Play this defender (now, for the ring and for a press right after, and as an input for the engine). With a press
   * already waiting in `pending` the state is left to the next tick: that dive belongs to the man you were playing.
   */
  function takeDefender(id: string | null): void {
    // (Gone up for the ball, he is yours until it is down.)
    if (!id || id === humanId || duInTheAir(curr, cfg())) return;
    const input: PlayerInput = { type: 'controlDefender', defenderId: id };
    if (curr.phase !== 'live' || !pending.some((i) => i.type !== 'controlDefender' && i.type !== 'defSteer')) curr = applyHumanInputs(curr, [input], cfg());
    pending.push(input);
    humanId = id;
  }

  /** The play as the man you are on now sees it: a switch made since the last tick is still on its way to the engine (`takeDefender`). */
  const yourMan = (): PlayState => (humanId && curr.phase === 'live' && curr.human?.id !== humanId ? applyHumanInputs(curr, [{ type: 'controlDefender', defenderId: humanId }], cfg()) : curr);

  /** Switch to the defender nearest the ball (a tap on the field, or Q). */
  function switchNearest(): void {
    if (!defending() || curr.phase !== 'live') return;
    const id = duOn() ? duSwitchTo(curr, cfg()) : nearestDefenderToBall(curr);
    if (id && id !== humanId) {
      takeDefender(id);
      sentSteer = { x: 0, y: 0 };
      sendSteer();
    }
  }

  /** The action press: whatever the moment calls for (the engine decides). */
  function defAct(): void {
    if (!defending() || curr.phase !== 'live' || pending.some((i) => i.type === 'defAction')) return;
    pending.push({ type: 'defAction' });
  }

  /** A way on the d-pad (a swipe, a flick or a key): his move for the moment, sent at once. */
  function duWay(way: PadArm): void {
    if (!duOn() || pending.some((i) => (i.type === 'defMove' && i.move !== 'getOff') || i.type === 'defAction')) return;
    const input = duInput(way, duChoices(yourMan(), cfg(), DU), yawNow());
    if (!input) return;
    pending.push(input);
    padLast = { arm: way, at: performance.now() };
  }

  /** Off the ball. A press just before the snap was a guess, and spends it (mashing never beats watching the ball). */
  let earlyPress = -Infinity, snappedAt = -Infinity;
  const canGo = () => canGetOff(yourMan(), cfg()) && snappedAt - earlyPress > DU.guessMs;
  function getOff(): void {
    if (!pending.some((i) => i.type === 'defMove')) pending.push({ type: 'defMove', move: 'getOff' });
  }

  /** The d-pad and the blocker's cue while you play defense. */
  function drawDu(w: number, h: number, alpha: number): void {
    const cue = duRushCue(curr, cfg()), action = defenderAction(curr, cfg());
    const lit = padLitAt(padLast, performance.now(), C.pad);
    const choices = duChoices(curr, cfg(), DU), ballCue = duBallCue(curr, cfg());
    hud.drawPad(padCentre(), duArms(choices), C.pad, cue ? cue.ready : !!action || Object.keys(choices).length > 0, lit?.arm ?? null, lit?.t ?? 0);
    drawPadCalls(hud.overlay, padCentre(), duWords(choices), SWIPE);
    if (ballCue) {
      const on = ballCue.carrierId === null ? null : currV.players.find((q) => q.id === ballCue.carrierId);
      const was = on ? (prevV.players.find((q) => q.id === on.id)?.pos ?? on.pos) : ballCue.at, to = on?.pos ?? ballCue.at;
      const spot = field.screenPoint(venue.camera, { x: was.x + (to.x - was.x) * alpha, y: was.y + (to.y - was.y) * alpha }, 1.2, w, h);
      if (!spot.behind) drawDuBall(hud.overlay, spot.at, { ...ballCue, bestInMs: ballCue.bestInMs + (1 - alpha) * cfg().sim.tickMs });
    }
    if (canGo()) drawDuTap(hud.overlay, padCentre(), DU.tap.getOff);
    else if (action) drawDuTap(hud.overlay, padCentre(), action === 'tackle' && actionLabel(action, curr, D) === D.labels.sack ? DU.tap.sack : DU.tap[action]);
    const man = cue && currV.players.find((q) => q.id === cue.blockerId);
    if (!cue || !man) return;
    const was = prevV.players.find((q) => q.id === cue.blockerId)?.pos ?? man.pos;
    const pos = { x: was.x + (man.pos.x - was.x) * alpha, y: was.y + (man.pos.y - was.y) * alpha };
    const at = field.screenPoint(venue.camera, pos, 1.2, w, h), aside = field.screenPoint(venue.camera, { x: pos.x + cue.across.x, y: pos.y + cue.across.y }, 1.2, w, h);
    // The ring closes between ticks too.
    if (!at.behind && !aside.behind) drawDuCue(hud.overlay, at.at, aside.at, { ...cue, bestInMs: cue.bestInMs + (1 - alpha) * cfg().sim.tickMs });
  }

  /** They changed the play at the line: the words stay until their snap puts up its own, however long a pause holds it. */
  function theyChecked(): void {
    theySwitched = true;
    window.clearTimeout(calloutTimer);
    hud.setHint(CHECK_WORDS);
  }

  /** A word on your last press, briefly, where the hint goes. */
  function callout(text: string): void {
    // A card would cover it.
    deck.clear();
    hud.setHint(text);
    window.clearTimeout(calloutTimer);
    // Back to what the defense is sitting on, if you're still at the line.
    calloutTimer = window.setTimeout(() => hud.setHint(tut ? lessonHint : watching ? '' : stage.kind === 'theirs' || !newHere(true) ? restLine() : stage.kind === 'presnap' ? (adMemory.words() ?? '') : '', !!tut), D.calloutMs);
  }

  /** The big action button (the bottom corner away from the run stick), labelled for the moment. */
  function defenseLiveControls(): void {
    // With the d-pad on defense, its middle is this button.
    if (cfg().next.du.enabled) return hud.controls();
    const b = el('button', { className: 'def-action off', text: D.labels.none });
    b.setAttribute('aria-label', 'Make a play');
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.unlock();
      defAct();
    });
    actionBtn = b;
    hud.controls(b);
    refreshAction();
  }

  function refreshAction(): void {
    if (!actionBtn) return;
    const a = curr.phase === 'live' ? defenderAction(curr, cfg()) : null;
    const label = actionLabel(a, curr, D);
    if (actionBtn.textContent !== label) actionBtn.textContent = label;
    const cls = `def-action${a ? '' : ' off'}${dialCentre().x > viewport().w / 2 ? ' left' : ''}`;
    if (actionBtn.className !== cls) actionBtn.className = cls;
  }

  /** Line `id` up from the picker's stage. Refused (a league game): the reason, said, and nothing lined up. */
  function call(id: string, keepCarrier = false): string | void {
    if (stage.kind !== 'call') return;
    // A quarterback run whose feature was switched off since its card was drawn: refused, with nothing lined up.
    if (isQbPlay(id) && !nextHas(nextGame, 'mq')) {
      callout(MQ_OFF);
      return MQ_OFF;
    }
    // A new call (the picker, an audible) starts with no named carrier; Flip and the Carrier chips line the same play up again.
    if (!keepCarrier) carrier = null;
    // The d-pad's plays, taken before this call's own layers change the lineup (never a lesson's or a rep's set play).
    if (!padOffer && canFlip()) padOffer = offerNow();
    calling = id;
    if (lg && !tut) {
      // A league game: the play your staff runs for this card (an engine play, or your design in its book), you as the
      // passer and your layers; or a word that it can't (a play not in the book) and the picker stays.
      // A named non-back adds the carrier layer; every other snap lines up with the screen's own layers, as before.
      const g = lg, layersFor = carrierLayers(carrier?.role ?? null, carrierIdOf(designOf(id)?.program)).length ? carrierLeagueLayers : leagueLayers;
      const first = layersFor === carrierLeagueLayers ? lg.lineUp({ play: id, flip }, carrierLeagueLayers) : lg.lineUp({ play: id, flip }, leagueLayers);
      const l = adMemory.lineUp(first, (x) => (x && 'ov' in x ? x.next : null), base, (against, last) => g.lineUp({ play: id, flip, against, last }, layersFor), adBoard(), readsOf(difficulty));
      if (!l || isRefused(l) || !('ov' in l)) {
        const why = isRefused(l) ? l.refused : 'No snap to call';
        callout(why);
        return why;
      }
      lineUpYours(l);
      lgPick = id;
      stage = advance(stage, { type: 'called' });
      return presnapControls();
    }
    // Your call sets which difficulty applies: line up again with this snap's layer (nothing has moved yet).
    if (!tut) newSnap(null, [...designLayer(id), ...difficultyFor(id, 'offense'), ...flipLayers(flip)], designLayer(id)[0] ?? {});
    playId = id;
    callNow(id);
    stage = advance(stage, { type: 'called' });
    presnapControls();
  }

  /** Your kneel or spike (docs/decisions/kneel_and_spike.md) lined up in place of a play. Refused: the reason, said, and nothing lined up. */
  function callClock(kind: ClockPlayKind): string | void {
    if (stage.kind !== 'call' || tut || repRun) return;
    carrier = null;
    flip = false;
    calling = kind;
    if (lg) {
      const l = lg.lineUp({ clockPlay: kind });
      if (!l || isRefused(l) || !('ov' in l)) {
        const why = isRefused(l) ? l.refused : 'No snap to call';
        callout(why);
        return why;
      }
      lineUpYours(l);
      lgPick = undefined;
    } else {
      newSnap(null, [clockPlaySnap(kind, cfg0Of()).layer]);
      playId = kind;
      callNow(kind);
    }
    stage = advance(stage, { type: 'called' });
    presnapControls();
  }

  function recall(): void {
    if (stage.kind !== 'presnap' && !(stage.kind === 'theirs' && stage.step === 'presnap')) return;
    // A rep on defense: Change goes back to the picker (the next rep keeps whatever you pick there).
    if (repRun) repDefId = null;
    carrier = null;
    sameSnap = true;
    stage = advance(stage, { type: 'recall' });
    recalled = true;
    enter(stage);
  }

  /** The man who carries this call: the one you named, else the design's own (`carrierIdOf`), else none (the first back). */
  const carrierFor = (id: string): string | undefined => (carrier && carrier.play === id ? carrier.id : undefined) ?? carrierIdOf(designOf(id)?.program);
  /** Call a play at the line, naming its carrier so a designed or chosen non-back carry is honoured live. */
  function callNow(id: string): void {
    if (!watching) deck.clear();
    const carrierId = carrierFor(id);
    applyNow({ type: 'callPlay', playId: id, ...(carrierId !== undefined ? { carrierId } : {}) });
  }

  /** Apply a pre-snap input now (lines and menu update at once) and queue it for the next tick. */
  function applyNow(input: PlayerInput): void {
    // The route and motion changes made on this snap, for the league's checks on the next one (`lineCtx`).
    if (input.type === 'callPlay') lineMade = [];
    else if (input.type === 'setRoute') lineMade.push(input);
    else if (input.type === 'setMotion') lineMade.push(input);
    curr = applyPresnapInputs(curr, [input], cfg()).state;
    currV = viewOf(curr, cfg());
    throwDue = null;
    pending.push(input);
    routes = routeLines(curr, cfg(), 3).filter((r) => !keptIn(curr, r.id));
  }

  function select(id: string | null): void {
    if (stage.kind !== 'presnap' || cfg().clockPlays.call) return;
    selectedId = id === selectedId ? null : id;
    presnapControls();
  }

  /** The snap as the league's line-change check reads it (`src/game/line_choices.ts`): a league game holds its rules, quick play only the engine's limits. */
  function lineCtx(): LineContext {
    return { program: designOf(playId)?.program ?? baseProgram(playId), base, state: curr, config: cfg(), made: lineMade, league: !!lg };
  }

  function setRoute(id: string, routeId: string): void {
    if (stage.kind !== 'presnap') return;
    const why = whyRefused(lineCtx(), { type: 'setRoute', diskId: id, routeId });
    if (why) return callout(why);
    applyNow({ type: 'setRoute', diskId: id, routeId });
    if (tut) return lessonPresnap();
    presnapControls();
  }

  function setMotion(id: string, motionId: string | null): void {
    if (stage.kind !== 'presnap') return;
    const why = whyRefused(lineCtx(), { type: 'setMotion', diskId: id, motionId });
    if (why) return callout(why);
    applyNow({ type: 'setMotion', diskId: id, motionId });
    presnapControls();
  }

  /** Calls at the line are on for this snap (`next.ps`, logged with it): not in a drill, while watching, or in a lesson (but one that teaches the hot route). */
  const lineCallsOn = (): boolean => cfg().next.ps.enabled && !cfg().clockPlays.call && (!tut || !!lesson()?.hotRoute || !!lesson()?.mike) && !drillRun && !learned && !watching && !placing && curr.phase === 'presnap' && !pending.some((i) => i.type === 'snap');
  /** Make a call at the line and say it; on their ball the snap waits for you to see it. */
  function lineMove(m: LineMove | null): void {
    if (!m || !lineCallsOn()) return;
    applyNow(m.input);
    if (tut) lessonPresnap();
    else if (yours()) presnapControls();
    else if (theirSnapAt !== null) theirSnapAt = snapAfterCall(theirSnapAt, theirSnapDue, performance.now(), LC);
    callout(caughtJumping(curr) && m.input.call === 'hardCount' ? LC.words.jumped : m.word);
  }
  /** The man a press before your snap is for: the nearest of your receivers, your line and, on a pass, their linebackers. */
  function lineManAt(p: Vec): { man: string; kind: LineMan } | null {
    const { w, h } = viewport();
    const men = curr.disks.filter((d) => lineManOf(d) === 'receiver' || lineManOf(d) === 'passer' || (curr.call.type === 'pass' && lineManOf(d) !== null));
    let best: { man: string; kind: LineMan } | null = null, near = Infinity;
    for (const s of field.screenOf(venue.camera, currV, men.map((d) => d.id), w, h)) {
      const kind = lineManOf(curr.disks.find((d) => d.id === s.id)!)!;
      const px = Math.hypot(p.x - s.at.x, p.y - s.at.y);
      if (px <= (kind === 'receiver' ? T.pickRadiusPx : LC.pickPx) && px < near) { best = { man: s.id, kind }; near = px; }
    }
    // A receiver off the screen answers at his edge arrow.
    for (const m of markers) {
      const px = Math.hypot(p.x - m.x, p.y - m.y);
      if (px <= T.pickRadiusPx && px < near) { best = { man: m.id, kind: 'receiver' }; near = px; }
    }
    return best;
  }
  /** The next click, if it comes at once, goes nowhere. */
  function swallowClick(): void {
    const stop = (e: Event): void => { e.stopPropagation(); e.preventDefault(); };
    hud.root.addEventListener('click', stop, { capture: true, once: true });
    window.setTimeout(() => hud.root.removeEventListener('click', stop, { capture: true }), LC.ghostClickMs);
  }
  /** A finger that landed on a man at the line lifts, `d` px from where it landed: a tap or a flick on him. */
  function lineLift(t: { man: string; kind: LineMan | 'defender' }, d: Vec): void {
    const man = curr.disks.find((x) => x.id === t.man);
    if (!man || !(t.kind === 'defender' ? defending() : stage.kind === 'presnap') || !lineCallsOn()) return;
    const far = Math.hypot(d.x, d.y), flicked = far >= LC.flickPx;
    // A lesson takes only the call it teaches: the flick on a receiver, or the tap on a linebacker.
    if (tut && !(lesson()?.mike ? t.kind === 'backer' && !flicked : t.kind === 'receiver' && flicked)) return swallowClick();
    // Between a tap and a flick: on a receiver still a tap (his card), on anyone else nothing.
    if (!flicked && far > LC.tapPx && t.kind !== 'receiver') return;
    // The field's own ways (y up the field), whatever the camera's turn.
    const s = flicked ? screenSampleToField({ x: d.x, y: d.y }, yawNow(), DIAL) : null, f = s && { x: s.x, y: -s.y };
    if (t.kind === 'defender') return f ? lineMove(jobMove(curr, t.man, jobOf(man, f), cfg(), LC)) : undefined;
    if (t.kind === 'passer') return flicked ? undefined : lineMove(countMove(curr, cfg(), LC));
    if (t.kind === 'backer') return flicked ? undefined : lineMove(mikeMove(curr, t.man, cfg(), LC));
    // The line slides on a flick across, not on one up or down that missed someone else.
    if (t.kind === 'line' && f && Math.abs(f.x) <= Math.abs(f.y)) return;
    if (t.kind === 'line') return f ? lineMove(slideMove(curr, f.x < 0 ? -1 : 1, cfg(), LC)) : curr.atLine?.slide ? lineMove(slideMove(curr, 0, cfg(), LC)) : callout(LC.words.lineHint);
    if (!f) {
      // The card opens under the finger: the click the browser sends after the lift isn't a choice on it.
      swallowClick();
      return select(t.man);
    }
    if (curr.call.type !== 'pass') return;
    if (flickKeeps(man, f)) return lineMove(keepMove(curr, t.man, cfg(), LC));
    const route = hotRoute(man, f, curr.spotX, cfg(), LC);
    if (!route) return;
    setRoute(t.man, route);
    if (curr.disks.find((x) => x.id === t.man)?.routeId === route) callout(`${cfg().routes.entries.find((r) => r.id === route)?.label ?? route}${np.onField[t.man] ? ` · ${shortName(np.onField[t.man]!)}` : ''}`);
  }

  function snapNow(): void {
    if (curr.phase !== 'presnap' || pending.some((i) => i.type === 'snap')) return;
    if (stage.kind === 'presnap' || (stage.kind === 'theirs' && stage.step === 'presnap')) pending.push({ type: 'snap' });
  }

  function onSnapped(): void {
    deck.clear();
    ballSnappedAt = performance.now();
    snapMs = curr.snapTimeMs ?? curr.timeMs;
    mikeNow = null;
    skySaid = skyKey();
    selectedId = null;
    stage = advance(stage, { type: 'snapped' });
    // The turn made before this snap holds from here. A thumb still on the stick or the seconds is done: lift it first.
    if (yours() && !watching) {
      camHold = startHold(camYaw - centerYaw(), holdS);
      // The framing goes back with it: held at its full share (1), then eased to none.
      setHold = camSet ? startHold(1, holdS) : null;
    }
    for (const t of [turnTouch, holdTouch]) if (t) touches.delete(t.id);
    for (const id of padTouches.keys()) touches.delete(id);
    turnTouch = holdTouch = null;
    lineTouch = linePad = null;
    padTouches.clear();
    duTouches.clear();
    if (tut) {
      const l = lesson();
      if (l?.defend) defenseLiveControls();
      const lw = l ? lessonWords(l, throwControl) : null;
      if (l && lw) hint(ranIt ? tut.config.words.qbRun : missed ? lw.retry : say(lw.hint));
    } else if (learned) {
      if (defending()) defenseLiveControls(); else hud.controls();
      hud.setHint('');
    } else if (watching) {
      watchControls();
    } else if (yours()) {
      hud.controls();
      hint(drillRun || cfg().clockPlays.call ? '' : pbHint(curr, cfg(), pbGuide()) ?? (curr.call.type === 'run' ? 'Dial steers · when PITCH shows, tap to pitch it' : placementOn() ? PLACEMENT_HINT : 'Throw when a dot lights up'));
    } else {
      defenseLiveControls();
      hint('Dial steers · tap the field to switch');
    }
  }

  /** A lesson's whistle: passed (on to the next, or the end card) or missed (the same play again). */
  function lessonWhistle(now: number): void {
    const l = lesson();
    if (!tut || !l) return;
    lessonHint = '';
    whistledAt = now;
    stage = advance(stage, { type: 'whistle' });
    // Every event of the play (the tape), so a throwing drill can tell a completed pass from a QB who ran it.
    const verdict = lessonVerdict(l, curr, tape, juked, thrownFrom);
    const passed = verdict === 'pass';
    missed = !passed;
    ranIt = verdict === 'qbRun';
    attempted = true;
    const W = tut.config.words;
    hud.showBanner(passed ? W.pass : ranIt ? W.qbRun : verdict === 'covered' ? W.covered : W.miss, passed ? '' : ranIt ? (throwControl === 'tap' ? W.qbRunDetailTap : throwControl === 'flick' ? W.qbRunDetailFlick : W.qbRunDetail) : glancing() ? '' : lessonWords(l, throwControl).retry, passed ? 'good' : 'bad', tut.config.verdictMs);
    if (passed) venue.stadium.cheer(1);
    if (passed && hud.helpHighlighted) hud.clearHelpHighlight();
    // The coaching note (a QB run has its own words in the banner).
    const note = ranIt || l.defend ? null : coachNote(tape, coachIn, cfg().moves, COACH);
    hud.note(note?.text ?? '', note?.tone ?? 'plain', tut.config.noteMs);
    hud.setHint('');
  }

  /** Your try in a league game, picked at your touchdown's whistle (it is part of the step), then the whistle goes on. */
  function showLeagueTryPicker(then: () => void): void {
    const options = tryChoices(cfg0Of()).map((o, i) => el('button', { className: 'try-opt', onClick: () => { if (o.kick && leagueKicks()) return strikeLeagueTry(i, then); lgTry = lg!.tryOf(i); then(); } }, [
      el('b', { text: `${o.points} pt${o.points === 1 ? '' : 's'}` }), el('span', { text: o.kick ? 'kick it' : `from the ${o.yardsToGoal}` }),
    ]));
    hud.controls(el('div', { className: 'picker try-picker' }, [el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: 'Touchdown! Go for…' })]), el('div', { className: 'try-grid' }, options)]));
    hud.setHint('');
  }

  function onWhistle(now: number): void {
    if (tut) return lessonWhistle(now);
    if (repRun) return repWhistle(now);
    // A league snap of yours that scored: your try is taken in the same step, so you pick it first.
    if (lg && lgMine && lgTry === undefined && lg.yourTouchdown(lgMine, curr, tape)) {
      whistledAt = now;
      lgTryOpen = true;
      return showLeagueTryPicker(() => {
        lgTryOpen = false;
        whistledAt = null;
        onWhistle(performance.now());
      });
    }
    const ranBack = returning !== null, spiked = spikeOf === np && curr.result?.reason === 'spike', called = lg ? lgPick : playId;
    // The hurry-up's play: your last call (a spike or a kneel isn't one).
    if (watching) lastCall = null;
    else if (yours() && !np.config.clockPlays.call && !ranBack) lastCall = called ? { id: called, flip } : null;
    rushes = null;
    const { down, distance, yardsToGoal, plays: before } = game.series.drive, clockWas = game.clock ?? null, trying = !!game.try;
    // A watched league snap is the sim's: its step is in the log before it is drawn, so it isn't followed snap by snap.
    const followed = !trying && (!lg || !!lgMine);
    const tried = !!game.try?.option;
    // Before the game moves on: rest is measured from the game this snap was played in.
    stamina.whistle(np, game);
    const r = finishPlay(curr);
    whistledAt = now;
    // A flip is for the one snap: the next picker draws the plays as drawn.
    flip = false;
    if (followed) between = noteSnap(between, { offense: r.offense, down, distance, yardsToGoal, yards: r.yards, outcome: r.outcome, kind: curr.call.type, start: clockWas, after: game.clock ?? null }, before === 0, game.log, betweenCfg());
    carrier = null;
    // The ball changes hands: the incoming units are built during the break.
    const nextOffense = game.series.drive?.offense;
    if (nextOffense !== undefined && nextOffense !== field.offenseNow()) preBuildIncoming(nextOffense);
    stage = advance(stage, { type: 'whistle' });
    const big = r.outcome === 'touchdown' || r.yards >= F.bigPlayYds || r.outcome === 'interception';
    if (big) {
      venue.stadium.cheer(1);
      cheerUntil = now + C.cheerMs;
    }
    const who = r.offense === 1 ? `${away.abbreviation}: ` : '';
    // Your stop gets the credit; with franchise rosters, so do the players who made the play.
    const words = spiked ? { headline: AW.words.spiked, detail: AW.words.spikedDetail } : curr.result && !ranBack ? describePlay(curr.result, r.outcome, r.yards, { onField: np.onField, you: r.offense === 1 ? humanId : null, toGo: distance }) : r;
    if (ptOn()) offerReplay(r, down, spiked, clockWas, words.headline);
    // A try says whether it was good (src/game/try_words.ts): it has no yards to tell.
    const tone = resultTone(r), t = tried && !spiked ? tryBanner(r) : { words, good: tone === 'good', bad: tone === 'bad' };
    hud.showBanner(`${who}${t.words.headline}`, withClockNote([t.words.detail, lg ? lgAfter : ''].filter(Boolean).join(' · ')), t.good ? 'good' : t.bad ? 'bad' : 'plain', F.resultHoldMs);
    // The coaching note: a quiet line after your snaps (your throws and your carrier's moves), when it's on.
    let coachTone: string | null = null;
    if (COACH.inGames && r.offense === 0 && !watching && !spiked) {
      const said = coachNote(tape, coachIn, cfg().moves, COACH), note = qbBodyNote(tape, said?.key, coachIn) ?? said;
      if (note) hud.note(note.text, note.tone, COACH.gameMs);
      coachTone = note?.tone ?? null;
    }
    // You named a linebacker: whether he was the one, in place of the coach's line (but what went wrong comes before what you got right).
    if (mikeNow && r.offense === 0 && !watching) {
      const said = mikeWords(mikeNow, (id) => { const n = np.onField[id]?.jersey; return n === undefined ? 'he' : `#${n}`; });
      if (said && !(said.tone === 'good' && coachTone === 'bad')) hud.note(said.text, said.tone, COACH.gameMs);
    }
    // A milestone on the snap: its caption, a line above the coach's (src/franchise/career/milestones.ts).
    if (mileNow && opts.milestones) hud.milestone(milestoneText(mileNow, opts.milestones.name(mileNow.id), opts.milestones.seed), DEFAULT_MILESTONE_CONFIG.captionMs);
    mileNow = null;
    actionBtn = null;
    if (r.offense === 1) defPlays++;
    if (r.offense === 0) yourPlays++;
    // Watching: Next, and the pause menu's Take over steps you in for the next call, a try included.
    if (watching) watchControls(true);
    // Held sideways Next sits in the d-pad's corner, over its down arm: while that asks for something, the other corner.
    else hud.controls(nextButton('Next ▸'));
    hud.setHint('');
    refreshScore();
  }

  /** On to what's next. */
  const nextButton = (text: string): HTMLElement => el('button', { className: `next${landscape() && rushNow().hurry && padCentre().x > viewport().w / 2 ? ' other-side' : ''}`, text, onClick: () => goOn() });

  /** The snap just whistled, to the quick replay: it says whether it earns one. */
  function offerReplay(r: PlayRecord, down: number, spiked: boolean, was: GameState['clock'], headline: string): void {
    replayer ??= newQuickReplay();
    const events = [...tape];
    const row = frames.rows[frames.rows.length - 1], drawn = row === undefined ? undefined : frames.frames(row);
    // The quarter it was played in: by now the clock may stand at the start of the next one.
    const now = game.clock, ending = !!was && (was.quarter === cfg0Of().clock.quarters / 2 || was.quarter >= cfg0Of().clock.quarters);
    const own = drawn && drawn[drawn.length - 1] === curr ? drawn : null, played = np;
    const caption = (id: string) => replayCaption({ id, name: played.onField[id] ? shortName(played.onField[id]!) : null, headline, outcome: r.outcome, yards: r.yards, events, states: own ?? [] });
    // Another game's (Play again) is not this one's.
    if (game.series.plays <= 1 || top?.seed !== game.seed) top = null;
    const reg = cfg0Of().clock.quarters, score = topPlayScore({ outcome: r.outcome, yards: r.yards, events, margin: Math.abs(game.series.score[0] - game.series.score[1]), leftS: !was ? null : was.quarter > reg ? 0 : was.quarter === reg ? was.secondsLeft : null });
    if (!spiked && score >= DEFAULT_TOP_PLAY.min && score > (top?.score ?? 0)) {
      const saved = replayer.keep({ events, yards: r.yards }, own, cfg(), caption);
      if (saved) top = { score, saved, seed: game.seed };
    }
    replayer.offer({ outcome: r.outcome, yards: r.yards, events, down, hurry: !!game.hurry || spiked, halfLeftS: !ending ? null : now && now.quarter === was!.quarter ? now.secondsLeft : 0 },
      // Only this snap's own frames (a snap the log refused keeps none).
      own, cfg(), caption);
  }
  /** "Top play ▸" for a card that waits for you anyway (the half's report, the final); `back` puts the card up again. */
  function topPlayButton(back: () => void): HTMLElement[] {
    const best = top;
    if (!ptOn() || !best || best.seed !== game.seed || !replayer) return [];
    return [el('button', { className: 'ghost top-play', text: QUICK_REPLAY_WORDS.topButton, onClick: (e?: Event) => {
      e?.stopPropagation?.();
      const cast = field.cast();
      hud.controls();
      topPress.clear();
      replayer!.show(best.saved, () => {
        // The men who were standing there, where they stood.
        field.replayFrom(currV, cast);
        back();
      });
    } })];
  }
  function newQuickReplay(): QuickReplay {
    const layer = el('div', { className: 'qrp-layer' });
    layer.style.setProperty('--qrp-a', home.palette.primary);
    layer.style.setProperty('--qrp-b', home.palette.secondary);
    // Over the field, under the score bug and the controls.
    hud.phone.insertBefore(layer, hud.pad);
    return new QuickReplay({
      field, stage: venue, layer, size, yardM,
      onStart: () => {
        hud.hideBanner();
        hud.root.classList.add('replaying');
        if (replayer?.showing) hud.controls(el('button', { className: 'next', text: QUICK_REPLAY_WORDS.skip, onClick: () => replayer?.finish() }));
        else if (!watching) hud.controls(nextButton(QUICK_REPLAY_WORDS.skip));
      },
      // Back to the game's camera with a cut, not a glide from where the replay stood.
      onStop: () => {
        hud.root.classList.remove('replaying');
        rig.snap();
        ballTrim = NO_OFFSET;
        fixedHeld = null;
      },
    });
  }

  // --- play rep -----------------------------------------------------------------------------------------------------
  /** The seed your defensive call's package is read with: the game's snap, or the rep's. */
  function defSeed(): number { return repRun ? np.setup.seed : playSeed(game); }

  /** This rep as the pure module reads it: your side, the defense, the teams and players brought in. */
  function repSpec(yourCall: DefenseCall | null = null): RepSpec {
    const r = repRun!;
    const teams: RepSpec['teams'] = {};
    const test = setupNow(repTest);
    if (test.teams?.offense) teams.offense = lineupOfTestTeam(test.teams.offense);
    if (test.teams?.defense) teams.defense = lineupOfTestTeam(test.teams.defense);
    const call = repSide === 'offense' ? (r.calls[repCallIx]?.call ?? null) : yourCall;
    return { play: r.play, side: repSide, call, teams, test };
  }

  /** Line up the next rep: on offense the play is called at once (hike when ready); on defense, your call first. */
  function repEnter(): void {
    const r = repRun!;
    hud.hideBanner();
    // (A learned mode may be on another play than the one it opened with.)
    playId = learned ? learned.playId : repPlayId(r.play);
    if (learned) return learnedEnter();
    if (repSide === 'offense') {
      stage = { kind: 'call' };
      newSnap(null, difficultyFor(playId, 'offense'));
      callNow(playId);
      stage = advance(stage, { type: 'called' });
      presnapControls();
      if (drillRun) {
        drillSnapAt = performance.now() + OKLAHOMA.snapDelayMs;
        // A new rep can be drawn further up the field (`drawShift`): cut, don't pan.
        rig.snap();
        drillRigZ = 0;
        ballTrim = NO_OFFSET;
      }
    } else {
      stage = { kind: 'theirs', step: 'call' };
      newSnap();
      theirSnapAt = null;
      if (repDefId && C.defense.plays.some((x) => x.id === repDefId)) callDefense(repDefId);
      else showDefensePicker();
    }
  }

  /** The learned drill: the next rep lined up, you in your seat (`learned.seat`), its settings up until the snap. */
  function learnedEnter(): void {
    const seat = learned!.seat();
    watching = seat === 'watch';
    repSide = seat === 'tackle' ? 'defense' : 'offense';
    stage = seat === 'tackle' ? { kind: 'theirs', step: 'call' } : { kind: 'call' };
    newSnap();
    callNow(playId);
    if (seat === 'tackle') takeDefender(learned!.defender(curr));
    stage = advance(stage, { type: 'called' });
    theirSnapAt = null;
    learnedSnapAt = seat === 'watch' && learned!.watchBeatMs !== null ? performance.now() + learned!.watchBeatMs : null;
    learnedControls();
    rig.snap();
    stillCamera?.reset();
    ballTrim = NO_OFFSET;
  }
  function learnedControls(): void {
    hud.controls(learned!.panel({
      snap: () => { learnedSnapAt = null; snapNow(); },
      // A new seat or level lines the same two men up again; the rest applies as it is.
      again: () => { whistledAt = null; repEnter(); refreshScore(); },
      redraw: () => { learnedSnapAt = null; learnedControls(); },
    }));
    hud.setHint(learned!.hint());
  }

  /** On offense: the next of the defenses the play faced most (the pause menu's "vs …"). */
  function nextDefense(): void {
    if (!repRun || repRun.calls.length < 2) return;
    repCallIx = (repCallIx + 1) % repRun.calls.length;
    repEnter();
    refreshScore();
  }

  /** The rep's whistle: its result (nothing is kept but the count on screen), then Next rep, Change side or back. */
  function repWhistle(now: number): void {
    whistledAt = now;
    stage = advance(stage, { type: 'whistle' });
    if (drillRun && drillSession) return drillWhistle(now);
    if (learned) {
      const told = learned.whistle(curr);
      hud.showBanner(told.headline, told.detail, told.good ? 'good' : 'bad', learned.resultMs);
      actionBtn = null;
      hud.controls();
      hud.setHint('');
      return refreshScore();
    }
    const line = repLine(np, curr, repN, repSide, repSide === 'defense' ? humanId : null);
    repTally = addRep(repTally, line);
    const won = repWon(line);
    hud.showBanner(line.headline, line.detail, won ? 'good' : 'bad', F.resultHoldMs);
    if (won) {
      venue.stadium.cheer(1);
      cheerUntil = now + C.cheerMs;
    }
    if (repSide === 'offense') {
      const said = coachNote(tape, coachIn, cfg().moves, COACH), note = qbBodyNote(tape, said?.key, coachIn) ?? said;
      if (note) hud.note(note.text, note.tone, COACH.gameMs);
      yourPlays++;
    } else defPlays++;
    actionBtn = null;
    repControls();
    hud.setHint('');
    refreshScore();
  }

  /** Oklahoma Run's whistle: the rep's yards and points, the next spot, a banner; the next rep lines up by itself. */
  function drillWhistle(now: number): void {
    const s0 = drillSession!;
    const r = curr.result;
    const gained = r ? r.yards : 0;
    const td = r?.reason === 'touchdown';
    const pts = repPoints(s0, gained);
    const best = pts > s0.bestRep && s0.rep > 1;
    drillSession = endRep(s0, gained, td);
    hud.clearPop();
    const head = td ? 'Touchdown' : `${Math.max(0, Math.round(gained))} yards`;
    hud.showBanner(head, `+${pts.toLocaleString()} ${OKLAHOMA.words.pts}${best ? ' · best rep' : ''}${s0.now.beaten ? ` · ${s0.now.beaten} beaten` : ''}`, td || best ? 'good' : 'plain', OKLAHOMA.getUpMs);
    if (td || best) {
      venue.stadium.cheer(1);
      cheerUntil = now + C.cheerMs;
    }
    actionBtn = null;
    hud.controls();
    hud.setHint('');
    refreshScore();
  }

  /** Oklahoma Run: score this step's events (beats, broken tackles, a touchdown) and pop the points. */
  function drillScore(events: readonly SimEvent[]): void {
    const { session, pops } = scoreEvents(drillSession!, events);
    drillSession = session;
    // The beat or the broken tackle pops big over the play with its points and the chain (the move's own word, as the
    // game's callout says it); a touchdown can't come on this field.
    for (const p of pops) {
      const combo = 'combo' in p && p.combo > 1 ? ` · combo ×${p.combo}` : '';
      const word = p.kind === 'beat' ? (MV.callouts[p.move as keyof typeof MV.callouts]?.beat ?? 'Beat him!') : p.kind === 'broken' ? 'Broke a tackle!' : 'Touchdown!';
      hud.pop(`${word} +${p.points}${combo}`, 'good', MV.calloutMs);
    }
    if (pops.length > 0) refreshScore();
  }

  function repControls(): void {
    const sum = repSummary(repTally);
    const strip = el('div', { className: 'rep-strip' }, repTally.reps.slice(-REP_CONFIG.strip).map((r) => {
      const m = el('span', { className: `rep-mark ${repWon(r) ? 'good' : 'bad'}`, text: repMark(r) });
      m.setAttribute('aria-label', `Rep ${r.n}: ${r.headline}`);
      return m;
    }));
    const rate = repSide === 'offense' ? `${Math.round(sum.successRate * 100)}% success` : `${Math.round((1 - sum.successRate) * 100)}% stopped`;
    const line = `${REP_COPY.reps(sum.reps)} · ${sum.avgYards >= 0 ? '+' : ''}${sum.avgYards.toFixed(1)} yds a rep · ${rate}`;
    hud.controls(el('div', { className: 'rep-end' }, [
      strip,
      el('div', { className: 'rep-sum', text: line }),
      // Change side and Back are in the pause menu.
      el('div', { className: 'rep-actions' }, [el('button', { className: 'next rep-next', text: REP_COPY.next, onClick: () => nextRep() })]),
    ]));
  }

  function nextRep(): void {
    if (stage.kind !== 'result' && !(stage.kind === 'theirs' && stage.step === 'result')) return;
    repN++;
    cheerUntil = 0;
    venue.stadium.cheer(0);
    repEnter();
    refreshScore();
  }

  /** The other side of the ball: the count starts over (the reps were the other side's). */
  function changeSide(): void {
    repSide = repSide === 'offense' ? 'defense' : 'offense';
    repN = 1;
    repTally = { reps: [] };
    whistledAt = null;
    theirSnapAt = null;
    cheerUntil = 0;
    venue.stadium.cheer(0);
    repEnter();
    refreshScore();
  }

  /**
   * Fourth down on a staff's ball: their staff's punt or field goal (or, while you watch, your staff's on yours) is
   * kicked now (banner), and the game goes on. Snaps you call yourself: you go for it or not by your own call.
   */
  function aiKicks(): boolean {
    if (lg || repRun || (stage.kind !== 'theirs' && !(stage.kind === 'call' && watching))) return false;
    const ours = stage.kind === 'call';
    // On the screen a punt may be run back, so it is only logged once it is known which (`showKick`).
    const k = aiKick(game, base, F, (ours ? yourCaller : theirKicks(tut ? NEXT_NONE : nextGame, base, ai, lineups)) ?? (kicking() ? ENGINE_FOURTH : null), lineups, kicking() ? undefined : liveLog ?? undefined, kickLayers());
    if (!k) return false;
    if (kicking()) {
      showKick(k.call, false);
      return true;
    }
    game = k.game;
    const good = k.record.headline === 'Field goal good';
    hearKick(k.record);
    hud.showBanner(`${ours ? home.abbreviation : away.abbreviation}: ${k.record.headline}`, withClockNote(k.record.detail), good ? (ours ? 'good' : 'bad') : 'plain', F.resultHoldMs);
    stage = advance(stage, { type: 'skipped', next: nextOf(game) });
    enter(stage);
    return true;
  }

  // The kickoff you chose to kick deep, by the log's length then: asked once.
  let deepAt: number | null = null;
  // The last kickoff that was a touchback, the same way; and whether the question is up.
  let settledAt: number | null = null, onsideOpen = false;
  const pickDeep = (): void => { onsideOpen = false; deepAt = game.log.length; enter(stage); };
  /** Onside, unless Kicking was turned off since the question came up: then the kickoff is today's. */
  const pickOnside = (): void => { onsideOpen = false; if (kicking()) showOnside(); else pickDeep(); };
  function showOnsidePicker(): void {
    onsideOpen = true;
    const card = (label: string, detail: string, go: () => void): HTMLElement => el('button', { className: 'try-opt', onClick: () => { if (!kick.active) go(); } }, [el('b', { text: label }), el('span', { text: detail })]);
    const chance = Math.round(cfg0Of().next.ki.onsideKick.recoverChance * 100);
    hud.controls(el('div', { className: 'picker try-picker' }, [el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: 'Your kickoff' })]), el('div', { className: 'kick-offers' }, [
      card('Kick deep', 'play defense', pickDeep),
      card('Onside', `${chance}% to get it back`, pickOnside),
    ])]));
    hud.setHint('');
  }
  /** An onside kick on the screen, then the game from whoever fell on it. */
  function showOnside(): void {
    const before = game, team: Team = game.series.drive.offense === 0 ? 1 : 0, under = kickLayers(), k = kickOnside(before, base, F, undefined, under);
    putKickUp({
      call: 'kickoff', team, from: k.from, mine: false, config: resolveConfig(base, ...under),
      decide: () => ({ done: k, config: resolveConfig(base, ...under) }),
      onDone: () => {
        game = kickOnside(before, base, F, liveLog ?? undefined, under).game;
        hud.showBanner(`${team === 0 ? home.abbreviation : away.abbreviation}: ${k.record.headline}`, withClockNote(k.record.detail), k.kick.good ? (team === 0 ? 'good' : 'bad') : 'plain', F.resultHoldMs);
        afterKick();
      },
    });
  }

  /** The kickoff that starts this drive, when it is one that is run back: shown, then played from the catch. */
  function kickoffRunBack(): boolean {
    if (!kicking() || !kickoffDue(game)) return false;
    // Settled already: a touchback (Watch or Take over pressed since doesn't kick it again).
    if (settledAt === game.log.length) return false;
    const yourKick = game.series.drive.offense === 1;
    // Behind in the last quarter, the kickoff is yours to call: deep, or onside.
    if (yourKick && !watching && deepAt !== game.log.length && onsideTime(game, base, true)) {
      showOnsidePicker();
      return true;
    }
    if ((!yourKick || (watching && deepAt !== game.log.length)) && onsideTime(game, base, false)) {
      showOnside();
      return true;
    }
    if (!kickoffToReturn(game, base, kickLayers())) {
      settledAt = game.log.length;
      return false;
    }
    showKick('kickoff', false);
    return true;
  }

  /** The extra point, when it's the try picked (yours or theirs): kicked at once, a banner, then on to the kickoff. */
  function tryKicked(): boolean {
    const scorer = game.try?.team;
    if (kicking() && game.try?.option?.kick) {
      // Changed your mind: the try is yours to pick again.
      showKick('extraPoint', scorer === 0 && !watching, () => {
        if (game.try) game = { ...game, try: { ...game.try, option: null } };
        enter(stage);
      });
      return true;
    }
    const k = kickTry(game, base, F, lineups, liveLog ?? undefined);
    if (!k) return false;
    game = k.game;
    const good = k.record.headline === 'Extra point good';
    hearKick(k.record);
    hud.showBanner(`${scorer === 0 ? home.abbreviation : away.abbreviation}: ${k.record.headline}`, withClockNote(k.record.detail), good ? (scorer === 0 ? 'good' : 'bad') : 'plain', F.resultHoldMs);
    stage = advance(stage, { type: 'skipped', next: nextOf(game) });
    enter(stage);
    return true;
  }

  // --- Next gameplay: kicks you strike, and every kick drawn (lane KI; ./next/kick.ts) --------------------------------
  /** Whether kicks are played on this screen: the feature on, and a game the screen itself keeps (not the league's steps). */
  function kicking(): boolean { return !lg && !tut && !repRun && nextHas(nextGame, 'ki'); }
  /** What a kick is kicked under: the features in force. */
  function kickLayers(): DeepPartial<LayeredConfig>[] { return kicking() ? nextLayers(nextGame) : []; }
  /** Fourth down (or late in a half) on your ball: the kicks you can call, with the engine's odds. */
  function kickRow(): HTMLElement[] {
    if (!kicking() || watching) return [];
    const offers = kickOffers(game, resolveConfig(base, ...kickLayers()), lineups ? kickersOf(lineups[0]).kicker : {});
    if (!offers.length) return [];
    return [el('div', { className: 'kick-offers' }, offers.map((o: KickOffer) => el('button', { className: 'try-opt', onClick: () => callKick(o.call) }, [el('b', { text: o.label }), el('span', { text: o.detail || 'give it to them deep' })])))];
  }
  /** Your kick, called: the meter comes up; Back is the picker again. */
  function callKick(call: KickOffer['call']): void {
    if (stage.kind !== 'call' || watching || kick.active) return;
    // Turned off since the picker came up: the offer goes.
    if (!kicking()) return showPicker();
    showKick(call, true, showPicker);
  }
  /** Put a kick on the screen: yours on the meter, theirs struck at once; then the game goes on from it. */
  function showKick(call: KickTaken['call'] | 'kickoff', mine: boolean, back?: () => void): void {
    const before = game;
    // The features as they are now: a switch turned mid-kick is for the next one.
    const under = kickLayers(), layersOf = (press: KickPress | null): DeepPartial<LayeredConfig>[] => [...under, ...(press ? [{ next: { ki: { press } } }] : [])];
    let struck: KickPress | null = null;
    // Kicked to be drawn, then again with the log once the picture is over (the same kick): the play-by-play never tells first.
    const take = (press: KickPress | null, log?: LiveLog): KickTaken => {
      const layers = layersOf(press);
      if (call === 'kickoff') throw new Error('a kickoff that is not run back is not shown');
      return call === 'extraPoint' ? kickTry(before, base, F, lineups, log, layers)! : kickDown(before, base, F, call, lineups, log, layers);
    };
    const team: Team = call === 'extraPoint' ? game.try!.team : call === 'kickoff' ? (game.series.drive.offense === 0 ? 1 : 0) : game.series.drive.offense;
    const from = call === 'extraPoint' ? game.try!.after : game.series;
    let k: KickTaken | null = null, p: KickToReturn | null = null;
    putKickUp({
      call, team, from, mine, config: resolveConfig(base, ...under),
      decide: (press) => {
        struck = press;
        // A punt that is run back is played from the catch: the game moves on when the return is over.
        p = call === 'kickoff' ? kickoffToReturn(before, base, under) : call === 'punt' ? puntToReturn(before, base, lineups, layersOf(press)) : null;
        if (p) return { done: { kick: p.kick, seed: p.seed, from, struck: p.struck }, config: resolveConfig(base, ...layersOf(press)) };
        k = take(press);
        return { done: k, config: resolveConfig(base, ...layersOf(press)), ret: { yds: k.kick.kind === 'punt' ? k.kick.returnYds : 0 } };
      },
      onDone: () => {
        if (p) return lineUpReturn(p);
        if (!k) return;
        game = take(struck, liveLog ?? undefined).game;
        const good = k.kick.kind !== 'punt' && k.kick.good, ours = team === 0;
        hud.showBanner(`${ours ? home.abbreviation : away.abbreviation}: ${k.record.headline}`, withClockNote(k.record.detail), good ? (ours ? 'good' : 'bad') : 'plain', F.resultHoldMs);
        afterKick();
      },
      ...(back ? { onBack: back } : {}),
    });
  }
  /** A kick's picture is over and `game` has moved on: to whatever is next. */
  function afterKick(): void {
    venue.stadium.cheer(0);
    stage = advance(stage, { type: 'skipped', next: nextOf(game) });
    enter(stage);
  }

  // The kick being drawn, until the stand has heard how it went (as it passes the posts; a punt, once it is over).
  let toHear: KickRecord | null = null;
  function hearDrawn(): void {
    const k = toHear;
    toHear = null;
    if (k && feelOn(nextGame, 'feel-sound')) feelSound.stand(kickHeard(k, crowdHome()).reaction);
  }
  /** A kick on the field: its team lined up for it, the kicker named, then `KickPlay` has the screen until `onDone`. */
  function putKickUp(o: { call: KickCall; team: Team; from: SeriesState; mine: boolean; config: ResolvedConfig; who?: LineupPlayer | undefined; decide: KickAsk['decide']; onDone: () => void; onBack?: () => void }): void {
    const { call, team, from, mine, config } = o;
    const men = lineups ? kickersOf(lineups[team]) : { kicker: {}, punter: {} };
    const slots = lineups?.[team].slots, who = o.who ?? (call === 'punt' ? (slots?.P[0] ?? slots?.K[0]) : slots?.K[0]);
    const yds = call === 'extraPoint' ? config.specialTeams.extraPoint.distanceYds : fieldGoalDistance(from.drive.yardsToGoal, config);
    const what = call === 'punt' ? 'Punt' : call === 'kickoff' ? 'Kickoff' : call === 'extraPoint' ? 'Extra point' : `${Math.round(yds)}-yard field goal`;
    const T = config.specialTeams.punt;
    // A thumb or a key still down from the last snap is let go of: the kick has the touches until it is over.
    blur();
    // Nothing left dimmed or named from a snap still being shown.
    hud.snapFade(false);
    faceCam.classList.remove('on');
    faceCamId = null;
    // The kicking team lined up on the ball, when the men on the field are not (a kickoff; a score by the other side).
    if (call === 'kickoff' || np.offense !== team) {
      kickingUnit = nextPlay({ ...game, try: null, series: { ...game.series, drive: { ...game.series.drive, offense: team, down: 1, distance: 10, yardsToGoal: 65 } } }, base, null, lineups, [], true);
      newSnap();
      kickingUnit = null;
    }
    pickerAt = null;
    refreshScore();
    kick.start({
      call, offense: team, from, base: currV, config, yours: mine,
      title: `${mine ? '' : `${team === 0 ? home.abbreviation : away.abbreviation} · `}${what}${who ? ` · ${shortName(who)}` : ''}`,
      accuracy: ratingDelta(men.kicker, 'kickAccuracy', config.ratings),
      grossYds: T.grossYds + T.perPowerYds * ratingDelta(men.punter, 'kickPower', config.ratings),
      decide: (press) => {
        const d = o.decide(press);
        toHear = d ? kickToHear(d.done.kick) : null;
        return d;
      },
      onDone: () => {
        hearDrawn();
        o.onDone();
      },
      ...(o.onBack ? { onBack: o.onBack } : {}),
    }, !coarse);
  }

  // --- a league game's fourth-down kicks: your staff's call as ever, struck by you; everyone's drawn --------------------
  /** Whether a league game's kicks are on the screen (the feature is on; its steps are the league's either way). */
  const leagueKicks = (): boolean => !!lg && !tut && !repRun && nextHas(nextGame, 'ki');
  /** A kick the league's step has taken: drawn as it went, then its banner, and on. */
  function showLeagueKick(k: LeagueKick, before: GameState): void {
    putKickUp({
      call: k.call, team: k.from.drive.offense, from: k.from, mine: false, config: cfg0Of(), who: k.kicker,
      decide: () => ({ done: k, config: cfg0Of(), ret: { yds: k.call === 'punt' ? k.kick.returnYds : 0 } }),
      onDone: () => leagueKicked(k, before),
    });
  }
  /** A kick on your fourth down, your staff's or (with `back`, the way out of it) the one you called: you strike it, and the step is taken under your press. */
  function strikeLeagueKick(p: { call: 'punt' | 'fieldGoal' }, back?: () => void): void {
    const before = game;
    let k: LeagueKick | null = null;
    putKickUp({
      call: p.call, team: 0, from: game.series, mine: true, config: resolveConfig(base, { next: { ki: { enabled: true } } }),
      decide: (press) => {
        const layers: DeepPartial<LayeredConfig>[] = [{ next: { ki: { enabled: true, press } } }];
        untold = lg!.view().log!.plays.length;
        k = lg!.kickYours(layers);
        // Not expected (it was peeked as your kick): the step stands, whatever it was.
        if (!k) throw new Error('the league step was not the kick it was lined up as');
        return { done: k, config: resolveConfig(base, ...layers), ret: { yds: k.call === 'punt' ? k.kick.returnYds : 0 } };
      },
      onDone: () => { if (k) leagueKicked(k, before); },
      ...(back ? { onBack: back } : {}),
    });
  }
  /** Your extra point in a league game: struck by you, and the touchdown's step taken with it; then the whistle goes on. */
  function strikeLeagueTry(i: number, then: () => void): void {
    const mine = lgMine!, back = (): void => showLeagueTryPicker(then);
    putKickUp({
      call: 'extraPoint', team: 0, from: game.series, mine: true, config: resolveConfig(base, { next: { ki: { enabled: true } } }), onBack: back,
      decide: (press) => {
        const layers: DeepPartial<LayeredConfig>[] = [{ next: { ki: { enabled: true, press } } }];
        untold = lg!.view().log!.plays.length;
        lgTry = lg!.tryOf(i);
        lgTaken = finishYourLeaguePlay(lg!.withKick(mine, layers), curr);
        // The clock ran out on the touchdown: no try was kicked, so there is none to draw.
        return lgTaken.pat ? { done: lgTaken.pat, config: resolveConfig(base, ...layers) } : null;
      },
      onDone: then,
    });
  }
  /** An extra point the step took with its touchdown (theirs, or one you watch): not told until it is drawn (`showLeaguePat`), so the score waits. */
  function holdLeaguePat(k: LeagueKick): void {
    lgPat = k;
    lgAfter = '';
    untold = k.row;
    game = { ...game, series: { ...game.series, score: k.from.score } };
  }
  /** The touchdown's result is over: its extra point, drawn as it went, then its banner, and `then`. */
  function showLeaguePat(k: LeagueKick, then: () => void): void {
    lgPat = null;
    whistledAt = null;
    putKickUp({
      call: 'extraPoint', team: k.kick.team, from: k.from, mine: false, config: cfg0Of(), who: k.kicker,
      decide: () => ({ done: k, config: cfg0Of() }),
      onDone: () => {
        game = lg!.state();
        leagueBanner(k.banner);
        then();
      },
    });
  }
  function leagueKicked(k: LeagueKick, before: GameState): void {
    game = lg!.state();
    leagueMilestones(before);
    leagueBanner(k.banner);
    afterKick();
  }

  // The kicking team's line-up while `showKick` puts it on the field.
  let kickingUnit: NextPlay | null = null;
  // The kick return being played, or null: its snap is `np` from the catch to the whistle.
  let returning: { punt: KickToReturn; np: NextPlay } | null = null;
  /** The punt comes down and is run back: yours to carry, or you play a cover man (watching: neither). Live at once. */
  function lineUpReturn(p: KickToReturn): void {
    const ours = (p.from.series.drive.offense === 0) === (p.spec.kind === 'kickoff');
    returning = { punt: p, np: returnPlay(p, base, lineups, watching ? realismLayers().filter((l) => !('next' in l)) : [difficultyLayer(base, difficulty, 'run', ours ? 'offense' : 'defense'), ...(ours ? paceLayers() : []), ...realismLayers().filter((l) => !('next' in l))], watching) };
    stage = ours ? { kind: 'live' } : { kind: 'theirs', step: 'live' };
    flip = false;
    newSnap();
    playId = RETURN_PLAY_ID[p.spec.kind];
    if (defending()) takeDefender(nearestDefenderToBall(curr));
    onSnapped();
    if (!watching) hud.setHint(ours ? 'Run it back' : 'Bring him down · tap a man to play him');
  }

  /** The resolved base config (the clock's rules), once. */
  function cfg0Of(): ReturnType<typeof resolveConfig> { return (cfg0Memo ??= resolveConfig(base)); }
  /** A result's detail with what the clock did before the next snap (a timeout, the end of a quarter). */
  function withClockNote(detail: string): string {
    const w = clockNoteWords(game.clockNote, [home.abbreviation, away.abbreviation]);
    return w ? (detail ? `${detail} · ${w}` : w) : detail;
  }

  /**
   * A league snap's whistle (`LeagueGame.whistle`): the game is the run's after its step (taken before the snap was
   * drawn); the snap's record comes back for the banner, its try and kicks in `lgAfter`.
   */
  function finishLeaguePlay(state: PlayState): { record: PlayRecord; pat: LeagueKick | null } {
    if (lgMine) return finishYourLeaguePlay(lgMine, state);
    lgPlay = null;
    const w = lg!.whistle();
    frames.push(state);
    frames.close(w.row);
    const before = game;
    game = lg!.state();
    // Take over pressed while this snap was drawn: yours start now.
    if (lgTakeOver) {
      lgTakeOver = false;
      watching = false;
    }
    const M = opts.milestones;
    if (M) {
      const hits = snapMilestones(M.start, before.box, game.box, mileSeen);
      mileSeen.push(...hits);
      mileNow = pickMilestone(hits, M.followed);
    }
    lgAfter = w.after;
    return { record: w.record ?? { offense: np.offense, playId, outcome: 'continue', yards: 0, headline: '', detail: '' }, pat: leagueKicks() ? w.pat() : null };
  }
  // A league snap's try and kicks after it, in words for its banner.
  let lgAfter = '';

  /**
   * A league snap you played, over: its step is taken through the stepper's live path with the inputs you gave, tick
   * by tick, and your try (`LeagueGame.playYours`); its row is the snap you played. The game is the run's after it.
   */
  function finishYourLeaguePlay(l: YourLineup, state: PlayState): { record: PlayRecord; pat: LeagueKick | null } {
    const g = lg!, before = game;
    lgMine = null;
    if (np.offense === 0 && !np.config.clockPlays.call) sawYours(state);
    // The quarter report counts the scrimmage snaps you played, by the quarter they were in.
    if (game.clock) {
      const after = applyPlay(game.series, state, cfg(), tape);
      const note = np.offense === 0 ? coachNote(tape, coachIn, cfg().moves, COACH) : null;
      qrTally = addSnap(qrTally, { quarter: game.clock.quarter, side: np.offense === 0 ? 'offense' : 'defense', play: state, events: tape, outcome: after.last?.outcome ?? 'continue', yards: after.last?.yards ?? 0, note, ...theyDid(), ruling: houseRuling(after.last, cfg()) });
    }
    const r = g.playYours(l, taken.all, state, lgTry, lgPick);
    let records: PlayRecord[];
    if (isRefused(r)) {
      // Not expected (the screen sends what the step takes): the sim's snap stands in for it, and you're told.
      console.warn('league step refused your snap', r.refused);
      callout(r.refused);
      records = g.step()?.records ?? [];
      frames.drop();
    } else {
      if (!r.matched) console.warn('the league step\'s row is not the snap the screen ran');
      records = r.records;
      // Your frames are kept under its row only when the row is the snap you played (else it replays from the row).
      frames.push(state);
      frames.close(r.matched ? r.row : null);
    }
    game = g.state();
    const M = opts.milestones;
    if (M) {
      const hits = snapMilestones(M.start, before.box, game.box, mileSeen);
      mileSeen.push(...hits);
      mileNow = pickMilestone(hits, M.followed);
    }
    const [snap, ...rest] = records;
    lgAfter = rest.filter((x) => x.playId !== 'kickoff').map((x) => x.headline).join(' · ');
    return { record: snap ?? { offense: np.offense, playId, outcome: 'continue', yards: 0, headline: '', detail: '' }, pat: isRefused(r) ? null : r.pat };
  }

  /** Chains, score, possessions: the game moves on; the play's record comes back for the banner. */
  function finishPlay(state: PlayState): PlayRecord {
    if (lg && lgTaken) {
      const r = lgTaken.record;
      lgTaken = null;
      return r;
    }
    if (lg) {
      const r = finishLeaguePlay(state);
      if (r.pat && leagueKicks()) holdLeaguePat(r.pat);
      return r.record;
    }
    if (returning) {
      const r = finishReturn(returning.punt, returning.np, state, tape, base, F, lineups, liveLog ?? undefined);
      returning = null;
      frames.push(state);
      frames.close(r.row);
      game = r.game;
      return r.record;
    }
    const res = finishGamePlay(game, state, playId, cfg(), F, { events: tape, onField: np.onField });
    // The quarter report counts the scrimmage snaps you played (not watched, simmed or a try), by the quarter they were in.
    if (game.clock && !watching && !game.try && !tut && !repRun) {
      const last = res.record;
      const note = np.offense === 0 ? coachNote(tape, coachIn, cfg().moves, COACH) : null;
      qrTally = addSnap(qrTally, { quarter: game.clock.quarter, side: np.offense === 0 ? 'offense' : 'defense', play: state, events: tape, outcome: last.outcome, yards: last.yards, note, ...theyDid(), ruling: houseRuling(applyPlay(game.series, state, cfg(), tape).last, cfg()) });
    }
    const row = liveLog?.snap(game, np, playId, state, tape, res.game, game.try ? 'twoPoint' : 'scrimmage');
    frames.push(state);
    frames.close(row ?? null);
    // Milestones reached on this snap (counted from careers and this game's box): the one caption it gets, if any.
    const M = opts.milestones;
    if (M && !repRun && !tut) {
      const hits = snapMilestones(M.start, game.box, res.game.box, mileSeen);
      mileSeen.push(...hits);
      mileNow = pickMilestone(hits, M.followed);
    }
    if (np.offense === 0 && !watching && !game.try && !tut && !repRun && !np.config.clockPlays.call) sawYours(state);
    game = res.game;
    return res.record;
  }

  /** After a whistle: has its ending been seen, so a tap or key may go on (`endingSeen`: first downs included)? */
  function endSeen(now = performance.now()): boolean {
    // Under a replay it has been: the clip still playing is the replay's.
    return whistledAt === null || !!replayer?.drawing || endingSeen({ sinceMs: now - whistledAt, speed: speed(), clipLeftS: field.endingLeftS() }, F);
  }

  function goOn(): void {
    if (repRun) return nextRep();
    if (stage.kind !== 'result' && !(stage.kind === 'theirs' && stage.step === 'result')) return;
    hud.hideBanner();
    if (tut) {
      venue.stadium.cheer(0);
      const nx = nextLesson(tut.config, lessonIx, !missed);
      if (nx === 'done') return showReady();
      lessonIx = nx;
      stage = { kind: 'call' };
      return enter(stage);
    }
    if (lgPat) return showLeaguePat(lgPat, goAhead);
    goAhead();
  }
  /** On from a result: the next call, or the end. */
  function goAhead(): void {
    stage = advance(stage, { type: 'continue', next: nextOf(game) });
    if (cheerUntil === 0) venue.stadium.cheer(0);
    afterWhistle = true;
    enter(stage);
    afterWhistle = false;
  }

  function skipDrive(): void {
    if (stage.kind !== 'theirs' || repRun) return;
    if (lg) return leagueSim();
    const r = simTheirDrive(game, base, F, lineups, liveLog ?? undefined, ai, yourCaller, kicking() ? { ...ENGINE_FOURTH, layers: kickLayers() } : null, simLayers());
    game = r.game;
    const last = r.records[r.records.length - 1];
    const yards = r.records.reduce((n, p) => n + p.yards, 0);
    hud.showBanner(`${away.abbreviation} drive: ${last?.headline ?? 'over'}`, withClockNote(`${r.records.length} plays, ${Math.round(yards)} yards`), last?.outcome === 'touchdown' ? 'bad' : 'plain', F.resultHoldMs);
    stage = advance(stage, { type: 'skipped', next: nextOf(game) });
    enter(stage);
  }

  /** The tutorial's end card: on to the main menu, or Again (the lessons from the top). */
  function showReady(): void {
    if (!tut) return;
    const W = tut.config.words;
    stage = { kind: 'final' };
    lessonHint = '';
    tut.onFinish();
    hud.setHint('');
    hud.controls(
      el('div', { className: 'final' }, [
        el('div', { className: 'final-head', text: W.ready }),
        el('div', { className: 'final-line', text: W.readyLine }),
        el('div', { className: 'final-actions' }, [
          el('button', { text: W.play, onClick: () => endTutorial('play') }),
          el('button', {
            className: 'ghost',
            text: W.again,
            onClick: () => {
              lessonIx = 0;
              missed = false;
              cardsSeen.clear();
              enter({ kind: 'call' });
            },
          }),
        ]),
      ]),
    );
  }

  /** Skip in the tutorial: a choice over the held game (src/game/tutorial.ts afterSkip). */
  function openSkip(): void {
    if (!tut) return;
    if (sheetAt !== null) return closeSheet();
    const W = tut.config.words;
    // Skip over a lesson's card: the card goes, as a tap on it would have it.
    if (hud.thumbsOpen) closeCard();
    blur();
    sheetAt = hold();
    const pick = (choice: SkipChoice) => () => {
      closeSheet();
      // A kick on the screen goes first, struck or not.
      kickLeaving = true;
      if (kick.active) kick.settle();
      kickLeaving = false;
      const to = afterSkip(tut.config, lessonIx, choice);
      if (to.go === 'menu') return endTutorial('menu');
      hud.hideBanner();
      venue.stadium.cheer(0);
      missed = false;
      if (to.go === 'ready') return showReady();
      lessonIx = to.i;
      stage = { kind: 'call' };
      enter(stage);
    };
    hud.showSheet(W.skipTitle, [
      el('div', { className: 'skip-choices' }, [
        el('button', { className: 'skip-drill', text: W.skipDrill, onClick: pick('drill') }),
        el('button', { className: 'ghost skip-all', text: W.skipAll, onClick: pick('all') }),
        el('button', { className: 'ghost skip-stay', text: W.skipStay, onClick: () => closeSheet() }),
      ]),
    ], closeSheet);
  }

  function endTutorial(then: 'play' | 'menu'): void {
    kickLeaving = true;
    stop();
    tut?.onDone(then);
  }

  function showFinal(): void {
    if (opts.finalCard) {
      hud.hideBanner();
      hud.controls(opts.finalCard(game, () => { game = newGame(opts.seed ?? randomSeed(), base, F.clocked, !!opts.leagueRules); looks = { seed: -1, n: 0 }; qrTally = {}; qrShown = 0; credited = false; enter({ kind: 'call' }); }, () => quit()));
      return;
    }
    const [a, b] = game.series.score;
    const line = a > b ? 'You win' : a < b ? `The ${away.nickname} win` : 'Tie game';
    const side = (t: TeamSpec, key: string, won: boolean): HTMLElement => {
      const logo = el('span', { className: 'final-logo' });
      logo.appendChild(mount(drawLogo(t, key)));
      return el('span', { className: `final-team${won ? ' won' : ''}` }, [logo, el('span', { className: 'final-abbr', text: t.abbreviation })]);
    };
    hud.hideBanner();
    hud.controls(
      el('div', { className: `final ${a > b ? 'good' : a < b ? 'bad' : 'plain'}` }, [
        el('div', { className: 'final-head', text: 'Final' }),
        el('div', { className: 'final-board' }, [
          side(home, 'final-home', a > b),
          el('span', { className: 'final-score', text: `${a}` }),
          el('span', { className: 'final-dash', text: '–' }),
          el('span', { className: 'final-score', text: `${b}` }),
          side(away, 'final-away', b > a),
        ]),
        el('div', { className: 'final-line', text: line }),
        el('div', { className: 'final-actions' }, [
          ...(lg ? [] : [el('button', {
            text: 'Play again',
            onClick: () => {
              game = newGame(randomSeed(), base, F.clocked, !!opts.leagueRules);
              qrTally = {};
              qrShown = 0;
              credited = false;
              yourPlays = C.hintPlays;
              enter({ kind: 'call' });
            },
          })]),
          el('button', { className: 'ghost', text: 'Menu', onClick: () => quit() }),
        ]),
        ...topPlayButton(showFinal),
      ]),
    );
  }

  // --- the clock ----------------------------------------------------------------------------------------------------
  /**
   * The throw coming within the wind-up, when the engine throws for the passer (a watched game, or their ball): the
   * engine stepped ahead with nothing pressed, or a watched league snap's recording. Your own throw is your tap: null.
   * `pressed`: something reached the engine this tick, so what was worked out ahead may no longer hold. Otherwise the
   * state kept ahead moves on one step a tick (one engine step, not the whole reach again).
   */
  let ahead: { state: PlayState; tick: number } | null = null;
  function comingThrow(pressed: boolean): { atMs: number; target: { x: number; y: number } } | null {
    if (opts.drill || (yours() && !watching) || curr.phase !== 'live' || curr.call.type !== 'pass' || curr.ball.status !== 'held' || curr.ball.carrierId === null || curr.yac) {
      ahead = null;
      return null;
    }
    const c = cfg(), reach = Math.ceil((DEFAULT_MOTION_PICK.throwReadyS * 1000) / c.sim.tickMs) + 1;
    if (lg && !lgMine) return throwWithin(curr, reach, (_s, k) => lgPlay?.peek(k) ?? null);
    if (!pressed && throwDue && throwDue.atMs > curr.timeMs) return throwDue;
    const on = (st: PlayState): PlayState => {
      const n = step(st, [], c);
      ahead = { state: n, tick: n.tick };
      return n;
    };
    if (!pressed && ahead && ahead.tick === curr.tick + reach - 1) return throwWithin(ahead.state, 1, on);
    return throwWithin(curr, reach, on);
  }

  function tick(now: number): void {
    if (mouseSteer) sendSteer();
    // A watched league snap is its row played back (`SnapPlayback`): the replay's next state, held at tick 1 until the
    // snap shows; nothing pressed reaches it. A league snap you play steps the engine here, as any snap you play.
    let played: PlayState | null = null;
    if (lgTryOpen) return;
    if (lg && !lgMine) {
      const shown = pending.some((i) => i.type === 'snap');
      pending = [];
      played = lgPlay ? lgPlay.next(shown) : null;
      if (!played) return;
    }
    // A lesson on defense: their pass goes when it is due.
    const thrown = tut && defending() ? theirLessonThrow(lesson(), curr) : null;
    if (thrown && !pending.some((i) => i.type === 'throw')) pending.push(thrown);
    // The learned drill: whoever you aren't presses his own, taken down with yours.
    // (A mind's orders for a man without the ball are the engine's to read, not a person's presses: no book below is kept of a learned rep.)
    if (learned) pending = learned.inputs(curr, pending) as PlayerInput[];
    const wasPre = curr.phase === 'presnap';
    // A state set outside a step (a call, a presnap input) is a drawn frame too.
    frames.push(curr);
    prev = curr;
    prevV = currV;
    lead = null;
    // (Minds' orders come every look and press nothing: counting them would work the coming throw out again each tick.)
    const pressed = pending.length > 0 && !learned;
    liveLog?.inputs(curr.tick, pending);
    // Their film of you: the same inputs, on every snap of yours in any game.
    if (yours() && !watching && !learned && curr.phase !== 'resolved') filmed.add(curr.tick, pending);
    // Your league snap: every input at the tick the engine took it, for the step to run the snap again from them.
    if (lgMine && curr.phase !== 'resolved') taken.add(curr.tick, pending);
    curr = played ?? step(curr, pending, cfg());
    frames.push(curr);
    if (yours() && !watching && !tut && !repRun && lookedOff(prev, curr, cfg())) hud.pop(TIPS.lookedOff, 'good', MV.calloutMs);
    if (!watching && !tut && !repRun && (yours() || defending())) tips.used(tipsUsed(pending, prev, curr, cfg(), yours() ? 'offense' : 'defense'));
    field.fx?.hear(curr.events);
    pending = [];
    tape.push(...curr.events);
    if (yours() && !watching && curr.phase === 'live') mikeNow = mikeCall(curr) ?? mikeNow;
    stamina.tick(prev, curr, cfg());
    energy.tick(prev, curr, cfg());
    const pump = yours() && !watching ? curr.events.find((e) => e.type === 'pumpFake') : undefined;
    if (pump?.type === 'pumpFake') callout(pump.bit.length ? PUMP.words.bit : PUMP.words.cold);
    if (drillSession && curr.events.length > 0) drillScore(curr.events);
    // The coaching note's facts: your carrier's moves (with how soon his man would reach him), your release, the arrival.
    if ((yours() || tut) && !watching && curr.events.length > 0) coachIn.push(...coachFacts(prev, curr, cfg(), openTrack, prev.yac?.carrierId ?? curr.yac?.carrierId ?? null));
    if (curr.events.some((e) => e.type === 'throw' || e.type === 'scramble')) attempted = true;
    if (curr.events.length > 0) {
      const heard = { bigPlayYds: F.bigPlayYds, speed: speed(), yours: yours() || defending() };
      if (feelOn(nextGame, 'feel-sound')) feelSound.tick(prev, curr, heard, crowdHome() === np.offense, (at) => field.screenAt(venue.camera, at, 2, 2).x - 1);
      else sound.play(cuesFor(curr.events, heard, C.sound));
    }
    // A star's rule decided it (next gameplay): said first, so a word about your own move or stumble this tick takes its place.
    if (curr.events.length > 0) {
      const star = starCallout(curr.events, watching ? null : defending() ? 'defense' : 'offense');
      // Oklahoma Run pops its own words with the points for a broken tackle (`drillScore`).
      if (star && !(drillRun && star.tone === 'good')) hud.pop(star.text, star.tone, MV.calloutMs);
    }
    // Your carrier's move met its man (or, watching, any carrier's: the AI makes moves too): the word pops over the play.
    if ((yours() || watching) && curr.events.length > 0) {
      const tripped = stumbleCallout(curr.events, prev.yac?.carrierId ?? null) ?? freezeCallout(curr.events, curr.yac?.carrierId ?? null);
      if (tripped) hud.pop(tripped.text, tripped.tone, MV.calloutMs);
      const said = tripped ? null : chainWord(curr.events, curr.yac?.carrierId ?? null, moveCallout(curr.events, curr.yac?.carrierId ?? null, MV));
      // Oklahoma Run pops its own words with the points for a beat (`drillScore`); a move that was held still says so.
      if (said && !(drillRun && said.tone === 'good')) hud.pop(drillRun ? OKLAHOMA.words.held : said.text, said.tone, MV.calloutMs);
    }
    // Big hits and vibration (./feel_impact.ts): your snaps, and watched ones at normal speed.
    if (watching ? speed() <= 1 : yours() || defending()) {
      const youId = watching ? null : defending() ? curr.human?.id ?? humanId : prev.yac?.carrierId ?? (prev.ball.status === 'held' ? prev.ball.carrierId : qbOf()?.id ?? null);
      feel.tick(prev, curr.events, { impact: feelOn(nextGame, 'feel-impact'), haptics: feelOn(nextGame, 'feel-haptics'), youId });
    }
    // The catch itself (feature `ct`): a toe tap, a ball jarred loose, a tip.
    const caughtWord = curr.events.length > 0 ? catchCallout(curr.events, yours()) : null;
    if (caughtWord) hud.pop(caughtWord.text, caughtWord.tone, MV.calloutMs);
    // Tackling (next gameplay, src/game/next/tk.ts): a wrap you can fight, a hit, the ball out. A move's or a stumble's own word comes first.
    const spoken = (yours() || watching) && !!(stumbleCallout(curr.events, prev.yac?.carrierId ?? null) ?? moveCallout(curr.events, curr.yac?.carrierId ?? null, MV));
    if (!drillRun && curr.events.length > 0 && !spoken) {
      const word = tkCallout(prev, curr, { yours: yours() && !watching, defending: defending() }, tkTold, canMove(curr, cfg(), 'truck') || canMove(curr, cfg(), 'spin'));
      if (word) hud.pop(word.text, word.tone, MV.calloutMs);
      if (word?.hint) tkTold = { ...tkTold, [word.hint]: tkTold[word.hint] + 1 };
    }
    if (defending()) {
      humanId = curr.human?.id ?? humanId;
      const said = curr.events.length > 0 ? (duCallout(curr.events, prev.human?.id ?? humanId, DU) ?? calloutFor(curr.events, prev.human?.id ?? humanId, D)) : null;
      if (duOn() && !tut && curr.events.some((e) => e.type === 'engage' && e.rusherId === humanId) && duBlocks < DU.hint.times) {
        duBlocks++;
        hud.setHint(touchFirst ? DU.hint.touch : DU.hint.keys);
      }
      if (said && DU.pops.includes(said)) hud.pop(said, 'good', DU.popMs);
      else if (said) callout(said);
    }
    if (wasPre && curr.phase !== 'presnap') {
      snappedAt = performance.now();
      onSnapped();
      if (duOn() && canGetOff(curr, cfg()) && !canGo()) callout(DU.words.guessed);
    }
    // Tutorial: the lesson card steps aside once someone carries the ball (it would cover the tacklers he's reading); before
    // that (a pass lesson's drop and routes) it stays, so its words are there while you read them.
    if (tut) hud.root.classList.toggle('live', curr.phase === 'live' && !!curr.yac);
    // While the ball is live everything but the clock fades near transparent and the controls you aren't touching dim
    // (src/game/hud_fade.ts; J, 2026-12-06); all back at the whistle.
    hud.snapFade(snapFaded(curr.phase));
    if (curr.events.some((e) => e.type === 'throw')) hud.setHint(yours() && !watching && curr.ball.status === 'inFlight' ? placementWords(curr.ball.place) : '');
    else if (prev.ball.status === 'inFlight' && prev.ball.place && curr.ball.status !== 'inFlight') hud.setHint('');
    if (tut && curr.events.some((e) => e.type === 'throw')) lessonHint = '';
    // A carry starts (the handoff or the catch): the moves hint, for your first few carries.
    if (tut && curr.events.some((e) => e.type === 'move' && e.outcome === 'beat')) juked = true;
    if (tut && thrownFrom === null && curr.events.some((e) => e.type === 'throw')) { const qb = qbOf(); thrownFrom = qb ? curr.losY - qb.pos.y : null; }
    if (!prev.yac && curr.yac && tut) {
      const ch = lesson()?.carryHint;
      if (ch) hud.setHint(say(ch), true);
    } else if (!prev.yac && curr.yac && yours() && !watching && curr.phase === 'live') {
      if (carries < MV.hintCarries && !(tipsOn && tips.knew('move'))) hud.setHint(touchFirst ? sideWords(MV.hint.touch, controlsSide) : MV.hint.keys);
      else hud.setHint(''); // the line's hint ("tap to pitch it") is over once he has the ball
      carries++;
    }
    const only = lesson()?.onlyDot ?? null;
    const all = yours() ? catchDots(curr, cfg(), K.dots) : [];
    openTrack = trackOpen(openTrack, all, curr.timeMs);
    // A lesson with one target: only his dot shows, lit full (the glowing dot).
    const next = only ? all.filter((d) => d.receiverId === only).map((d) => ({ ...d, open: 1 })) : all;
    dots = { prev: dots.curr.length > 0 ? dots.curr : next, curr: next };
    reads = readsOn({ on: nextHas(nextGame, 'rd'), yours: yours(), watching, lesson: !!tut }) ? readPlay(reads, curr, cfg(), next) : NO_READS;
    if (snapThrow && curr.phase === 'live') {
      const qb = qbOf();
      if (qb) {
        const t = throwFor(snapThrow.spot, qb.pos, snapThrow.style, dots.curr, snapRule());
        pending.push(t);
      }
      snapThrow = null;
    }
    currV = undrawn.add(viewOf(curr, cfg()));
    throwDue = comingThrow(pressed);
    // Oklahoma Run: a long run near the drawn field's end moves the drawing on (yard lines repeat: the turf looks the
    // same); last frame's view and the camera move with it, so nothing on the screen jumps.
    if (drillRun && drillShift !== null && curr.phase === 'live') {
      const c = curr.yac ? curr.disks.find((d) => d.id === curr.yac?.carrierId) : null;
      const next = carryShift(drillShift, c ? c.pos.y : null);
      if (next !== drillShift) {
        const moved = next - drillShift;
        field.shiftDrawn(moved);
        drillShift = next;
        currV = { ...viewOf(curr, cfg()), events: currV.events };
        prevV = viewOf(prev, cfg());
        // The camera moves on with the drawing, exactly: no cut, no pan.
        const along = (y: number) => toWorld({ x: 0, y }, 0, np.offense, size, yardM).z;
        const dz = along(moved) - along(0);
        drillRigZ += dz;
        if (ballTrim.cam) ballTrim = { ...ballTrim, cam: { ...ballTrim.cam, z: ballTrim.cam.z - dz } };
        if (fixedHeld) fixedHeld = { ...fixedHeld, look: { ...fixedHeld.look, z: fixedHeld.look.z - dz } };
      }
    }
    if (stage.kind === 'theirs' && curr.phase === 'presnap' && coverage.length > 0) coverage = coverageLines(curr, cfg(), C.defense.marks);
    refreshAction();
    if (curr.phase === 'resolved' && whistledAt === null) onWhistle(now);
  }

  /** A carrier move picked by gesture or key: queued for the next tick if one can start now. */
  function queueMove(pick: { move: Parameters<typeof moveInput>[2]['move']; dir?: -1 | 1 }): void {
    if (!yours() || pending.some((i) => i.type === 'move')) return;
    // The press, for the coaching note (a truck asked for after he already had you never reaches the engine).
    if (curr.yac && curr.phase === 'live') coachIn.push({ kind: 'press', move: pick.move, timeMs: curr.timeMs, ready: canMove(curr, cfg(), pick.move) });
    const input = moveInput(curr, cfg(), pick, yawNow());
    if (input) {
      pending.push(input);
      // Light the pad's arm for it, whichever way it came (a flick, the stick or a key).
      const arm = input.type === 'move' ? padArmOf(input.move, pick.dir ?? 1) : null;
      if (arm) padLast = { arm, at: performance.now() };
    }
  }

  function update(now: number): void {
    // The stick in the pocket: held past the rim he tucks it; once he's a runner (that, or across the line) it steers him.
    if (pocket && !curr.yac) pocketIn(pocketTick(pocket, now));
    else if (pocket) {
      pocket = null;
      if (thumb) sendSteer();
    }
    // The stick's moves that come from waiting: a truck's double window, a slide.
    {
      const r = stickTick(stick, now, MV.stick);
      stick = r.state;
      stickMoves(r.moves);
    }
    if (lateralTaps && now - lateralTaps.at > T.multiTapMs) {
      const id = pitchTo(pitchNow(), lateralTaps.count);
      if (id) pending.push({ type: 'lateral', receiverId: id });
      lateralTaps = null;
    }
    // Oklahoma Run: the rep snaps itself once he's set; after a whistle, he gets up and the next rep lines up.
    if (drillRun && !paused() && !devPaused) {
      if (drillSnapAt !== null && now >= drillSnapAt && stage.kind === 'presnap') {
        drillSnapAt = null;
        snapNow();
      }
      if (whistledAt !== null && stage.kind === 'result' && now - whistledAt >= OKLAHOMA.getUpMs) nextRep();
    }
    if (learned && !paused() && !devPaused) {
      if (learnedSnapAt !== null && now >= learnedSnapAt && stage.kind === 'presnap') { learnedSnapAt = null; snapNow(); }
      if (whistledAt !== null && curr.phase === 'resolved' && now - whistledAt >= learned.resultMs / learned.speed()) nextRep();
      // They practice while nothing is moving.
      if (curr.phase !== 'live') learned.idle();
    }
    if ((stage.kind === 'theirs' && stage.step === 'presnap' || (watching && stage.kind === 'presnap')) && theirSnapAt !== null && now >= theirSnapAt) {
      theirSnapAt = null;
      snapNow();
    }
    // A count under way, or a finger on the d-pad, holds the result up for the next press.
    if (replayer?.showing) replayer.tick(now, 0, true, topPress.size === 0);
    else if (replayer?.busy && whistledAt !== null && !devPaused) {
      // It neither starts nor ends under a count or a finger on the d-pad: the hurry-up comes first.
      if (replayer.tick(now, now - whistledAt, endSeen(now), !rushCounting(rushes, now, AW) && padTouches.size === 0)) goOn();
    } else if (whistledAt !== null && !devPaused && !repRun && !rushCounting(rushes, now, AW) && !(stage.kind === 'result' && padTouches.size > 0) && (stage.kind === 'result' || (stage.kind === 'theirs' && stage.step === 'result'))) {
      if (mayGoOn({ sinceMs: now - whistledAt, speed: speed(), clipLeftS: field.endingLeftS(), tapped: false, holdMs: tut ? tut.config.verdictMs : F.resultHoldMs }, F)) goOn();
    }
    if (pickerAt && now >= pickerAt.at) {
      const ease = pickerAt.easeMs;
      pickerAt = null;
      if (watching && (stage.kind === 'presnap' || (stage.kind === 'theirs' && stage.step === 'presnap'))) watchControls(false, ease);
      else if (stage.kind === 'call' && !watching) showPicker(ease);
      else if (stage.kind === 'theirs' && stage.step === 'call' && !watching) showDefensePicker(ease);
    }
    if (cheerUntil && now > cheerUntil) {
      cheerUntil = 0;
      venue.stadium.cheer(0);
    }
  }

  const running = () => stage.kind === 'presnap' || stage.kind === 'live' || stage.kind === 'result' || stage.kind === 'theirs';
  const speed = () => (stage.kind === 'theirs' ? F.theirSpeed : 1) * gameSpeed * (learned?.speed() ?? 1);

  /** The run guide's hole dots (A9): your run, before the snap, at the play's designed hole (`RunPlayDef.hole`). */
  function runHolesNow(): RunHoleDot[] {
    // An option play shows the hole of the run it may become, a reverse the one the ball ends up at (src/game/next/pb_screen.ts).
    const c = guidedRun(curr, cfg());
    if (!yours() || curr.phase !== 'presnap' || !c) return [];
    const def = runDefOf(cfg(), c.runId);
    return def && !drillRun && !learned ? runHoleDots({ losY: curr.losY, spotX: curr.spotX, dir: c.dir, hole: def.hole }, guideOpacity('run', difficulty.run)) : [];
  }

  /** The team the crowd roots for, as the screen counts them (you are 0): yours, unless you are the visitors. */
  const crowdHome = (): 0 | 1 => (lg?.seat === 1 ? 1 : 0);

  /** Game-day sound for a kick that is only a banner (no snap is drawn). */
  function hearKick(record: PlayRecord | undefined): void {
    if (!feelOn(nextGame, 'feel-sound')) return;
    const h = kickHeard(record, crowdHome());
    if (h.kick) feelSound.kick(h.reaction);
  }

  /** Game-day sound, once a frame: what the crowd sees now (`src/game/feel/crowd.ts`); null = off. */
  function hearCrowd(dtS: number): void {
    if (!feelOn(nextGame, 'feel-sound')) {
      // Switched off while the stand was up: it sits down again.
      if (feelSound.standing > 0 && !cheerUntil) venue.stadium.cheer(0);
      return feelSound.off();
    }
    const s = game.series.score, k = game.clock, home0 = crowdHome();
    const air = curr.ball.status === 'inFlight' && !curr.ball.lateral ? curr.ball.to.y - curr.losY : null;
    const runner = curr.yac ? curr.disks.find((d) => d.id === curr.yac?.carrierId) : undefined;
    feelSound.frame(dtS * 1000, {
      atTheLine: !paused() && !drillRun && !tut && (curr.phase === 'live' || (curr.phase === 'presnap' && (stage.kind === 'presnap' || (stage.kind === 'theirs' && stage.step === 'presnap')))),
      live: curr.phase === 'live' && !paused(),
      homeBall: np.offense === home0,
      situation: curr.situation,
      lead: s[home0] - s[home0 === 0 ? 1 : 0],
      secondsLeft: k && k.quarter >= cfg0Of().clock.quarters ? k.secondsLeft : null,
      airYds: air,
      runYds: runner ? runner.pos.y - curr.losY : null,
    }, np, yours(), curr.playId);
    // The stand is up as it sounds (lessons and reps keep their own cheer).
    if (!tut && !repRun) venue.stadium.cheer(feelSound.standing);
  }

  function draw(dtS: number, alpha: number): void {
    framesDrawn++;
    const { w, h } = viewport();
    venue.resize(w, h);
    if (replayer?.draw(paused() ? 0 : dtS / gameSpeed, w, h)) return drawReplayControls();
    const routeView = stage.kind === 'call' || curr.phase === 'presnap' || snapMs !== null ? routes : [];
    const learnedMarks = learned?.marks ? learned.marks(curr).map((points, i) => ({ id: `learned:${i}`, points })) : [];
    if (curr.phase === 'presnap') { const line = drillRun || learned ? [] : runArrow(curr, cfg()); runMark = line.length > 1 ? [{ id: RUN_MARK, points: line, head: true }] : []; }
    const shown = marksShown({ phase: curr.phase, yours: yours(), callType: curr.call.type, qbHolds: qbHolds(), carrying: !!curr.yac, picking: stage.kind === 'call' });
    const aim = demoAimNow() ?? aimTarget();
    const defMarks = stage.kind === 'theirs' && curr.phase === 'presnap' ? coverage : [];
    // Protection called at the line (`next.ps`): drawn until the snap.
    const lineShown = shown.routes && stage.kind === 'presnap' ? protectionMarks(curr, LC) : [];
    // What this frame blends from: the last tick's view, or after an early tick where he was drawn then.
    const from = lead?.view ?? prevV;
    // Held on a big hit, the figures stand exactly as last drawn.
    if (!feel.holding) field.frame(from, currV, alpha, dtS, {
      routes: learnedMarks.length ? learnedMarks : shown.routes ? [...routeView, ...lineShown, ...runMark] : defMarks,
      // (A learned drill's lines stay up after the snap.)
      snapMs: learnedMarks.length ? null : snapMs,
      dots: blendDots(lead?.dots ?? dots.prev, dots.curr, alpha),
      // The pass target discs fade with your passing game level (on your pass only; the AI's are never guided).
      guide: yours() ? guideOpacity('pass', difficulty.pass) : 1,
      // The run guide's dots at the hole, only where no run arrow is drawn: the arrow goes through the same hole.
      holes: runMark.length ? [] : runHolesNow(),
      snappedId: aim?.dot?.receiverId ?? null,
      aim: aim?.spot ?? null,
      landing: curr.ball.status === 'inFlight' && !curr.loose && curr.phase === 'live' ? curr.ball.to : null,
      tints: defMarks.length > 0 || lineShown.length > 0 || runMark.length > 0 ? { ...tints, [RUN_MARK]: DEFAULT_DIAGRAM.colors.run, ...Object.fromEntries([...defMarks, ...lineShown].map((l) => [l.id, l.color])) } : tints,
      throwDue,
      selectedId,
      // Oklahoma Run: the back has his ring from the line-up (the engine's QB holds the ball until the snap).
      carrierId: defending() && curr.phase !== 'resolved' ? humanId : shown.carrierRing && curr.yac ? curr.yac.carrierId : drillRun && curr.phase === 'presnap' ? currV.ball.carrierId : null,
      showTints: shown.tints,
      camera: venue.camera.position,
      lens: { fovDeg: venue.camera.fov, device: venue.device },
      // A move's clip starts from the newest tick's start: after an early tick it does not wait for the picture's clock to get there.
      move: moveShown(curr, prevV.timeMs + (currV.timeMs - prevV.timeMs) * alpha),
      cue: cueNow(),
      pump: pumpShown(curr, prevV.timeMs + (currV.timeMs - prevV.timeMs) * alpha),
      moveEnergy: yours() && !watching && !tut ? moveEnergy(curr, cfg()) : null,
      reads: reads === NO_READS ? null : readsShown(reads, curr.yac?.carrierId ?? null, guideOpacity(axisOfPlay(curr.call.type), difficulty[axisOfPlay(curr.call.type)]), cueNow()?.defenderId ?? null),
      marks: marksNow(),
    });
    undrawn.clear();
    // The camera: 3d_engine's broadcast rig, framed by J's rule (src/game/camera.ts); a cut when the ball changes hands.
    if (rigOffense !== np.offense) {
      rig.snap();
      ballTrim = NO_OFFSET;
      rigOffense = np.offense;
    }
    const lessonNow = lesson();
    // The camera stays on the plain clock: until an early tick's time is paid it frames what it would have framed.
    const seen: CamSees = lead && acc < 0 ? lead.cam : { state: curr, view: currV, prev: prevV, dots: dots.curr };
    // Oklahoma Run frames the back and the men near him, not the whole field of waiting rows (`cameraView`).
    const framing = {
      view: drillRun ? cameraView(seen.view) : seen.view, prev: drillRun ? cameraView(seen.prev) : seen.prev, offense: np.offense, routePoints: seen.state.call.type === 'pass' ? routes.flatMap((r) => r.points) : [], ballTarget: seen.state.ball.status === 'inFlight' ? seen.state.ball.to : null, size, yardM, tickMs: cfg().sim.tickMs,
      ...(stage.kind === 'theirs' ? { defense: { you: youPos(seen.state) } } : {}),
      // Your pass before the throw: the catch dots stay on the screen (every mode, the tutorial too).
      ...(yours() && seen.dots.length ? { catchPoints: seen.dots.map((d) => d.at) } : {}),
      // A lesson: its players, fitted between the card and the controls.
      ...(lessonNow ? { keep: lessonKeep(lessonNow, seen.view), band: freeBand(h) } : {}),
    };
    // The framing under the player's camera (the presets and Auto leave J's shot as it is; its distance comes below).
    const moded = withCameraMode(cameraInput(framing, CAM, w / Math.max(1, h)), camModeNow() === 'fixed' ? 'auto' : camModeNow() as CameraMode, framing, CAM);
    // The ball in the middle of the screen behind the play (src/game/camera.ts `aimShot`; `ballTrim` closes the loop on
    // where the moving rig really looked last frame); held sideways on the sideline shot, your carry placed across.
    const carryFit = stage.kind !== 'theirs' && !!seen.state.yac;
    const shotIn = aimShot(moded, framing, CAM, ballTrim, carryFit);
    rigCfg.behind['ahead'] = shotIn.ahead;
    rigCfg.frame['tight'] = shotIn.frameTight ?? rigTight;
    // Oklahoma Run on a wide screen: the strip it frames is across the width, so it holds more ground there.
    if (drillRun && w >= h) rigCfg.frame['tight'] = Math.max(rigCfg.frame['tight']!, OKLAHOMA.landscapeTightM);
    rigCfg.frame['margin'] = shotIn.margin ?? rigMargin;
    // Closer and lower behind a carrier (src/game/config.ts `carry`); the rig eases the move.
    if (shotIn.behind) {
      rigCfg.behind['back'] = shotIn.behind.back;
      rigCfg.behind['height'] = shotIn.behind.height;
    }
    const carrier = shotIn.behind && seen.state.yac ? np.onField[seen.state.yac.carrierId] : undefined;
    if ((carrier?.id ?? null) !== faceCamId) {
      faceCamId = carrier?.id ?? null;
      const face = carrier ? facePortrait(carrier.id, 'thumb', { helmet: true }) : null;
      // The portrait only when he has one (a franchise player); it shows once drawn (CSS), so the chip never holds an empty box.
      faceCam.replaceChildren(...(carrier ? [...(face?.dataset['player'] ? [face] : []), el('span', { className: 'facecam-name', text: shortName(carrier) })] : []));
      faceCam.classList.toggle('on', !!carrier);
    }
    const quick = !!shotIn.quick;
    if (quick && !wasQuick) quickUntil = performance.now() + QUICK.quickMs;
    wasQuick = quick;
    const fast = performance.now() < quickUntil;
    for (const key of Object.keys(rigEase)) rigCfg.ease[key] = fast ? Math.min(rigEase[key]!, QUICK.quickEaseS) : rigEase[key]!;
    // Oklahoma Run: after the whistle the camera holds where it was (the dead-ball shot pulls back to the field's edge);
    // the next rep's line-up cuts to him.
    const rigShot = drillRun && curr.phase === 'resolved' && drillHeldShot ? drillHeldShot : drillRigZ === 0 ? rig.update(shotIn, dtS) : backBy(rig.update(onBy(shotIn, drillRigZ), dtS), drillRigZ);
    drillHeldShot = drillRun && curr.phase === 'resolved' ? rigShot : null;
    // Play-testing (dev only): the same shot from nearer or farther along its line of sight.
    // Every body size: nearer a very small carrier, back from a very big one (1 for everyone else, and while the camera is on your defender).
    bodyZoom = zoomStep(bodyZoom, np.config.next.bz.enabled && curr.yac && !onPlayer() ? carrierZoom(np.setup.bodies?.[curr.yac.carrierId]?.heightIn) : 1, dtS);
    const k = camScale;
    // The camera dial's turn: round the point the rig looks at (in front of the stands); square, the rig's own place.
    // On the fixed camera (the presets and the sliders) the rig only says what to look at: its place and lens are fixed.
    // The Adjust camera sliders' values while it's open, else the picked Custom view's or the preset's.
    const adj = camAdjust.value() ?? camShows();
    // My player: the same shot, looking at the man you control where he is drawn this frame.
    if (onPlayer()) {
      const a = from.players.find((p) => p.id === humanId)?.pos, b = currV.players.find((p) => p.id === humanId)?.pos;
      camFollow = followStep(camFollow, b ? humanId : null, b ? toWorld({ x: (a ?? b).x + (b.x - (a ?? b).x) * alpha, y: (a ?? b).y + (b.y - (a ?? b).y) * alpha }, 0, np.offense, size, yardM) : rigShot.look, dtS);
    } else camFollow = null;
    // Next gameplay, See the catch: your pass in the air is watched from the man it is for, then glides back to the rig.
    if (nextHas(nextGame, 'pl') && !watching && !tut && camModeNow() === 'fixed' && !onPlayer()) {
      const see = yours() ? catchLook(curr, cfg(), (currV.timeMs - prevV.timeMs) * (alpha - 1)) : null;
      catchFollow = followStep(catchFollow, see ? see.id : 'rig', see ? toWorld(see.at, 0, np.offense, size, yardM) : rigShot.look, dtS, { ...DEFENSE_CAMERA, follow: CATCH_CAMERA.follow });
    } else catchFollow = null;
    const shot = camFollow ? shotOn(rigShot, camFollow.at) : catchFollow ? shotOn(rigShot, catchFollow.at) : rigShot;
    const label = camLabel();
    if (label !== camShown) hud.setCamera((camShown = label));
    // Custom 1, 2 and 3 on the screen while the teams are lined up (they fade with the rest at the snap).
    const views = `${customViews.slots.map((v) => (v ? 1 : 0)).join('')}|${onPlayer() ? null : customViews.pick}|${!watching && !tut && dialOn() && curr.phase === 'presnap'}`;
    if (views !== viewsShown) {
      viewsShown = views;
      hud.setViews(customViews.slots.map((v) => !!v), onPlayer() ? null : customViews.pick, !watching && !tut && dialOn() && curr.phase === 'presnap');
    }
    const side = attackSign(np.offense) * (flipDeg() ? -1 : 1);
    if (side !== sideDrawn) fixedHeld = null;
    sideDrawn = side;
    const fixed = camModeNow() === 'fixed' ? fixedCamera({ shot, yawDeg: yawNow(), adjust: { ...adj, zoom: adj.zoom * k * bodyZoom }, aspect: w / Math.max(1, h), field: { size, yardM }, from: fixedHeld && { held: fixedHeld, dtS } }, CAM) : null;
    fixedHeld = fixed?.held ?? null;
    const placed = dialedPos(zoomShot(shot, bodyZoom), yawNow(), CAM, { size, yardM }, DIAL);
    const scaled = { x: shot.look.x + (placed.x - shot.look.x) * k, y: shot.look.y + (placed.y - shot.look.y) * k, z: shot.look.z + (placed.z - shot.look.z) * k };
    const at = fixed ? fixed.pos : overrideCamera(scaled, shot.look, adj);
    // Watching, the shot is the player's to turn and zoom (the free camera, over whatever the game's camera gives).
    if (!watching && watchCam.moved) watchCam.reset();
    const still = stillOn && stillCamera && learned?.still ? stillCamera.update(learned.still.men(curr), (p, hYds) => toWorld(p, hYds, np.offense, size, yardM), { w, h }, learned.still.inset(w, h), dtS) : null;
    const rest = still ? { pos: still.pos, look: still.look, fov: still.fovDeg } : { pos: at, look: shot.look, fov: fixed ? fixed.fovDeg : rigShot.fov };
    const freeShot = watching && watchCam.moved ? watchCam.shot(rest) : null;
    camRestM = at.y - adj.heightM;
    const eye = freeShot ? freeShot.pos : rest.pos, lookAt = freeShot ? freeShot.look : rest.look;
    venue.camera.position.set(eye.x, eye.y, eye.z);
    venue.camera.fov = rest.fov;
    venue.camera.updateProjectionMatrix();
    // The line of scrimmage slider (J, 2026-12-13): draw the look point `losPct` % up the screen, not at the middle
    // (a vertical shift of the projection; the inverse follows, so taps and screen points agree).
    applyLosShift(venue.camera, adj.losPct, freeShot || still ? 0 : 1);
    venue.camera.lookAt(lookAt.x, lookAt.y, lookAt.z);
    ballTrim = shotVariantFor(CAM, w / Math.max(1, h)) === 'behind' ? ballTrimStep(ballTrim, framing, rigShot, dtS, CAM) : NO_OFFSET;
    // Play-testing (dev only): a close look at one player from a set angle.
    const on = camOn ? field.rootOf(camOn.id) : null;
    if (camOn && on) {
      venue.camera.position.set(on.x + Math.sin(camOn.yaw) * camOn.dist, camOn.height, on.z + Math.cos(camOn.yaw) * camOn.dist);
      venue.camera.lookAt(on.x, 0.8 * field.heightOf(camOn.id), on.z);
    }
    feel.moveCamera(venue.camera, shot.look, np.offense);
    field.drawEnergy(venue.camera, energy.shown, w, h, energy.shown === NO_ENERGY ? [] : tapSpots(w, h), barOpacity(sinceSnapS(curr)));
    venue.focusShadows(field.spread());
    if (venueReady) venue.render(dtS);
    // The dial while you carry the ball; the pull while you aim.
    // While you hold the ball on a pass the dial shows too: it moves him in the pocket (src/game/pocket_stick.ts).
    const carrying = !watching && (yours() && (learnedStick() || momentOf(curr) === 'carry' || momentOf(curr) === 'throw')) || (defending() && curr.phase === 'live');
    // The stick (bottom left) and the d-pad (bottom right) stay on screen through every snap you play, dimmed when
    // they can't be used (J, 2026-12-05: "keep these both visible for all gameplay modes").
    const controlsOn = !watching && !hud.thumbsOpen && (stage.kind === 'presnap' || stage.kind === 'live' || stage.kind === 'result' || (stage.kind === 'theirs' && stage.step !== 'call'));
    const canFlick = !watching && yours() && (!!curr.yac || looseLive(curr)) && curr.phase === 'live';
    const inPocket = !watching && yours() && !learnedStick() && momentOf(curr) === 'throw';
    const hidden = underRoutes(), rushed = rushNow();
    hud.drawDial(!hidden && (controlsOn || carrying) ? dialCentre() : null, thumb?.knob ?? turnTouch?.knob ?? null, T.dial.radiusPx, dpr(), carrying || !!turnTouch, pace.stick && !inPocket ? { innerR: T.dial.radiusPx * DEFAULT_STICK_PACE.innerShare, sprint: !!thumb && paceNow === 'sprint' } : null, inPocket ? POCKET_STICK_LOOK : DEFAULT_STICK_LOOK, C.pad);
    drawPrecip(hud.overlay, skyNow(), slantOf(skyNow(), np.offense, base) * (flipDeg() ? -1 : 1), performance.now() / 1000, lightBoard());
    // Under the controls drawn from here on.
    drawStars(w, h);
    if (throwControl === 'sling') drawSlingRingNow(w, h, performance.now());
    if (placing) drawPlacing(hud.overlay, shownPlaces(placesNow(), PL) as Record<ControlId, Vec>, PL.radiusPx, PL.labels, placing.drag?.id ?? null);
    const catching = controlsOn && !hidden ? catchNow() : null;
    if (controlsOn && !defending() && !hidden) {
      const lit = padLitAt(padLast, performance.now(), C.pad);
      hud.drawPad(padCentre(), PAD_ARMS, C.pad, canFlick || rushed.hurry || pumpOn() || !!catching, lit?.arm ?? null, lit?.t ?? 0);
    }
    if (controlsOn && !hidden && duOn()) drawDu(w, h, alpha);
    // After the pad: HIKE sits on top of its middle.
    drawFlickNow(performance.now());
    if (canTurn() && padCalls() && !hidden) drawPadCalls(hud.overlay, padCentre(), PAD_WAYS.map((way) => SWIPE.labels[way]), SWIPE);
    if (controlsOn && !hidden && pumpOn()) drawPadCalls(hud.overlay, padCentre(), PAD_WAYS.map((way) => (way === 'up' ? PUMP.words.pad : '')), SWIPE);
    // Their ball, lined up (`next.ps`): the d-pad moves your front and your corners.
    if (defending() && lineCallsOn() && !hud.thumbsOpen) {
      hud.drawPad(padCentre(), PAD_ARMS, C.pad, true, null);
      drawHike(hud.overlay, padCentre(), SWIPE.hikePx, LC.words.showLabel);
      drawPadCalls(hud.overlay, padCentre(), defensePadWords(flipDeg() !== 0, LC), SWIPE);
    }
    if (lineShown.length && curr.atLine?.mike) {
      const mike = currV.players.find((q) => q.id === curr.atLine?.mike);
      const tag = mike ? field.screenPoint(venue.camera, mike.pos, HIGHLIGHT.tag.aboveYds, w, h) : null;
      if (tag && !tag.behind) hud.drawTags([{ x: tag.at.x, y: tag.at.y, text: LC.words.mikeTag }], HIGHLIGHT.tag);
    }
    // Close to the goal line or the line to gain, ↑ is a dive for it (next gameplay).
    if (canFlick && !rushed.hurry && reachReady(curr, 'truck', cfg())) drawPadCalls(hud.overlay, padCentre(), PAD_WAYS.map((way) => (way === 'up' ? BC_WORDS.reach : '')), SWIPE);
    // A teammate can take it: Pitch, where HIKE was.
    if (canFlick && !hidden && !rushed.hurry && pitchAwake(performance.now(), ballSnappedAt, PITCH) && pitchNow().length > 0) drawHike(hud.overlay, padCentre(), PITCH.radiusPx, PITCH.label);
    // Your fumble is loose: any arm sends your nearest man for it (`next.bl`).
    if (canFlick && looseLive(curr) && curr.timeMs - curr.loose!.sinceMs >= cfg().next.bl.recover.afterMs && !hidden) drawPadCalls(hud.overlay, padCentre(), PAD_WAYS.map((way) => (way === 'up' ? BL_WORDS.goForIt : '')), SWIPE);
    if (controlsOn && rushed.hurry) drawPadCalls(hud.overlay, padCentre(), PAD_WAYS.map((way) => (way === 'up' ? AW.labels.hurry : way === 'down' && rushed.spike ? AW.labels.spike : '')), SWIPE);
    if (catching) drawPadCalls(hud.overlay, padCentre(), catchPadWords(PAD_WAYS, catching), SWIPE);
    if (turned && canTurn() && !hidden) drawHoldDial(hud.overlay, holdCentre(), PRE.dialR, holdS, PRE.words, holdTouch !== null);
    if (sling) hud.drawPull({ x: sling.start.x, y: sling.start.y }, { x: sling.start.x + sling.pull.x, y: sling.start.y + sling.pull.y });
    drawStumble(w, h, alpha);
    drawPointers(w, h);
    drawTags(w, h, alpha);
    drawOptionCue(w, h, alpha);
    drawGhost(w, h, dtS);
    drawCue();
  }

  /** What a tired man's bar keeps off (`FieldPlay.drawEnergy`): the catch dots, the stick, the pad and the throw stick, while they show. */
  function tapSpots(w: number, h: number): KeepClear[] {
    if (watching) return [];
    const places = placesNow(), on: ControlId[] = [
      ...(!hud.thumbsOpen && stage.kind !== 'call' && !(stage.kind === 'theirs' && stage.step === 'call') && !underRoutes() ? ['run', 'moves'] as const : []),
      ...(throwControl === 'flick' && canThrow() ? ['throw'] as const : []),
    ];
    return [
      ...on.map((id) => ({ ...places[id], r: PL.radiusPx[id] })),
      ...(yours() ? dots.curr.map((d) => ({ ...field.screenAt(venue.camera, d.at, w, h), r: ENERGY_BAR.dotPx })) : []),
    ];
  }

  /** Who to watch (next gameplay, ./next/st_draw.ts): a tag over each star while the teams are lined up. */
  function drawStars(w: number, h: number): void {
    if (!running() || stage.kind === 'call' || (stage.kind === 'theirs' && stage.step === 'call')) return;
    const tags = starTags(curr, watching ? null : defending() ? 'defense' : 'offense', (id) => np.onField[id]?.jersey);
    if (tags.length === 0) return;
    drawStarTags(hud.overlay, tags.flatMap((t) => {
      const p = currV.players.find((q) => q.id === t.id);
      const at = p ? field.screenPoint(venue.camera, p.pos, t.below ? 0 : STAR_TAG.aboveYds, w, h) : null;
      const tag = at && !at.behind ? edgeTag({ x: at.at.x, y: at.at.y + (t.below ? STAR_TAG.belowPx : 0) }, t, w, h) : null;
      return tag ? [tag] : [];
    }));
  }

  /** Your runner off balance (next gameplay, ./next/bc_draw.ts): the gauge at his feet and round the stick that saves him. */
  function drawStumble(w: number, h: number, alpha: number): void {
    const s = curr.yac && curr.phase === 'live' ? stumbleOf(curr, curr.yac.carrierId) : null;
    if (!s || !yours() || watching) return;
    const now = currV.players.find((p) => p.id === s.carrierId), was = (lead?.view ?? prevV).players.find((p) => p.id === s.carrierId) ?? now;
    if (!now || !was) return;
    const toward = headingOnScreen(s.lean, yawNow());
    const at = field.screenAt(venue.camera, { x: was.pos.x + (now.pos.x - was.pos.x) * alpha, y: was.pos.y + (now.pos.y - was.pos.y) * alpha }, w, h);
    drawBalance(hud.overlay, at, BC_GAUGE.runnerPx, toward, s.balance, BC_GAUGE);
    drawBalance(hud.overlay, dialCentre(), T.dial.radiusPx + BC_GAUGE.stickGapPx, toward, s.balance, BC_GAUGE);
  }

  /** Over the quick replay: only the d-pad, and only while up or down on it still asks for something. */
  function drawReplayControls(): void {
    const rushed = rushNow();
    hud.drawDial(null, null, T.dial.radiusPx, dpr());
    if (watching || !rushed.hurry) return;
    const lit = padLitAt(padLast, performance.now(), C.pad);
    // Dimmed: the picture is behind it, and its two words still say what it does.
    hud.drawPad(padCentre(), PAD_ARMS, C.pad, false, lit?.arm ?? null, lit?.t ?? 0);
    drawPadCalls(hud.overlay, padCentre(), PAD_WAYS.map((way) => (way === 'up' ? AW.labels.hurry : way === 'down' && rushed.spike ? AW.labels.spike : '')), SWIPE);
  }

  /** This frame's highlights: followed players and the men in the play (src/game/highlight.ts). */
  function marksNow() {
    return figureMarks(highlight, followedSpots(), involvedIds(curr, currV.players), painted());
  }

  /** How much help the called play's level gives, as the pass dots and the run guide have it. */
  const pbGuide = (): number => pbGuideOf(playId, (k) => guideOpacity(k, difficulty[k]));
  /** An option play's man to read (src/game/next/pb_screen.ts): READ over him, then what his choice asks for. */
  function drawOptionCue(w: number, h: number, alpha: number): void {
    if (!yours() || watching) return;
    const cue = optionCue(curr, cfg(), pbGuide());
    const p = cue && currV.players.find((x) => x.id === cue.id);
    if (!cue || !p) return;
    const a = prevV.players.find((x) => x.id === cue.id)?.pos ?? p.pos;
    const at = field.screenPoint(venue.camera, { x: a.x + (p.pos.x - a.x) * alpha, y: a.y + (p.pos.y - a.y) * alpha }, OPTION_CUE.aboveYds, w, h);
    if (!at.behind) hud.drawTags([{ x: at.at.x, y: at.at.y, text: cue.text }], cue.go ? OPTION_CUE.goTag : OPTION_CUE.tag);
  }

  /** Tags above followed players (the Tags highlight): "#23 Okafor", drawn as text on the overlay. */
  function drawTags(w: number, h: number, alpha: number): void {
    if (!highlight.followed.tag || !painted() || !running()) return;
    const tags: { x: number; y: number; text: string }[] = [];
    const prev = new Map((lead?.view ?? prevV).players.map((p) => [p.id, p.pos]));
    for (const p of currV.players) {
      if (!followedSpots().has(p.id)) continue;
      const a = prev.get(p.id) ?? p.pos;
      const pos = { x: a.x + (p.pos.x - a.x) * alpha, y: a.y + (p.pos.y - a.y) * alpha };
      const at = field.screenPoint(venue.camera, pos, HIGHLIGHT.tag.aboveYds * field.heightOf(p.id), w, h);
      if (at.behind) continue;
      const who = np.onField[p.id];
      const text = tagText(who?.jersey ?? null, who?.lastName ?? null);
      if (text) tags.push({ x: at.at.x, y: at.at.y, text });
    }
    hud.drawTags(tags, HIGHLIGHT.tag);
  }

  /** HIKE before the snap; with the flick, the throw stick, a flick's trail, and the last throw's marks. */
  function drawFlickNow(now: number): void {
    const hks = hikeNow();
    hikeEls.sync(hks);
    for (const hk of hks) drawHike(hud.overlay, hk.centre, hk.r, FT.hike.label);
    if (watching || !yours() || throwControl !== 'flick') return;
    // The throw stick while the QB holds the ball (where a flick starts), and the flick's trail.
    if (canThrow()) drawStartRing(hud.overlay, throwCentre(), flickTuning.startPx);
    const last = flick?.samples[flick.samples.length - 1];
    if (flick && last) {
      const mph = flickMph(flickSpeed(flick.samples, last.at, FT.windowMs), flickTuning, armNow());
      drawTrail(hud.overlay, flick.samples, flickLabel(mph, reachYds(mph, cfg().qb.flight, flickTuning, armNow())));
    }
    if (flickMark) {
      const { w, h } = viewport();
      const t = (now - flickMark.at) / Math.max(1, FT.markMs);
      if (t >= 1) flickMark = null;
      else drawMarks(hud.overlay, field.screenAt(venue.camera, flickMark.aim, w, h), field.screenAt(venue.camera, flickMark.land, w, h), flickMark.short, flickMark.words, t);
    }
  }

  /** Your QB's arm, as the engine reads it, and an elite arm's: the flick's top speed scales by it. */
  const armNow = () => flickArmOf(qbOf()?.ratings, cfg().ratings, FT, cfg());

  /** Your ball, a pass, before the throw: edge pointers for receivers off the screen; and the radar while it's on. */
  /** The slingshot's ring round the QB (src/game/sling_ring.ts) while you hold the ball on a pass: the reference for the pull. */
  function drawSlingRingNow(w: number, h: number, now: number): void {
    const qb = qbOf();
    if (watching || !yours() || !qb || curr.call.type !== 'pass' || curr.yac || !qbHolds() || !(stage.kind === 'presnap' || stage.kind === 'live')) return;
    const at = field.screenOf(venue.camera, currV, [qb.id], w, h)[0]?.at;
    if (!at) return;
    const geo = ringGeometry(at, w, h, T);
    const pull = sling ? ringPull(sling.pull, geo, T, sling.samples, now) : null;
    hud.drawSlingRing(geo, pull, canAim(), DEFAULT_SLING_RING, C.pad);
  }

  function drawPointers(w: number, h: number): void {
    const before = yours() && !watching && curr.call.type === 'pass' && (curr.phase === 'presnap' || (curr.phase === 'live' && qbHolds()));
    if (before) {
      const lit = new Set(dots.curr.filter((d) => d.open >= POINTERS.litOpen).map((d) => d.receiverId));
      const pts = curr.disks.filter(isReceiver).map((d) => ({ id: d.id, ...field.screenPoint(venue.camera, d.pos, 1, w, h), lit: lit.has(d.id) }));
      markers = edgePointers(pts.map((p) => ({ id: p.id, x: p.at.x, y: p.at.y, behind: p.behind, lit: p.lit })), w, h);
      hud.drawPointers(markers, POINTERS.colors);
    } else markers = [];
    const show = radarOn && !tut && running() && curr.disks.length > 0;
    radarNow = show
      ? radarView(currV.players.map((p) => ({ id: p.id, pos: p.pos, side: p.side, role: p.role })), curr.ball.status === 'held' ? curr.ball.carrierId : null, currV.losY, sport.field.widthYds, yours() && !watching ? dots.curr : [])
      : null;
    if (radarNow && flipDeg()) radarNow = turnedRadar(radarNow);
    hud.radar(radarNow, radarTap);
  }

  /** A tap on the radar: throw to the receiver under it (a touch pass), when a throw can go now. */
  function radarTap(p: Vec): void {
    if (!radarNow || !canThrow()) return;
    const id = radarPick(radarNow, p);
    if (id) pending.push({ type: 'throw', receiverId: id, style: 'touch' });
  }

  /** The demo throw's target: the ghost lesson's glowing dot, with the QB (null when there's none to throw to). */
  function ghostTarget(): { qb: Vec; dot: CatchDot } | null {
    const l = lesson();
    const id = l?.onlyDot ?? dots.curr[0]?.receiverId ?? null;
    const qb = qbOf();
    const dot = id ? dots.curr.find((d) => d.receiverId === id) : undefined;
    return qb && dot ? { qb: qb.pos, dot } : null;
  }

  /** Start the demo throws when the first ghost lesson's receiver has settled (once a run), run its clocks, end it. */
  function demoStep(dtMs: number): void {
    const DEMO = demoC();
    if (!DEMO || !tut) return;
    if (demoMs === null) {
      const go = !demoShown && DEMO.loops > 0 && !!lesson()?.ghost && !attempted && sling === null && flick === null && curr.phase === 'live' && curr.timeMs >= DEMO.atMs && canThrow() && ghostTarget() !== null;
      if (!go) return;
      demoShown = true;
      demoMs = 0;
      demoCaption = '';
    } else demoMs += dtMs;
    const f = demoFrame(demoMs, DEMO);
    if (f.done) return endDemo();
    if (f.caption !== demoCaption) {
      demoCaption = f.caption;
      hint(f.caption);
    }
  }

  /** The demo is over (played out, or tapped away): the lesson's own words, and the play goes on from where it held. */
  function endDemo(): void {
    if (demoMs === null) return;
    demoMs = null;
    acc = 0;
    lead = null;
    const l = lesson();
    if (l) hint(say(lessonWords(l, throwControl).hint));
  }

  /** While the demo pulls: where its pull lands the ball (`slingSpot`, the real aim shadow) and the dot it snaps to; a flick aims where the ghost thumb is. */
  function demoAimNow(): { spot: Vec; dot: CatchDot | null } | null {
    const DEMO = demoC();
    if (!DEMO || demoMs === null) return null;
    const f = demoFrame(demoMs, DEMO);
    const g = ghostTarget();
    if (throwControl !== 'sling') {
      if (!g || !f.down || f.pull <= 0) return null;
      const spot = flickGhost(g.qb, g.dot.at, f.pull);
      return { spot, dot: snapToDot(spot, g.qb, dots.curr, snapRule()) };
    }
    const pull = g ? pullFor(g.qb, g.dot.at, T) : null;
    if (!g || !pull || !f.down || f.pull <= 0) return null;
    const spot = demoAim(g.qb, pull, f.pull, T);
    return spot ? { spot, dot: snapToDot(spot, g.qb, dots.curr, snapRule()) } : null;
  }

  /** A lesson's few words in play, beside the man, the dot or the control they are about (src/game/glance.ts). */
  function drawCue(): void {
    const l = lesson(), up = stage.kind === 'presnap' || stage.kind === 'live' || stage.kind === 'theirs';
    const c = l && glancing() && up && !paused() && !hud.thumbsOpen ? GLANCES[l.id].cue({ play: curr, config: cfg(), lesson: l }) : null;
    if (!c) return hud.cue(null);
    const { w, h } = viewport(), a = c.at, pad = padCentre(), dial = dialCentre();
    const padTop = pad.y - SWIPE.labelPx - SWIPE.labelTallPx / 2, dialTop = dial.y - PL.radiusPx.run - CUE_GAP.steerPx;
    if ('pad' in a) return hud.cue({ text: c.text, at: { x: pad.x, y: padTop }, gap: CUE_GAP.control, bottom: h });
    if ('stick' in a) return hud.cue({ text: c.text, at: { x: dial.x, y: dialTop }, gap: CUE_GAP.control, bottom: h });
    const dot = 'dot' in a ? dots.curr.find((d) => d.receiverId === a.dot) : undefined;
    const me = 'nearest' in a ? curr.disks.find((d) => d.id === curr.yac?.carrierId) : undefined;
    const him = me ? closest(curr, me)?.id : 'man' in a ? a.man : 'dot' in a ? a.dot : undefined;
    const at = dot ? field.screenAt(venue.camera, dot.at, w, h) : him ? receiverScreen(him) : null;
    hud.cue(at ? { text: c.text, at, gap: dot ? CUE_GAP.dot : CUE_GAP.man, bottom: Math.min(padTop, dialTop) - 8 } : null);
  }

  /** The kick lesson's words, beside the gold on its meter. */
  function kickCue(): void {
    const { w, h } = viewport(), gold = paused() ? null : kick.gold(w, h);
    hud.cue(gold ? { text: gold.swinging ? KICK_CUE.go : KICK_CUE.hold, at: gold.at, gap: CUE_GAP.control, bottom: h } : null);
  }

  /** The ghost thumb: the demo throws while they play, then (a ghost lesson, until your first attempt) the live ghost. */
  function drawGhost(w: number, h: number, dtS: number): void {
    const DEMO = demoC();
    const flicking = throwControl !== 'sling';
    const l = lesson();
    const demo = demoMs !== null;
    const live = !demo && !!tut && !!l?.ghost && !attempted && !paused() && curr.phase === 'live' && canThrow();
    const g = demo || live ? ghostTarget() : null;
    const pull = g ? (flicking ? { x: 0, y: 0 } : pullFor(g.qb, g.dot.at, T)) : null;
    const qbAt = g ? field.screenOf(venue.camera, currV, [qbOf()?.id ?? ''], w, h)[0]?.at ?? null : null;
    if (!DEMO || !g || !pull || !qbAt) {
      ghostMs = 0;
      return hud.ghost(null);
    }
    if (live) ghostMs += dtS * 1000;
    const f = demoFrame(demo ? (demoMs ?? 0) : ghostMs, DEMO, !demo);
    const dotAt = field.screenAt(venue.camera, g.dot.at, w, h);
    const dial = dialCentre();
    // A tap: the thumb lands on the dot. The flick: it lands on the throw stick and flicks there; the slingshot pulls back.
    const start = throwControl === 'tap' ? dotAt : flicking ? throwCentre() : demoStart(qbAt, dial, T.dial.grabRadiusPx, DEMO);
    const aimSpot = f.down && f.pull > 0 ? (flicking ? flickGhost(g.qb, g.dot.at, f.pull) : demoAim(g.qb, pull, f.pull, T)) : null;
    hud.ghost({
      demo,
      start,
      ring: f.down,
      ringPx: DEMO.ringPx,
      thumb: flicking ? flickGhost(start, dotAt, f.pull) : { x: start.x + pull.x * f.pull, y: start.y + pull.y * f.pull },
      down: f.down,
      aimFrom: aimSpot ? qbAt : null,
      aimTo: aimSpot ? field.screenAt(venue.camera, aimSpot, w, h) : null,
      ball: demo && f.ball !== null ? ballAt(qbAt, dotAt, f.ball, DEMO.arcPx) : null,
      flash: demo && f.phase === 'rest' ? dotAt : null,
      skip: demo ? (touchFirst ? DEMO.words.skip : DEMO.words.skipKeys) : null,
      skipAt: { x: w / 2, y: dial.y - T.dial.grabRadiusPx - 12 },
    });
  }

  let last = performance.now();
  let raf = 0;
  function frame(now: number): void {
    if (stopped) return;
    const dtS = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    // A kick has the field, the camera and the thumb until it is over (./next/kick.ts); the game waits under it.
    if (kick.active) {
      if (paused()) kick.cancel();
      if (!paused()) playOn();
      if (!replay.open) kick.frame(now, paused() ? 0 : dtS * gameSpeed);
      if (glancing()) kickCue();
      raf = requestAnimationFrame(frame);
      return;
    }
    if (!paused()) update(now);
    if (!paused() && !devPaused) presnapCamStep(dtS, now);
    const tickMs = cfg().sim.tickMs;
    if (!paused()) demoStep(dtS * 1000);
    if (!running() || devPaused || paused() || demoMs !== null) feel.still();
    // A big hit holds the picture a few frames: no time passes for the game, so its ticks and inputs are the same.
    // A move or a throw waiting for the engine (a gesture mid-touch, the tap's hold) ends it: it isn't made to wait.
    if (pending.some((i) => i.type !== 'steer' && i.type !== 'defSteer' && i.type !== 'pace')) feel.release();
    const frozen = feel.frame(dtS * 1000);
    if (running() && !devPaused && !paused() && demoMs === null) {
      const drawnMs = acc;
      if (!frozen) acc += dtS * 1000 * speed();
      let n = 0;
      while (acc >= tickMs && n < 8) {
        tick(now);
        acc -= tickMs;
        n++;
      }
      if (n === 8) acc = 0;
      if (n === 0 && !frozen) earlyTick(now, drawnMs, tickMs);
    }
    // A change of possession's pre-build, one new body a frame at most, never mid-snap.
    if (incoming.length && sliceDue(curr.phase, framesDrawn - incomingAt, C.lean.incoming.holdPhases, incomingRest)) {
      const t0 = performance.now();
      perfRun('incoming', () => runSlice(incoming, () => performance.now(), { ...C.warm, sliceMs: C.lean.incomingSliceMs }));
      if (performance.now() - t0 >= C.lean.incomingSliceMs) incomingAt = framesDrawn;
    }
    perfPlay(curr.phase === 'live');
    if (curr.phase === 'live' && !paused()) playOn();
    // Animation and camera slow with the play (sim time per frame), so feet stay planted at any game speed.
    // Under a replay from the pause menu the field isn't drawn (the replay has its own; the game is held).
    hearCrowd(dtS);
    if (!replay.open) draw(frozen ? 0 : running() ? dtS * gameSpeed : dtS, running() ? blendShare(acc, lead?.fromMs ?? 0, tickMs) : 1);
    raf = requestAnimationFrame(frame);
  }

  /**
   * A fresh press waiting: the next tick now, the time owed, the picture blending on from where it was drawn
   * (src/game/input_response.ts). Never in Oklahoma Run (its drawn field moves), a league snap played back, or a shared
   * score.
   */
  function earlyTick(now: number, drawnMs: number, tickMs: number): void {
    if (shared !== null || drillRun || (lg && !lgMine) || lgTryOpen || !tickEarly(pending, drawnMs, acc, tickMs, responseNow(C.response, nextGame.on))) return;
    const from = lead?.view ?? prevV;
    // The ball changing hands under the blend: this one waits for its tick.
    if (!sameHold(from, currV)) return;
    const share = blendShare(drawnMs, lead?.fromMs ?? 0, tickMs);
    const cam: CamSees = { state: curr, view: currV, prev: prevV, dots: dots.curr };
    const next = { view: viewBetween(from, currV, share), dots: blendDots(lead?.dots ?? dots.prev, dots.curr, share), fromMs: drawnMs - tickMs, cam };
    tick(now);
    acc -= tickMs;
    lead = next;
  }

  /** The tackler a move would land on now (your carries only), once the timing is good enough to show; on your pass, how set your feet are (`next.qb`). */
  function cueNow(): { defenderId: string; share: number; color: string; opacity: number } | null {
    if (!yours()) return null;
    if (!curr.yac) return watching || tut ? null : qbBodyCue(curr, cfg());
    const c = moveCue(curr, cfg());
    return c && c.share >= MV.cue.minShare ? { ...c, color: MV.cue.color, opacity: MV.cue.opacity } : null;
  }

  // --- input --------------------------------------------------------------------------------------------------------
  const snapRule = () => ({ radiusYds: T.snap.radiusYds * cfg().assist.snap, perYd: T.snap.perYd * cfg().assist.snap });
  const local = (e: PointerEvent): Vec => {
    const r = hud.phone.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function aimTarget(): { spot: Vec; dot: CatchDot | null } | null {
    if (throwControl === 'flick') return flickAimNow();
    const placed = tapDown?.place && !tapDown.fired && canThrow() ? placedSpot(tapDown) : null;
    if (placed) return { spot: placed, dot: null };
    const qb = qbOf();
    const spot = sling && qb && canAim() ? slingSpot(qb.pos, sling.pull, T) : null;
    if (!spot || !qb) return null;
    const dot = spot.y >= qb.pos.y ? snapToDot(spot, qb.pos, dots.curr, snapRule()) : null;
    // An aim off the screen toward an edge pointer throws to that receiver (his catch dot).
    if (!dot && markers.length > 0) {
      const { w, h } = viewport();
      const on = field.screenPoint(venue.camera, spot, 0, w, h);
      const from = field.screenPoint(venue.camera, qb.pos, 0, w, h);
      const id = on.behind || from.behind ? null : aimAtPointer(on.at, from.at, w, h, markers);
      const to = id ? dots.curr.find((d) => d.receiverId === id) : undefined;
      if (to) return { spot: to.at, dot: to };
    }
    return { spot, dot };
  }
  /** While a flick is under way: the aim is the field under the thumb (where it lifts is where it aims), snapped to a dot. */
  function flickAimNow(): { spot: Vec; dot: CatchDot | null } | null {
    const qb = qbOf(), last = flick?.samples[flick.samples.length - 1];
    const spot = last && qb && canThrow() ? fieldAt(last) : null;
    if (!spot || !qb || spot.y < qb.pos.y) return null;
    return { spot, dot: snapToDot(spot, qb.pos, dots.curr, snapRule()) };
  }
  const youPos = (s: PlayState = curr): Vec | null => s.disks.find((d) => d.id === humanId)?.pos ?? null;
  /** On defense with the d-pad on: the stick's inner ring (or a held key) strafes, a shorter steer. */
  const duShare = (): number => (duOn() && (thumb ? pace.stick && paceZone(Math.hypot(thumb.knob.x, thumb.knob.y), T.dial, DEFAULT_STICK_PACE) === 'jog' : held.has(DU.strafeKey)) ? DU.strafeShare : 1);
  const steerVector = (): Vec => {
    const k = duShare();
    if (k === 1) return steerWay();
    const v = steerWay(), len = Math.hypot(v.x, v.y);
    return len > 0 ? { x: (v.x / len) * k, y: (v.y / len) * k } : v;
  };
  const steerWay = (): Vec => {
    if (thumb) return stickHeading(thumb, T.dial.deadZonePx, yawNow(), DIAL);
    const from = defending() ? youPos() : curr.yac ? (curr.disks.find((d) => d.id === curr.yac?.carrierId)?.pos ?? null) : null;
    if (mouseSteer && from) return { x: mouseSteer.x - from.x, y: mouseSteer.y - from.y };
    return flipDeg() ? screenToField(steerFromKeys(held, K), flipDeg(), DIAL) : steerFromKeys(held, K);
  };
  /** The two-speed stick: the thumb's zone; a `pace` input when the share changes, a buzz on each crossing of the ring. */
  function sendPace(): void {
    if (!pace.stick || defending()) return;
    const zone = paceZone(thumb ? Math.hypot(thumb.knob.x, thumb.knob.y) : null, T.dial, DEFAULT_STICK_PACE);
    const vibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' ? (ms: number) => navigator.vibrate(ms) : null;
    const r = paceStep(paceNow, zone, sentPace, vibrate, DEFAULT_STICK_PACE);
    paceNow = r.zone;
    if (r.send !== null) {
      sentPace = r.send;
      pending.push({ type: 'pace', share: r.send });
    }
  }
  function sendSteer(): void {
    sendPace();
    const v = steerVector();
    if (v.x === sentSteer.x && v.y === sentSteer.y) return;
    sentSteer = v;
    pending.push(defending() ? { type: 'defSteer', x: v.x, y: v.y } : { type: 'steer', x: v.x, y: v.y });
  }
  function defenderAt(p: Vec): string | null {
    const { w, h } = viewport();
    const ids = curr.disks.filter((d) => d.side === 'defense').map((d) => d.id);
    return pickAt(p, field.screenOf(venue.camera, currV, ids, w, h), T.pickRadiusPx);
  }
  /** A point on the field under the pointer (the offense's frame, yards). */
  function fieldAt(p: Vec): Vec | null {
    const { w, h } = viewport();
    return groundAt(venue.camera, p, w, h, np.offense, size, yardM);
  }
  function receiverAt(p: Vec): string | null {
    const { w, h } = viewport();
    const ids = curr.disks.filter(isReceiver).map((d) => d.id);
    return pickAt(p, field.screenOf(venue.camera, currV, ids, w, h), T.pickRadiusPx);
  }
  function receiverScreen(id: string): Vec | null {
    const { w, h } = viewport();
    return field.screenOf(venue.camera, currV, [id], w, h)[0]?.at ?? null;
  }
  function release(now: number): void {
    if (!aiming) return;
    const style: ThrowStyle = now - aiming.since >= K.bulletHoldMs ? 'bullet' : 'touch';
    if (canThrow()) pending.push({ type: 'throw', receiverId: aiming.id, style });
    aiming = null;
  }

  /** A press on a button or on a chips card (its blank parts too) is that element's, never the field's. */
  const onControl = (e: Event) => e.target instanceof Element && e.target.closest('button, a, .route-chips') !== null;
  // A tap that went on from a result: what comes up under the finger (a play's card, Play again, Menu) must not take the
  // click that the same tap ends in.
  let wentOn = false;
  const tapOn = (): void => {
    if (!endSeen()) return;
    wentOn = true;
    goOn();
  };
  const spendClick = (e: Event): void => {
    if (!wentOn) return;
    wentOn = false;
    // A key's click (Enter on a button) has no press behind it: it is its own.
    if ((e as MouseEvent).detail === 0) return;
    e.stopPropagation();
    e.preventDefault();
  };
  /**
   * Nothing at `p` but the field, so a finger there may swipe the camera round: off every control, and off whatever takes
   * a press of its own (a man before the snap: his routes, a flick on him, the defender to play; the dot of a receiver
   * whose ball a drag places; the seconds dial; the flick and slingshot throws). A mouse steers by the field after the snap.
   */
  const offControls = (p: Vec): boolean => !controlAt(p, placesNow(), PL) && !within(p, dialCentre(), T.dial.grabRadiusPx)
    && !(canTurn() && turned && within(p, holdCentre(), PRE.dialR + T.dial.deadZonePx))
    && !(duOn() && duOnWord(p, padCentre(), duChoices(yourMan(), cfg(), DU)));
  function openField(p: Vec, e: PointerEvent): boolean {
    if (e.pointerType === 'mouse' && (e.button !== 0 || (curr.phase !== 'presnap' && !canThrow()))) return false;
    if (!offControls(p)) return false;
    if (curr.phase === 'presnap') {
      if (defending()) return !defenderAt(p) && !(lineCallsOn() && lineManAt(p));
      return !receiverAt(p) && !(lineCallsOn() && lineManAt(p)) && !(throwControl === 'sling' && canAim());
    }
    if (defending()) return true;
    if (throwControl === 'flick' && canThrow()) return !within(p, throwCentre(), flickTuning.startPx);
    if (throwControl === 'sling' && canAim()) return false;
    return !canThrow() || !placeStart(p, e.pointerId).place;
  }
  function down(e: PointerEvent): void {
    feel.release();
    // A second finger landing meanwhile doesn't change what the first one's click is.
    if (e.isPrimary !== false) wentOn = false;
    sound.unlock();
    // Touches only: their lift always comes back here. A mouse's can be lost off the page, and its click never lands on another button.
    if (replayer?.showing && e.pointerType !== 'mouse') topPress.add(e.pointerId);
    if (onControl(e)) return;
    if (kick.active) return kick.down(e.pointerId, local(e), performance.now());
    // A top play being shown, or a replay while watching, takes the press; its click ends it (`skipReplay`).
    if (replayer?.showing || (watching && replayer?.drawing)) return;
    // The demo throws: a press anywhere ends them. A press off the dial goes on as itself (a thumb already on the QB
    // pulls a throw); one on the dial is only the skip (it would grab the dial: a scramble).
    if (demoMs !== null) {
      endDemo();
      const at = local(e), c = dialCentre();
      if (Math.hypot(at.x - c.x, at.y - c.y) <= T.dial.grabRadiusPx) return;
    }
    // Watching: the canvas is the free camera's (`watchCam`); its tap goes on after a whistle.
    if (watching) {
      return;
    }
    const p = local(e);
    // Under a picked receiver's card nothing can be seen, so nothing there is pressed: no control, and no man either.
    if (underRoutes() && p.y >= viewport().h - cardCover()) return;
    const now = performance.now();
    touches.set(e.pointerId, { ...p, at: now, moved: 0, samples: [{ ...p, at: now }] });
    touchFirst = coarse || e.pointerType !== 'mouse';
    // Upright, a picked receiver's card lies over the controls, which are not drawn: they take no press either.
    const covered = underRoutes();
    // A second finger beside one on open field: the two zoom, slide or turn once both move (`pairMove`). Until then each keeps its own job: a tap, a flick on a man, a throw.
    // The first may also rest on a man before the snap, or on a receiver's dot: a pull often lands near one. One already dragging has a job (a flick on him, placing the ball).
    const still = (id: number | undefined): number | null => { const s = id === undefined ? undefined : touches.get(id)?.samples; return s && Math.hypot(s.at(-1)!.x - s[0]!.x, s.at(-1)!.y - s[0]!.y) <= DIAL.swipePx ? id! : null; };
    const firstId = camTouch ? (camTouch.spent ? null : camTouch.id) : still(tapDown?.place && !tapDown.fired ? tapDown.id : lineTouch?.id);
    if (!placing && !covered && firstId !== null && firstId !== e.pointerId && !pair && dialOn() && e.pointerType !== 'mouse' && offControls(p)) {
      const t = touches.get(firstId)?.samples.at(-1);
      if (t) {
        const a = { x: t.x, y: t.y }, waits = curr.phase === 'presnap' && !lineCallsOn();
        const busy = tapDown?.place !== undefined || lineTouch !== null || (curr.phase === 'presnap' ? !!(defending() ? defenderAt(p) : receiverAt(p)) || (lineCallsOn() && !!lineManAt(p)) : canThrow() && !!placeStart(p, e.pointerId).place);
        pair = { a: firstId, b: e.pointerId, from: [a, p], now: [a, p], kind: null, was: camShows(), busy, waits, man: defending() ? humanId : null };
        // Without calls at the line a press on a man picks him at once: here it waits for the lift, since it may be half a pull.
        if (waits) return;
      }
    }
    // Open field: a swipe turns the camera, or raises it (J, 2026-12-31), before and after the snap, either side of the ball, carrying too (the moves are the d-pad's).
    // A tap stays the field's (`up`).
    if (!placing && !covered && camTouch === null && dialOn() && openField(p, e)) {
      camTouch = { id: e.pointerId, last: p, on: false, axis: 'turn' };
      // With the ball to throw it is a tap on the field too, until it swipes: the lift throws, or the hold a bullet.
      if (!(throwControl === 'tap' && canThrow())) return;
    }
    if (stage.kind === 'live' && within(p, padCentre(), PL.radiusPx.moves)) carryRun = carryOn(carryRun, now, AW);
    if (!placing && !covered && catchNow() && within(p, padCentre(), PL.radiusPx.moves)) {
      catchTouches.set(e.pointerId, { from: { ...p }, swiped: false });
      const g = padGesture(p, p, 0, 0, padCentre(), PL.longPressMs, SWIPE);
      if (g?.kind === 'way') pending.push({ type: 'catchCall', call: catchWay(g.way) });
      return;
    }
    // After the whistle, your ball again: a press on the d-pad waits for its lift (`rushLift`).
    if (rushNow().hurry && within(p, padCentre(), PL.radiusPx.moves)) {
      padTouches.set(e.pointerId, { start: { ...p }, hit: null, centre: { ...padCentre() }, ...viewport() });
      return;
    }
    // A press before the ending has been seen (a flick or steer the whistle beat) does nothing (`endingSeen`).
    if (stage.kind === 'result' || (stage.kind === 'theirs' && stage.step === 'result')) return void (!replayer?.drawing && tapOn());
    if (defending()) {
      if (curr.phase === 'presnap') {
        if (within(p, padCentre(), PL.radiusPx.moves)) earlyPress = now;
        if (lineCallsOn() && linePad === null && within(p, padCentre(), PL.radiusPx.moves)) {
          linePad = { id: e.pointerId, start: { ...p }, centre: { ...padCentre() }, ...viewport() };
          return;
        }
        const hit = defenderAt(p);
        if (hit) {
          lastPick = hit;
          takeDefender(hit);
          // The same finger may flick him a job (`jobOf`), read as it lifts.
          if (lineCallsOn() && lineTouch === null) lineTouch = { id: e.pointerId, man: hit, kind: 'defender', ...viewport() };
        }
        return;
      }
      const c = dialCentre();
      if (steerTouch === null && Math.hypot(p.x - c.x, p.y - c.y) <= T.dial.grabRadiusPx) {
        steerTouch = e.pointerId;
        thumb = defenseDial(p, c, T);
        sendSteer();
      } else if (duOn() && camTouch?.id !== e.pointerId && (e.pointerType !== 'mouse' || within(p, padCentre(), PL.radiusPx.moves) || duOnWord(p, padCentre(), duChoices(yourMan(), cfg(), DU)))) {
        const words = duChoices(yourMan(), cfg(), DU);
        const onPad = within(p, padCentre(), PL.radiusPx.moves) || duOnWord(p, padCentre(), words);
        // Nothing to choose between: the action goes as the finger lands, as the big button's did.
        // The first moments of a rush, a tap is off the ball at once; the same finger can still swipe a move.
        const off = onPad && canGo();
        if (off) getOff();
        const now1 = off || (onPad && !duRushCue(yourMan(), cfg()) && Object.keys(words).length === 0);
        if (now1 && !off) defAct();
        const way = onPad ? duPress(p, padCentre(), words) : null;
        duTouches.set(e.pointerId, { start: { ...p }, onPad, action: duAction(), arm: way && { way, move: words[way]!.move }, fired: false, acted: now1 });
      } else if (e.pointerType === 'mouse') mouseSteer = fieldAt(p);
      return;
    }
    if (!yours()) return;
    // Placing: a press on a control picks it up.
    if (placing) {
      const id = controlAt(p, placesNow(), PL);
      if (id && !placing.drag) placing.drag = { id, pointerId: e.pointerId, at: p };
      return;
    }
    // Before the snap, a long press on a control picks it up to move it (the finger stays down: drag it).
    if (stage.kind === 'presnap' && !watching && !covered) {
      const under = controlAt(p, placesNow(), PL);
      // The d-pad is picked up by its middle only: a finger resting on an arm never gets in the way of another on HIKE.
      const id = under === 'moves' && !within(p, padCentre(), SWIPE.hikePx) ? null : under;
      if (id && picksUpOnLongPress(id, PL)) armLongPress(e.pointerId, id);
      else clearPress(e.pointerId);
    }
    // Before the snap: the d-pad first (a tap in its middle hikes, a swipe or a press toward a way calls that play, a
    // receiver under it waits for a tap; inside HIKE's circle HIKE wins), then the seconds dial and the run stick, then a
    // receiver under the thumb (his routes), then a press elsewhere puts a picked one down.
    const hit = stage.kind === 'presnap' && !tut ? receiverAt(p) : null;
    const hitAt = hit ? receiverScreen(hit) : null;
    const hitPx = hitAt ? Math.hypot(p.x - hitAt.x, p.y - hitAt.y) : null;
    if (canTurn() && !covered && !drillRun && within(p, padCentre(), PL.radiusPx.moves)) {
      const mid = Math.hypot(p.x - padCentre().x, p.y - padCentre().y), { w, h } = viewport();
      padTouches.set(e.pointerId, { start: { ...p }, hit: mid <= SWIPE.hikePx ? null : hit, centre: { ...padCentre() }, w, h });
      return;
    }
    // Holding the ball on a pass, the d-pad fakes a throw (`next.qb`): an arm at once, a swipe as it lifts.
    if (pumpOn() && within(p, padCentre(), PL.radiusPx.moves)) {
      const c = padCentre(), { w, h } = viewport();
      if (Math.hypot(p.x - c.x, p.y - c.y) >= SWIPE.pressMinPx) pumpFake(padWay(p.x - c.x, p.y - c.y));
      else padTouches.set(e.pointerId, { start: { ...p }, hit: null, centre: { ...c }, w, h, fake: true });
      return;
    }
    // The run stick turns the camera (a receiver under it waits for a tap).
    if (canTurn() && !covered) {
      if (turned && holdTouch === null && within(p, holdCentre(), PRE.dialR + T.dial.deadZonePx)) {
        clearPress(e.pointerId);
        holdTouch = { id: e.pointerId, y: p.y, from: holdS };
        return;
      }
      const c = dialCentre();
      if (turnTouch === null && Math.hypot(p.x - c.x, p.y - c.y) <= T.dial.grabRadiusPx) {
        const knob = dialSteer(p, c, T).knob;
        turnTouch = { id: e.pointerId, knob, hit: !tut ? receiverAt(p) : null, dragged: false };
        // A thumb off the middle is turning, not holding still to move the stick.
        if (Math.hypot(knob.x, knob.y) > T.dial.deadZonePx) clearPress(e.pointerId);
        return;
      }
    }
    // Calls at the line: a man under the finger waits for its lift (a tap, or a flick on him).
    if (stage.kind === 'presnap' && lineTouch === null && lineCallsOn() && !covered) {
      const on = lineManAt(p);
      if (on && (selectedId === null || on.kind === 'receiver')) {
        clearPress(e.pointerId);
        lineTouch = { id: e.pointerId, ...on, ...viewport() };
        return;
      }
    }
    switch (presnapPress(hitPx, null, stage.kind === 'presnap' && selectedId !== null)) {
      case 'receiver':
        clearPress(e.pointerId);
        return select(hit);
      case 'unpick':
        return select(null);
      default:
        break;
    }
    // The flick: a thumb that lands on the throw stick flicks a throw (nearer the run stick than the throw stick, the
    // run stick has it: they can sit close).
    const tc = throwCentre(), dc = dialCentre();
    if (throwControl === 'flick' && flick === null && canThrow() && within(p, tc, flickTuning.startPx) && Math.hypot(p.x - tc.x, p.y - tc.y) <= Math.hypot(p.x - dc.x, p.y - dc.y)) {
      flick = { id: e.pointerId, start: { ...p, at: now }, samples: [{ ...p, at: now }] };
      flickMark = null;
      attempted = true;
      return;
    }
    // Tap to throw: a finger on open field (not on a control; until it swipes, and turns the camera) throws at once on a quick tap, or as a bullet once held.
    if (throwControl === 'tap' && tapDown === null && (e.pointerType !== 'mouse' || e.button === 0) && canThrow() && (camTouch?.id === e.pointerId || !controlAt(p, placesNow(), PL)) && !within(p, dialCentre(), T.dial.grabRadiusPx)) {
      const id = e.pointerId;
      tapDown = { id, start: { ...p, at: now }, fired: false, ...placeStart(p, id) };
      attempted = true;
      pressTimers.set(id, setTimeout(() => {
        pressTimers.delete(id);
        const d = tapDown, moved = touches.get(id)?.moved ?? 0;
        if (!d || d.id !== id || d.fired) return;
        const verdict = tapHold(performance.now() - d.start.at, moved, TAP);
        if (verdict === 'cancel' && d.place) return holdPlaced(d);
        // Two fingers are down and still: resting before they pull is no bullet.
        if (pair?.a === id) return void (tapDown = null);
        if (verdict !== 'bullet') return;
        // A finger already creeping is a slow turn, not a hold.
        if (camTouch?.id === id && moved > DIAL.stillPx) {
          const last = touches.get(id)?.samples.at(-1);
          camTouch.on = true;
          if (last) camTouch.last = { x: last.x, y: last.y };
          tapDown = null;
          return;
        }
        d.fired = true;
        const sent = tapThrow(d.start, 'bullet');
        // A hold that threw is spent; one with nowhere to throw can still turn the camera.
        if (camTouch?.id === id && !sent) tapDown = null;
      }, TAP.holdMs));
      return;
    }
    // A press on open field is its tap or the camera's turn, and no other control's.
    if (camTouch?.id === e.pointerId) return;
    // Holding the ball on a pass: the run stick moves him in the pocket (past its rim and held, or across the line, he runs).
    if (!curr.yac && !learnedStick() && yours() && momentOf(curr) === 'throw' && sling === null && flick === null) {
      const c = dialCentre();
      if (steerTouch === null && Math.hypot(p.x - c.x, p.y - c.y) <= T.dial.grabRadiusPx) {
        steerTouch = e.pointerId;
        thumb = dialSteer(p, c, T);
        pocketIn(pocketStep(POCKET_IDLE, screenSampleToField((pocketRaw = stickAt(p, now)), yawNow(), DIAL)));
        return;
      }
    }
    if ((curr.yac || learnedStick()) && yours()) {
      const c = dialCentre();
      if (steerTouch === null && Math.hypot(p.x - c.x, p.y - c.y) <= T.dial.grabRadiusPx) {
        steerTouch = e.pointerId;
        thumb = dialSteer(p, c, T);
        sendSteer();
        const r = stickStep(stick, stickAt(p, now), now, MV.stick);
        stick = r.state;
        stickMoves(r.moves);
      } else if (e.pointerType === 'mouse' && !(onPitch({ ...p, at: now }, padCentre(), ballSnappedAt, PITCH) && pitchNow().length > 0)) {
        // (A click on PITCH is a pitch, as a tap is; held anywhere else, he runs there.)
        mouseSteer = fieldAt(p);
      }
      return;
    }
    if (e.pointerType === 'mouse' && canThrow()) {
      // A receiver, or his catch dot: hold for a bullet (RedZone's mouse); anywhere else starts a pull.
      const hit = receiverAt(p);
      const q = fieldAt(p);
      const qb = qbOf();
      const dot = !hit && q && qb ? snapToDot(q, qb.pos, dots.curr, snapRule()) : null;
      const id = hit ?? dot?.receiverId;
      if (id) {
        aiming = { id, since: now, key: null };
        return;
      }
    }
    if (throwControl === 'sling' && canAim() && sling === null) {
      sling = { id: e.pointerId, start: { ...p, at: now }, samples: [{ ...p, at: now }], pull: { x: 0, y: 0 } };
      attempted = true;
    }
  }
  /**
   * The camera's turn set (a swipe, or a view picked from the sheet, the HUD button or C): a thumb on the run,
   * defense or pocket stick steers by the new turn at once.
   */
  function setCamYaw(y: number, now = performance.now()): void {
    // A turn made by hand (or a view picked) stays where it is put: the hold lets go of the camera.
    camHold = null;
    applyYaw(y, now);
  }
  function applyYaw(y: number, now = performance.now()): void {
    camYaw = y;
    if (thumb && pocket && pocketRaw) pocketIn(pocketStep(pocket, screenSampleToField({ ...pocketRaw, at: now }, yawNow(), DIAL)));
    else if (thumb) sendSteer();
  }
  /** A finger on the d-pad during the flight, now at `p`: far enough from where it landed, it calls the catch its way (once). */
  function catchSwipe(id: number, p: Vec): void {
    const c = catchTouches.get(id);
    if (!c || c.swiped || !catchNow() || Math.hypot(p.x - c.from.x, p.y - c.from.y) < SWIPE.swipeMinPx) return;
    c.swiped = true;
    pending.push({ type: 'catchCall', call: catchWay(padWay(p.x - c.from.x, p.y - c.from.y)) });
  }
  /** Two fingers on the field: once they pull, slide or go sideways together they do that, and what either was about to do is off. True: this move was the pair's. */
  function pairMove(d: NonNullable<typeof pair>, id: number, p: Vec): boolean {
    d.now = id === d.a ? [p, d.now[1]] : [d.now[0], p];
    if (!d.kind) {
      d.kind = pairKind(d.from, d.now, d.busy);
      if (!d.kind) return false;
      d.was = takeCamera();
      // It starts where it became one, so the camera doesn't jump.
      d.from = [d.now[0], d.now[1]];
      for (const x of [d.a, d.b]) {
        if (tapDown?.id === x && !tapDown.fired) tapDown = null;
        if (lineTouch?.id === x) lineTouch = null;
        duTouches.delete(x);
        clearPress(x);
      }
      // The second finger landed on one of your men, and he was yours to play from the press: it was half a pull, so you keep the one you had.
      if (d.man && curr.phase === 'presnap' && defending() && humanId !== d.man) { lastPick = d.man; takeDefender(d.man); }
      camTouch = { id: d.a, last: midOf(...d.now), on: true, axis: 'turn' };
      return true;
    }
    if (d.kind === 'turn') {
      const mid = midOf(...d.now), yaw = swipeYaw(camYaw, mid.x - camTouch!.last.x, DIAL);
      camTouch!.last = mid;
      if (canTurn() && yaw !== camYaw) turned = true;
      setCamYaw(yaw, performance.now());
      return true;
    }
    const shown = takeCamera();
    camSet = d.kind === 'zoom' ? grounded(pulled(d.was, spreadOf(...d.from), spreadOf(...d.now)), shown.zoom, camRestM) : slid(d.was, midOf(...d.from).y - midOf(...d.now).y, viewport().h);
    return true;
  }
  function move(e: PointerEvent): void {
    if (kick.active) return kick.move(e.pointerId, local(e));
    const t = touches.get(e.pointerId);
    const p = local(e);
    const now = performance.now();
    catchSwipe(e.pointerId, p);
    if (t) {
      t.moved = Math.max(t.moved, Math.hypot(p.x - t.x, p.y - t.y));
      t.samples.push({ ...p, at: now });
    }
    if (pair && (e.pointerId === pair.a || e.pointerId === pair.b) && pairMove(pair, e.pointerId, p)) return;
    const du = duTouches.get(e.pointerId);
    if (du) {
      const way = du.fired ? null : duSwipe(du.start, p, du.onPad, DU);
      if (way) {
        du.fired = true;
        duWay(way);
      }
      return;
    }
    if (camTouch && e.pointerId === camTouch.id) {
      if (camTouch.spent) return;
      if (!camTouch.on) {
        // Not a swipe yet; or its hold already threw the bullet, and it is spent.
        if ((t?.moved ?? 0) <= DIAL.swipePx || (tapDown?.id === e.pointerId && tapDown.fired)) return;
        camTouch.on = true;
        camTouch.axis = swipeAxis(p.x - camTouch.last.x, p.y - camTouch.last.y);
        takeCamera();
        // The turn starts where it became a swipe, so the camera doesn't jump to catch up with the thumb.
        const from = camTouch.last, far = Math.hypot(p.x - from.x, p.y - from.y), k = far > 0 ? Math.min(1, DIAL.swipePx / far) : 1;
        camTouch.last = { x: from.x + (p.x - from.x) * k, y: from.y + (p.y - from.y) * k };
        if (tapDown?.id === e.pointerId) tapDown = null;
        clearPress(e.pointerId);
      }
      if (camTouch.axis === 'height') {
        const now = takeCamera();
        camSet = raised(now, camTouch.last.y - p.y, camRestM);
        camTouch.last = p;
        return;
      }
      const yaw = swipeYaw(camYaw, p.x - camTouch.last.x, DIAL);
      camTouch.last = p;
      if (canTurn() && yaw !== camYaw) turned = true;
      setCamYaw(yaw, now);
      return;
    }
    if (holdTouch && e.pointerId === holdTouch.id) {
      holdS = scrollHold(holdTouch.from, holdTouch.y - p.y, PRE);
      return;
    }
    if (turnTouch && e.pointerId === turnTouch.id) {
      turnTouch.knob = dialSteer(p, dialCentre(), T).knob;
      if (t && t.moved > T.tapMaxMovePx) turnTouch.dragged = true;
      if (Math.hypot(turnTouch.knob.x, turnTouch.knob.y) > T.dial.deadZonePx) clearPress(e.pointerId);
      return;
    }
    if (placing?.drag && e.pointerId === placing.drag.pointerId) {
      placing.drag.at = p;
      return;
    }
    if (tapDown?.place && e.pointerId === tapDown.id) tapDown.place.at = p;
    if (flick && e.pointerId === flick.id) {
      flick.samples.push({ ...p, at: now });
      trimTrail(flick.samples, now, FT.windowMs * 4);
    }
    if (sling && e.pointerId === sling.id) {
      sling.samples.push({ ...p, at: now });
      while (sling.samples.length > 2 && now - (sling.samples[0]?.at ?? now) > T.sling.releaseWindowMs * 2) sling.samples.shift();
      sling.pull = { x: p.x - sling.start.x, y: p.y - sling.start.y };
    }
    if (e.pointerId === steerTouch && pocket && !curr.yac) {
      thumb = dialSteer(p, dialCentre(), T);
      pocketIn(pocketStep(pocket, screenSampleToField((pocketRaw = stickAt(p, now)), yawNow(), DIAL)));
    } else if (e.pointerId === steerTouch) {
      thumb = defending() ? defenseDial(p, dialCentre(), T) : dialSteer(p, dialCentre(), T);
      sendSteer();
      if (!defending()) {
        const r = stickStep(stick, stickAt(p, now), now, MV.stick);
        stick = r.state;
        stickMoves(r.moves);
      }
    } else if (mouseSteer && e.pointerType === 'mouse') mouseSteer = fieldAt(p);
  }
  function up(e: PointerEvent): void {
    feel.release();
    if (kick.active) return kick.upAt(e.pointerId, performance.now());
    const t = touches.get(e.pointerId);
    touches.delete(e.pointerId);
    const now = performance.now();
    const p = local(e);
    clearPress(e.pointerId);
    // One of two fingers lifted: the pair is over, whichever it was.
    if (pair && (e.pointerId === pair.a || e.pointerId === pair.b)) {
      const { a, b, kind, waits } = pair;
      pair = null;
      if (kind) {
        // They moved the camera: the other finger is done too.
        if (e.pointerId === a) {
          camTouch = null;
          touches.delete(b);
        } else if (camTouch) camTouch.spent = true;
        return;
      }
      // They did nothing together, so this lift is its own. A second finger whose press waited: its tap picks the man under it.
      if (waits && e.pointerId === b) {
        if (!t || curr.phase !== 'presnap' || now - t.at > T.tapMaxMs || t.moved > T.tapMaxMovePx || underRoutes() || tut) return;
        const man = defending() ? defenderAt(p) : canTurn() ? receiverAt(p) : null;
        if (man && defending()) { lastPick = man; takeDefender(man); } else if (man) select(man);
        return;
      }
    }
    const du = duTouches.get(e.pointerId);
    if (du) {
      duTouches.delete(e.pointerId);
      if (du.fired || !defending()) return;
      const way = duSwipe(du.start, p, du.onPad, DU);
      if (way) return duWay(way);
      // On the pad any lift that wasn't a swipe is the one-button play, however slow, if it is still the play it landed
      // on (a thumb waiting for the ring never dives because he came free); off it only a tap switches.
      // A press on an arm is the word that was on it as the finger landed, if it still says that.
      if (du.arm && !du.acted) return void (duChoices(yourMan(), cfg(), DU)[du.arm.way]?.move === du.arm.move && duWay(du.arm.way));
      if (du.onPad) return void (!du.acted && du.action !== null && duAction() === du.action && defAct());
      if (t && now - t.at <= T.tapMaxMs && t.moved <= T.tapMaxMovePx) switchNearest();
      return;
    }
    if (linePad?.id === e.pointerId) {
      const d = linePad;
      linePad = null;
      // A phone turned under the finger: nothing.
      const c = padCentre(), { w, h } = viewport();
      if (!t || w !== d.w || h !== d.h || !defending() || !lineCallsOn() || Math.hypot(c.x - d.centre.x, c.y - d.centre.y) > 1) return;
      // However long it was held: nothing is picked up from here on their ball.
      const g = padGesture(d.start, p, t.moved, 0, d.centre, PL.longPressMs, SWIPE);
      if (g) lineMove(g.kind === 'hike' ? showMove(curr, cfg(), LC) : defensePad(curr, g.way, flipDeg() !== 0, cfg(), LC));
      return;
    }
    if (lineTouch?.id === e.pointerId) {
      const l = lineTouch;
      lineTouch = null;
      const { w, h } = viewport();
      if (t && w === l.w && h === l.h) lineLift(l, { x: p.x - t.x, y: p.y - t.y });
      return;
    }
    if (camTouch && e.pointerId === camTouch.id) {
      const { on } = camTouch;
      camTouch = null;
      if (on) return;
      // A tap goes through. After the snap it is the field's, below. Before it: the man under it (your receiver's routes,
      // the defender to play), else the picked one is put down.
      if (curr.phase === 'presnap') {
        // A long rest is no tap; nor is a lift under a route card another finger opened.
        if (!t || now - t.at > T.tapMaxMs || underRoutes()) return;
        if (defending()) {
          const man = defenderAt(p);
          if (man) {
            lastPick = man;
            return takeDefender(man);
          }
        } else if (canTurn() && !tut) {
          const man = receiverAt(p);
          if (man || selectedId !== null) return select(man);
        }
        return;
      }
    }
    if (holdTouch && e.pointerId === holdTouch.id) {
      holdTouch = null;
      return;
    }
    if (turnTouch && e.pointerId === turnTouch.id) {
      // A tap on the stick: the receiver under it (his routes), else the picked one is put down.
      const { hit, dragged } = turnTouch;
      turnTouch = null;
      if (!dragged && t && now - t.at <= T.tapMaxMs) {
        if (hit) return select(hit);
        if (selectedId !== null) return select(null);
      }
      return;
    }
    if (placing) {
      const d = placing.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      placing.drag = null;
      const { w, h } = viewport();
      const kind = layoutKind(), places = layouts[kind];
      const next = dropControl(places, d.id, p, w, h, qbScreen(), controlsSide, plNow(), kind);
      if (next) {
        layouts = { ...layouts, [kind]: next };
        saveLayout(diffStore, kind, next);
      } else hud.setHint(CONTROL_PLACES.noRoom, true);
      return;
    }
    catchSwipe(e.pointerId, p);
    const catchFrom = catchTouches.get(e.pointerId);
    catchTouches.delete(e.pointerId);
    const d = padTouches.get(e.pointerId);
    if (d) {
      padTouches.delete(e.pointerId);
      // A finger that came down to fake a throw is only ever that, whatever the play has done since.
      if (d.fake) {
        const g = t && stage.kind === 'live' && pumpOn() ? padGesture(d.start, p, t.moved, now - t.at, d.centre, PL.longPressMs, SWIPE) : null;
        if (g?.kind === 'way') pumpFake(g.way);
        return;
      }
      if (stage.kind === 'result') {
        // Up or down counts toward the hurry-up or a spike; any other press goes on, as a press off the d-pad does.
        const g = t ? padGesture(d.start, p, t.moved, now - t.at, d.centre, PL.longPressMs, SWIPE) : null;
        const kind = g?.kind === 'way' ? rushWay(g.way) : null;
        const was = stage;
        if (kind && t) rushPress(kind, t.at);
        else tapOn();
        // The hurry-up went on: this press is spent too.
        if (stage !== was) wentOn = true;
        return;
      }
      // Held through a turned phone, a moved d-pad or a card coming up over it: nothing.
      const { w, h } = viewport(), c = padCentre();
      if (!t || !canTurn() || underRoutes() || w !== d.w || h !== d.h || Math.hypot(c.x - d.centre.x, c.y - d.centre.y) > 1) return;
      const moved = Math.max(t.moved, Math.hypot(p.x - d.start.x, p.y - d.start.y));
      const g = padGesture(d.start, p, moved, now - t.at, d.centre, PL.longPressMs, SWIPE);
      const tap = moved <= SWIPE.tapMovePx && now - t.at < PL.longPressMs;
      if (tap && d.hit) return select(d.hit);
      if (g?.kind === 'hike') {
        sling = null;
        return snapNow();
      }
      if (g?.kind === 'way') {
        // Still mashing up after the hurry-up came: not a play call.
        if (inTail(rushTail, rushWay(g.way), t.at, AW)) return void (rushTail = { kind: rushTail!.kind, at: t.at });
        return padCall(g.way);
      }
      if (tap && selectedId !== null) return select(null);
      return;
    }
    if (flick && e.pointerId === flick.id) {
      const f = flick;
      flick = null;
      return flickRelease(f, p, now);
    }
    if (tapDown && e.pointerId === tapDown.id) {
      const d = tapDown;
      tapDown = null;
      const style = tapRelease(now - d.start.at, t?.moved ?? 0, d.fired, TAP);
      if (style) tapThrow(d.start, style);
      else if (d.place && !d.fired) placedThrow({ ...d, place: { ...d.place, at: p } }, 'touch');
      return;
    }
    if (e.pointerId === steerTouch && pocket) {
      pocketIn(pocketStep(pocket, null));
      pocket = null;
      steerTouch = null;
      thumb = null;
      return;
    }
    if (e.pointerId === steerTouch) {
      steerTouch = null;
      thumb = null;
      sendSteer();
      if (!defending()) {
        const r = stickStep(stick, null, now, MV.stick);
        stick = r.state;
        stickMoves(r.moves);
      }
      return;
    }
    const tap = !!t && now - t.at <= T.tapMaxMs && t.moved <= T.tapMaxMovePx;
    if (mouseSteer && e.pointerType === 'mouse') {
      mouseSteer = null;
      sendSteer();
      if (tap && defending()) switchNearest();
      return;
    }
    if (defending()) {
      if (tap) switchNearest();
      return;
    }
    if (aiming && aiming.key === null) return release(now);
    if (catchFrom?.swiped) return;
    // Your fumble is loose (`next.bl`): a tap or a flick, on the d-pad or anywhere off the dial, sends your nearest man for it.
    if (looseLive(curr) && yours() && t) {
      // Not a thumb back on the run stick, nor one that was only resting.
      const c = dialCentre(), dial = Math.hypot(t.x - c.x, t.y - c.y) <= T.dial.grabRadiusPx;
      if (!dial && classifyGesture([...t.samples, { ...p, at: now }], T.tapMaxMs, T.tapMaxMovePx, MV.gestures)) queueMove({ move: BL_GO });
      return;
    }
    if (curr.yac && yours() && t) {
      // Off the dial while carrying: a tap on Pitch, in the d-pad's middle, pitches it; a flick is a move, read as the finger lifts (timed from when it
      // started to move, so resting it until the moment is right still flicks); a resting thumb does nothing.
      const all = [...t.samples, { ...p, at: now }];
      const g = classifyGesture(all, T.tapMaxMs, T.tapMaxMovePx, MV.gestures);
      if (g?.kind !== 'tap') {
        const late = g?.kind === 'move' ? g : classifyGesture(motionOf(all, T.tapMaxMovePx), T.tapMaxMs, T.tapMaxMovePx, MV.gestures);
        if (late?.kind === 'move') queueMove(late);
        return;
      }
      if (catchFrom || !onPitch(t, padCentre(), ballSnappedAt, PITCH) || pitchNow().length === 0) return;
      lateralTaps = { count: (lateralTaps?.count ?? 0) + 1, at: now };
      return;
    }
    if (!sling || e.pointerId !== sling.id) return;
    sling.samples.push({ ...p, at: now });
    const { style, aimFrom } = slingRelease(sling.samples, now, T);
    const from = aimFrom ?? { ...p, at: now };
    sling.pull = { x: from.x - sling.start.x, y: from.y - sling.start.y };
    const target = aimTarget();
    sling = null;
    if (!target) return;
    if (curr.phase === 'presnap') {
      snapThrow = { spot: target.spot, style };
      snapNow();
      return;
    }
    const qb = qbOf();
    if (qb && canThrow()) pending.push(throwFor(target.spot, qb.pos, style, dots.curr, snapRule()));
  }

  /** The d-pad fakes a throw now: Passing on (`next.qb`), your quarterback holding the ball on a live pass. */
  const pumpOn = () => cfg().next.qb.enabled && (!tut || !!lesson()?.pump) && !curr.yac && canThrow();
  function pumpFake(way: PadDirection): void {
    const qb = qbOf(), aim = qb && canPump(curr, cfg()) ? pumpAim(way, yawNow(), qb.pos, dots.curr) : null;
    if (aim) pending.push({ type: 'pumpFake', x: aim.x, y: aim.y });
  }

  /** Whether a spot on the screen is on a control or just off its edge: a tap there is a missed press, not a throw away. */
  const byControl = (p: Vec) => {
    if (within(p, dialCentre(), T.dial.grabRadiusPx + TAP.away.clearPx)) return true;
    const clear = Object.fromEntries(Object.entries(PL.radiusPx).map(([id, r]) => [id, r + TAP.away.clearPx])) as typeof PL.radiusPx;
    return !!controlAt(p, placesNow(), { ...PL, radiusPx: clear });
  };
  /**
   * Tap to throw: a finger down at `at` throws as `style` (src/game/tap_throw.ts): to the leading dot under it, else to
   * the spot; a quick tap well behind him or past a sideline throws it away. Whether it threw.
   */
  function tapThrow(at: Vec, style: ThrowStyle): boolean {
    const qb = qbOf();
    if (!qb || !canThrow()) return false;
    const { w, h } = viewport();
    const shown: TapDot[] = dots.curr.map((d) => ({ receiverId: d.receiverId, spot: d.at, at: field.screenAt(venue.camera, d.at, w, h) }));
    const ground = fieldAt(at);
    const away = style === 'touch' && !byControl(at) && !receiverAt(at) && tapsAway(at, shown, ground, qb.pos, cfg().sport.field.widthYds, TAP);
    const input: PlayerInput | null = away ? { type: 'throwAway' } : tapThrowInput(at, shown, ground, qb.pos, style, TAP);
    if (input) pending.push(input);
    return !!input;
  }

  /** Ball placement (src/game/next/placement_drag.ts): a finger landing on a receiver's dot may drag the ball off him. Never while it may turn the camera. */
  /** By this snap's own config: a switch flipped since the line-up counts from the next one. */
  function placementOn(): boolean {
    return !tut && cfg().next.qb.enabled && cfg().next.qb.placement.enabled;
  }
  function placeStart(p: Vec, id: number): { place?: { receiverId: string; at: Vec } } {
    if (camTouch?.id === id || !placementOn()) return {};
    const { w, h } = viewport();
    const dot = dotUnder(p, dots.curr.map((d) => ({ receiverId: d.receiverId, spot: d.at, at: field.screenAt(venue.camera, d.at, w, h) })), TAP);
    return dot ? { place: { receiverId: dot.receiverId, at: p } } : {};
  }
  /** Where a dragged finger puts the ball now, off its receiver's dot as it runs; `null` when it isn't dragged (or he has no dot). */
  function placedSpot(d: NonNullable<typeof tapDown>): Vec | null {
    const dot = d.place && dots.curr.find((o) => o.receiverId === d.place?.receiverId);
    const off = d.place && placementOffset(d.place.at.x - d.start.x, d.place.at.y - d.start.y, TAP.slopPx, yawNow());
    return dot && off ? placementSpot(dot.at, off, cfg().sport.field.widthYds) : null;
  }
  function placedThrow(d: NonNullable<typeof tapDown>, style: ThrowStyle): boolean {
    const spot = placedSpot(d), qb = qbOf();
    const input = spot && qb && canThrow() ? tapThrowInput(d.start, [], spot, qb.pos, style, TAP) : null;
    if (input) pending.push(input);
    return !!input;
  }
  /** Dragged and still down: the bullet leaves at `bulletMs`. */
  function holdPlaced(d: NonNullable<typeof tapDown>): void {
    pressTimers.set(d.id, setTimeout(() => {
      pressTimers.delete(d.id);
      if (tapDown === d && !d.fired) d.fired = placedThrow(d, 'bullet');
    }, Math.max(0, d.start.at + DEFAULT_PLACEMENT_DRAG.bulletMs - performance.now())));
  }

  /** The flick's ball speed for the input: only a finite number above 0 is ever sent (Infinity or NaN would play as no speed, and not log). */
  const speedOf = (v: number | undefined): { speedYdsPerS?: number } => (v !== undefined && Number.isFinite(v) && v > 0 ? { speedYdsPerS: v } : {});

  /** A flick lifts at `p`: the throw (`flickThrow`): onto a catch dot near where it comes down, else to that spot; behind the QB, thrown away. */
  /** A flick lifted at `p`: the release rules are pure (`flickRelease` in src/game/flick_throw.ts); this sends what they say. */
  function flickRelease(f: { start: Sample; samples: Sample[] }, p: Vec, now: number): void {
    const qb = qbOf();
    if (!qb || !canThrow()) return;
    f.samples.push({ ...p, at: now });
    const out = releaseRule({ start: f.start, end: p, lift: fieldAt(p), qb: qb.pos, samples: f.samples, now, arm: armNow(), flight: cfg().qb.flight, dots: dots.curr, snap: snapRule() }, FT, flickTuning);
    switch (out.kind) {
      case 'none':
        return;
      case 'hint':
        return void hud.setHint(out.words, true);
      case 'away':
        return void pending.push({ type: 'throwAway' });
      case 'throw':
        pending.push({ type: 'throw', receiverId: out.receiverId, style: out.style, ...speedOf(out.speedYdsPerS) });
        if (out.throw) flickMark = { aim: out.throw.aim, land: out.land, short: false, words: flickMarkWords(out.throw), at: now };
        return;
      case 'throwAt':
        pending.push({ type: 'throwAt', x: out.spot.x, y: out.spot.y, style: out.style, ...speedOf(out.speedYdsPerS) });
        flickMark = { aim: out.throw.aim, land: out.spot, short: out.throw.short, words: flickMarkWords(out.throw), at: now };
        return;
    }
  }

  function keydown(e: KeyboardEvent): void {
    feel.release();
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === '?' && adjustAt === null) {
      e.preventDefault();
      return helpAt === null ? openHelp() : closeHelp();
    }
    // The Save to reel sheet takes the keys.
    if (saving) return;
    // A replay from the pause menu takes the keys (it closes on Escape, back to the menu).
    if (replay.busy) return;
    if (helpAt !== null) {
      if (e.key === 'Escape' || e.key === 'Enter') closeHelp();
      return;
    }
    // The Adjust camera mode takes the keys while it's open; Escape or Enter is Done.
    if (adjustAt !== null) {
      if (e.key === 'Escape' || e.key === 'Enter') closeAdjust();
      return;
    }
    // The pause menu (M): open it, or with it open, close it (Resume).
    if (C.pause.keys.includes(e.key.toLowerCase()) && !e.ctrlKey && !e.metaKey && !e.altKey && demoMs === null && (sheetAt === null || hud.sheetOpen)) {
      e.preventDefault();
      return openPause();
    }
    // The difficulty sheet takes the keys while it's open; Escape closes it.
    if (sheetAt !== null) {
      if (e.key === 'Escape') closeSheet();
      return;
    }
    // Deep or onside: 1 or 2, and nothing else until it is answered.
    if (onsideOpen) {
      if (e.key === '1') pickDeep();
      else if (e.key === '2') pickOnside();
      return;
    }
    if (kick.active) {
      if (kick.key(e.key, true, performance.now(), e.repeat)) e.preventDefault();
      return;
    }
    // The demo throws: Enter, Space or Esc skips them; other keys wait.
    if (demoMs !== null) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        endDemo();
      }
      return;
    }
    // A top play from a card: the same keys skip it; the card behind it hears none.
    if (replayer?.showing) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        if (!e.repeat) replayer.finish();
      }
      return;
    }
    // A lesson's card: Enter, Space or Esc does what a tap on it does.
    if (hud.thumbsOpen) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        closeCard();
      }
      return;
    }
    // The quarter card: Enter, Space or Esc goes on; other keys wait.
    if (qrGo) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        // Enter on "Top play" is that button's, and a key still held from skipping the top play is spent.
        if (e.target instanceof HTMLElement && e.target.classList.contains('top-play') && e.key !== 'Escape') return;
        e.preventDefault();
        if (!e.repeat || !ptOn()) qrGo();
      }
      return;
    }
    sound.unlock();
    const key = e.key.toLowerCase();
    // C: the next camera choice (Tight, Wide, Auto, then each used Custom view), at any moment of the game.
    if (key === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey) return stepView();
    // Watching: T takes over; Enter or Space goes on after a whistle; the arrows, + − and 0 are the free camera's.
    if (watching) {
      if (watchCam.key(e)) return;
      if (key === 't') takeOver();
      else if ((stage.kind === 'result' || (stage.kind === 'theirs' && stage.step === 'result')) && (K.next.includes(key) || K.hike.includes(key)) && endSeen()) goOn();
      return;
    }
    const digit = digitOfCode(e.code);
    // Your clock from a picker: O a timeout, H the hurry-up (clocked games).
    if (YC.keys.timeout.includes(key) && (stage.kind === 'call' || (stage.kind === 'theirs' && stage.step === 'call'))) return pressTimeout();
    if (YC.keys.hurry.includes(key) && stage.kind === 'call') return toggleHurry();
    if (stage.kind === 'call' && fourthOpen()) {
      const b = digit === null ? undefined : fourth!.buttons[digit - 1];
      if (b) answerFourth(b.call);
      return;
    }
    if (stage.kind === 'call') {
      const list = pickerCards().filter((c) => c.play.type === tab);
      if (digit !== null && list[digit - 1]) call(list[digit - 1]!.play.id);
      else if (digit !== null && digit === list.length + 1 && tab === 'run' && kneelCard()) callClock('kneel');
      else if (key === 'tab') {
        e.preventDefault();
        tab = tab === 'run' ? 'pass' : 'run';
        showPicker();
      } else if (key === 'r' || key === 'p') {
        tab = key === 'r' ? 'run' : 'pass';
        showPicker();
      }
      return;
    }
    if (stage.kind === 'final') return;
    if (stage.kind === 'live' && !e.repeat && rushKey(key, AW)) carryRun = carryOn(carryRun, performance.now(), AW);
    const asked = rushNow().hurry ? rushKey(key, AW) : null;
    if (asked) {
      e.preventDefault();
      if (!e.repeat) rushPress(asked, performance.now());
      return;
    }
    if ((stage.kind === 'result' || (stage.kind === 'theirs' && stage.step === 'result')) && (K.next.includes(key) || K.hike.includes(key))) {
      e.preventDefault();
      if (endSeen()) goOn();
      return;
    }
    if (defending() && curr.phase === 'live') {
      if (K.steer[key]) {
        e.preventDefault();
        held.add(key);
        return sendSteer();
      }
      if (D.action.includes(key)) {
        e.preventDefault();
        if (!e.repeat && canGo()) getOff();
        else if (!e.repeat) defAct();
        return;
      }
      if (duOn() && key === DU.strafeKey) {
        held.add(key);
        return sendSteer();
      }
      if (duOn() && DU.keys[key]) {
        e.preventDefault();
        if (!e.repeat) duWay(DU.keys[key]!);
        return;
      }
      if (D.switchKeys.includes(key)) {
        e.preventDefault();
        if (!e.repeat) switchNearest();
        return;
      }
      return;
    }
    if (defending() && curr.phase === 'presnap' && D.action.includes(key)) earlyPress = performance.now();
    // Calls at the line on the keys (`LC.keys`).
    if (lineCallsOn() && !tut && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const m = lineKey(curr, key, defending(), yours(), flipDeg() !== 0, cfg(), LC);
      if (m) {
        e.preventDefault();
        return lineMove(m);
      }
    }
    if (defending() && curr.phase === 'presnap' && D.cycle.includes(key)) {
      e.preventDefault();
      const id = cycleDefender(curr.disks, humanId, e.shiftKey ? -1 : 1);
      lastPick = id;
      return takeDefender(id);
    }
    if (!yours()) {
      // A lesson on defense has no other defense to pick and no drive to sim.
      if (tut) return;
      if (key === 's' && stage.kind === 'theirs') skipDrive();
      else if (stage.kind === 'theirs' && stage.step === 'call' && digit !== null) {
        const p = defenseCards[digit - 1];
        if (p) callDefense(p.id);
      } else if (stage.kind === 'theirs' && stage.step === 'presnap' && K.back.includes(key)) recall();
      return;
    }
    // (A learned drill's man without the ball is steered from the snap, as a carrier is.)
    const moment = learnedStick() && !learned?.throws ? 'carry' : momentOf(curr);
    const mk = moment === 'carry' || (looseLive(curr) && yours()) ? MV.keys[key] : undefined;
    if (mk) {
      e.preventDefault();
      touchFirst = coarse;
      if (!e.repeat) queueMove(mk);
      return;
    }
    const how = !e.repeat && catchNow() ? DEFAULT_CATCH_PAD.keys[key] : undefined;
    if (how) {
      e.preventDefault();
      return void pending.push({ type: 'catchCall', call: how });
    }
    const aud = moment === 'presnap' && !e.shiftKey ? audibleOfKey(audibleList(), digit, selectedId !== null) : null;
    if (aud) {
      e.preventDefault();
      return audible(aud);
    }
    const a = keyAction(key, e.shiftKey, digit, moment, keys, K, curr.yac?.carrierId ?? null);
    if (!a) return;
    e.preventDefault();
    if (e.repeat && a.kind !== 'steer') return;
    switch (a.kind) {
      case 'pick':
        return select(a.receiverId);
      case 'route': {
        const sel = selectedId ? curr.disks.find((d) => d.id === selectedId) : null;
        const choice = sel ? cfg().routes.entries.filter((r) => canRun(sel, r.id))[a.index] : undefined;
        if (sel && choice) setRoute(sel.id, choice.id); // a forbidden one says why (setRoute asks the league)
        return;
      }
      case 'hike':
        return snapNow();
      case 'back':
        return selectedId ? select(null) : recall();
      case 'aim':
        if (canThrow()) aiming = { id: a.receiverId, since: performance.now(), key };
        return;
      case 'throwAway':
        if (canThrow()) pending.push({ type: 'throwAway' });
        return;
      case 'scramble':
        if (!canThrow()) return;
        pending.push({ type: 'scramble' });
        held.add(key);
        return sendSteer();
      case 'lateral':
        pending.push({ type: 'lateral', receiverId: a.receiverId });
        return;
      case 'steer':
        held.add(key);
        return sendSteer();
      case 'next':
        return goOn();
    }
  }
  function keyup(e: KeyboardEvent): void {
    if (kick.active) return void kick.key(e.key, false, performance.now());
    const key = e.key.toLowerCase();
    if (aiming?.key === key) release(performance.now());
    if (K.steer[key] || (key === DU.strafeKey && held.has(key))) {
      held.delete(key);
      sendSteer();
    }
  }
  /** A touch the browser took back (a system gesture, a call): it never throws, snaps or drops a control. */
  function cancel(e: PointerEvent): void {
    if (kick.active) return kick.cancel(e.pointerId);
    const id = e.pointerId;
    clearPress(id);
    padTouches.delete(id);
    duTouches.delete(id);
    if (lineTouch?.id === id) lineTouch = null;
    if (linePad?.id === id) linePad = null;
    catchTouches.delete(id);
    if (flick?.id === id) flick = null;
    if (tapDown?.id === id) tapDown = null;
    if (sling?.id === id) sling = null;
    if (placing?.drag?.pointerId === id) placing.drag = null;
    if (camTouch?.id === id) camTouch = null;
    if (pair && (pair.a === id || pair.b === id)) pair = null;
    if (turnTouch?.id === id) turnTouch = null;
    if (holdTouch?.id === id) holdTouch = null;
    // A steering thumb lets go as it would on a lift (it throws nothing and snaps nothing).
    if (id === steerTouch) return up(e);
    touches.delete(id);
  }
  function blur(): void {
    kick.cancel();
    catchTouches.clear();
    held.clear();
    lineTouch = linePad = null;
    aiming = null;
    sling = null;
    flick = null;
    tapDown = null;
    padTouches.clear();
    duTouches.clear();
    clearPress();
    camTouch = pair = null;
    turnTouch = holdTouch = null;
    steerTouch = null;
    thumb = null;
    pocket = null;
    stick = newStick();
    mouseSteer = null;
    touches.clear();
    sendSteer();
  }

  /** A tap on a replay skips it: on the click, so what comes up under the finger (a play's card, Menu) is not what the tap lands on. */
  function skipReplay(e: Event): void {
    if (!replayer?.drawing && !replayer?.showing) return;
    // A drag that turned the watch camera is not a tap.
    if ('clientX' in e && pressAt && Math.hypot((e as PointerEvent).clientX - pressAt.x, (e as PointerEvent).clientY - pressAt.y) > DRAG_NOT_TAP_PX) return;
    // A press on the d-pad is the hurry-up's (`rushLift`), and a button's is its own.
    if (onControl(e) || ('clientX' in e && rushNow().hurry && within(local(e as PointerEvent), padCentre(), PL.radiusPx.moves))) return;
    e.stopPropagation();
    if (replayer.showing) replayer.finish();
    else goOn();
  }
  let pressAt: { x: number; y: number } | null = null;
  const DRAG_NOT_TAP_PX = 10;
  hud.pad.addEventListener('pointerdown', (e) => { pressAt = { x: e.clientX, y: e.clientY }; }, true);
  hud.pad.addEventListener('click', skipReplay);
  // Watching (J, 2026-12-24): drag to look around, pinch or scroll to zoom, double tap (or 0) for the TV view again
  // (src/game/free_cam.ts). A tap after the whistle still goes on. No button: only ❚❚ and the camera toggle live on
  // the screen (src/game/hud_buttons.ts).
  const watchCam = freeCamHands(hud.pad, {
    enabled: () => watching && !hud.thumbsOpen,
    skip: onControl,
    onTap: () => {
      if (!(stage.kind === 'result' || (stage.kind === 'theirs' && stage.step === 'result')) || replayer?.drawing || !endSeen()) return false;
      tapOn();
      return true;
    },
  });
  hud.pad.addEventListener('pointerdown', down);
  hud.pad.addEventListener('click', spendClick, true);
  hud.pad.addEventListener('pointermove', move);
  hud.pad.addEventListener('pointerup', up);
  hud.pad.addEventListener('pointercancel', cancel);
  for (const t of ['pointerup', 'pointercancel'] as const) hud.pad.addEventListener(t, (e: PointerEvent) => topPress.delete(e.pointerId));
  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);
  window.addEventListener('blur', blur);

  function quit(): void {
    if (tut) return endTutorial('menu');
    const warn = credited ? null : opts.leaveWarning?.() ?? null;
    if (warn && !window.confirm(warn)) return;
    if (drillRun && drillSession) drillRun.onEnd?.(drillSession);
    if (learned && learned.leaving(() => { stop(); onExit(); })) return;
    // Left part-way: the rest of a run is simmed by the caller, with the chart you left it with. Never throws: a broken
    // run keeps its lineup (the caller's sim then reports the run's own error).
    if (lg && !lg.done) depthOnLeave(gameDepth, depthHurt, (l) => lg.relineup(l));
    stop();
    onExit();
  }
  function stop(): void {
    if (stopped) return;
    stopped = true;
    deck.clear();
    closeSave?.();
    cancelAnimationFrame(raf);
    clearPress();
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('keyup', keyup);
    window.removeEventListener('blur', blur);
    watchCam.dispose();
    field.dispose();
    venue.dispose();
    feelSound.off();
    sound.dispose();
  }

  // A debugging and play-testing handle (read-only use): the stage, the play and the move cue.
  const hooks: Record<string, unknown> = { stage: () => stage, play: () => curr, game: () => game, keys: () => keys, cue: () => cueNow(), flick: () => ({ control: throwControl, places: placesNow(), hike: hikeNow(), tuning: flickTuning, placing: !!placing }) };
  // Play-testing (dev server only): hand them the ball now, to reach the defense without playing a drive.
  if (import.meta.env.DEV) {
    hooks['theirBall'] = () => {
      game = { ...game, series: { ...game.series, drive: { ...game.series.drive, offense: 1 } }, drives: [1, 1] };
      hud.hideBanner();
      enter({ kind: 'theirs', step: 'call' });
    };
    // Hold their snap, snap now, and run ticks at once (SwiftShader draws a few frames a second).
    // Watch, as the pause menu's button does.
    hooks['watch'] = () => startWatching();
    hooks['holdSnap'] = () => (theirSnapAt = null);
    hooks['force'] = (id: string | null) => (forcedPlay = id);
    hooks['human'] = () => humanId;
    hooks['take'] = (id: string) => {
      lastPick = id;
      takeDefender(id);
    };
    hooks['pause'] = (on: boolean) => (devPaused = on);
    hooks['camScale'] = (k: number) => (camScale = k);
    // Each receiver's catch dot now: its field spot and where it is on the screen.
    hooks['dotsAt'] = () => dots.curr.map((d) => ({ id: d.receiverId, spot: d.at, at: field.screenAt(venue.camera, d.at, viewport().w, viewport().h) }));
    hooks['presnapCam'] = () => ({ holdS, turned, holding: camHold, at: holdCentre(), shows: camShows() });
    hooks['camView'] = (i: number, save: boolean) => pressView(i, save);
    hooks['padOffer'] = () => ({ offer: padOffer, playId: lg ? lgPick : playId, flip });
    hooks['camOn'] = (o: typeof camOn) => (camOn = o);
    // The camera dial's turn (degrees), read or set.
    hooks['camYaw'] = (y?: number) => (y === undefined ? camYaw : (camYaw = turnYaw(0, (y * Math.PI) / 180, { ...DIAL, gain: 1 })));
    // Figure detail now (how many at each level, their triangles), the lens, the device class and the last level prewarm (ms): the perf check.
    hooks['detail'] = () => ({ ...field.detailCounts(), fov: venue.camera.fov, device: venue.device, prewarmMs: field.lastPrewarmMs });
    // Treat these spots (o0, d3…) as followed, in any game (quick play has no follow list): to see the highlights.
    hooks['follow'] = (spots: string[] | null) => {
      devFollow = spots ? new Set(spots) : null;
      applyUnpainted();
    };
    hooks['highlight'] = (id: string) => {
      highlight = HIGHLIGHT.styles.find((x) => x.id === id) ?? highlight;
      applyUnpainted();
    };
    hooks['ffTo'] = (cond: string, max = 400) => {
      const f = new Function('s', `return (${cond})`) as (s: PlayState) => boolean;
      for (let i = 0; i < max && running() && !f(curr); i++) tick(performance.now());
      return curr.tick;
    };
    // Where a man stands on the screen now, px (to press on him).
    hooks['at'] = (id: string) => receiverScreen(id);
    hooks['markers'] = () => markers;
    // The catch dots as drawn (where, how open): a scripted person throws to them as a thumb would.
    hooks['dots'] = () => dots.curr;
    hooks['kneel'] = () => callClock('kneel');
    hooks['snap'] = () => snapNow();
    hooks['reads'] = () => reads;
    // Field effects: what the turf has done, and the share drawn.
    hooks['fx'] = () => (field.fx ? { ...field.fx.count, quality: field.fx.quality } : null);
    // The throw the picture knows is coming (`comingThrow`), and when the game is: for the look-ahead's own check.
    hooks['throwDue'] = () => (throwDue ? { ...throwDue, nowMs: curr.timeMs } : null);
    hooks['ff'] = (n: number, until?: string) => {
      for (let i = 0; i < n && running(); i++) {
        tick(performance.now());
        if (until && curr.events.some((e) => e.type === until)) break;
      }
      return curr.tick;
    };
    // Kicks (./next/kick.ts): your ball (or theirs) at a down and spot, and the kick on the screen.
    hooks['spot'] = (down: number, yardsToGoal: number, offense: 0 | 1 = 0, spotX = 26.65) => {
      game = { ...game, series: { ...game.series, drive: { ...game.series.drive, offense, down, distance: 8, yardsToGoal, spotX } } };
      enter(offense === 0 ? { kind: 'call' } : { kind: 'theirs', step: 'call' });
    };
    hooks['reseed'] = (seed: number) => {
      game = { ...newGame(seed, base, !!game.clock), series: game.series.plays ? game.series : newGame(seed, base).series };
      enter({ kind: 'call' });
    };
    hooks['scored'] = () => {
      game = { ...game, try: { team: 0, after: { ...game.series, drive: { ...game.series.drive, offense: 1, plays: 0 } }, option: null } };
      enter({ kind: 'call' });
    };
    // You have just scored, still behind, 90 s left: your kickoff.
    hooks['behind'] = () => {
      game = { ...game, try: null, log: [...game.log, { offense: 0, playId: 'extraPoint', outcome: 'continue', yards: 0, headline: 'Extra point good', detail: '' }],
        series: { ...game.series, score: [10, 14], drive: { ...game.series.drive, offense: 1, down: 1, distance: 10, yardsToGoal: 75, plays: 0 } }, ...(game.clock ? { clock: { ...game.clock, quarter: 4, secondsLeft: 90 } } : {}) };
      enter({ kind: 'theirs', step: 'call' });
    };
    // Is their defense still practicing for you, and what it has kept.
    hooks['report'] = () => qrTally;
    hooks['practice'] = () => ({ going: !!practicing, kept: adMemory.answers.length });
    hooks['log'] = () => liveLog?.wh.plays.length ?? 0;
    // The quick game's play log itself (its rows and their layers): for the checks that replay it.
    hooks['wh'] = () => liveLog?.wh ?? null;
    hooks['kick'] = () => kick;
    hooks['callKick'] = callKick;
    hooks['fourth'] = () => (fourthOpen() ? fourth!.buttons.map((b) => b.call) : null);
    hooks['answerFourth'] = answerFourth;
    hooks['watch'] = startWatching;
    hooks['send'] = (input: PlayerInput) => pending.push(input);
    // Whose energy bar is up, and how full.
    hooks['energy'] = () => energy.shown;
    hooks['stick'] = () => ({ stick, pending: pending.slice() });
  }
  (window as unknown as { __game?: unknown }).__game = hooks;

  enter(stage);
  raf = requestAnimationFrame(frame);
  return stop;
}

