/**
 * How a staff learns its own defenses (docs/decisions/defenses_learn.md), the way it learns plays (./learn.ts): each
 * offseason it aims a few ideas (./defense_ideas.ts) at where its own film says throws hurt it, practices them against
 * the plays the league really runs with the calls it really makes, and keeps the ones that clearly gave up fewer points.
 * What it holds is practiced again and dropped once that stops being so. In games the one chooser (./choose.ts) weighs
 * each design against playing the call as it is, by what practice said and then by what real snaps against each play
 * have shown. A design the user gave the team, or said when to use (`DefenseBookEntry.use`), is the user's: never weighed,
 * and never dropped here. Pure and seeded.
 */
import { DEFAULT_GAME_CONFIG, createPlay, defenseLayer, resolveConfig, type DefenseCall, type GameConfig } from '../../../engine/src';
import { lineupFor, withPersonnel } from '../../franchise';
import { deriveSeed } from '../../franchise/seeds';
import { seeded } from '../../teams';
import { chooseWeights, decisionKey, pickIndex, rulePriors, shrink, type AdaptiveConfig, type Belief } from './choose';
import { DEFAULT_DEFENSE_BOOK, defenseDesignFor, defenseEntriesOf, type DefenseBookEntry } from './defense_book';
import type { DefenseDesign } from './defense_design';
import { DEFAULT_DEFENSE_IDEAS, blankFor, clearBy, defenseIdea, practiceDefenses, seatsOf, type DefenseIdeasConfig, type Practiced, type Seat } from './defense_ideas';
import type { EpModel, EpaConfig } from './epa';
import type { HitSpot } from './landing';
import type { PracticePrep } from './learn';
import type { Rep } from './practice_rep';
import { callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from './program';
import { DEFAULT_CALLER_CONFIG, callCounter, chooserOf, type CallerConfig, type TeamStaff } from './staff';

/** The decision of which design goes on the call, by the play it met (`design@<play>|<id>`; `own`: the call as it is). */
export const DESIGN_DECISION = 'design', OWN_CALL = 'own';

const REFS = new WeakMap<GameConfig, Map<string, readonly Seat[]>>();
/** How a package's men line up against a standard offense strong to the right: what an idea is drawn on. */
export function packageSeats(base: GameConfig, packageId: string): readonly Seat[] {
  let m = REFS.get(base);
  if (!m) REFS.set(base, (m = new Map()));
  let ref = m.get(packageId);
  if (!ref) m.set(packageId, (ref = seatsOf(createPlay(resolveConfig(base, { formation: { ...STANDARD_LINEUP, defensePackageId: packageId } }), { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }))));
  return ref;
}
const STANDARD_LINEUP = { receiverSpots: DEFAULT_GAME_CONFIG.formation.receiverSpots, backSpots: DEFAULT_GAME_CONFIG.formation.backSpots, receiverRoles: DEFAULT_GAME_CONFIG.formation.receiverRoles, defenseSpots: null, mirror: false };

/**
 * What a design has saved against each play the offense is expected to run, points a snap (above 0: fewer given up than
 * the call as it is): what practice said, worth `sitPriorSnaps` snaps, moved by its real snaps against the play beside
 * the call's own there.
 */
function savedBy(staff: Pick<TeamStaff, 'decisions'>, e: DefenseBookEntry, mix: Readonly<Record<string, number>>, a: AdaptiveConfig): number {
  const practiced = e.practiced ? -shrink([e.practiced[0], e.practiced[1]], 0, a.sitPriorSnaps) : 0;
  const film = (play: string, option: string): Belief => staff.decisions?.[decisionKey(DESIGN_DECISION, play, option)] ?? [0, 0];
  let total = 0, saved = 0;
  for (const [play, f] of Object.entries(mix)) {
    if (!(f > 0)) continue;
    const [n, sum] = film(play, e.design.id), own = shrink(film(play, OWN_CALL), 0, a.sitPriorSnaps);
    total += f;
    saved += f * shrink([n, n * own - sum], practiced, a.sitPriorSnaps);
  }
  return total > 0 ? saved / total : practiced;
}

/** What goes on a call: the design (null: the call as it is), its entry, and whether there was a choice to film. */
export interface DesignPick { design: DefenseDesign | null; entry: DefenseBookEntry | null; chose: boolean }

/** Which design a staff puts on a call no set design took (`setDesignFor`): the user's as ever, else the chooser over its own and the copied ones. */
export function pickDesign(staff: Pick<TeamStaff, 'defenseBook' | 'decisions' | 'style'>, call: Pick<DefenseCall, 'packageId'>, mix: Readonly<Record<string, number>>, draw: number, allowed: (d: DefenseDesign) => boolean, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): DesignPick {
  const book = defenseEntriesOf(staff), given = defenseDesignFor({ defenseBook: book.filter((e) => e.origin === 'user') }, call);
  if (given) return { design: given, entry: null, chose: false };
  const mine = book.filter((e) => e.origin !== 'user' && !e.use && !e.design.call && (e.design.packageId === undefined || e.design.packageId === call.packageId) && allowed(e.design));
  if (!mine.length) return { design: null, entry: null, chose: false };
  const a = cfg.adaptive, options = [OWN_CALL, ...mine.map((e) => e.design.id)];
  const e = mine[pickIndex(chooseWeights(rulePriors(options, OWN_CALL, a), [0, ...mine.map((x) => savedBy(staff, x, mix, a))], chooserOf(staff.style), a), draw) - 1] ?? null;
  return { design: e?.design ?? null, entry: e, chose: true };
}

export interface DefensePractice {
  staff: TeamStaff;
  /** Where throws came down on this defense last season, the costliest first. */
  hits: readonly HitSpot[];
  /** The league's plays and how often each was run. */
  plays: readonly { program: PlayProgram; snaps: number }[];
  prep: PracticePrep;
  ideas: number;
  year: number;
  seed: number;
  ep: EpModel;
  ecfg: EpaConfig;
  mastery: number;
  /** Numbers a host worked out ahead (./learn.ts `PracticeMemo`), read and filled. */
  memo?: Map<string, number>;
}

/** The package a staff's film says it calls most (the base's own with none). */
function mostCalled(staff: TeamStaff, base: GameConfig): string {
  const by = new Map<string, number>();
  for (const [k, b] of Object.entries(staff.decisions ?? {})) if (k.startsWith('pkg@')) { const id = k.slice(k.indexOf('|') + 1); by.set(id, (by.get(id) ?? 0) + b[0]); }
  return [...by].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0] ?? base.formation.defensePackageId ?? base.formation.defensePackages[0]!.id;
}

