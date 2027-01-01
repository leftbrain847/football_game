/**
 * The commissioner's rulebook: the league rules a player can change, each with plain words, its choices and the
 * engine setting it writes (`LeagueWorld.rules`, overrides on the engine's game from the next game played on; J, 2026-12-11). Only
 * settings that change a simmed league game are here. A rule back at its standard value is taken out of the
 * rulebook, so a league that changed nothing has `{}`. The log of changes comes from the history: every season keeps
 * the rules it was played under, each stretch of a season changed part-way through too (`SeasonSummary.eras`). Pure.
 */
import { speedEdits, speedsAfter } from './adapt/speed_words';
import { learnedAfter, learnedFirst, learningEdits } from './learning/words';
import { DEFAULT_GAME_CONFIG, type DeepPartial, type GameConfig } from '../../engine/src';
import { customRuleWords, type CustomRule } from '../../engine/src';
import type { SeasonSummary } from './history';
import { PHYSICS, physicsOfRules, physicsWords } from './sandbox/physics';
import { HOUSE_FORMATION_RULES, STANDARD_FORMATION_RULES } from './adapt/legality/rules';
import { CLOCK_PRESETS, CLOCK_PRESET_PATHS, clockPresetLabel, presetLayer } from './clock_presets';

export type RuleValue = number | string;
export interface RuleChoice { value: RuleValue; label: string }

export interface RuleSpec {
  id: string;
  group: string;
  label: string;
  /** What it does, in a sentence or two, for someone who has never read the engine. */
  help: string;
  /**
   * `set`: the choice is written to every path as it is. `scale`: the choice multiplies each path's standard value
   * (one dial for several settings that belong together). `preset`: each choice writes its own layer (`presets`)
   * at every one of the rule's paths, whole objects included (a clock preset); the standard choice writes nothing.
   */
  kind: 'set' | 'scale' | 'preset';
  paths: string[][];
  choices: RuleChoice[];
  /** `preset` only: each choice's layer, read at the rule's paths (absent for the standard choice, which leaves the engine's own). */
  presets?: Readonly<Record<string, DeepPartial<GameConfig>>>;
}

/**
 * A `preset` rule's value when its paths hold something no choice writes (set by hand, or a preset from before a retune
 * of the engine's clock): kept as it is (`copyRule`), shown as Custom.
 */
export const CUSTOM_PRESET = 'custom';

/** The standard choice of the game-clock rule: no clock in the rulebook (the sim's 15-minute quarters, the screen's 5). */
export const CLOCK_STANDARD = 'standard';

const SCALE: RuleChoice[] = [
  { value: 0, label: 'Off' },
  { value: 0.5, label: 'Half' },
  { value: 1, label: 'Standard' },
  { value: 2, label: 'Double' },
  { value: 3, label: 'Triple' },
];

