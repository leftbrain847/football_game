/**
 * Words for the warehouse's keys: a concept family (`pass:slant/short/quick`, `run:power`, `engine:smash`,
 * `kick:punt`), a defensive call (`base|cover3|1`), a body bin, a team id. Screens show these, never raw keys. Pure.
 */
import { DEFAULT_PLAYS } from '../../../engine/src/config/plays';
import { teamTag, type AlmanacSource } from '../almanac';

export const COVERAGE_WORDS: Record<string, string> = {
  zone: 'Cover 2', cover3: 'Cover 3', man: 'Man', hybrid: 'Match', cover1: 'Cover 1', quarters: 'Quarters',
  sink: 'Cover 2 sink', trap: 'Cover 2 trap', runBlitz: 'Run blitz', tampa: 'Tampa 2', poach: 'Quarters poach',
};

const ROUTE_WORDS: Record<string, string> = {
  screen: 'Screen', flat: 'Flat', cross: 'Crosser', slant: 'Slant', out: 'Out', curl: 'Curl', dig: 'Dig', corner: 'Corner',
  post: 'Post', seam: 'Seam', go: 'Go', wheel: 'Wheel', none: 'Pass',
};
const RUN_WORDS: Record<string, string> = {
  insideZone: 'Inside zone', outsideZone: 'Outside zone', power: 'Power', sweep: 'Sweep', toss: 'Toss', counter: 'Counter',
  draw: 'Draw', iso: 'Iso', trap: 'Trap', zone: 'Zone', gap: 'Gap', perimeter: 'Perimeter', qb: 'QB', qb_run: 'QB', option: 'Option',
};
/** The engine's new plays (`PlayProgram.concept`; families `run:jet_sweep`, `pass:screen_back` …, adapt/family.ts). */
const NEW_PLAY_WORDS: Record<string, string> = {
  read_option: 'Read option', rpo: 'RPO', jet_sweep: 'Jet sweep', end_around: 'End-around', reverse: 'Reverse',
  screen_back: 'Back screen', screen_bubble: 'Bubble screen', screen_tunnel: 'Tunnel screen', screen_tight_end: 'Tight end screen', shot: 'Play-action shot',
};
const KICK_WORDS: Record<string, string> = { kickoff: 'Kickoff', punt: 'Punt', fieldGoal: 'Field goal', extraPoint: 'Extra point', puntReturn: 'Punt return', kickReturn: 'Kick return' };

/** "insideZone" → "Inside zone"; "pass" → "Pass". */
export const words = (id: string): string => {
  const s = id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const engineLabel = new Map(DEFAULT_PLAYS.entries.map((p) => [p.id, p.label ?? words(p.id)]));

/** A concept family in words: "Slant · short · quick", "Power run", "Smash". */
export function familyLabel(f: string): string {
  const [kind = '', rest = ''] = f.split(/:(.*)/s);
  if ((kind === 'run' || kind === 'pass') && NEW_PLAY_WORDS[rest]) return NEW_PLAY_WORDS[rest]!;
  if (kind === 'run') return `${RUN_WORDS[rest] ?? words(rest)} run`;
  if (kind === 'pass') {
    const [route = 'none', depth, time] = rest.split('/');
    return [ROUTE_WORDS[route] ?? words(route), depth, time].filter(Boolean).join(' · ');
  }
  if (kind === 'engine') return engineLabel.get(rest) ?? words(rest);
  if (kind === 'kick') return KICK_WORDS[rest] ?? words(rest);
  return words(f);
}

/** Whether a family is a run, a pass, a kick or something else. */
export function familyKind(f: string): 'run' | 'pass' | 'kick' | 'other' {
  if (f.startsWith('run:')) return 'run';
  if (f.startsWith('pass:')) return 'pass';
  if (f.startsWith('kick:')) return 'kick';
  if (f === 'engine:kneel') return 'run';
  if (f.startsWith('engine:')) return DEFAULT_PLAYS.entries.find((p) => p.id === f.slice(7))?.type === 'run' ? 'run' : 'pass';
  return 'other';
}

/** A defensive call in words: "Cover 3, 1 blitzing" ("Kick" for kicks). */
export function callLabel(k: string): string {
  if (k === 'kick') return 'Kick';
  const [pkg = '', cov = '', b = '0'] = k.split('|');
  const n = Number(b) || 0;
  const base = COVERAGE_WORDS[cov] ?? words(cov || 'call');
  const tail = n ? `, ${n} blitzing` : '';
  return `${base}${tail}${pkg && pkg !== 'base' && pkg !== 'null' ? ` (${words(pkg)})` : ''}`;
}

/** A program's name for screens: an engine play's label, a staff's play by its lore name when known. */
export function programLabel(p: string, src?: Pick<AlmanacSource, 'adapt'> | null): string {
  if (p.startsWith('e:')) return engineLabel.get(p.slice(2)) ?? words(p.slice(2));
  if (p.startsWith('k:')) return KICK_WORDS[p.slice(2)] ?? words(p.slice(2));
  const id = p.startsWith('p:') ? p.slice(2) : p;
  const prog = src?.adapt?.lore[id]?.program as { name?: string } | undefined;
  return prog?.name ?? id;
}

/** A team id → its name and abbreviation in the league as it is now (or the id itself). */
export function teamWords(src: Pick<AlmanacSource, 'franchise'> | null, id: string): { name: string; abbr: string } {
  if (!src) return { name: id, abbr: id.slice(0, 3).toUpperCase() };
  const t = teamTag(src, id);
  return { name: t.name, abbr: t.abbr };
}

/** A weight bin in words: "230–239 lb". */
export const bodyLabel = (lb: number | null, bin = 10): string => (lb === null ? 'No carrier' : `${lb}–${lb + bin - 1} lb`);
