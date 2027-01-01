/**
 * The sandbox: everything a person can bend in a league, kept in the franchise (`extra.sandbox`, no save version
 * bump: absent = nothing bent, and the league plays bit for bit as before).
 * - **players** (`players.ts`): body and rating distributions per position, for draft classes from the next offseason
 *   on (and, on request, every player now, each remembering his own body: `memory.ts`).
 * - **coaches** (`coaches.ts`): innovation and learning distributions, drawn per staff.
 * - **physics** (`physics.ts`) and **house rules** (engine `config/customRules.ts`): engine settings, written into the
 *   league's rules, so they take effect next season like the commissioner's rulebook.
 * Presets set several of these at once. Pure.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, ruleProblems, type CustomRule, type DeepPartial, type GameConfig } from '../../../engine/src';
import type { FranchiseState } from '../../franchise/types';
import { CUSTOM_PRESET, RULEBOOK, copyRule, ruleValue, withRule, withRules, type RuleValue } from '../rulebook';
import type { LeagueWorld } from '../world';
import type { AdaptState } from '../adapt/learn';
import { SANDBOX_LIMITS } from './config';
import { trimSpeed, type LeagueSpeed } from '../adapt/speed';
import { fullLearning, trimLearning, type LeagueLearning } from '../learning/config';
import { shapeStaffs, trimCoachShape, type CoachShape } from './coaches';
import { physicsLayer, trimPhysics, type PhysicsValues } from './physics';
import { PRACTICE, practiceSnapsOf } from './practice';
import { remembered, reshapePlayers, tidyBook } from './memory';
import { bodiesPastStandard, shapeBodyLimits, shapeIsEmpty, shapeRatingMax, shapeRatingMin, trimShape, type PlayerShape } from './players';

export * from './config';
export * from './dist';
export * from './players';
export * from './memory';
export * from './arrivals';
export * from './coaches';
export * from './physics';
export * from './practice';

export interface SandboxSettings {
  players?: PlayerShape;
  coaches?: CoachShape;
  /** How fast each side of the league adapts (../adapt/speed.ts); a side left out is Normal. */
  speed?: LeagueSpeed;
  /** The league's way of learning and its sliders (../learning/config.ts), only what differs from the defaults; absent: classic. */
  learning?: LeagueLearning;
  physics?: PhysicsValues;
  houseRules?: CustomRule[];
  /** Chance per tick an AI carrier laterals (0: never, today's). Lateral house rules need some laterals to fire. */
  aiLaterals?: number;
  /** Practice snaps for the house rules (`practice.ts`); absent: the standard. */
  practiceSnaps?: number;
  /** The highest rating the shapes allow (the rating map in `franchise/bridge.ts` reads it): set by `tidySandbox`. */
  ratingMax?: number;
  /** The lowest, when below 0 (the engine's `ratings.underdrive` makes those count): set by `tidySandbox`. */
  ratingMin?: number;
}

/** The most an AI carrier laterals per tick (0.5: often). */
export const AI_LATERAL_MAX = 0.5;

/** Settings without anything at the standard (what's saved). `{}` = nothing bent. */
export function tidySandbox(s: SandboxSettings): SandboxSettings {
  const out: SandboxSettings = {};
  const players = s.players ? trimShape(s.players) : {};
  if (Object.keys(players).length) out.players = players;
  const coaches = s.coaches ? trimCoachShape(s.coaches) : {};
  if (Object.keys(coaches).length) out.coaches = coaches;
  const speed = trimSpeed(s.speed);
  if (Object.keys(speed).length) out.speed = speed;
  const learning = trimLearning(s.learning);
  if (Object.keys(learning).length) out.learning = learning;
  const physics = s.physics ? trimPhysics(s.physics) : {};
  if (Object.keys(physics).length) out.physics = physics;
  if (s.houseRules?.length) out.houseRules = s.houseRules.map((r) => ({ ...r, when: r.when.map((c) => ({ ...c })), then: { ...r.then } }));
  const lat = Math.min(AI_LATERAL_MAX, Math.max(0, s.aiLaterals ?? 0));
  if (lat > 0) out.aiLaterals = lat;
  if (practiceSnapsOf(s) !== PRACTICE.standard) out.practiceSnaps = practiceSnapsOf(s);
  const rmax = shapeRatingMax(out.players);
  if (rmax > 99) out.ratingMax = Math.min(SANDBOX_LIMITS.engine.ratingMapMax, rmax);
  const rmin = shapeRatingMin(out.players);
  if (rmin < 0) out.ratingMin = Math.max(SANDBOX_LIMITS.engine.ratingMapMin, rmin);
  return out;
}

export const sandboxOf = (state: FranchiseState): SandboxSettings => (state.extra?.sandbox as SandboxSettings | undefined) ?? {};