export const RULEBOOK: readonly RuleSpec[] = [
  {
    id: 'clock', group: 'Game clock', label: 'Game clock', kind: 'preset', paths: CLOCK_PRESET_PATHS.map((p) => [...p]),
    help: 'Quarter length and how much clock each snap uses, for simmed games and the games you play or watch alike. Short games keep the late-game windows in step, so hurry-ups and running out the clock come as often as in a full game. Snaps are a game, both teams.',
    choices: [{ value: CLOCK_STANDARD, label: 'Standard (sim 15 min, screen 5 min)' }, ...CLOCK_PRESETS.map((p) => ({ value: p.id, label: clockPresetLabel(p) }))],
    presets: Object.fromEntries(CLOCK_PRESETS.map((p) => [p.id, presetLayer(p)])),
  },
  {
    id: 'downs', group: 'Downs', label: 'Downs', kind: 'set', paths: [['sport', 'series', 'downsPerSeries']],
    help: 'Plays an offense gets to gain a first down. With fewer, teams punt sooner and throw more on early downs.',
    choices: [{ value: 3, label: '3' }, { value: 4, label: '4' }, { value: 5, label: '5' }],
  },
  {
    id: 'firstDown', group: 'Downs', label: 'Yards for a first down', kind: 'set', paths: [['sport', 'series', 'yardsForFirstDown']],
    help: 'How far an offense must go within its downs to earn a new set.',
    choices: [5, 8, 10, 12, 15].map((v) => ({ value: v, label: `${v} yds` })),
  },
  {
    id: 'kickoffs', group: 'Kicking', label: 'Kickoffs', kind: 'set', paths: [['specialTeams', 'kickoff', 'mode']],
    help: 'Some returned: about six in ten are run back, the rest are touchbacks. Touchback: none is run back. Returned: every one is run back, and now and then goes all the way.',
    choices: [{ value: 'some', label: 'Some returned' }, { value: 'touchback', label: 'Touchback' }, { value: 'return', label: 'Returned' }],
  },
  {
    id: 'touchback', group: 'Kicking', label: 'Touchback spot', kind: 'set', paths: [['specialTeams', 'kickoff', 'touchbackYardsToGoal']],
    help: 'Where a drive starts after a touchback.',
    choices: [{ value: 80, label: 'Own 20' }, { value: 75, label: 'Own 25' }, { value: 70, label: 'Own 30' }, { value: 65, label: 'Own 35' }],
  },
  {
    id: 'fieldGoal', group: 'Kicking', label: 'Field goal', kind: 'set', paths: [['specialTeams', 'fieldGoal', 'points']],
    help: 'Points for a field goal. Worth more, coaches kick more and go for it on fourth down less.',
    choices: [2, 3, 4].map((v) => ({ value: v, label: `${v} pts` })),
  },
  {
    id: 'extraPoint', group: 'Kicking', label: 'Extra point kick', kind: 'set', paths: [['specialTeams', 'extraPoint', 'distanceYds']],
    help: 'How long the kick after a touchdown is. Longer, more of them miss.',
    choices: [20, 33, 45].map((v) => ({ value: v, label: `${v} yds` })),
  },
  {
    id: 'tries', group: 'Kicking', label: 'Try after a touchdown', kind: 'set', paths: [['specialTeams', 'tries', 'mode']],
    help: 'Kick or two: the extra-point kick, or a snap from the 2 for two. XFL: no kick; go for 1 from the 2, 2 from the 5 or 3 from the 10.',
    choices: [{ value: 'kick', label: 'Kick or two' }, { value: 'xfl', label: 'XFL: 1, 2 or 3' }],
  },
  {
    id: 'truck', group: 'Contact', label: 'Truck power', kind: 'scale', paths: [['body', 'tackle', 'carrierMass'], ['body', 'tackle', 'carrierMomentum']],
    help: "How much a ball carrier's weight, and his speed into the hit, carry him through a tackle. Higher: big backs who run downhill break more tackles.",
    choices: SCALE,
  },
  {
    id: 'fallForward', group: 'Contact', label: 'Falling forward', kind: 'scale', paths: [['body', 'fallPerUnitYds']],
    help: 'Extra yards a heavier ball carrier gets as he goes down.',
    choices: SCALE,
  },
  {
    id: 'tacklerSize', group: 'Contact', label: 'Tackler size', kind: 'scale', paths: [['body', 'tackle', 'tacklerMass']],
    help: "How much a tackler's weight helps him bring a ball carrier down.",
    choices: SCALE,
  },
  ...formationSpecs(),
];

/**
 * The formation rules (`src/league/adapt/legality/`) as rulebook entries: each standard one with its numbers or on/off
 * (the play designer and every staff hold plays to them; an illegal play is never called), then the house formation
 * rules to add. A rule with only its standard choice (eleven men: the engine plays eleven) isn't offered.
 */
function formationSpecs(): RuleSpec[] {
  const onOff: RuleChoice[] = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }];
  const std = STANDARD_FORMATION_RULES.filter((r) => !r.choices || r.choices.length > 1).map((r): RuleSpec => ({
    id: `formation.${r.id}`, group: 'Formations', label: r.title, kind: 'set', paths: [['formationRules', 'rules', r.id]],
    help: `${r.says} Plays that break it are benched (kept, never called).`, choices: r.choices ?? onOff,
  }));
  const house = HOUSE_FORMATION_RULES.map((h): RuleSpec => ({
    id: `formation.house.${h.id}`, group: 'Formation house rules', label: h.title, kind: 'set', paths: [['formationRules', 'house', h.id]],
    help: h.says, choices: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
  }));
  return [...std, ...house];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const get = (o: unknown, path: readonly string[]): unknown => path.reduce<unknown>((x, k) => (isObj(x) ? x[k] : undefined), o);

/** The standard game's value at a path. */
const standardAt = (path: readonly string[]): unknown => get(DEFAULT_GAME_CONFIG, path);

const r2 = (v: number): number => Math.round(v * 100) / 100;

/** JSON with object keys sorted: the same value however it was built or stored. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

/** A `preset` rule's standard choice: the one that writes nothing. */
const presetStandard = (r: RuleSpec): RuleValue => r.choices.find((c) => r.presets?.[c.value] === undefined)?.value ?? CUSTOM_PRESET;

