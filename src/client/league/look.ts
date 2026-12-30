/**
 * "Look ahead" as an app-level job (src/league/look_ahead.ts says what the copies are): two copies of the league,
 * played on a season each in turn, so whenever it stops the two sides are at most one season apart. Each copy's season
 * is a run of the league sim's own job (./job.ts), so it learns, saves every week and picks up after a pause exactly as
 * the real league does.
 *
 * Nothing here can reach the real league: it is read once, when the look starts, and from then on only the copies are
 * read and written, in a store of their own (`LOOK_JOB.db`), apart from the franchise's saves and its plays. What is
 * kept of a finished season is a few numbers (`LookSeason`) and the comparison; the copies are deleted when it is done.
 * One look at a time on a device. This file has no DOM (./look_page.ts draws it, ./look_app.ts wires it).
 */
import { PLAY_LOG } from '../../league/playlog';
import type { FranchiseState } from '../../franchise';
import type { LeagueSimConfig } from '../../league';
import type { WeekPart } from '../../league/store/rewind';
import { partsSource, simVocabulary, type InsightSource, type PlayerSeasonRow } from '../../league/insight';
import { lookFrom, lookResult, lookSeasons, LOOK_SIDES, seasonsPlayed, type LookPlan, type LookResult, type LookSeason, type LookSide } from '../../league/look_ahead';
import type { TrialPicks } from '../../league/rule_trial';
import { playsSink } from '../plays/seasons';
import { storeParts } from '../plays/source';
import type { PlaysStore } from '../plays/store';
import { newSimJob, type JobEnv, type SimHost, type SimJob } from './job';
import type { SimPool } from './pool';
import type { SimOptions, SimSink } from './sim';

export const LOOK_JOB = {
  /** The copies' own database, apart from the franchises and from the real league's plays. */
  db: 'football-game-look',
  /** Where the look itself is written down: what was changed, how far it is, what came out. */
  key: 'football-game.look.v1',
  /** Workers failing this often without a game between them: it pauses and says so, never on the page's own thread. */
  breaks: 3,
  /** A gap between two games longer than this was the page asleep, and counts as no more, ms. */
  gapMs: 300_000,
};

/** What was tried, in words, as it was when the look started (the league may have moved on since). */
export interface LookWordsOf { changes: string[]; bodies: string[]; whose: string | null }

/** A look ahead as it is written down. */
export interface LookRecord {
  v: 1;
  /** The league it started from (`worldKey`) and its name. */
  world: string;
  league: string;
  teams: Record<string, { name: string; abbr: string }>;
  /** The first season compared, the weeks of it already played when it started, the seasons to compare. */
  from: number;
  week: number;
  span: number;
  /** Seasons each side sims, and the history it started with. */
  sims: number;
  history: number;
  picks: TrialPicks;
  words: LookWordsOf;
  /** The game's version: both sides must be played by the same one. */
  engine: string;
  state: 'running' | 'paused' | 'done';
  /** One line about why it is paused, or ended early. */
  note: string;
  done: Record<LookSide, number>;
  seasons: Record<LookSide, LookSeason[]>;
  result: LookResult | null;
  /** The copies may still be on the device. */
  copies: boolean;
  /** Its result has been opened. */
  seen: boolean;
}

export const LOOK_NOTES = {
  workers: 'It paused: this browser stopped its background work. Carry on when you like.',
  room: 'It paused: this device is out of room for the copies. Free some space, then carry on.',
  gone: 'The copies are gone from this device (the browser cleared them), so it ended here.',
  version: 'The game was updated since it started, so it ended here: both copies have to be played by the same game.',
  early: 'You ended it here.',
};

export type LookEvent = { type: 'change' } | { type: 'progress' } | { type: 'done' };
export interface LookView {
  record: LookRecord | null;
  /** Its games are being played now (running, and neither held nor waiting for its franchise to open). */
  live: boolean;
  /** Waiting for the real league's own sim. */
  held: boolean;
  side: LookSide;
  /** The season being played, of `span` (1-based; 0: the offseason still to come before the first). */
  season: number;
  /** Share of the whole look done (0 to 1). */
  share: number;
  /** Seconds left at the pace so far, null while it is too early to say. */
  secondsLeft: number | null;
  /** This visit's pace, ms a season of one copy, null as above. */
  seasonMs: number | null;
}

export interface LookEnv {
  now(): number;
  sim: JobEnv['sim'];
  /** The copies' store (opened on first use). */
  store(): Promise<PlaysStore>;
  /** The weeks of the season in progress the real league has kept, so the copies' first season has them too. */
  parts(world: string, year: number): Promise<WeekPart[]>;
  /** The workers for one season; null: none, and nothing is played. */
  pool(size: number): SimPool | null;
  workers: number;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  config?: LeagueSimConfig;
  /** Settles when the page can be held for a moment (no play on in a game you are in). */
  quiet?(): Promise<void>;
  /** Hold the look for this tab: false when another tab has it. */
  claim?(): Promise<boolean>;
  release?(): void;
}

