/**
 * The defense designer's logic (Q9 3b slice 2, #241), pure and without a DOM: the eleven seats as the package lines
 * them up, a drag (`placeSeat`), the jobs a man may take (`jobChoices`, each allowed or not with the league's and the
 * engine's own words from `defenseViolationsOf`), what a drop newly broke (`newDefenseBreaks`), and the words on the
 * screen (`DEFENSE_UI`). Nothing here judges a defense itself: `src/league/adapt/defense_design.ts` does, and nothing
 * is dropped silently: a choice the rules refuse is shown with why, never quietly changed.
 */
import { DEFAULT_GAME_CONFIG, createPlay, isReceiverRole, resolveConfig, type DefenseArea, type GameConfig } from '../../../engine/src';
import { DEFENSE_DUTY_KINDS, defenseViolationsOf, seatId, seatLabel, type DefenseDesign, type DefenseDuty } from '../../league/adapt/defense_design';
import type { Violation } from '../../league/adapt/legality/types';
import type { Pt } from '../../league/adapt/legality/types';

export const DEFENSE_UI = {
  /** Field yards shown either side of the ball, past the line and behind it. */
  halfWidth: 27,
  ahead: 26,
  behind: 4,
  /** A defender's mark, yards. */
  manR: 1.5,
  /** A finger moving less than this (yards) is a tap. */
  tapYds: 1,
  /** A dragged spot snaps to this many yards. */
  snapYds: 0.5,
  /** Texts. `{n}` is a count. */
  text: {
    dropHead1: 'That spot breaks a rule:',
    dropHeadN: 'That spot breaks {n} rules:',
    own: 'The call\'s own',
    anyPackage: 'Any',
    useHead: 'When your staff plays it',
    useNote: 'When you call the defense yourself, it’s a card you pick. A standard call plays as the standard call.',
    unsaved: 'Your book still has it as it was before your last changes.',
    useNotYet: 'Starts once it’s in your book',
    passer: 'The passer',
    legal: 'Legal ✓ It can go in your book.',
    notLegal: 'Not legal: {n} to fix. Tap one to see who.',
  },
  /** Job chips, in order (`null` is no job: the call's own). */
  jobs: [
    { kind: null, label: 'The call\'s own' },
    { kind: 'guard', label: 'Guard a man' },
    { kind: 'cover', label: 'Cover an area' },
    { kind: 'watch', label: 'Watch (spy)' },
    { kind: 'pressure', label: 'Rush the passer' },
  ] as { kind: DefenseDuty['kind'] | null; label: string }[],
  /** The letter drawn on a man with a job. */
  jobMark: { guard: 'G', cover: 'C', watch: 'W', pressure: 'P' } as Record<DefenseDuty['kind'], string>,
};

/** A fresh snap, only to read where the package stands and which receivers the offense has. */
const FRESH = { seed: 1, down: 1, distance: 10, yardsToGoal: 60 } as const;

/** A seat as the package lines him up: his engine id, his position and his own spot (x across, y past the line). */
export interface DefenseSeat { index: number; id: string; role: string; home: Pt }

/** The eleven seats for this package (`undefined`: the config's own), each at the spot the package gives him. */
export function seatsOf(base: GameConfig = DEFAULT_GAME_CONFIG, packageId?: string): DefenseSeat[] {
  const cfg = packageId !== undefined && base.formation.defensePackages.some((p) => p.id === packageId)
    ? resolveConfig(base, { formation: { defensePackageId: packageId } }) : resolveConfig(base);
  const play = createPlay(cfg, FRESH);
  return play.disks.filter((x) => x.side === 'defense').map((x) => ({ index: Number(x.id.slice(1)), id: x.id, role: x.role, home: { x: round1(x.pos.x - play.spotX), y: round1(x.pos.y - play.losY) } }));
}

const round1 = (v: number): number => Math.round(v * 10) / 10 + 0;

/** Where seat `i` stands in this design: his own spot, or the package's. */
export const spotOf = (d: DefenseDesign, seats: readonly DefenseSeat[], i: number): Pt => d.men[i]?.at ?? seats.find((s) => s.index === i)?.home ?? { x: 0, y: 1 };