/** What a layer holds at a rule's paths (absent paths left out): what a `preset` rule compares. */
const atPaths = (o: unknown, r: RuleSpec): Obj => Object.fromEntries(r.paths.flatMap((p) => { const v = get(o, p); return v === undefined ? [] : [[p.join('.'), v]]; }));

/** The rule's standard choice. */
export const standardOf = (r: RuleSpec): RuleValue => (r.kind === 'scale' ? 1 : r.kind === 'preset' ? presetStandard(r) : (standardAt(r.paths[0]!) as RuleValue));

/** The rule's value in a rulebook (its standard when the rulebook doesn't set it). */
export function ruleValue(rules: DeepPartial<GameConfig>, r: RuleSpec): RuleValue {
  const v = get(rules, r.paths[0]!);
  if (r.kind === 'preset') {
    const held = atPaths(rules, r);
    if (!Object.keys(held).length) return presetStandard(r);
    const c = canon(held);
    return r.choices.find((ch) => r.presets?.[ch.value] !== undefined && canon(atPaths(r.presets[ch.value], r)) === c)?.value ?? CUSTOM_PRESET;
  }
  if (r.kind === 'set') return (v ?? standardAt(r.paths[0]!)) as RuleValue;
  const std = standardAt(r.paths[0]!) as number;
  return typeof v === 'number' && std ? r2(v / std) : 1;
}

/** A value in words: its choice's label (a scale off the list reads "1.3×"). */
export function ruleWords(r: RuleSpec, v: RuleValue): string {
  return r.choices.find((c) => c.value === v)?.label ?? (typeof v === 'number' && r.kind === 'scale' ? `${v}×` : r.kind === 'preset' && v === CUSTOM_PRESET ? 'Custom' : String(v));
}

function setPath(o: Obj, path: readonly string[], v: unknown): Obj {
  const [k, ...rest] = path;
  if (k === undefined) return o;
  const out = { ...o };
  if (!rest.length) { if (v === undefined) delete out[k]; else out[k] = v; } else {
    const child = setPath(isObj(out[k]) ? (out[k] as Obj) : {}, rest, v);
    if (Object.keys(child).length) out[k] = child; else delete out[k];
  }
  return out;
}

/** The rulebook with one rule set (taken out when it's back at standard). */
export function withRule(rules: DeepPartial<GameConfig>, r: RuleSpec, v: RuleValue): DeepPartial<GameConfig> {
  // A preset writes its layer at each path (the standard: nothing); a value no choice has (`custom`) leaves the rules as they are.
  if (r.kind === 'preset') {
    if (!r.choices.some((c) => c.value === v)) return rules;
    const layer = r.presets?.[v];
    return r.paths.reduce((acc, p) => { const x = get(layer, p); return setPath(acc, p, x === undefined ? undefined : JSON.parse(JSON.stringify(x)) as unknown); }, rules as Obj) as DeepPartial<GameConfig>;
  }
  let out = rules as Obj;
  for (const p of r.paths) {
    const std = standardAt(p);
    const val = r.kind === 'scale' ? (v === 1 ? undefined : Math.round((std as number) * (v as number) * 1e6) / 1e6) : v === std ? undefined : v;
    out = setPath(out, p, val);
  }
  return out as DeepPartial<GameConfig>;
}

/** `into` with rule `r`'s paths as `from` holds them, whatever they are (a Custom clock kept when the rulebook is rebuilt). */
export function copyRule(into: DeepPartial<GameConfig>, from: DeepPartial<GameConfig>, r: RuleSpec): DeepPartial<GameConfig> {
  return r.paths.reduce((acc, p) => { const x = get(from, p); return setPath(acc, p, x === undefined ? undefined : JSON.parse(JSON.stringify(x)) as unknown); }, into as Obj) as DeepPartial<GameConfig>;
}

/** Several rules at once (id → value). Unknown ids are ignored. */
export function withRules(rules: DeepPartial<GameConfig>, edits: Readonly<Record<string, RuleValue>>): DeepPartial<GameConfig> {
  return RULEBOOK.reduce((acc, r) => (r.id in edits ? withRule(acc, r, edits[r.id]!) : acc), rules);
}

export interface RuleChange { rule: RuleSpec; from: RuleValue; to: RuleValue; text: string }