export interface LookStart { state: FranchiseState; world: string; plan: LookPlan; span: number; picks: TrialPicks; words: LookWordsOf }

export interface LookJob {
  view(): LookView;
  /** Start one (any other is dropped, its copies too). Rejects when the copies can't be kept. */
  start(o: LookStart): Promise<void>;
  /** Stop for now: finished weeks are kept. */
  pause(): void;
  /** Carry on from the last finished week. */
  resume(): void;
  /** End it: what both sides finished is the result, and the copies go. Nothing finished: the look goes too. */
  finish(note?: string): Promise<void>;
  /** Forget it, copies and all. */
  drop(): Promise<void>;
  /** Its result was opened. */
  see(): void;
  /** The real league is simming (or no longer): the look waits. */
  hold(on: boolean): void;
  /** This league's franchise opened: a look its page lost carries on. */
  opened(world: string): void;
  hidden(): void;
  shown(): void;
  tick(): void;
  on(f: (e: LookEvent) => void): () => void;
  /** Settles when it is not playing (tests). */
  settled(): Promise<void>;
}

const COPY = { kind: 'blobs', season: 0 } as const;

/** What the copies keep of their plays: each finished season counted, its players' lines, the weeks of the one in progress. No rows, no snapshots. */
function slimSink(store: PlaysStore, side: LookSide): SimSink {
  const full = playsSink(store, side);
  return {
    ...full,
    lastSnapshot: async () => null,
    snapshot: async () => {},
    async season(d) {
      await store.put({ world: side, kind: 'rollup', season: d.season }, d.rollup);
      await store.put({ world: side, kind: 'lines', season: d.season }, d.lines);
      await store.put({ world: side, kind: 'dict', season: 0 }, d.state);
      for (const c of await store.list(side)) if (c.kind === 'part') await store.delete(c);
    },
  };
}

/** Delete every copy there is. */
async function clearCopies(store: PlaysStore): Promise<void> {
  for (const c of await store.list()) await store.delete(c);
}

export function readLook(s: LookEnv['storage']): LookRecord | null {
  try {
    const r = JSON.parse(s?.getItem(LOOK_JOB.key) ?? 'null') as LookRecord | null;
    return r && r.v === 1 && typeof r.world === 'string' && !!r.seasons && !!r.done && ['running', 'paused', 'done'].includes(r.state) ? r : null;
  } catch { return null; }
}

/** Workers that aren't there: every job fails, so nothing falls back to the page's own thread. */
const none = async (): Promise<never> => { throw new Error('no workers'); };
const NO_WORKERS: SimPool = { size: 1, setContext: () => {}, play: none, bootstrap: none, teamPractice: none, offseason: none, digest: none, close: () => {} };

/** A pool that tells, once, when its workers fail (not when it was closed), so the season starts again in new ones. What comes back is handed on at a `quiet` moment: the page folds it in then, not in the middle of your play. */
function guarded(p: SimPool, broke: () => void, quiet: () => Promise<void>): SimPool {
  let told = false;
  const w = <A extends unknown[], T>(f: (...a: A) => Promise<T>) => (...a: A): Promise<T> => f(...a).then(async (r) => { await quiet(); return r; }, (e: unknown) => { if (!told) { told = true; broke(); } throw e; });
  return { size: p.size, setContext: p.setContext, play: w(p.play), bootstrap: w(p.bootstrap), teamPractice: w(p.teamPractice), offseason: w(p.offseason), digest: w(p.digest), close: () => { told = true; p.close(); } };
}