/**
 * The franchise with these settings saved. Nothing bent in a league that never used the sandbox: none saved. Once a
 * league has used it, an empty `{}` stays when everything is set back: its players may still be past the standard
 * ranges, and the save's checks read the marker (`playerBounds`).
 */
export function withSandbox(state: FranchiseState, s: SandboxSettings): FranchiseState {
  const t = tidySandbox(s);
  const { sandbox: old, ...rest } = state.extra ?? {};
  return { ...state, extra: Object.keys(t).length || old !== undefined ? { ...rest, sandbox: t } : rest };
}

/** The engine settings the sandbox writes (`{}` when nothing engine-side is bent). */
export function sandboxEngine(s: SandboxSettings): DeepPartial<GameConfig> {
  const t = tidySandbox(s);
  let out = physicsLayer(t.physics ?? {}) as GameConfig;
  const extra: DeepPartial<GameConfig> = {};
  if (t.houseRules?.length) extra.customRules = { list: t.houseRules };
  if (t.aiLaterals) extra.yac = { lateral: { aiChancePerTick: t.aiLaterals } };
  if (!shapeIsEmpty(t.players)) {
    const b = shapeBodyLimits(t.players), std = DEFAULT_GAME_CONFIG.body;
    const units = Math.max(...Object.values(std.neutral).flatMap((n) => [Math.abs(b.weightLb[0] - n.weightLb), Math.abs(b.weightLb[1] - n.weightLb)])) / std.lbPerUnit;
    if (units > std.maxUnits) extra.body = { maxUnits: Math.min(SANDBOX_LIMITS.engine.maxUnits, Math.ceil(units)) };
    if (t.ratingMax || t.ratingMin !== undefined) extra.ratings = { ...(t.ratingMax ? { overdrive: SANDBOX_LIMITS.engine.overdrive } : {}), ...(t.ratingMin !== undefined ? { underdrive: SANDBOX_LIMITS.engine.underdrive } : {}) };
  }
  if (Object.keys(extra).length) out = deepMerge(out, extra);
  return out as DeepPartial<GameConfig>;
}

/**
 * `sandboxEngine` for a league that has played: `was`, its rules and sandbox so far. Any shape at all widens the engine's
 * count of pounds (`body.maxUnits`), which is a new game to everyone who learns from film, so five more pounds on a
 * receiver made the whole league start over. The new learning system (../learning/config.ts) writes it only for bodies
 * past the standard limits. A league that already plays with it keeps it, and one that has done without goes on so after a
 * switch back to classic: changing how a league learns never changes its game.
 */
export function leagueEngine(s: SandboxSettings, was: { rules: DeepPartial<GameConfig>; sandbox: SandboxSettings }): DeepPartial<GameConfig> {
  const engine = sandboxEngine(s), l = fullLearning(s.learning);
  if (engine.body?.maxUnits === undefined || bodiesPastStandard(s.players) || was.rules.body?.maxUnits !== undefined) return engine;
  if (!(l.system === 'new' && l.change.enabled) && shapeIsEmpty(was.sandbox.players)) return engine;
  const { body: { maxUnits: _wide, ...body }, ...rest } = engine;
  return { ...rest, ...(Object.keys(body).length ? { body } : {}) };
}

const at = (o: unknown, path: readonly string[]): unknown => path.reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined), o);

/**
 * Only the commissioner's rulebook part of a league's rules. `sandboxWrites` is the engine part the league's sandbox
 * wrote (`sandboxEngine` of its saved settings): a rule whose every path holds exactly what the sandbox wrote there came
 * from the sandbox, not the commissioner, so it isn't part of the rulebook (the field length's scaled touchback spot).
 */
export const rulebookPart = (rules: DeepPartial<GameConfig>, sandboxWrites: DeepPartial<GameConfig> = {}): DeepPartial<GameConfig> =>
  RULEBOOK.reduce<DeepPartial<GameConfig>>((acc, r) => {
    const fromSandbox = r.paths.every((p) => { const w = at(sandboxWrites, p); return w !== undefined && JSON.stringify(w) === JSON.stringify(at(rules, p)); });
    if (fromSandbox) return acc;
    // A clock no preset writes (a retune of the engine's clock since it was picked) is kept as it is, never dropped.
    const v = ruleValue(rules, r);
    return r.kind === 'preset' && v === CUSTOM_PRESET ? copyRule(acc, rules, r) : withRule(acc, r, v);
  }, {});

/**
 * A league with the sandbox applied: saved in the franchise; engine settings into the rules (from the next game on,
 * with the commissioner's rulebook kept); coaches drawn onto the staffs now (a dial set back gives each staff its own value again). Players change as draft classes arrive
 * (`addScoutingClass` reads the saved shape). `reshapeNow` puts every current player in the shape too, each from his own
 * body: twice moves nobody twice, and with the shapes at the standard everyone gets his own body back (`memory.ts`).
 */
