/**
 * Diagnostic: a league over N seasons, one line per season: points/team-game, pass yds/team-game, ypa, comp%,
 * plays, run share, starter overall by position, top passer, top plays and defensive calls by snaps.
 *   node dist/diag/runaway.js --seasons 10 --mode adaptive|control --preset full|small [--seed 2027] [--q 900] [--freeze 1]
 * --freeze: put back each player's season-1 ratings after every offseason (rookies keep theirs).
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../engine/src';
import { generateFranchise } from '../src/franchise';
import { type LeagueSimConfig } from '../src/league/config';
import { playSeason } from '../src/league/season';
import { afterSeason, coachingOf, newWorld } from '../src/league/world';
import { RUN_PRESETS, programsOf } from '../src/league/longrun/run';
import { familyOf } from '../src/league/adapt/family';
import { parseArgs } from '../sims/args';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig } from '../src/league/adapt/learn';
import { DEFAULT_FRANCHISE_CONFIG } from '../src/franchise/config';

const { opts } = parseArgs(process.argv.slice(2));
const seasons = Number(opts['seasons'] ?? 10), seed = Number(opts['seed'] ?? 2027), mode = opts['mode'] ?? 'adaptive';
const preset = (opts['preset'] ?? 'full') as 'full' | 'small';
const p = RUN_PRESETS[preset];
let cfg: LeagueSimConfig = p.sim;
if (opts['q']) cfg = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, { clock: { quarterSeconds: Number(opts['q']) } }) as DeepPartial<GameConfig> } };
const franchise = generateFranchise(seed, p.league ? { league: p.league } : {});
let acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG;
if (opts['noinvent']) acfg = { ...acfg, invent: { ...acfg.invent, maxIdeas: 0 } };
if (opts['nocopy']) acfg = { ...acfg, copy: { ...acfg.copy, max: 0 } };
if (opts['noscheme']) acfg = { ...acfg, scheme: { ...acfg.scheme, enabled: false } };
let w = newWorld(franchise, { adaptive: mode === 'adaptive' }, acfg);
const frozen = opts['freeze'] ? new Map(Object.entries(w.franchise.players).map(([id, pl]) => [id, pl.ratings])) : null;
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;
for (let i = 0; i < seasons; i++) {
  const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } };
  const t0 = Date.now();
  const s = playSeason(w.franchise, ruled, undefined, coachingOf(w));
  w = afterSeason(w, s, ruled, cfg, DEFAULT_FRANCHISE_CONFIG, acfg);
  if (frozen) {
    const players = Object.fromEntries(Object.entries(w.franchise.players).map(([id, pl]) => [id, frozen.has(id) ? { ...pl, ratings: frozen.get(id)! } : pl]));
    w = { ...w, franchise: { ...w.franchise, players } };
  }
  const h = w.history[w.history.length - 1]!;
  const tg = Math.max(1, s.games.length * 2);
  let py = 0, pa = 0, pt = 0;
  for (const pl of Object.values(s.players)) { py += pl.line.py ?? 0; pa += pl.line.pa ?? 0; pt += pl.line.pt ?? 0; }
  const ar = h.archetypes as Record<string, { overall: number }>;
  const ov = (k: string): number | null => ar[k]?.overall ?? null;
  const top = (o: Record<string, number[]>, n: number): string => {
    const all = Object.values(o).reduce((a, x) => a + x[0]!, 0);
    return Object.entries(o).sort((a, b) => b[1][0]! - a[1][0]!).slice(0, n)
      .map(([k, l]) => `${k}:${Math.round((100 * l[0]!) / Math.max(1, all))}%/${r2(l[5]! / 100 / Math.max(1, l[0]!))}`).join(' ');
  };
  const lp = h.leaders.py?.[0], lc = h.leaders.cy?.[0];
  const age = lp ? s.year - (w.franchise.players[lp.id]?.birthYear ?? s.year) : 0;
  let sn = 0, ep = 0;
  for (const l of Object.values(s.tape.plays)) { sn += l[0]; ep += l[5]; }
  console.log(JSON.stringify({
    season: i + 1, year: s.year, sec: Math.round((Date.now() - t0) / 1000), games: s.games.length,
    pts: h.averages.points, passYds: r1(py / tg), passAtt: r1(pa / tg), passTd: r2(pt / tg), ypa: h.averages.ypa, comp: h.averages.compPct,
    plays: h.averages.plays, run: h.averages.runShare, ypc: h.averages.ypc, sacks: h.averages.sacks, ints: h.averages.ints, epaPlay: r2(ep / 100 / Math.max(1, sn)),
    ovr: Object.fromEntries(['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S'].map((k) => [k, ov(k)])),
    topPasser: lp ? `${lp.value}y gp${lp.gp} age${age}` : '-', topRec: lc ? `${lc.value}y` : '-',
    playsTop: top(s.tape.plays as unknown as Record<string, number[]>, 4), defTop: top(s.tape.defense as unknown as Record<string, number[]>, 4),
    schemes: h.adapt?.schemes,
  }));
  if (opts['dump'] && i === seasons - 1) {
    const progs = programsOf(w);
    const ids = Object.entries(s.tape.plays).sort((a, b) => b[1][0] - a[1][0]).slice(0, 5).map(([k]) => k);
    for (const id of ids) console.log(JSON.stringify({ id, line: s.tape.plays[id], family: (progs[id] ?? progs[id.replace(/^base\./, '')]) ? familyOf((progs[id] ?? progs[id.replace(/^base\./, '')])!) : null, program: progs[id] ?? progs[id.replace(/^base\./, '')] }));
  }
}