export function newLookJob(env: LookEnv): LookJob {
  let rec = readLook(env.storage);
  /** Every loop has a number: one that isn't the newest writes nothing more. */
  let turn = 0, live = false, held = false, ended: Promise<void> = Promise.resolve(), breaks = 0, inner: SimJob | null = null;
  /** The pace: seconds played and the share they covered, this visit. */
  let pace = { ms: 0, share: 0, at: 0, last: 0 };
  let freed: (() => void) | null = null;
  const listeners = new Set<(e: LookEvent) => void>();
  const emit = (e: LookEvent): void => { for (const f of [...listeners]) { try { f(e); } catch (x) { console.warn('Look ahead listener failed.', x); } } };
  const write = (): void => {
    try { if (rec) env.storage?.setItem(LOOK_JOB.key, JSON.stringify(rec)); else env.storage?.removeItem(LOOK_JOB.key); } catch { /* not kept: a reload forgets this look */ }
  };
  const change = (patch: Partial<LookRecord>): void => { if (rec) { rec = { ...rec, ...patch }; write(); emit({ type: 'change' }); } };
  const sideOf = (r: LookRecord): LookSide => (r.done.now <= r.done.after ? 'now' : 'after');
  const shareOf = (r: LookRecord): number => Math.min(1, (r.done.now + r.done.after + (live ? inner?.view().progress?.share ?? 0 : 0)) / (2 * r.sims));

  const sources = async (store: PlaysStore, r: LookRecord): Promise<{ now: InsightSource; after: InsightSource; players: Record<LookSide, Map<number, readonly PlayerSeasonRow[]>> }> => {
    const one = async (side: LookSide): Promise<[InsightSource, Map<number, readonly PlayerSeasonRow[]>]> => {
      const p = await storeParts(store, { world: side }), rows = new Map<number, readonly PlayerSeasonRow[]>();
      for (const s of r.seasons[side]) { const x = await p.playerSeasons(s.line.season).catch(() => null); if (x) rows.set(s.line.season, x); }
      return [partsSource({ id: side, label: side, vocabulary: simVocabulary(null), rollups: p.rollups.filter((x) => x.season >= r.from), dictionary: p.dictionary, seasonLines: r.seasons[side].map((x) => x.line) }), rows];
    };
    const [now, a] = await one('now'), [after, b] = await one('after');
    return { now, after, players: { now: a, after: b } };
  };

  /** Play on until both sides are done, it is paused, or a newer turn takes over. */
  const loop = async (mine: number): Promise<void> => {
    const on = (): boolean => mine === turn && rec?.state === 'running';
    const store = await env.store();
    while (on()) {
      if (held) { await new Promise<void>((ok) => { freed = ok; }); continue; }
      const r = rec!, side = sideOf(r);
      if (r.done[side] >= r.sims) { await over(store, ''); return; }
      let cur = await store.get<FranchiseState>({ world: side, ...COPY });
      if (!on()) return;
      if (!cur) { await over(store, LOOK_NOTES.gone); return; }
      // A page that died between a season's save and this record: the copy knows how far it is.
      const count = async (s: FranchiseState): Promise<void> => {
        const done = Math.max(0, seasonsPlayed(s) - rec!.history);
        if (done === rec!.done[side]) return;
        rec = { ...rec!, done: { ...rec!.done, [side]: done }, seasons: { ...rec!.seasons, [side]: lookSeasons(s, rec!.from) } };
        if (rec.done.now === rec.done.after) rec = { ...rec, result: lookResult(rec.from, rec.seasons, await sources(store, rec)) };
        write();
        emit({ type: 'change' });
      };
      if (seasonsPlayed(cur) - r.history !== r.done[side]) { await count(cur); continue; }
      const host: SimHost = { world: side, state: () => cur!, save: async (next) => { if (mine !== turn) return; await store.put({ world: side, ...COPY }, next); cur = next; } };
      const options = async (): Promise<SimOptions> => ({
        workers: env.workers, sink: slimSink(store, side), ...(env.config ? { config: env.config } : {}),
        pool: (n) => guarded(env.pool(n) ?? NO_WORKERS, () => {
          if (!on() || held) return;
          // New workers, from the last finished week; too often without a game between, and it pauses.
          if (++breaks >= LOOK_JOB.breaks) stopFor(LOOK_NOTES.workers); else inner?.restart('stall');
        }, env.quiet ?? (async () => {})),
      });
      const job = newSimJob({ now: env.now, sim: env.sim, options, storage: null });
      let failed: string | null = null;
      job.on((e) => {
        if (e.type === 'progress') { const l = job.view().progress?.learning; if (!l || l.done > 0) breaks = 0; step(); }
        if (e.type === 'done' && e.error) failed = e.error;
      });
      inner = job;
      if (!visible) job.hidden();
      job.start(host, 1);
      await job.settled();
      if (inner === job) inner = null;
      pace.last = 0;
      if (mine !== turn) return;
      await count(cur);
      if (failed && on() && !held) { console.warn('Look ahead stopped:', failed); stopFor(/quota|room|abort/i.test(failed) ? LOOK_NOTES.room : LOOK_NOTES.workers); }
    }
  };
  let visible = true;
  const step = (): void => {
    const share = shareOf(rec!), t = env.now();
    if (!pace.last) { pace.last = t; pace.at = Math.max(pace.at, share); }
    else if (share > pace.at) { pace.ms += Math.min(t - pace.last, LOOK_JOB.gapMs); pace.share += share - pace.at; pace.last = t; pace.at = share; }
    emit({ type: 'progress' });
  };
  /** It pauses by itself, saying why. */
  const stopFor = (note: string): void => { change({ state: 'paused', note }); inner?.stop(); };
  /** Both sides done, or as far as it gets: the result stays, the copies go. */
  const over = async (store: PlaysStore, note: string): Promise<void> => {
    const keep = !!rec?.result;
    rec = keep ? { ...rec!, state: 'done', note, copies: true } : null;
    write();
    try { await clearCopies(store); if (rec) { rec = { ...rec, copies: false }; write(); } } catch (e) { console.warn('Look ahead’s copies are still here; they go the next time this franchise opens.', e); }
    emit({ type: keep ? 'done' : 'change' });
  };
  const run = (): void => {
    if (live || !rec || rec.state !== 'running') return;
    live = true; breaks = 0;
    pace = { ms: 0, share: 0, at: 0, last: 0 };
    const mine = ++turn;
    ended = (async () => {
      try {
        if (env.claim && !(await env.claim())) { if (mine === turn) live = false; return; }
        await loop(mine);
      } catch (e) {
        console.warn('Look ahead stopped.', e);
        if (mine === turn) stopFor(LOOK_NOTES.room);
      } finally { if (mine === turn) { live = false; inner = null; env.release?.(); emit({ type: 'change' }); } }
    })();
  };
  /** Stop whatever plays, and wait until it has let go. */
  const halt = async (): Promise<void> => { turn++; const wasLive = live; live = false; inner?.stop(); freed?.(); freed = null; await ended; if (wasLive) env.release?.(); inner = null; };

  return {
    view() {
      const share = rec ? shareOf(rec) : 0, side = rec ? sideOf(rec) : 'now';
      return {
        record: rec, live: live && !held, held: live && held, side,
        season: rec ? rec.done[side] + 1 - (rec.sims - rec.span) : 0, share,
        // The first hundredth warms up: no guess before it.
        secondsLeft: pace.share >= 0.01 ? (pace.ms / pace.share) * (1 - share) / 1000 : null,
        seasonMs: rec && pace.share >= 0.01 ? pace.ms / pace.share / (2 * rec.sims) : null,
      };
    },
    async start(o) {
      await halt();
      const store = await env.store(), at = lookFrom(o.state, o.span);
      rec = null; write();
      await clearCopies(store);
      const teams = Object.fromEntries(o.state.league.teams.map((t) => [t.id, { name: `${t.city} ${t.nickname}`, abbr: t.abbreviation }]));
      const next: LookRecord = {
        v: 1, world: o.world, league: o.state.league.name, teams, ...at, span: o.span, history: seasonsPlayed(o.state), picks: o.picks, words: o.words, engine: PLAY_LOG.engineVersion,
        state: 'running', note: '', done: { now: 0, after: 0 }, seasons: { now: [], after: [] }, result: null, copies: true, seen: false,
      };
      try {
        const weeks = at.week || at.sims > o.span ? await kept(o.world, o.state.clock.year) : [];
        for (const side of LOOK_SIDES) {
          await store.put({ world: side, ...COPY }, o.plan[side]);
          for (const p of weeks) await playsSink(store, side).week(o.state.clock.year, p);
        }
      } catch (e) { await clearCopies(store).catch(() => undefined); emit({ type: 'change' }); throw e; }
      rec = next;
      write();
      emit({ type: 'change' });
      run();
    },
    pause() { if (rec?.state === 'running') { change({ state: 'paused', note: '' }); inner?.stop(); freed?.(); freed = null; } },
    resume() { if (rec?.state !== 'paused') return; change({ state: 'running', note: '' }); void ended.then(run); },
    async finish(note = LOOK_NOTES.early) { if (!rec || rec.state === 'done') return; await halt(); await over(await env.store(), note); },
    async drop() { await halt(); rec = null; write(); emit({ type: 'change' }); await clearCopies(await env.store()); },
    see() { if (rec?.state === 'done' && !rec.seen) change({ seen: true }); },
    hold(on) { if (held === on) return; held = on; if (on) inner?.stop(); else { freed?.(); freed = null; } if (rec) emit({ type: 'change' }); },
    opened(world) {
      if (!rec) return;
      if (rec.state === 'done') { if (rec.copies) void env.store().then(clearCopies).then(() => change({ copies: false }), () => undefined); return; }
      if (rec.world !== world || live) return;
      if (rec.engine !== PLAY_LOG.engineVersion) { void this.finish(LOOK_NOTES.version); return; }
      run();
    },
    hidden() { visible = false; inner?.hidden(); },
    shown() { visible = true; pace.last = 0; inner?.shown(); },
    tick() { inner?.tick(); },
    on(f) { listeners.add(f); return () => { listeners.delete(f); }; },
    settled: () => ended,
  };

  async function kept(world: string, year: number): Promise<WeekPart[]> { try { return await env.parts(world, year); } catch { return []; } }
}
