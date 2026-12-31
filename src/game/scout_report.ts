/**
 * What the other team's staff could write down about YOU before a game (docs/decisions/scout_report.md): your habits,
 * counted from the snaps you played, and only what their defense does about each.
 *
 * What it does is Smarter defense (src/game/next/ad_plan.ts), and that starts every game knowing nothing. So nothing
 * here says they come in ready for you. Your last games are run past the defense's own reading (`readAt`,
 * `adFavourite`: the functions a game calls) at the level you last played at (your difficulty: how fast and how hard they read you), each from its first snap, and the report counts the snaps on which it
 * would have had you. A habit it does nothing about says so.
 *
 * Pure: no DOM, no clock. It changes no snap. On since 2026-12-30 (J: "This should be on"); `DEFAULT_SCOUT_CONFIG.enabled` off, nothing is kept.
 */
import { onFilm } from '../league/adapt/speed';
import { AD_KINDS, type AdKind } from '../../engine/src/config/next/ad_learn';
import { adFavourite, adSnapOf, type AdSnap, type PlayState, type ReceiverSlot, type ResolvedConfig, type SimEvent } from '../../engine/src';
import type { FranchiseState, PlayerId } from '../franchise/types';
import { DEFAULT_AD_IDEAS } from './next/ad_ideas';
import { AS_BUILT, configAt, readAt, READS_AS_BUILT, type ReadLevel, type ReadLevels } from './next/ad_level';
import { AD_WORDS } from './next/ad_plan';
import type { NextPlay } from './session';

export interface ScoutConfig {
  /** On as shipped. Off: nothing is kept and no report is shown. */
  enabled: boolean;
  /** The franchise's `extra` key. */
  key: string;
  /** Your newest games kept, and read for the report. */
  games: number;
  /** Fewer snaps than this and there is no report yet. */
  minSnaps: number;
  /** Fewer throws than this and nothing is said of who you throw to or how long you hold it. */
  minThrows: number;
  /** Fewer snaps than this on which they'd have acted, and it isn't worth a word. */
  minActs: number;
}
export const DEFAULT_SCOUT_CONFIG: ScoutConfig = { enabled: true, key: 'scoutedSnaps', games: 3, minSnaps: 15, minThrows: 6, minActs: 3 };

/** One snap you played, as the other sideline saw it: Smarter defense's own note of it, and what else a scout counts. */
export interface ScoutSnap {
  down: number;
  distance: number;
  seen: Omit<AdSnap, 'landing'>;
  /** Who you threw to (null: no throw). */
  man: PlayerId | null;
  /** How long after the snap the ball left your hand (null: no throw). */
  heldMs: number | null;
}

/** The levels a game was played at: their names, and how their defense reads you at each (src/game/difficulty.ts `reads`). */
export interface ScoutLevel { names: Record<'run' | 'pass', string>; reads: ReadLevels }

/** One game's snaps, in order, and the levels you ended it at (absent: a game kept before levels read you differently, so the defense as built). */
export interface ScoutGame { year: number; week: number; snaps: ScoutSnap[]; level?: ScoutLevel }

/** Your snap, once it is over (null: nothing to write down, as Smarter defense has it: a throwaway, a spike). `events`: the whole snap's. */
export function scoutSnapOf(end: PlayState, events: readonly SimEvent[], np: Pick<NextPlay, 'setup' | 'config' | 'onField'>, playId: string): ScoutSnap | null {
  const s = adSnapOf(end, events, np.setup, playId, np.config);
  if (!s) return null;
  const { landing, ...seen } = s, thrown = events.find((e) => e.type === 'throw');
  return {
    down: np.setup.down, distance: np.setup.distance, seen,
    man: thrown?.type === 'throw' ? (np.onField[thrown.receiverId]?.id ?? null) : null,
    heldMs: landing ? Math.round(landing.atMs) : null,
  };
}