export function applySandbox(w: LeagueWorld, s: SandboxSettings, opts: { reshapeNow?: boolean } = {}): LeagueWorld {
  const t = tidySandbox(s);
  // Before the shapes change: a league bent before the record was kept writes it from the shapes it has.
  let franchise = remembered(w.franchise);
  if (opts.reshapeNow) franchise = reshapePlayers(franchise, t.players ?? {});
  franchise = tidyBook(withSandbox(franchise, t));
  const engine = leagueEngine(t, { rules: w.rules, sandbox: sandboxOf(w.franchise) });
  // The commissioner's rules as set by hand (not what the old sandbox wrote), on top of the sandbox's engine part: where
  // both write a path (a touchback spot the field length scales), the commissioner's own pick wins.
  const book = rulebookPart(w.rules, sandboxEngine(sandboxOf(w.franchise)));
  const rules = (Object.keys(engine).length ? deepMerge(engine as GameConfig, book) : book) as DeepPartial<GameConfig>;
  const shaped = (a: AdaptState): AdaptState => shapeStaffs(a, w.franchise.seed, t.coaches ?? {}, sandboxOf(w.franchise).coaches);
  // Both systems' staffs are the same coaches (../learning/state.ts).
  return { ...w, franchise, rules, adapt: w.adapt ? shaped(w.adapt) : w.adapt, ...(w.adaptNew ? { adaptNew: shaped(w.adaptNew) } : {}) };
}

/** `applySandbox` with the rulebook picks a preset made (`book`, rulebook id → value) put into the league's rulebook first: what Apply does. */
export function applyPicks(w: LeagueWorld, s: SandboxSettings, book: Readonly<Record<string, RuleValue>>, opts: { reshapeNow?: boolean } = {}): LeagueWorld {
  return applySandbox(Object.keys(book).length ? { ...w, rules: withPreset({ rules: w.rules, sandbox: {} }, { id: 'x', label: '', blurb: '', rulebook: { ...book }, settings: {} }).rules } : w, s, opts);
}

/**
 * The engine settings house rules will be played under: the league's rulebook (the commissioner's part of `leagueRules`)
 * with any rulebook picks still pending (`book`, rulebook id → value), then the sandbox's own engine part. Outside a
 * league pass `{}` for both: the standard rulebook.
 */
export function pendingConfig(leagueRules: DeepPartial<GameConfig>, book: Readonly<Record<string, RuleValue>>, s: SandboxSettings): GameConfig {
  const rules = withRules(rulebookPart(leagueRules), book);
  return deepMerge(deepMerge(DEFAULT_GAME_CONFIG, rules as GameConfig), sandboxEngine(s) as GameConfig);
}

/** Conditions that need a lateral: they fire only on snaps where somebody laterals. */
export const LATERAL_CONDITIONS: readonly string[] = ['lateral', 'lateralCaught', 'droppedLateral'];

/**
 * Notes on a house rule that can fire but may rarely do so, in words (never a refusal): a lateral condition while AI
 * carriers start never lateraling (`aiLaterals` unset or 0). `league`: coaches there learn laterals; exhibition AI doesn't.
 */
export function houseRuleNotes(rule: CustomRule, s: SandboxSettings, league: boolean): string[] {
  const out: string[] = [];
  if (!(s.aiLaterals ?? 0) && rule.when.some((c) => LATERAL_CONDITIONS.includes(c.id))) {
    out.push(league
      ? 'AI ball carriers start never lateraling, so in sims this fires only once a coach learns that laterals pay (or raise "AI laterals to start"). Your own laterals on the game screen count.'
      : 'AI ball carriers never lateral at this setting, so this fires only on your own laterals (or raise "AI laterals to start").');
  }
  return out;
}

/** House rules that can never fire, each with its reasons in words (nothing is refused for balance). */
export function houseRuleProblems(rules: readonly CustomRule[], config: Pick<GameConfig, 'sport'> = DEFAULT_GAME_CONFIG): { index: number; problems: string[] }[] {
  return rules.map((r, index) => ({ index, problems: ruleProblems(r, config) })).filter((x) => x.problems.length > 0);
}

export interface SandboxPreset {
  id: string;
  label: string;
  blurb: string;
  /** Commissioner rules it sets too (rulebook ids). */
  rulebook?: Record<string, RuleValue>;
  settings: SandboxSettings;
}

const big = (median: number, p25: number, p75: number, min: number, max: number) => ({ median, p25, p75, min, max });