/** What differs between two rulebooks, rule by rule, in words: "Downs: 4 → 3". */
export function ruleChanges(before: DeepPartial<GameConfig>, after: DeepPartial<GameConfig>): RuleChange[] {
  const book = RULEBOOK.flatMap((r) => {
    const from = ruleValue(before, r), to = ruleValue(after, r);
    return from === to ? [] : [{ rule: r, from, to, text: `${r.label}: ${ruleWords(r, from)} → ${ruleWords(r, to)}` }];
  });
  return [...book, ...sandboxChanges(before, after)];
}

/** The house rules in force, in words (one switched off isn't). */
export const houseRulesIn = (r: DeepPartial<GameConfig>): string[] => ((get(r, ['customRules', 'list']) as CustomRule[] | undefined) ?? []).filter((x) => !x.off).map(customRuleWords);

/** The sandbox's changes (src/league/sandbox): physics dials and house rules, in words. */
function sandboxChanges(before: DeepPartial<GameConfig>, after: DeepPartial<GameConfig>): RuleChange[] {
  const out: RuleChange[] = [];
  const pb = physicsOfRules(before), pa = physicsOfRules(after);
  for (const p of PHYSICS) {
    const from = pb[p.id] ?? p.standard, to = pa[p.id] ?? p.standard;
    if (from === to) continue;
    const rule: RuleSpec = { id: `physics.${p.id}`, group: 'Physics', label: p.label, help: p.help, kind: 'set', paths: [p.at.path], choices: [] };
    out.push({ rule, from, to, text: `${p.label}: ${physicsWords(p, from)} → ${physicsWords(p, to)}` });
  }
  const hb = houseRulesIn(before), ha = houseRulesIn(after);
  const rule = (id: string): RuleSpec => ({ id, group: 'House rules', label: 'House rule', help: '', kind: 'set', paths: [['customRules', 'list']], choices: [] });
  for (const w of ha) if (!hb.includes(w)) out.push({ rule: rule('house.added'), from: '', to: w, text: `House rule added: ${w}` });
  for (const w of hb) if (!ha.includes(w)) out.push({ rule: rule('house.dropped'), from: w, to: '', text: `House rule dropped: ${w}` });
  return out;
}

/** A season's rule changes; `week`: made during the season, from that regular-season week on (past the last: the playoffs). */
export interface RulesLogEntry { year: number; week?: number; changes: RuleChange[] }

/**
 * Every rule change, newest first: each season's rules against the season before (the first against the standard
 * game), and each stretch of a season whose rules changed during it. `next` (the rulebook in effect now, not yet on a
 * season's record) adds an entry for its year when it differs.
 */
export function rulesLog(history: readonly Pick<SeasonSummary, 'year' | 'rules' | 'eras' | 'speeds' | 'learning'>[], next?: { year: number; rules: DeepPartial<GameConfig> }): RulesLogEntry[] {
  const out: RulesLogEntry[] = [];
  let prev: DeepPartial<GameConfig> = {}, speed = speedsAfter(undefined), learned = learnedFirst(history[0]?.learning);
  for (const h of history) {
    const at = out.length;
    // A season whose rules changed during it: each stretch against the one before.
    for (const e of h.eras?.length ? h.eras : [{ week: 1, rules: h.rules }]) {
      const changes = ruleChanges(prev, e.rules);
      if (changes.length) out.push({ year: h.year, ...(e.week > 1 ? { week: e.week } : {}), changes });
      prev = e.rules;
    }
    // How fast a side adapts or what the league learns from, changed: with the season's other changes of that week, or on its own.
    for (const e of [...speedEdits(h.speeds, speed).map((x) => ({ ...x, id: `speed.${x.side}` })), ...learningEdits(h.learning, learned).map((x) => ({ ...x, id: 'learning' }))]) {
      const week = e.week > 1 ? { week: e.week } : {}, own = out.slice(at).find((x) => x.week === week.week);
      const change: RuleChange = { rule: { id: e.id, group: 'Coaches', label: e.label, help: '', kind: 'set', paths: [], choices: [] }, from: e.before, to: e.after, text: `${e.label}: ${e.before} → ${e.after}` };
      if (own) own.changes.push(change); else out.push({ year: h.year, ...week, changes: [change] });
    }
    speed = speedsAfter(h.speeds); learned = learnedAfter(h.learning);
  }
  if (next) {
    const changes = ruleChanges(prev, next.rules);
    if (changes.length) out.push({ year: next.year, changes });
  }
  return out.reverse();
}

/** Rule groups in order, each with its rules. */
export const ruleGroups = (): { group: string; rules: RuleSpec[] }[] =>
  [...new Set(RULEBOOK.map((r) => r.group))].map((group) => ({ group, rules: RULEBOOK.filter((r) => r.group === group) }));