/** The save's form: names once, then a short row a snap. */
interface KeptGame { year: number; week: number; names: string[]; rows: number[][]; level?: ScoutLevel }
interface Kept { v: 1; games: KeptGame[] }

const BANDS = ['short', 'medium', 'long'] as const;
const SLOTS: readonly ReceiverSlot[] = ['X', 'Z', 'H', 'Y', 'RB'];

function pack(g: ScoutGame): KeptGame {
  const names: string[] = [], key = (s: string | null): number => {
    if (s === null) return -1;
    const at = names.indexOf(s);
    return at >= 0 ? at : names.push(s) - 1;
  };
  return {
    year: g.year, week: g.week,
    rows: g.snaps.map(({ down, distance, seen: s, man, heldMs }) => [down, Math.round(distance * 1000) / 1000, BANDS.indexOf(s.band), AD_KINDS.indexOf(s.kind), key(s.concept), s.side, s.to === null ? -1 : SLOTS.indexOf(s.to), s.yards, key(man), heldMs ?? -1]),
    names, ...(g.level ? { level: g.level } : {}),
  };
}

const readLevel = (l: unknown): l is ReadLevel => !!l && (['slow', 'repeats', 'hard'] as const).every((k) => { const v = (l as ReadLevel)[k]; return typeof v === 'number' && v > 0 && v < 100; });
const levelOk = (l: ScoutLevel | undefined): l is ScoutLevel => (['run', 'pass'] as const).every((a) => typeof l?.names?.[a] === 'string' && readLevel(l.reads?.[a]));

/** A kept game back as it was (null: not one this version can read). */
function unpack(g: KeptGame): ScoutGame | null {
  if (!g || !Array.isArray(g.rows) || !Array.isArray(g.names) || !g.names.every((x) => typeof x === 'string') || !g.rows.every((r) => Array.isArray(r) && r.length === 10 && r.every((x) => typeof x === 'number'))) return null;
  const snaps: ScoutSnap[] = [];
  for (const r of g.rows) {
    const [down, distance, b, k, c, side, to, yards, man, held] = r as [number, number, number, number, number, number, number, number, number, number];
    const band = BANDS[b], kind = AD_KINDS[k], concept = g.names[c];
    if (!band || !kind || concept === undefined) return null;
    snaps.push({ down, distance, seen: { band, kind, concept, side: side > 0 ? 1 : side < 0 ? -1 : 0, to: SLOTS[to] ?? null, yards }, man: g.names[man] ?? null, heldMs: held < 0 ? null : held });
  }
  return { year: g.year, week: g.week, snaps, ...(levelOk(g.level) ? { level: g.level } : {}) };
}

/** The games of yours they could have watched, oldest first (none: the switch is off, or you've played none since it went on). */
export function scoutedGames(state: Pick<FranchiseState, 'extra'>, cfg: ScoutConfig = DEFAULT_SCOUT_CONFIG): ScoutGame[] {
  const v = state.extra?.[cfg.key] as Kept | undefined;
  if (!cfg.enabled || !v || v.v !== 1 || !Array.isArray(v.games)) return [];
  return v.games.map(unpack).filter((g): g is ScoutGame => g !== null);
}

/** The franchise with a game's snaps kept (the newest `games`). Off, or nothing played in it: the franchise as it is. */
export function withScouted(state: FranchiseState, g: ScoutGame, cfg: ScoutConfig = DEFAULT_SCOUT_CONFIG): FranchiseState {
  if (!cfg.enabled || !g.snaps.length) return state;
  const games = [...scoutedGames(state, cfg), g].slice(-cfg.games).map(pack);
  return { ...state, extra: { ...state.extra, [cfg.key]: { v: 1, games } satisfies Kept } };
}

/** One habit: what you do, what their defense does about it, and what that costs them (null: nothing, or nothing known). */
export interface ScoutItem {
  id: 'call' | 'man' | 'side' | 'hold';
  habit: string;
  does: string;
  price: string | null;
  /** Whether their defense acts on it at all. */
  acts: boolean;
}

