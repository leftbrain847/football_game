/**
 * The pause menu (J, 2026-12-11; docs/decisions/pause_menu.md): the game held still, with its play-by-play (any snap
 * watched again), the box score and both depth charts as this game lines them up, and Resume.
 * - Recent snaps: the screen keeps the frames it drew of the last `bufferPlays` snaps (`FrameBuffer`), so watching one
 *   again draws exactly those states (`reelOfStates`): what happened, not a recast.
 * - Older snaps: their row in the game's play log played again (`replayReel`, src/league/replay.ts `replayPlay`), bit
 *   for bit the same snap.
 * - Kicks have no snap to watch (one seeded draw): listed in words only.
 * Nothing here touches the game: it reads the play log, the box and the lineups, and the replays run on their own
 * copies (no RNG, no step of the run). Pure: no DOM, no clock.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, SERIES_OUTCOMES, type GameConfig, type PlayState, type Team } from '../../engine/src';
import { PB_PLAYS } from '../../engine/src/config/next/pb';
import { shortName, type LineupPlayer, type TeamLineup } from '../franchise/bridge';
import type { GameBox, StatLine } from '../franchise/career/stats';
import { COL, isKickRow, PLAY_KINDS, type Warehouse } from '../league/playlog';
import { snapOf } from '../league/replay';
import { gainShown } from './session';
import { downAndDistance, wholeSpot } from './frame';
import { RETURN_PLAY_ID } from './next/ki_return_game';
import { reelOfStates, replayReel, type ReelPerson, type ReplayReel } from './replay_reel';

export interface PauseMenuConfig {
  /**
   * How many of the latest snaps keep the frames the screen drew (watched again exactly as drawn). Memory: a frame is
   * one engine `PlayState` (22 players, the ball, the tick's events), ~35 KB as JSON (measured on league games,
   * 2026-12-11; in memory it is of that order, less where a step shares unchanged parts); a snap is ~70 frames from the
   * last presnap state to the whistle (the idle presnap before it is dropped), so up to ~2.5 MB a snap and ~10 MB at
   * the default of 4. 0 keeps none (every snap replays from its row).
   */
  bufferPlays: number;
  /** The play-by-play lists the latest this many snaps and kicks, newest first (older ones are still in the log). */
  listMax: number;
  /** Keys that open (and close) the menu, lower case (`KeyboardEvent.key`). Not Escape: that is "back" on the field. */
  keys: string[];
}

export const DEFAULT_PAUSE_MENU: PauseMenuConfig = { bufferPlays: 4, listMax: 200, keys: ['m', 'pause'] };

/**
 * The frames the screen drew of its latest snaps, by play-log row. `begin` a snap with its lined-up state, `push`
 * every state the screen draws after it (the same object twice is kept once), `close` it at the whistle with its row
 * (null: no row, nothing kept). The oldest goes once more than `keep` are held.
 */
export class FrameBuffer {
  private open: PlayState[] | null = null;
  private readonly kept = new Map<number, readonly PlayState[]>();

  constructor(private readonly keep: number) {}

  begin(s: PlayState): void { this.open = [s]; }

  push(s: PlayState): void {
    const o = this.open;
    if (o && o[o.length - 1] !== s) o.push(s);
  }

  /** The snap is over: its frames from the last presnap state on (the idle presnap before it isn't kept), under `row`. */
  close(row: number | null): void {
    const o = this.open;
    this.open = null;
    if (!o || row === null || this.keep <= 0) return;
    const snapAt = o.findIndex((s) => s.phase !== 'presnap');
    this.kept.delete(row);
    this.kept.set(row, snapAt < 0 ? o : o.slice(Math.max(0, snapAt - 1)));
    while (this.kept.size > this.keep) this.kept.delete(this.kept.keys().next().value!);
  }

  /** A snap set up again before it was played (a new call, an audible): its frames so far are dropped. */
  drop(): void { this.open = null; }

  /** The kept frames of `row`, if it is one of the latest. */
  frames(row: number): readonly PlayState[] | undefined { return this.kept.get(row); }
  /** The rows held, oldest first. */
  get rows(): number[] { return [...this.kept.keys()]; }
}

