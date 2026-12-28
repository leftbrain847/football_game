/**
 * Where a designed run's yards come from (docs/decisions/run_blocking.md): league games are played with a play log,
 * every designed run is replayed tick by tick and read off the engine's own states. It only watches: no roll is
 * forced and nothing is changed. Per carry: yards before the first man reaches him and after, who that man was
 * (blocked, off a block, never blocked), how long each run block held and how it ended, who stood between the back
 * and the line when he got there. Run it with `LONG=1 REPORT=1 GAMES=24` (run_block_measure.test.ts).
 */
import { callDefense, createPlay, DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, diskOf, diskParams, engagementDiff, engagementOf, ratingOf, resolveConfig, runPlay, tackleReach, weightOf, type DeepPartial, type GameConfig, type PlayState, type Ratings, type ResolvedConfig, type Stone } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, playGame, replayPlay } from '../../src/league';

/** One run block, from the first hands on to its end. */
export interface BlockRow {
  /** The defender's role and whether he stood past `run.secondLevelYds` when it started. */
  role: string; second: boolean;
  /** How long it held, ms, and how it ended: he got off it (`shed`), the whistle or the ball gone (`end`). */
  ms: number; ended: 'shed' | 'end';
  /** When it started, ms after the snap. */
  atMs: number;
  /** Defender power minus the block's when it started (`engagementDiff`), the first blocker's weight less his, lb, and the two ratings. */
  diff: number; lbEdge: number; runBlock: number; shedding: number;
  /** A second blocker was on it at some point. */
  doubled: boolean;
  /** Yards the defender was moved downfield (+) or back at the ball (−) while it held. */
  movedYds: number;
}

/** One designed run. */
export interface CarryRow {
  runId: string; yards: number; reason: string; weightLb: number;
  /** ms after the snap: the handoff, and the carrier level with the line (null: he never got there). */
  handoffMs: number; losMs: number | null;
  /** The first defender within his tackle reach of the carrier, blocked or not; null: nobody touched him. */
  first: Contact | null;
  /** The first free defender (not in a block) within his reach. */
  firstFree: Contact | null;
  /** Box defenders (the front the line counts) and blockers at the snap. */
  box: number; blockers: number;
  /** Defenders within 8 yards of the line and 6.5 yards either side of the ball at the snap. */
  boxMen: number;
  /** Blocks that started before he reached the line; of those, still held when he got there; doubles among them. */
  blocksByLos: number; heldAtLos: number; doublesAtLos: number;
  /** Blocks on a man past the first level (any time). */
  secondLevel: number;
  /** A block lost at the snap (`run.penetration`), before he reached the line. */
  penetrations: number;
  /** When he got level with the line: free front defenders within 2 and 4 yards of him, his speed as a share of his top speed, and how far across he was from the designed hole (play side +). */
  free2: number; free4: number; speedShare: number; offHole: number;
  /** Linebackers: how many were free and within 2 yards of the line's depth when he got to the line, of how many. */
  lbUp: number; lbs: number;
  /** The mean `engagementDiff` of the down linemen's blocks on this snap (negative: the blockers are winning). */
  lineDiff: number | null;
  /** Who made the tackle: his role, whether he had been in a block, and whether he was still in one as he made it (`run.engagedTackle`). */
  tackler: { role: string; wasBlocked: boolean; inBlock: boolean; /** In a block: the cosine, at him, between the way to the carrier and the way to his blocker (1 = the blocker stood between them), and how near the reach's line passed the blocker's center, yd. */ cos?: number; pastYds?: number } | null;
  /** Tackles broken on the carry (a free man's miss), and of those after the first free man reached him. */
  broken: number;
  /** Yards the spot is past where he stood on the last tick (the fall forward and the drag's end). */
  fallYds: number;
  /** When the first free man reached him: his speed as a share of his top, and the other free defenders within 3 yards of him. */
  contactSpeed: number; contactHelp: number;
  /** When he got level with the line: blockers in no block, linebackers of the front in no block, and how far the nearest of those linebackers was. */
  idleBlockers: number; freeLbs: number; nearLbYds: number;
  /** Combination blocks called at the snap, and the climbers who had left for the second level when he reached the line. */
  combos: number; climbed: number;
  /** Linebackers of the front that a blocker ever had hands on. */
  lbsBlocked: number;
  /** Blocks off the line (a receiver's, a lead man's past the trenches): how many started on the carry, on corners and safeties, their summed length, ms, and how many corners and safeties were in one when he got level with the line. */
  fieldBlocks: number; fieldBlockMs: number; dbsHeldAtLos: number;
}

