/**
 * What a league changed about how a play goes, and the same play without it (docs/decisions/physics_practice.md). The
 * teams' practice (./trait_practice.ts) replays a snap under the league's physics and under the standard ones; this says
 * which of the league's rules are physics, whichever they are, and hands back a snap's settings with those standard.
 *
 * Nothing here names a dial: a rule is physics unless it is one of the parts of a game around the play (`TABLE`), which
 * hold for both replays (the score, the downs, the field, who may line up where, which bodies and ratings exist).
 */
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, type DeepPartial, type GameConfig, type ResolvedConfig } from '../../engine/src';
import { deriveSeed } from '../franchise/seeds';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The rules around a play, not the play: the same for both replays. A path ends the search below it. */
export const TABLE: readonly string[] = [
  // The score, the downs, the clock, kicks, the league's own house rules (practiced on their own) and who may line up where.
  'sport', 'clock', 'specialTeams', 'customRules', 'formationRules',
  // Which ratings and bodies exist at all (a league whose players go past the standard range).
  'ratings', 'body.maxUnits', 'body.neutral',
  // What is called and who drives: not how it goes.
  'difficulty', 'plays', 'playbook', 'offenseCaller', 'defenseCaller', 'view', 'assist', 'drill',
];

const stable = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)) ?? 'null';

/** The rules split in two: those around the play, and those that differ from the standard game in how it goes. */
function split(rules: Obj, standard: unknown, at: string): { table: Obj; physics: Obj } {
  const table: Obj = {}, physics: Obj = {};
  for (const [k, v] of Object.entries(rules)) {
    const path = at ? `${at}.${k}` : k, std = isObj(standard) ? standard[k] : undefined;
    if (v === undefined) continue;
    if (TABLE.includes(path)) table[k] = v;
    else if (isObj(v)) {
      const s = split(v, std, path);
      if (Object.keys(s.table).length) table[k] = s.table;
      if (Object.keys(s.physics).length) physics[k] = s.physics;
    } else if (stable(v) !== stable(std)) physics[k] = v;
  }
  return { table, physics };
}

/** A league's rules without its physics: what its games would be played under had it changed none. */
export const standardPhysics = (rules: DeepPartial<GameConfig>): DeepPartial<GameConfig> => split(rules as Obj, DEFAULT_GAME_CONFIG, '').table as DeepPartial<GameConfig>;

/** The physics a league changed, as the key its practice is kept under; null with none (a dial set to its standard is none). */
export function physicsKey(rules: DeepPartial<GameConfig>): string | null {
  const { physics } = split(rules as Obj, DEFAULT_GAME_CONFIG, '');
  return Object.keys(physics).length ? deriveSeed(0, 'physics', stable(physics)).toString(36) : null;
}

/** One setting the league's physics moved: where, what it is in the league, what it is in the standard game. */
interface Moved { path: string[]; now: unknown; std: unknown }

function movedBetween(now: unknown, std: unknown, path: string[], out: Moved[]): Moved[] {
  if (isObj(now) && isObj(std)) for (const k of new Set([...Object.keys(now), ...Object.keys(std)])) movedBetween(now[k], std[k], [...path, k], out);
  else if (stable(now) !== stable(std)) out.push({ path, now, std });
  return out;
}

function write(o: unknown, path: readonly string[], to: (v: unknown) => unknown): unknown {
  const [k, ...rest] = path;
  if (k === undefined) return to(o);
  if (!isObj(o)) return o;
  const v = write(o[k], rest, to);
  if (v === o[k]) return o;
  if (v !== undefined) return { ...o, [k]: v };
  const { [k]: _gone, ...left } = o;
  return left;
}

/**
 * A snap's settings with the physics standard again. Only the settings the league's physics moved are touched; one that
 * something else moved on this snap too (a tired man, the call) keeps its proportion, and one the snap states outright
 * (no proportion to keep) stands.
 */
export function unbender(ruled: DeepPartial<GameConfig>, plain: DeepPartial<GameConfig>): (snap: ResolvedConfig) => ResolvedConfig {
  const at = (engine: DeepPartial<GameConfig>): ResolvedConfig => resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, engine));
  const moved = movedBetween(at(ruled), at(plain), [], []);
  return (snap) => moved.reduce<unknown>((c, m) => write(c, m.path, (v) => (stable(v) === stable(m.now) ? m.std : typeof v === 'number' && typeof m.now === 'number' && typeof m.std === 'number' && m.now !== 0 && m.std !== 0 ? (v * m.std) / m.now : v)), snap) as ResolvedConfig;
}