/** How a play-by-play line is watched again: the screen's own frames, its row replayed, or not at all (a kick). */
export type ReplaySource = 'frames' | 'row' | 'none';

export interface PbpLine {
  row: number;
  offense: Team;
  /** "1st & 10 · own 25" (kicks and tries: where from). */
  situation: string;
  /** "Slant flat · Gain of 7 · 1st down", "Punt · 44 yards". */
  text: string;
  /** A score or a turnover. */
  big: boolean;
  replay: ReplaySource;
}

/** An engine play id in words: "fourVerticals" / "FourVerticals" / "base.four_verticals" → "Four verticals". */
const pretty = (id: string): string => {
  const s = id.replace(/^[a-z0-9]+\./i, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** A called play by its id, the new plays' too (read option, RPOs, screens, shots): its card's name, and whether it is a pass. */
const knownPlay = (id: string) => DEFAULT_GAME_CONFIG.plays.entries.find((e) => e.id === id) ?? PB_PLAYS.find((e) => e.id === id);

/** The field's length for `wh`'s game `g` (a sandbox's may not be 100). */
function fieldLength(wh: Warehouse, g: number): number {
  const base = deepMerge(DEFAULT_GAME_CONFIG, ...(wh.games[g]?.engine ?? [])) as GameConfig;
  return base.sport.field.lengthYds;
}

/** Where the ball is for the offense: "own 25", "opp 35", "midfield". */
export function spotWords(yardsToGoal: number, length: number): string {
  const y = wholeSpot(yardsToGoal, length), half = length / 2;
  return y === half ? 'midfield' : y > half ? `own ${Math.round(length) - y}` : `opp ${y}`;
}

/** A kickoff that went less than this was an onside kick, in yards. */
const ONSIDE_MAX_YDS = 25;
/** The kick returns by their snap's id. */
const RETURN_NAMES: Readonly<Record<string, string>> = { [RETURN_PLAY_ID.punt]: 'Punt return', [RETURN_PLAY_ID.kickoff]: 'Kick return' };

/** Row `i` in words, as the play-by-play lists it. */
export function pbpLine(wh: Warehouse, i: number, abbr: readonly [string, string], length: number, buffered: (row: number) => boolean = () => false): PbpLine {
  const r = wh.plays[i]!, at = (c: keyof typeof COL): number => r[COL[c]]!;
  const kind = PLAY_KINDS[at('kind')]!, offense = at('offense') as Team, who = abbr[offense];
  const where = spotWords(at('yardsToGoal'), length);
  if (isKickRow(r)) {
    const good = (at('outcome') & 1) === 1, yds = Math.round(at('kickYds') / 100);
    const text = kind === 'punt' ? `Punt · ${yds} yards` : kind === 'fieldGoal' ? `${yds}-yard field goal ${good ? 'good' : 'no good'}` : kind === 'extraPoint' ? `Extra point ${good ? 'good' : 'no good'}` : at('layer') >= 0 && yds > 0 && yds < ONSIDE_MAX_YDS ? `Onside kick · ${good ? 'recovered' : 'the receivers have it'}` : 'Kickoff';
    return { row: i, offense, situation: `${who} · ${kind === 'kickoff' ? 'kickoff' : where}`, text, big: good && (kind === 'fieldGoal'), replay: 'none' };
  }
  const p = wh.programs[at('program')]!, known = p.kind === 'program' ? null : knownPlay(p.id);
  const name = p.kind === 'program' ? p.program.name : (known?.label ?? pretty(p.id));
  const replay: ReplaySource = buffered(i) ? 'frames' : 'row';
  if (kind === 'twoPoint') {
    const good = at('outcome') === 2;
    return { row: i, offense, situation: `${who} · try from the ${Math.round(at('yardsToGoal'))}`, text: `${name} · ${good ? 'Try good' : 'Try no good'}`, big: good, replay };
  }
  const outcome = SERIES_OUTCOMES[at('outcome')] ?? 'continue', y = gainShown(at('yards') / 100, outcome, at('distance'));
  // A kick run back (src/game/next/ki_return_game.ts): no down, and it starts where it was fielded.
  const back = p.kind === 'engine' ? RETURN_NAMES[p.id] : undefined;
  if (back) {
    const how = outcome === 'touchdown' ? `Touchdown, ${y} yards` : outcome === 'fumbleLost' ? 'Fumble lost' : outcome === 'safety' ? 'Safety' : `${y} yards`;
    return { row: i, offense, situation: `${who} · fielded at ${where}`, text: `${back} · ${how}`, big: outcome !== 'continue', replay };
  }
  // A game played on the screen logs the target and no throw time; a league's logs both.
  const thrown = at('tt') >= 0 || at('target') >= 0, carried = at('carrier') >= 0;
  // A called pass nobody ever carried: one that fell, a sack, or a ball he threw away or held too long. (A run the
  // passer keeps logs no carrier either: it is told by its yards.)
  const dropped = !carried && outcome !== 'interception' && (p.kind === 'program' ? p.program.kind : p.id === 'spike' ? 'pass' : known?.type) === 'pass';
  const gain = (thrown && !carried && outcome !== 'interception') ? 'Incomplete' : dropped ? (at('yards') < 0 ? `Sacked, loss of ${Math.max(1, -y)}` : p.kind === 'engine' && p.id === 'spike' ? 'Incomplete, clock stopped' : 'No throw') : y > 0 ? `Gain of ${y}` : y < 0 ? `Loss of ${-y}` : 'No gain';
  const result = outcome === 'touchdown' ? `Touchdown, ${y} yards` : outcome === 'interception' ? 'Intercepted' : outcome === 'fumbleLost' ? 'Fumble lost' : outcome === 'safety' ? 'Safety' : outcome === 'turnoverOnDowns' ? `${gain} · turnover on downs` : outcome === 'firstDown' ? `${gain} · 1st down` : gain;
  return { row: i, offense, situation: `${who} · ${downAndDistance(at('down'), at('distance'), at('yardsToGoal'))} · ${where}`, text: `${name} · ${result}`, big: outcome !== 'continue' && outcome !== 'firstDown', replay };
}

/** The game's play-by-play: its latest `cfg.listMax` rows, newest first. `buffered`: the rows whose frames are held. */
export function playByPlay(wh: Warehouse | null, abbr: readonly [string, string], buffered: (row: number) => boolean = () => false, cfg: Pick<PauseMenuConfig, 'listMax'> = DEFAULT_PAUSE_MENU): PbpLine[] {
  if (!wh || wh.plays.length === 0) return [];
  const lengths = new Map<number, number>();
  const out: PbpLine[] = [];
  for (let i = wh.plays.length - 1; i >= 0 && out.length < cfg.listMax; i--) {
    const g = wh.plays[i]![COL.game]!;
    if (!lengths.has(g)) lengths.set(g, fieldLength(wh, g));
    out.push(pbpLine(wh, i, abbr, lengths.get(g)!, buffered));
  }
  return out;
}

/**
 * The reel to watch row `i` again: the held frames (exactly what the screen drew) when it has them, else the row
 * replayed. Null for a kick (no snap to watch).
 */
export function pauseReel(wh: Warehouse, i: number, frames: FrameBuffer | null, person?: (playerId: string) => ReelPerson | undefined): { reel: ReplayReel; source: Exclude<ReplaySource, 'none'> } | null {
  const r = wh.plays[i];
  if (!r || isKickRow(r)) return null;
  const held = frames?.frames(i);
  if (held && held.length > 0) return { reel: reelOfStates(wh, i, held, snapOf(wh, i).config, person), source: 'frames' };
  return { reel: replayReel(wh, i, person), source: 'row' };
}

/**
 * One replay at a time: Watch ▸ asks `start` (false while one is loading or open, so a second tap does nothing), the
 * replay `opened`, then `ended` when it closes (or when loading failed or the menu went away meanwhile).
 */
export class ReplayGate {
  private state: 'idle' | 'loading' | 'open' = 'idle';
  start(): boolean {
    if (this.state !== 'idle') return false;
    this.state = 'loading';
    return true;
  }
  opened(): void { this.state = 'open'; }
  ended(): void { this.state = 'idle'; }
  /** A replay is loading or up: the menu and the screen leave the keys and the field to it. */
  get busy(): boolean { return this.state !== 'idle'; }
  /** A replay is up over the menu. */
  get open(): boolean { return this.state === 'open'; }
}

// --- box score and depth charts -----------------------------------------------------------------------------------

export interface BoxRow { name: string; words: string }
export interface BoxTeam { team: Team; rows: BoxRow[] }

const n = (l: StatLine, k: keyof StatLine): number => l[k] ?? 0;
/** One player's line in a few words, only what he did (passing, rushing, receiving, defense, kicking). */
export function boxWords(l: StatLine): string {
  const out: string[] = [];
  if (n(l, 'pa')) out.push(`${n(l, 'pc')}/${n(l, 'pa')} ${n(l, 'py')} yds${n(l, 'pt') ? ` ${n(l, 'pt')} TD` : ''}${n(l, 'pi') ? ` ${n(l, 'pi')} INT` : ''}`);
  if (n(l, 'ra')) out.push(`${n(l, 'ra')} car ${n(l, 'ry')} yds${n(l, 'rt') ? ` ${n(l, 'rt')} TD` : ''}`);
  if (n(l, 'rc')) out.push(`${n(l, 'rc')} rec ${n(l, 'cy')} yds${n(l, 'ct') ? ` ${n(l, 'ct')} TD` : ''}`);
  const d = [n(l, 'tk') && `${n(l, 'tk')} tkl`, n(l, 'sk') && `${n(l, 'sk')} sk`, n(l, 'ik') && `${n(l, 'ik')} INT`].filter(Boolean);
  if (d.length) out.push(d.join(' '));
  if (n(l, 'fga')) out.push(`FG ${n(l, 'fgm')}/${n(l, 'fga')}${n(l, 'fgl') ? `, long ${n(l, 'fgl')}` : ''}`);
  if (n(l, 'xpa')) out.push(`XP ${n(l, 'xpm')}/${n(l, 'xpa')}`);
  if (n(l, 'pn')) out.push(`${n(l, 'pn')} punt${n(l, 'pn') === 1 ? '' : 's'}, ${(n(l, 'pny') / n(l, 'pn')).toFixed(1)} avg`);
  return out.join(' · ');
}

/** The players of both lineups by id, and their team. */
function teamOf(lineups: readonly [TeamLineup, TeamLineup]): Map<string, { p: LineupPlayer; team: Team }> {
  const out = new Map<string, { p: LineupPlayer; team: Team }>();
  lineups.forEach((l, t) => {
    for (const p of l.pool) if (!out.has(p.id)) out.set(p.id, { p, team: t as Team });
    for (const list of Object.values(l.slots)) for (const p of list) if (!out.has(p.id)) out.set(p.id, { p, team: t as Team });
  });
  return out;
}

/** The box score by team: every player who did something, passers first, then runners, receivers, defenders, kickers. */
export function boxScore(box: GameBox, lineups: readonly [TeamLineup, TeamLineup] | null): BoxTeam[] {
  if (!lineups) return [];
  const who = teamOf(lineups);
  const rank = (l: StatLine): number => (n(l, 'pa') ? 0 : n(l, 'ra') ? 1 : n(l, 'rc') ? 2 : n(l, 'tk') || n(l, 'sk') || n(l, 'ik') ? 3 : 4);
  const teams: BoxTeam[] = [{ team: 0, rows: [] }, { team: 1, rows: [] }];
  const lines = Object.keys(box.lines).sort().map((id) => ({ id, l: box.lines[id]!, w: who.get(id) })).filter((x) => x.w && boxWords(x.l));
  lines.sort((a, b) => rank(a.l) - rank(b.l) || (n(b.l, 'py') + n(b.l, 'ry') + n(b.l, 'cy') + n(b.l, 'tk')) - (n(a.l, 'py') + n(a.l, 'ry') + n(a.l, 'cy') + n(a.l, 'tk')));
  for (const x of lines) teams[x.w!.team]!.rows.push({ name: shortName(x.w!.p), words: boxWords(x.l) });
  return teams;
}

export interface DepthRow { slot: string; names: string }

/** A lineup's depth chart as this game has it, read only: each slot's healthy players in order (`limit` per slot). */
export function depthRows(l: TeamLineup, limit = 3): DepthRow[] {
  return Object.entries(l.slots).filter(([, list]) => list.length > 0).map(([slot, list]) => ({ slot, names: list.slice(0, limit).map((p) => shortName(p)).join(', ') }));
}