export interface Contact {
  /** Yards past the line where the carrier stood. */
  y: number;
  role: string;
  /** `blocked`: in a block as he reached him. `shed`: he had been blocked and got off. `beat`: he won the rep at the snap (`run.penetration`). `unblocked`: a front man nobody ever had hands on. `secondary`: a man off the front. */
  how: 'blocked' | 'shed' | 'beat' | 'unblocked' | 'secondary';
  /** ms after the snap. */
  atMs: number;
}

export interface RunMeasure {
  games: number;
  carries: CarryRow[];
  blocks: BlockRow[];
  /** The box score over the same games: points, and passing (attempts, completions, yards, sacks, interceptions), rushing (carries, yards), broken tackles. */
  box: { points: number; pa: number; pc: number; py: number; sk: number; pi: number; ra: number; ry: number; broken: number };
}

const dist = (a: Stone, b: Stone): number => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);

/** The first `games` games of a 32-team league's first season under the league's engine settings with `engine` on top. */
export function measureRuns(games: number, engine: DeepPartial<GameConfig> = {}, seed = 7, skip = 0): RunMeasure {
  const f = generateFranchise(seed);
  const season = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG);
  let list = [];
  for (let w = 1; w <= season.schedule.weeks && list.length < skip + games; w++) list.push(...weekGames(season.schedule, w));
  list = list.slice(skip, skip + games);
  const out: RunMeasure = { games: list.length, carries: [], blocks: [], box: { points: 0, pa: 0, pc: 0, py: 0, sk: 0, pi: 0, ra: 0, ry: 0, broken: 0 } };
  for (const g of list) {
    const r = playGame(f, g.home, g.away, gameSeed(f, season.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, engine, log: true });
    out.box.points += r.score[0] + r.score[1];
    for (const l of Object.values(r.box.lines)) {
      out.box.pa += l.pa ?? 0; out.box.pc += l.pc ?? 0; out.box.py += l.py ?? 0; out.box.sk += l.sk ?? 0; out.box.pi += l.pi ?? 0; out.box.ra += l.ra ?? 0; out.box.ry += l.ry ?? 0;
    }
    const wh = r.log!;
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      const row = watchRun(wh, i, out);
      if (row) out.carries.push(row);
    }
  }
  return out;
}