export interface ScoutReport {
  games: number;
  snaps: number;
  /** Your calls by down. */
  downs: { label: string; run: number; pass: number }[];
  /** What they act on first. */
  items: ScoutItem[];
  /** The levels all of it is counted at (null: Smarter defense is off, or your games were kept before levels read you differently). */
  level: string | null;
  /** What is true of all of it. */
  notes: string[];
}

export interface ScoutNames {
  play: (id: string) => string;
  /** A man's name (null: he is gone). */
  man: (id: PlayerId) => string | null;
}

/** The report's words. What each lean does and costs is what `AdLearnConfig.keys` moves, said plainly. */
export const SCOUT_WORDS = {
  kind: { run: 'called a run', short: 'called a short pass', medium: 'called a pass to the middle depths', deep: 'called a deep pass', fake: 'called a pass off a run fake' } satisfies Record<AdKind, string>,
  does: {
    run: 'Their safeties and linebackers stand closer and come up at once',
    short: 'Everyone breaks on the ball sooner as it leaves your hand',
    medium: 'Everyone breaks on the throw sooner and stays closer in coverage',
    deep: 'The deep men stay farther back and break on the ball sooner',
    fake: 'Their linebackers stand deeper and step up far less for the fake',
  } satisfies Record<AdKind, string>,
  price: {
    run: 'That leaves less help behind them: throw deep.',
    short: 'Their linebackers stand deeper and are late to a run.',
    medium: 'Their linebackers stand deeper and are late to a run.',
    deep: 'They are later to a run, but little gets easier against this one: mix it up.',
    fake: 'They are later to a real run, but little gets easier against this one: mix it up.',
  } satisfies Record<AdKind, string>,
  slot: { X: 'outside receiver, lined up on the weak side', Z: 'outside receiver, lined up on the strong side', H: 'slot receiver', Y: 'tight end', RB: 'back' } satisfies Record<ReceiverSlot, string>,
  fresh: 'They start every game knowing none of these habits, and learn them from your snaps, so a habit counts only if you repeat it today. A play you have run in games you played is another matter: their film may have it already.',
  spots: 'At the goal line, on third and long and late in a game within two scores they often play the situation instead.',
  /** Too few throws in any one game for that (`AdIdeasConfig.minThrows`). */
  tooFew: 'You haven’t thrown enough in one game for them to practice against it between drives.',
  practiced: 'Between drives they practice against your throws as you threw them, timing included, and may move men to where the ball lands.',
  off: 'Smarter defense is off, so they do nothing about any of this.',
  still: 'Defenses don’t adapt in this league, so they do nothing about any of this.',
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const mean = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const mid = (a: readonly number[], q = 0.5): number => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))]!;
const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** The thing seen most, and how often. */
function most<T>(a: readonly T[]): { it: T; n: number } | null {
  const by = new Map<T, number>();
  for (const x of a) by.set(x, (by.get(x) ?? 0) + 1);
  let out: { it: T; n: number } | null = null;
  for (const [it, n] of by) if (!out || n > out.n) out = { it, n };
  return out;
}

/** The outside receivers: in three-deep and four-deep calls the man across from them is one of the deep men, and stays (`adMen`; a test holds this to it, spot by spot and call by call). */
const DEEP_CORNER: Record<ReceiverSlot, boolean> = { X: true, Z: true, H: false, Y: false, RB: false };

/** How often they'd send a man with your favourite on a zone call, as `adMen` works it out (a test holds the two together). */
export function manChance(film: readonly AdSnap[], config: ResolvedConfig): { slot: ReceiverSlot; chance: number } | null {
  const M = config.next.ad.men, f = M.enabled ? adFavourite(film, M) : null;
  return f && f.throws >= M.minThrows ? { slot: f.slot, chance: M.maxChance * clamp01((f.share - M.from) / Math.max(1e-6, M.full - M.from)) } : null;
}