/** One offseason of it for one staff: its defense book afterward, the new entries, and how many ideas were tried. */
export function learnDefenses(p: DefensePractice, cfg: DefenseIdeasConfig = DEFAULT_DEFENSE_IDEAS, caller: CallerConfig = DEFAULT_CALLER_CONFIG): { book: DefenseBookEntry[]; born: DefenseBookEntry[]; tried: number } {
  const { staff, prep } = p, { base, rc, lineups } = prep, t = staff.teamId, book = [...defenseEntriesOf(staff)], old = { book, born: [], tried: 0 };
  const run = p.plays.filter((x) => x.snaps > 0), packageId = mostCalled(staff, base);
  if (!lineups || !run.length) return old;
  const ref = packageSeats(base, packageId), rand = seeded(deriveSeed(p.seed, 'defenseIdeas', p.year, t)), pseed = deriveSeed(p.seed, 'defensePractice', p.year, t);
  const mine = book.filter((e) => e.origin !== 'user' && !e.use && !e.design.call && e.design.packageId === packageId && e.practiced), parents = [blankFor(packageId), ...mine.map((e) => e.design)], ideas: DefenseDesign[] = [];
  for (let i = 0; i < p.ideas; i++) {
    const d = defenseIdea(parents[Math.floor(rand() * parents.length)]!, p.hits, ref, `def.${t}.${p.year}.${i}`, rand, base, cfg);
    if (d) ideas.push(d);
  }
  if (!ideas.length && !mine.length) return old;
  const mix = Object.fromEntries(run.map((x) => [x.program.id, x.snaps])), weights = run.map((x) => x.snaps);
  const repOf = (i: number): Rep => {
    const s = deriveSeed(pseed, i), r = seeded(s), { program } = run[pickIndex(weights, r())]!;
    const down = 1 + (i % 3), ytg = 20 + Math.floor(r() * 60), distance = Math.min([10, 7, 4, 2][i % 4]!, ytg), sit = { down, distance, yardsToGoal: ytg };
    const layer = compileProgram(program, p.mastery, s ^ 0x2545f491, caller.mastery), call = callCounter(staff, sit, base, layer, mix, s * 7, caller);
    const config = resolveConfig(base, layer, defenseLayer({ ...call, packageId })), setup = { seed: s, ...sit };
    const { setup: men } = withPersonnel(config, setup, lineupFor(lineups[0], 'offense', setup, packageId), lineupFor(lineups[1], 'defense', setup, packageId));
    return { drive: rc, config, setup: men, inputs: callInputs(program.id, carrierIdOf(program), motionsOf(program)) };
  };
  const known = mine.map((e): Practiced => ({ design: e.design, snaps: 0, diff: 0, sq: 0 })), all = [...known.map((k) => k.design), ...ideas], key = `defense|${t}|${p.year}|${pseed}`;
  let shown: Practiced[];
  const n = p.memo?.get(`${key}|n`);
  if (n !== undefined) shown = Array.from({ length: n }, (_, i): Practiced => { const g = (f: string): number => p.memo!.get(`${key}|${i}|${f}`)!; return { design: all[g('idea')]!, snaps: g('snaps'), diff: g('diff'), sq: g('sq') }; });
  else {
    const it = practiceDefenses(repOf, ideas, ref, p.ep, cfg.practice, known, p.ecfg);
    let step = it.next();
    while (!step.done) step = it.next();
    shown = step.value;
    p.memo?.set(`${key}|n`, shown.length);
    shown.forEach((x, i) => { for (const [f, v] of [['idea', all.findIndex((d) => d.id === x.design.id)], ['snaps', x.snaps], ['diff', x.diff], ['sq', x.sq]] as const) p.memo?.set(`${key}|${i}|${f}`, v); });
  }
  const r2 = (v: number): number => Math.round(v * 100) / 100 || 0, line = (x: Practiced): [number, number, number] => [x.snaps, r2(x.diff), r2(x.sq)];
  // What it held stays while practice still says it gives up fewer points; a new one has to be clear of luck.
  const kept = book.flatMap((e): DefenseBookEntry[] => { const x = shown.find((y) => y.design.id === e.design.id); return !x ? [e] : x.diff < 0 ? [{ ...e, practiced: line(x) }] : []; });
  const born = shown.filter((x) => !mine.some((e) => e.design.id === x.design.id) && clearBy(x) >= cfg.practice.minZ).slice(0, Math.max(0, DEFAULT_DEFENSE_BOOK.max - kept.length))
    .map((x): DefenseBookEntry => ({ design: x.design, since: p.year, origin: 'invented', practiced: line(x), turns: true }));
  return { book: [...kept, ...born], born, tried: ideas.length };
}