function watchRun(wh: Parameters<typeof replayPlay>[0], i: number, out: RunMeasure): CarryRow | null {
  let isRun: boolean | null = null;
  let row: CarryRow | null = null;
  let cfg: ResolvedConfig | null = null;
  const everBlocked = new Set<string>(), shedIds = new Set<string>(), beatIds = new Set<string>();
  const open = new Map<string, BlockRow & { y0: number; y: number; since: number }>();
  const lineDiffs: number[] = [];
  let last: PlayState | null = null;
  let snapMs = 0;
  const close = (id: string, ended: 'shed' | 'end', now: number): void => {
    const b = open.get(id);
    if (!b) return;
    open.delete(id);
    const { y0, y, since, ...rest } = b;
    out.blocks.push({ ...rest, ms: now - since, ended, movedYds: y - y0 });
  };
  const each = (s: PlayState, c: ResolvedConfig): void => {
    cfg = c;
    last = s;
    if (s.phase !== 'live' && s.phase !== 'resolved') return;
    isRun = s.call.type === 'run';
    if (!isRun) return;
    for (const e of s.events) if (e.type === 'brokenTackle') out.box.broken++;
    const line = s.line;
    snapMs = s.snapTimeMs ?? s.timeMs;
    const t = s.timeMs - snapMs;
    const carrier = s.yac?.kind === 'run' ? diskOf(s.disks, s.yac.carrierId) : undefined;
    // Blocks: opened, doubled, moved, closed.
    if (line?.mode === 'run') {
      const engaged = new Set<string>();
      for (const e of s.events) {
        if (e.type === 'shed') {
          if (open.has(e.rusherId)) { shedIds.add(e.rusherId); close(e.rusherId, 'shed', s.timeMs); }
          else if (s.events.some((x) => x.type === 'engage' && x.rusherId === e.rusherId)) { everBlocked.add(e.rusherId); shedIds.add(e.rusherId); }
          else { beatIds.add(e.rusherId); if (row && row.losMs === null) row.penetrations++; else if (!row) pendingPen++; }
        }
      }
      for (const e of line.engagements) {
        engaged.add(e.rusherId);
        const d = diskOf(s.disks, e.rusherId);
        const bs = e.blockerIds.map((id) => diskOf(s.disks, id)).filter((x): x is Stone => !!x);
        if (!d || !bs.length) continue;
        everBlocked.add(d.id);
        let b = open.get(d.id);
        if (!b) {
          const diff = engagementDiff(d, [bs[0]!], c, 'run');
          const second = d.pos.y - s.losY > c.run.secondLevelYds;
          b = { role: d.role, second, ms: 0, ended: 'end', atMs: e.sinceMs - snapMs, diff, lbEdge: weightOf(bs[0]!, c) - weightOf(d, c), runBlock: ratingOf(bs[0]!, 'runBlock', c.ratings), shedding: ratingOf(d, 'blockShedding', c.ratings), doubled: false, movedYds: 0, y0: d.pos.y, y: d.pos.y, since: e.sinceMs };
          open.set(d.id, b);
          if (d.role === 'DL') lineDiffs.push(diff);
          if (second) secondLevel++;
        }
        b.y = d.pos.y;
        if (bs.length > 1) b.doubled = true;
      }
      for (const id of [...open.keys()]) if (!engaged.has(id)) close(id, 'end', s.timeMs);
    }
    if (!carrier) return;
    if (s.phase === 'live') {
      lastY = carrier.pos.y;
      lastEngaged = new Map();
      for (const e of line?.engagements ?? []) {
        const d = diskOf(s.disks, e.rusherId);
        if (!d) continue;
        let cos = -1, pastYds = 99;
        for (const id of e.blockerIds) {
          const b = diskOf(s.disks, id);
          if (!b) continue;
          const cx = carrier.pos.x - d.pos.x, cy = carrier.pos.y - d.pos.y, bx = b.pos.x - d.pos.x, by = b.pos.y - d.pos.y;
          const cl = Math.hypot(cx, cy) || 1, bl = Math.hypot(bx, by) || 1;
          const k = (cx * bx + cy * by) / (cl * bl);
          if (k > cos) { cos = k; const along = (bx * cx + by * cy) / cl; pastYds = along <= 0 || along >= cl ? 99 : Math.abs(bx * cy - by * cx) / cl; }
        }
        lastEngaged.set(d.id, { cos, pastYds });
      }
    }
    for (const e of s.events) if (e.type === 'brokenTackle') brokenN++;
    for (const e of s.events) {
      if (e.type !== 'block') continue;
      const d = diskOf(s.disks, e.defenderId);
      if (!d || (d.role !== 'CB' && d.role !== 'S') || !d.block) continue;
      fieldBlocks++;
      fieldBlockMs += d.block.untilMs - s.timeMs;
    }
    if (!row) {
      const front = line?.rushers ?? [];
      const ballX = s.spotX;
      row = {
        runId: s.call.type === 'run' ? s.call.runId : '', yards: 0, reason: '', weightLb: weightOf(carrier, c), handoffMs: t, losMs: null, first: null, firstFree: null,
        box: front.length, blockers: Object.keys(line?.assignments ?? {}).length,
        boxMen: s.disks.filter((d) => d.side === 'defense' && d.home.y - s.losY <= 8 && Math.abs(d.home.x - ballX) <= 6.5).length,
        blocksByLos: 0, heldAtLos: 0, doublesAtLos: 0, secondLevel: 0, penetrations: pendingPen, free2: 0, free4: 0, speedShare: 0, offHole: 0, lbUp: 0, lbs: 0, lineDiff: null, tackler: null, broken: 0, fallYds: 0, contactSpeed: 0, contactHelp: 0, idleBlockers: 0, freeLbs: 0, nearLbYds: 0, combos: line?.ru?.combos.length ?? 0, climbed: 0, lbsBlocked: 0, fieldBlocks: 0, fieldBlockMs: 0, dbsHeldAtLos: 0,
      };
    }
    const frontIds = new Set(line?.rushers ?? []);
    if (row.losMs === null && carrier.pos.y >= s.losY) {
      row.losMs = t;
      row.blocksByLos = everBlocked.size;
      row.heldAtLos = open.size;
      row.doublesAtLos = [...open.values()].filter((b) => b.doubled).length;
      const free = s.disks.filter((d) => d.side === 'defense' && frontIds.has(d.id) && !engagementOf(line, d.id));
      row.free2 = free.filter((d) => dist(d, carrier) <= 2).length;
      row.free4 = free.filter((d) => dist(d, carrier) <= 4).length;
      const lbs = s.disks.filter((d) => d.side === 'defense' && d.role === 'LB' && frontIds.has(d.id));
      row.lbs = lbs.length;
      const freeLbs = lbs.filter((d) => !engagementOf(line, d.id));
      row.freeLbs = freeLbs.length;
      row.nearLbYds = freeLbs.length ? Math.min(...freeLbs.map((d) => dist(d, carrier))) : 99;
      row.idleBlockers = Object.keys(line?.assignments ?? {}).filter((id) => !engagementOf(line, id)).length;
      row.dbsHeldAtLos = s.disks.filter((d) => d.side === 'defense' && (d.role === 'CB' || d.role === 'S') && d.block && d.block.untilMs > s.timeMs).length;
      row.climbed = line?.ru?.combos.filter((x) => x.climbed).length ?? 0;
      row.lbUp = lbs.filter((d) => !engagementOf(line, d.id) && d.pos.y - s.losY <= 2).length;
      const sp = Math.hypot(carrier.vel.x, carrier.vel.y);
      row.speedShare = sp / topSpeed(carrier, c);
      const play = c.run.plays.find((p) => p.id === row!.runId);
      const dir = s.call.type === 'run' ? s.call.dir : 1;
      row.offHole = play ? (carrier.pos.x - s.spotX) * dir - play.hole.x : 0;
    }
    if (!row.first || !row.firstFree) {
      for (const d of s.disks) {
        if (d.side !== 'defense' || d.dormant) continue;
        if (dist(d, carrier) > tackleReach(c, carrier, d)) continue;
        const blocked = !!engagementOf(line, d.id) || !!(d.block && d.block.untilMs > s.timeMs);
        const how: Contact['how'] = blocked ? 'blocked' : shedIds.has(d.id) ? 'shed' : beatIds.has(d.id) ? 'beat' : frontIds.has(d.id) ? (everBlocked.has(d.id) ? 'shed' : 'unblocked') : 'secondary';
        const contact: Contact = { y: carrier.pos.y - s.losY, role: d.role, how, atMs: t };
        if (!row.first) row.first = contact;
        if (!row.firstFree && !blocked) {
          row.firstFree = contact;
          row.contactSpeed = Math.hypot(carrier.vel.x, carrier.vel.y) / topSpeed(carrier, c);
          row.contactHelp = s.disks.filter((o) => o.side === 'defense' && o.id !== d.id && !o.dormant && dist(o, carrier) <= 3 && !engagementOf(line, o.id) && !(o.block && o.block.untilMs > s.timeMs)).length;
        }
      }
    }
  };
  let fieldBlocks = 0, fieldBlockMs = 0, pendingPen = 0, secondLevel = 0, lastY = 0, brokenN = 0;
  let lastEngaged = new Map<string, { cos: number; pastYds: number }>();
  const lbIds = new Set<string>();
  replayPlay(wh, i, { each });
  const s = last as PlayState | null;
  if (!isRun || !row || !s || !cfg) return null;
  for (const id of [...open.keys()]) close(id, 'end', s.timeMs);
  const done: CarryRow = row;
  if (!s.result || s.result.kind !== 'run') return null;
  done.yards = s.result.yards;
  done.reason = s.result.reason;
  done.secondLevel = secondLevel;
  done.lineDiff = lineDiffs.length ? lineDiffs.reduce((a, b) => a + b, 0) / lineDiffs.length : null;
  const tk = s.result.tacklerId ? diskOf(s.disks, s.result.tacklerId) : undefined;
  done.tackler = tk ? { role: tk.role, wasBlocked: everBlocked.has(tk.id), inBlock: lastEngaged.has(tk.id), ...(lastEngaged.get(tk.id) ?? {}) } : null;
  done.broken = brokenN;
  done.fieldBlocks = fieldBlocks;
  done.fieldBlockMs = fieldBlockMs;
  done.fallYds = s.losY + s.result.yards - lastY;
  done.lbsBlocked = s.disks.filter((d) => d.side === 'defense' && d.role === 'LB' && everBlocked.has(d.id)).length;
  return done;
}