/**
 * The real share of your recent throws at which that starts, 0–1, once they have a full film of them. `from` is held against a share pulled
 * toward an even spread (`adFavourite`), so it takes more throws than `from` says; with less film, more still.
 */
export function manFrom(config: ResolvedConfig): number {
  const M = config.next.ad.men;
  let film = 0;
  for (let i = 0; i < M.window; i++) film += Math.pow(0.5, i / M.halfLifeSnaps);
  return (M.from * (film + M.priorThrows) - M.priorThrows / 5) / film;
}

/** Whether they'd have run your throws back at some break of a game: enough of them among the snaps they keep (./next/ad_ideas.ts). */
const practicedOn = (g: ScoutGame): boolean => g.snaps.some((_, i) => g.snaps.slice(Math.max(0, i + 1 - DEFAULT_AD_IDEAS.window), i + 1).filter((s) => s.heldMs !== null).length >= DEFAULT_AD_IDEAS.minThrows);

/** How far they'd slide toward the side you favour, in yards (+ your strong side), as `adLayer` works it out (outside plain man; a test holds the two together). */
export function sideSlide(side: number, config: ResolvedConfig): number {
  const L = config.next.ad.learn;
  return Math.abs(side) < L.sideFrom ? 0 : Math.max(-1, Math.min(1, side / L.sideFull)) * L.shadeYds;
}

/** "from about your 9th snap": the middle game's first, of the games it happened in. */
const fromWords = (firsts: readonly number[]): string => `from about your ${ordinal(mid(firsts) + 1)} snap`;

/** "slower to catch on than at All-Pro, and they answer 50% softer". */
const levelHow = (l: ReadLevel): string => (l.slow === AS_BUILT.slow && l.hard === AS_BUILT.hard ? 'as the game is built'
  : `${l.slow > 1 ? 'slower' : 'quicker'} to catch on than at All-Pro, and they answer ${Math.round(100 * Math.abs(l.hard - 1))}% ${l.hard < 1 ? 'softer' : 'harder'}`);
/** The levels all of it is counted at, and which counts for what when they differ. */
function levelLine({ names: n, reads: r }: ScoutLevel): string {
  if (n.run === n.pass) return `Counted at ${n.run}, the level you last played at: ${levelHow(r.pass)}.`;
  return `Counted at the levels you last played at. Your runs, at ${n.run}: ${levelHow(r.run)}. Your passes and who you throw to, at ${n.pass}: ${levelHow(r.pass)}.`;
}

/**
 * The report, or null (too few snaps). `config`: the game's (its `next.ad`); `on`: whether your settings have Smarter
 * defense on; `practiced`: whether they draw up answers between drives (./next/ad_ideas.ts); `rate`: how fast this
 * league's defenses learn (src/league/adapt/speed.ts), on top of your level.
 */