/** A finger's spot in field yards, snapped and kept on the drawn field (the rules judge the rest). */
export function snapDefender(p: Pt, ui = DEFENSE_UI): Pt {
  const s = (v: number): number => Math.round(v / ui.snapYds) * ui.snapYds + 0;
  return { x: Math.max(-ui.halfWidth, Math.min(ui.halfWidth, s(p.x))), y: Math.max(-ui.behind, Math.min(ui.ahead, s(p.y))) };
}

/** The design with seat `i` standing at `at`. */
export const placeSeat = (d: DefenseDesign, i: number, at: Pt): DefenseDesign => ({ ...d, men: d.men.map((m, j) => (j === i ? { ...m, at: { x: at.x, y: at.y } } : m)) });

/** The design with seat `i` back at the package's own spot. */
export const homeSeat = (d: DefenseDesign, i: number): DefenseDesign => ({ ...d, men: d.men.map((m, j) => (j === i ? { ...m, at: null } : m)) });

/** The design with seat `i` given this job (`null`: the call's own). */
export const withJob = (d: DefenseDesign, i: number, duty: DefenseDuty | null): DefenseDesign => ({ ...d, men: d.men.map((m, j) => (j === i ? { ...m, duty: duty ? { ...duty } : null } : m)) });

const sameBreak = (a: Violation, b: Violation): boolean => a.rule === b.rule && a.players.join() === b.players.join();

/** The rules this change broke that weren't broken before, in the league's words (a placement that fixes things or leaves it as broken as it was returns none). */
export const newDefenseBreaks = (before: DefenseDesign, after: DefenseDesign, base: GameConfig = DEFAULT_GAME_CONFIG): Violation[] => {
  const was = defenseViolationsOf(before, base);
  return defenseViolationsOf(after, base).filter((v) => !was.some((w) => sameBreak(w, v)));
};

/** The broken rules that name seat `i`. */
export const seatBreaks = (d: DefenseDesign, i: number, base: GameConfig = DEFAULT_GAME_CONFIG): Violation[] => defenseViolationsOf(d, base).filter((v) => v.players.includes(seatId(i)));

/** The line over the list of rules a drop newly broke. */
export const dropWords = (n: number, ui = DEFENSE_UI): string => (n === 1 ? ui.text.dropHead1 : ui.text.dropHeadN.replace('{n}', String(n)));

/** The words for an area or receiver id ("deepLeft" is "Deep left"). */
export const areaWords = (id: string): string => { const t = id.replace(/([A-Z])/g, ' $1').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };

/** The offense's receivers a man could guard or watch, named by position and order ("WR 1"): from the call's own formation. */
export function targetsOf(base: GameConfig = DEFAULT_GAME_CONFIG): { id: string; label: string }[] {
  const play = createPlay(resolveConfig(base), FRESH), seen: Record<string, number> = {};
  return play.disks.filter((x) => x.side === 'offense' && isReceiverRole(x.role)).map((x) => ({ id: x.id, label: `${x.role} ${(seen[x.role] = (seen[x.role] ?? 0) + 1)}` }));
}

/** The areas a `cover` job can name: the engine's, plus the design's own. */
export const areasOf = (d: DefenseDesign, base: GameConfig = DEFAULT_GAME_CONFIG): Record<string, DefenseArea> => ({ ...base.defense.areas, ...(d.areas ?? {}) });

/** One job a man could take, with the rules it would newly break (the engine's reason when it would drop it). */
export interface Job { duty: DefenseDuty; label: string; allowed: boolean; why: string[]; on: boolean }

const sameDuty = (a: DefenseDuty | null, b: DefenseDuty): boolean => a !== null && JSON.stringify(a) === JSON.stringify(b);

/** Whether giving seat `i` this job adds a broken rule that names him or the job (not rules that were already broken). */
function tryJob(d: DefenseDesign, i: number, duty: DefenseDuty, base: GameConfig): string[] {
  return newDefenseBreaks(d, withJob(d, i, duty), base).filter((v) => v.players.includes(seatId(i)) || v.rule === 'engine.duty').map((v) => v.text);
}