export const SANDBOX_PRESETS: readonly SandboxPreset[] = [
  {
    id: 'chaos', label: 'Chaos', blurb: 'Laterals everywhere, a dropped one is just incomplete, every turnover is worth points, and fumbles fly.',
    rulebook: { kickoffs: 'return' },
    settings: {
      aiLaterals: 0.15,
      physics: { fumbles: 4, looseBall: 0.5, traction: 0.8, windSpeed: 4, windGusts: 0.6 },
      houseRules: [
        { name: 'Dropped laterals are incomplete', when: [{ id: 'lateral' }, { id: 'groundBall' }], then: { id: 'incomplete' } },
        { name: 'Takeaway bonus', when: [{ id: 'fumbleLost' }], then: { id: 'defensePoints', n: 3 } },
        { name: 'Big play bonus', when: [{ id: 'gainAtLeast', n: 40 }], then: { id: 'offensePoints', n: 2 } },
      ],
      coaches: { invent: big(2, 1.2, 3, 0, 13.8), mutation: big(2.5, 1.5, 4, 0, 10), copycat: big(0.9, 0.7, 1, 0, 1.9), drift: big(3, 2, 5, 0, 13) },
    },
  },
  {
    id: 'backyard', label: 'Backyard', blurb: 'Three downs, a short narrow field, anyone can catch, a sack is a safety and every catch behind the line is a first down.',
    rulebook: { downs: 3, firstDown: 15 },
    settings: {
      aiLaterals: 0.05,
      physics: { fieldLength: 60, fieldWidth: 40, endZone: 6, catchRadius: 1.4, throwScatter: 1.6 },
      houseRules: [
        { name: 'Sack = safety', when: [{ id: 'sack' }], then: { id: 'safety' } },
        { name: 'Behind-the-line catches move the chains', when: [{ id: 'catchBehindLine' }], then: { id: 'firstDown' } },
      ],
    },
  },
  {
    id: 'giants', label: 'Giants league', blurb: 'Draft classes of giants: backs and receivers the size of linemen, linemen past 500 lb, and weight that counts.',
    settings: {
      physics: { massEffect: 1.5, momentum: 1.5 },
      players: {
        RB: { weightLb: big(320, 280, 380, 150, 1072), heightIn: big(78, 76, 81, 66, 101) },
        WR: { weightLb: big(280, 250, 320, 150, 1000), heightIn: big(80, 78, 83, 66, 102) },
        TE: { weightLb: big(340, 300, 390, 180, 996), heightIn: big(81, 79, 84, 70, 103) },
        OT: { weightLb: big(450, 400, 520, 250, 872) },
        OG: { weightLb: big(450, 400, 520, 250, 868) },
        C: { weightLb: big(430, 390, 500, 250, 890) },
        DE: { weightLb: big(360, 320, 420, 200, 964) },
        DT: { weightLb: big(470, 420, 540, 250, 872) },
        LB: { weightLb: big(320, 290, 360, 180, 1020) },
      },
    },
  },
  {
    id: 'moon', label: 'Moon game', blurb: 'A sixth of Earth’s gravity and no air: passes hang and float for ever, kicks sail out of the stadium, and nobody can plant a foot.',
    settings: { physics: { gravity: 0.17, air: 0, traction: 0.35, topSpeed: 1.25, tackleForce: 0.6, momentum: 2.5, fumbles: 1.5 } },
  },
  {
    id: 'mud', label: 'Mud bowl', blurb: 'Slow, slippery, sloppy: nobody cuts, the ball squirts loose and passes die.',
    settings: { physics: { traction: 0.45, topSpeed: 0.75, catchRadius: 0.7, throwScatter: 1.8, spiral: 0.5, air: 1.4, fumbles: 3.5, looseBall: 0.4, momentum: 0.6 } },
  },
  {
    id: 'hurricane', label: 'Hurricane', blurb: 'A gale across the field with gusts and heavy wet air: every deep ball is a lottery ticket and field goals hook wide.',
    settings: { physics: { windSpeed: 14, windToward: 90, windGusts: 0.8, air: 1.6, spiral: 0.7, throwScatter: 1.4, traction: 0.8, fumbles: 2 } },
  },
];

/** A league's rules and sandbox with a preset applied on top (house rules added, everything else set). */
export function withPreset(current: { rules: DeepPartial<GameConfig>; sandbox: SandboxSettings }, p: SandboxPreset): { rules: DeepPartial<GameConfig>; sandbox: SandboxSettings } {
  const s = current.sandbox;
  const sandbox = tidySandbox({
    ...s,
    ...p.settings,
    players: { ...s.players, ...p.settings.players },
    coaches: { ...s.coaches, ...p.settings.coaches },
    physics: { ...s.physics, ...p.settings.physics },
    houseRules: [...(s.houseRules ?? []), ...(p.settings.houseRules ?? [])],
  });
  const book = rulebookPart(current.rules, sandboxEngine(s));
  return { rules: p.rulebook ? withRules(book, p.rulebook) : book, sandbox };
}