export function scoutReport(games: readonly ScoutGame[], config: ResolvedConfig, on: boolean, names: ScoutNames, cfg: ScoutConfig = DEFAULT_SCOUT_CONFIG, practiced = DEFAULT_AD_IDEAS.enabled, rate = 1): ScoutReport | null {
  const played = games.slice(-cfg.games).filter((g) => g.snaps.length), all = played.flatMap((g) => g.snaps), n = all.length;
  if (n < cfg.minSnaps) return null;
  const acts = on && config.next.ad.enabled && rate > 0, L = config.next.ad.learn, W = SCOUT_WORDS;
  // The levels you last played at, for every game: the next one is played there unless you change them.
  const level = played.at(-1)!.level, levels = level?.reads ?? READS_AS_BUILT, thrown = configAt(config, levels.pass);
  // Each game from its first snap, as they'd read it: what was on film before each snap, never the snap itself.
  const reads: { kind: AdKind | null; built: AdKind | null; pet: string | null; swap: number; usual: Record<AdKind, number>; man: { slot: ReceiverSlot; chance: number } | null; slide: number; at: number; game: number }[] = [];
  played.forEach((g, game) => g.snaps.forEach((s, at) => {
    const film = g.snaps.slice(0, at).filter((_, i) => onFilm(i, rate)).map((x) => x.seen).slice(-L.window), { axis, read: r, swap } = readAt(film, { distance: s.distance }, config, config.next.ad, levels), built = readAt(film, { distance: s.distance }, config, config.next.ad, READS_AS_BUILT).read;
    const onto = (x: typeof r): AdKind | null => (x.key !== null && x.keyBy >= AD_WORDS.from ? x.key : null);
    reads.push({ kind: onto(r), built: onto(built), pet: built.pet, swap, usual: r.usual, man: manChance(film, thrown), slide: sideSlide(r.side, configAt(config, levels[axis])), at, game });
  }));
  const firsts = (hit: (r: (typeof reads)[number]) => boolean): number[] => played.flatMap((_, g) => { const r = reads.find((x) => x.game === g && hit(x)); return r ? [r.at] : []; });
  const nothing = acts ? 'Their defense does nothing about it.' : 'With Smarter defense off, they do nothing about it.';
  // How often they'd have picked their call over again, sure of you or only leaning.
  const lean = acts ? Math.round(100 * mean(reads.map((r) => r.swap))) : 0;
  const enough = <T>(m: { it: T; n: number } | null): { it: T; n: number } | null => (m && m.n >= cfg.minActs ? m : null);
  const items: ScoutItem[] = [];

  // What you call. The kind they'd have sat on most, else the one you called most.
  const sat = enough(acts ? most(reads.flatMap((r) => (r.kind ? [r.kind] : []))) : null);
  /** Sure of it at All-Pro, though not at this level. */
  const missed = !sat && acts && !!level && !!enough(most(reads.flatMap((r) => (r.built ? [r.built] : []))));
  const kind = sat?.it ?? most(all.map((s) => s.seen.kind))!.it, called = all.filter((s) => s.seen.kind === kind);
  const usual = Math.round(reads.reduce((a, r) => a + r.usual[kind], 0)), fav = most(reads.flatMap((r) => (r.pet ? [r.pet] : [])))?.it;
  const swap = sat ? Math.round(100 * mean(reads.filter((r) => r.kind === kind).map((r) => r.swap))) : 0;
  items.push({
    id: 'call', acts: !!sat || lean > 0,
    habit: `You ${W.kind[kind]} on ${called.length} of ${n} snaps (by the book: ${usual}).${fav ? ` ${names.play(fav)}: ${times(all.filter((s) => s.seen.concept === fav).length)}.` : ''}`,
    does: sat ? `They’d have had this read on ${sat.n} of those ${n} snaps, ${fromWords(firsts((r) => r.kind === kind))}. ${W.does[kind]}.${swap > 0 ? ` And ${swap} times in 100 they pick their call over again, leaning to ones that hold up against it.` : ''}`
      : missed ? `At your level they’re hardly ever sure enough to sit on it.${lean > 0 ? ` They still lean a little to whatever you’ve called most, and ${lean} times in 100 pick their call over again for it.` : ''}`
      : lean > 0 ? `Mixed well enough that they’d hardly ever be sure of it. They still lean a little to whatever you’ve called most, and ${lean} times in 100 pick their call over again for it.`
      : acts ? 'Their defense does nothing about it.' : nothing,
    price: sat ? W.price[kind] : null,
  });

  // Who you throw to, by his spot (that is what they go by), named as the man who had most of those throws.
  const throws = all.filter((s) => s.seen.to !== null);
  if (throws.length >= cfg.minThrows) {
    const spots = enough(acts ? most(reads.flatMap((r) => (r.man && r.man.chance > 0 ? [r.man.slot] : []))) : null);
    const slot = spots?.it ?? most(throws.map((s) => s.seen.to!))!.it, to = throws.filter((s) => s.seen.to === slot);
    const id = most(to.flatMap((s) => (s.man ? [s.man] : []))), name = id ? names.man(id.it) : null;
    const on1 = reads.filter((r) => r.man?.slot === slot && r.man.chance > 0);
    items.push({
      id: 'man', acts: !!spots,
      habit: `${to.length} of your ${throws.length} throws went to your ${W.slot[slot]}${name && id ? (id.n === to.length ? `, ${name}` : `, ${id.n} of them to ${name}`) : ''}.`,
      does: spots ? `On ${on1.length} of ${n} snaps, ${fromWords(firsts((r) => r.man?.slot === slot && r.man.chance > 0))}, they’d have been ready to send a man everywhere with him. They do it up to ${Math.max(1, Math.round(100 * mean(on1.map((r) => r.man!.chance))))} times in 100 when they play zone${DEEP_CORNER[slot] ? ' with two men deep, and not at all with more men deep' : ''}.`
        : acts ? `Not enough yet. They start at about ${Math.round(100 * manFrom(thrown))} in 100 of your recent throws going to one spot, and it takes more early in a game.` : nothing,
      price: spots ? 'He leaves the ground he would have covered.' : null,
    });
  }

  // The side, by how you line up. Only said when there is one.
  const sided = all.filter((s) => s.seen.side !== 0), strong = sided.filter((s) => s.seen.side > 0).length, way = strong * 2 >= sided.length ? 1 : -1;
  const over = acts ? reads.filter((r) => r.slide * way > 0) : [], slid = over.length >= cfg.minActs ? over : [], toWay = way > 0 ? strong : sided.length - strong;
  if (sided.length >= cfg.minThrows && (slid.length || toWay * 3 >= sided.length * 2)) {
    items.push({
      id: 'side', acts: slid.length > 0,
      habit: `When the ball went to a side, it went to your ${way > 0 ? 'strong' : 'weak'} side ${toWay} of ${sided.length} times${way > 0 ? ' (your tight end’s, or the one with more receivers)' : ''}.`,
      does: slid.length ? `On ${slid.length} of ${n} snaps, ${fromWords(firsts((r) => r.slide * way > 0))}, they’d have lined up about ${mean(slid.map((r) => Math.abs(r.slide))).toFixed(1)} yards over that way, except in plain man coverage.` : acts ? 'Not enough for them to slide over.' : nothing,
      price: slid.length ? 'The other side is lighter.' : null,
    });
  }

  // How long you hold it. Only the between-drives practice reads the time (`Landing.atMs`).
  const held = all.flatMap((s) => (s.heldMs === null ? [] : [s.heldMs]));
  if (held.length >= cfg.minThrows) {
    const s1 = (ms: number): string => (ms / 1000).toFixed(1), lo = s1(mid(held, 0.25)), hi = s1(mid(held, 0.75)), runs = acts && practiced && played.some(practicedOn);
    items.push({ id: 'hold', acts: runs, habit: `You get rid of the ball ${s1(mid(held))} seconds after the snap.${lo === hi ? '' : ` Half your throws leave between ${lo} and ${hi}.`}`, does: runs ? `${W.practiced}${levels.pass.hard < 1 ? ` At your level they use what they draw up about ${Math.round(100 * levels.pass.hard)} in 100 times that they would at All-Pro.` : ''}` : acts && practiced ? W.tooFew : nothing, price: null });
  }

  const downs = [['1st', 1], ['2nd', 2], ['3rd', 3], ['4th', 4]] as const;
  return {
    games: played.length, snaps: n,
    downs: downs.map(([label, d]) => { const at = all.filter((s) => (d === 4 ? s.down >= 4 : s.down === d)), run = at.filter((s) => s.seen.kind === 'run').length; return { label, run, pass: at.length - run }; }).filter((d) => d.run + d.pass > 0),
    items: [...items.filter((i) => i.acts), ...items.filter((i) => !i.acts)],
    level: acts && level ? levelLine(level) : null,
    notes: acts ? [W.fresh, W.spots] : [on && rate <= 0 ? W.still : W.off],
  };
}