/** His top speed as the engine moves him (the carrier's run factor left out: a share of what his legs have). */
const topSpeed = (d: Stone, c: ResolvedConfig): number => diskParams(c, d).maxSpeed;

/** One row of the drill: who is changed from the neutral eleven. */
export interface DrillWho {
  /** Every offensive lineman's weight, lb, and run block rating; every defensive lineman's weight and block shedding. */
  olLb?: number; olRunBlock?: number; dlLb?: number; dlShedding?: number;
  /** Every linebacker's weight, lb. */
  lbLb?: number;
  /** The back's weight, lb, and speed rating. */
  backLb?: number; backSpeed?: number;
}

export interface DrillLine { n: number; ypc: number; se: number; stuffed: number; tenPlus: number; twentyPlus: number }

/**
 * The drill: `n` designed runs (inside zone, outside zone, power and counter in turn, left and right) by neutral
 * elevens under the league's engine settings with `engine` on top, the defense called by the engine's own caller,
 * first and ten at the offense's 30. `who` changes one group's bodies or ratings; everything else is the same snap.
 */
export function drillRuns(n: number, engine: DeepPartial<GameConfig>, who: DrillWho = {}): DrillLine {
  const base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG.game.engine), engine);
  const ids = createPlay(resolveConfig(base), { seed: 1, down: 1, distance: 10, yardsToGoal: 70 }).disks;
  const neutral = resolveConfig(base).body.neutral;
  const bodies: Record<string, { heightIn: number; weightLb: number }> = {};
  const ratings: Record<string, Partial<Ratings>> = {};
  const back = ids.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => (a.id < b.id ? -1 : 1))[0];
  for (const d of ids) {
    const lb = d.role === 'OL' ? who.olLb : d.role === 'DL' ? who.dlLb : d.role === 'LB' ? who.lbLb : d.id === back?.id ? who.backLb : undefined;
    if (lb !== undefined) bodies[d.id] = { heightIn: neutral[d.role].heightIn, weightLb: lb };
    if (d.role === 'OL' && who.olRunBlock !== undefined) ratings[d.id] = { runBlock: who.olRunBlock };
    if (d.role === 'DL' && who.dlShedding !== undefined) ratings[d.id] = { blockShedding: who.dlShedding };
    if (d.id === back?.id && who.backSpeed !== undefined) ratings[d.id] = { speed: who.backSpeed };
  }
  const RUNS = ['insideZone', 'outsideZone', 'power', 'counter'];
  const ys: number[] = [];
  for (let seed = 1; seed <= n; seed++) {
    const situation = { down: 1 as const, distance: 10, yardsToGoal: 70 };
    const call = callDefense(situation as never, resolveConfig(base), seed);
    const cfg = resolveConfig(base, defenseLayer(call));
    const r = runPlay({ config: cfg, setup: { seed, ...situation, bodies, ratings }, inputs: [{ tick: 0, input: { type: 'setRun', runId: RUNS[seed % 4]!, dir: seed % 2 ? 1 : -1 } }, { tick: 1, input: { type: 'snap' } }], log: false });
    if (r.state.result?.kind === 'run') ys.push(r.state.result.yards);
  }
  const m = ys.reduce((a, b) => a + b, 0) / ys.length;
  const sd = Math.sqrt(ys.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, ys.length - 1));
  const share = (t: (y: number) => boolean): number => ys.filter(t).length / ys.length;
  return { n: ys.length, ypc: m, se: sd / Math.sqrt(ys.length), stuffed: share((y) => y <= 0), tenPlus: share((y) => y >= 10), twentyPlus: share((y) => y >= 20) };
}