/**
 * Every specific job seat `i` may be given, allowed or not: guard each receiver, cover each area, watch the passer or
 * each receiver, or rush. A job is allowed when it adds no broken rule naming him (the engine's own `dutiesOf` says
 * whether it can play it). Linemen too: a lineman may drop into coverage (J, #241, engine #322).
 */
export function jobsOf(d: DefenseDesign, i: number, base: GameConfig = DEFAULT_GAME_CONFIG): Job[] {
  const now = d.men[i]?.duty ?? null, mk = (duty: DefenseDuty, label: string): Job => ({ duty, label, allowed: false, why: [], on: sameDuty(now, duty) });
  const all: Job[] = [
    ...targetsOf(base).map((t) => mk({ kind: 'guard', targetId: t.id }, t.label)),
    ...Object.keys(areasOf(d, base)).sort().map((a) => mk({ kind: 'cover', area: a }, areaWords(a))),
    mk({ kind: 'watch' }, DEFENSE_UI.text.passer),
    ...targetsOf(base).map((t) => mk({ kind: 'watch', targetId: t.id }, t.label)),
    mk({ kind: 'pressure' }, 'Rush'),
  ].filter((j) => (DEFENSE_DUTY_KINDS as readonly string[]).includes(j.duty.kind));
  return all.map((j) => { const why = j.on ? [] : tryJob(d, i, j.duty, base); return { ...j, why, allowed: j.on || why.length === 0 }; });
}

/** One kind chip: on when he has a job of the kind, allowed when any job of the kind is. */
export interface JobKind { kind: DefenseDuty['kind'] | null; label: string; on: boolean; allowed: boolean; why: string[] }

/** The chips for seat `i`: the call's own, then each kind, with the first job's reason when none of the kind is allowed. */
export function jobKinds(d: DefenseDesign, i: number, base: GameConfig = DEFAULT_GAME_CONFIG): JobKind[] {
  const now = d.men[i]?.duty ?? null, jobs = jobsOf(d, i, base);
  return DEFENSE_UI.jobs.map((c) => {
    if (c.kind === null) return { ...c, on: now === null, allowed: true, why: [] };
    const of = jobs.filter((j) => j.duty.kind === c.kind), ok = of.some((j) => j.allowed);
    return { ...c, on: now?.kind === c.kind, allowed: ok, why: ok ? [] : [...new Set(of.flatMap((j) => j.why))].slice(0, 1) };
  });
}

/** The design after a tap on a kind chip: the first allowed job of the kind (his own when he has one); a refused chip changes nothing. */
export function tapKind(d: DefenseDesign, i: number, kind: DefenseDuty['kind'] | null, base: GameConfig = DEFAULT_GAME_CONFIG): DefenseDesign {
  if (kind === null) return withJob(d, i, null);
  if (d.men[i]?.duty?.kind === kind) return d;
  const first = jobsOf(d, i, base).find((j) => j.duty.kind === kind && j.allowed);
  return first ? withJob(d, i, first.duty) : d;
}

/** The design after a tap on a specific job (a refused one changes nothing). */
export function tapJob(d: DefenseDesign, i: number, duty: DefenseDuty, base: GameConfig = DEFAULT_GAME_CONFIG): DefenseDesign {
  const j = jobsOf(d, i, base).find((x) => sameDuty(x.duty, duty));
  return j && j.allowed ? withJob(d, i, duty) : d;
}

/** The mark's words for a man in the panel's heading: who, his position, where he stands. */
export function seatHeading(d: DefenseDesign, seats: readonly DefenseSeat[], i: number): string {
  const s = seats.find((x) => x.index === i), at = spotOf(d, seats, i);
  return [seatLabel(i), s?.role ?? '', at.y === 0 ? 'on the line' : `${at.y} ${at.y === 1 ? 'yard' : 'yards'} past it`, d.men[i]?.at ? 'moved' : 'package spot'].filter(Boolean).join(' · ');
}

/** The design as it goes in the book: a design the league already holds, changed, gets the next revision (as the model says). */
export function forBook(d: DefenseDesign, prior: DefenseDesign | null | undefined): DefenseDesign {
  if (!prior) return d;
  const same = JSON.stringify({ ...d, rev: prior.rev }) === JSON.stringify(prior);
  return { ...d, rev: same ? prior.rev : prior.rev + 1 };
}
