/**
 * `LONG=1 npx vitest run test/league/sim_features_measure.test.ts`: what the league's Conditions and Kicking switches do
 * to full-length league games (docs/decisions/next_gameplay.md), printed. Skipped otherwise: it only measures.
 */
import { writeFileSync } from 'node:fs';
import { describe, it, vi } from 'vitest';
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, PLAY_KINDS, playGame, type GameResult, type GameSimConfig } from '../../src/league';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 3_600_000 });

const f = smallFranchise(11), T = f.league.teams.map((t) => t.id);
const N = Number(process.env.GAMES ?? 12);
const jobs = Array.from({ length: N }, (_, i) => ({ home: T[i % T.length]!, away: T[(i + 1 + Math.floor(i / T.length)) % T.length]!, seed: 1000 + i }));
const cfg = (conditions: boolean, kicking: boolean, more: DeepPartial<GameConfig> = {}): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, more) as DeepPartial<GameConfig>,
  conditions: { enabled: conditions }, kicking: { enabled: kicking },
});
const only = (sky: string): DeepPartial<GameConfig> => ({ next: { wx: { weather: { odds: { clear: 0, rain: 0, snow: 0, wind: 0, heat: 0, [sky]: 1 } } } } });
const sum = (r: GameResult, k: string): number => Object.values(r.box.lines).reduce((n, l) => n + ((l as Record<string, number>)[k] ?? 0), 0);
/** A field goal's length past the line of scrimmage: the end zone and the snap back (yards). */
const FG_YDS = 17;
const f2 = (x: number): string => x.toFixed(2);
/** Rain with only some of what it does (`parts`: footing, grip, flight, wind), the rest zeroed: which part moves what. */
const rainOnly = (...parts: string[]): DeepPartial<GameConfig> => {
  const has = (k: string): boolean => parts.includes(k), z = <T,>(k: string, v: T): T | Record<string, never> => (has(k) ? {} as Record<string, never> : v);
  return deepMerge(only('rain'), { next: { wx: { weather: { effects: { rain: { ...z('footing', { accel: 0, turn: 0, speed: 0 }), ...z('grip', { hands: 0, fumble: 0 }), ...z('flight', { spiral: 0 }), ...z('wind', { windYdsPerS: 0 }) } } } } } }) as DeepPartial<GameConfig>;
};
/** One game's numbers, for `OUT=<file prefix>`: games are the same seeds in every arm, so arms compare game by game. */
function line(r: GameResult): Record<string, number> {
  const k = (name: string): number[][] => r.log!.plays.filter((p) => PLAY_KINDS[p[COL.kind]!] === name);
  const snaps = r.log!.plays.filter((p) => p[COL.kind] === 0);
  return {
    points: r.score[0] + r.score[1], snaps: r.plays, pa: sum(r, 'pa'), pc: sum(r, 'pc'), py: sum(r, 'py'), pi: sum(r, 'pi'), ra: sum(r, 'ra'), ry: sum(r, 'ry'), sk: sum(r, 'sk'),
    td: snaps.filter((p) => p[COL.outcome] === 2).length, fum: snaps.filter((p) => p[COL.outcome] === 6).length,
    punts: k('punt').length, fga: k('fieldGoal').length, fgm: k('fieldGoal').filter((p) => (p[COL.outcome]! & 1) === 1).length,
    // Field goals by the kick's length (the line of scrimmage + `FG_YDS`): tried and made under 30, 30-39, 40-49, 50 and over.
    ...Object.fromEntries([[0, 30], [30, 40], [40, 50], [50, 999]].flatMap(([lo, hi]) => { const b = k('fieldGoal').filter((p) => p[COL.yardsToGoal]! + FG_YDS >= lo! && p[COL.yardsToGoal]! + FG_YDS < hi!); return [[`fga${lo}`, b.length], [`fgm${lo}`, b.filter((p) => (p[COL.outcome]! & 1) === 1).length]]; })),
    xpa: k('extraPoint').length, xpm: k('extraPoint').filter((p) => (p[COL.outcome]! & 1) === 1).length,
    big: snaps.filter((p) => p[COL.yards]! >= 2000).length, ticks: snaps.reduce((n, p) => n + p[COL.ticks]!, 0), inj: r.injuries.length,
  };
}

function report(name: string, c: GameSimConfig): void {
  const t0 = Date.now(), rs = jobs.map((j) => playGame(f, j.home, j.away, j.seed, { config: c, log: true }));
  if (process.env.OUT) writeFileSync(`${process.env.OUT}${name}.json`, JSON.stringify(rs.map(line)));
  const g = rs.length, tot = (fn: (r: GameResult) => number): number => rs.reduce((n, r) => n + fn(r), 0);
  const pa = tot((r) => sum(r, 'pa')), pc = tot((r) => sum(r, 'pc')), py = tot((r) => sum(r, 'py')), ra = tot((r) => sum(r, 'ra')), ry = tot((r) => sum(r, 'ry'));
  const fum = tot((r) => r.log!.plays.filter((p) => !isKickRow(p) && p[COL.outcome] === 6).length);
  const skies: Record<string, number> = {};
  for (const r of rs) skies[r.sky?.sky ?? 'none'] = (skies[r.sky?.sky ?? 'none'] ?? 0) + 1;
  // Late-game fatigue: yards a carry in each half, and the share of snaps with a tired man by quarter.
  const q: Record<number, [number, number, number]> = {};
  for (const r of rs) for (const p of r.log!.plays) {
    if (isKickRow(p)) continue;
    const l = p[COL.layer]! >= 0 ? r.log!.layers[p[COL.layer]!]! : '', m = [...l.matchAll(/"tired":\{([^}]*)\}/g)].flatMap((x) => x[1]!.split(',').filter(Boolean).map((kv) => Number(kv.split(':')[1])));
    const e = (q[Math.min(4, p[COL.quarter]!)] ??= [0, 0, 0]);
    e[0]++; if (m.length) e[1]++; e[2] += m.reduce((a, b) => a + b, 0);
  }
  // Tiredness by how deep in a drive the snap is, and whose men they are.
  const deep: Record<string, [number, number]> = {}, side = { o: 0, d: 0 };
  for (const r of rs) {
    let at = 0, off = -1;
    for (const p of r.log!.plays) {
      if (isKickRow(p)) { at = 0; continue; }
      if (p[COL.offense] !== off) { at = 0; off = p[COL.offense]!; }
      at++;
      const l = p[COL.layer]! >= 0 ? r.log!.layers[p[COL.layer]!]! : '', m = /"tired":\{([^}]*)\}/.exec(l)?.[1] ?? '';
      const e = (deep[at <= 3 ? '1-3' : at <= 6 ? '4-6' : at <= 9 ? '7-9' : '10+'] ??= [0, 0]);
      e[0]++; if (m) e[1]++;
      side.o += (m.match(/"o\d+"/g) ?? []).length; side.d += (m.match(/"d\d+"/g) ?? []).length;
    }
  }
  // Per game, so the spread between games gives a standard error.
  const per = (fn: (r: GameResult) => number): string => { const v = rs.map(fn), m = v.reduce((a, b) => a + b, 0) / g, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, g - 1)); return `${f2(m)} ± ${f2(sd / Math.sqrt(g))}`; };
  const ret = { ko: [0, 0, 0, 0], pu: [0, 0, 0, 0], on: [0, 0] };
  for (const r of rs) for (const t of r.kicking ?? []) { t.kickoff.forEach((v, i) => { ret.ko[i]! += v; }); t.punt.forEach((v, i) => { ret.pu[i]! += v; }); t.onside.forEach((v, i) => { ret.on[i]! += v; }); }
  const sk = Object.entries(rs.reduce<Record<string, [number, number]>>((o, r) => { for (const [k, l] of Object.entries(r.tape.skies ?? {})) { const v = (o[k] ??= [0, 0]); v[0] += l[0]; v[1] += l[1]; } return o; }, {})).map(([k, v]) => `${k} ${v[0]} snaps ${f2(v[1] / v[0])} yd`).join('; ');
  console.log([
    `== ${name}: ${g} games, ${((Date.now() - t0) / g / 1000).toFixed(1)} s a game`,
    `points/game ${f2(tot((r) => r.score[0] + r.score[1]) / g)}  snaps/game ${f2(tot((r) => r.plays) / g)}  pass share ${f2(tot((r) => r.calls[0].pass + r.calls[1].pass) / tot((r) => r.plays))}`,
    `pass: ${f2(pa / g)} att/game, comp ${f2(pc / pa)}, ${f2(py / pa)} yd/att, ${f2(py / g)} yd/game, INT ${f2(tot((r) => sum(r, 'pi')) / g)}/game`,
    `run: ${f2(ra / g)} att/game, ${f2(ry / ra)} yd/carry, ${f2(ry / g)} yd/game`,
    `sacks ${f2(tot((r) => sum(r, 'sk')) / g)}/game  fumbles lost ${f2(fum / g)}/game  turnovers ${f2((fum + tot((r) => sum(r, 'pi'))) / g)}/game  injuries ${f2(tot((r) => r.injuries.length) / g)}/game`,
    `per game (mean ± standard error): points ${per((r) => r.score[0] + r.score[1])}  pass yd/att ${per((r) => sum(r, 'py') / sum(r, 'pa'))}  comp ${per((r) => sum(r, 'pc') / sum(r, 'pa'))}  run yd/carry ${per((r) => sum(r, 'ry') / sum(r, 'ra'))}  sacks ${per((r) => sum(r, 'sk'))}  turnovers ${per((r) => sum(r, 'pi') + r.log!.plays.filter((p) => !isKickRow(p) && p[COL.outcome] === 6).length)}`,
    `tired by snap of the drive (share of snaps with a tired man): ${['1-3', '4-6', '7-9', '10+'].map((k) => (deep[k] ? `${k}: ${f2(deep[k]![1] / deep[k]![0])} (${deep[k]![0]})` : '')).join('  ')}  tired men on offense ${side.o}, on defense ${side.d}`,
    `skies: ${JSON.stringify(skies)}${sk ? `  film by sky: ${sk}` : ''}`,
    `tired by quarter (share of snaps with a tired man): ${[1, 2, 3, 4].map((k) => (q[k] ? `Q${k} ${f2(q[k]![1] / q[k]![0])}` : '')).join(' ')}`,
    `returns: kickoff ${ret.ko[0]} (${f2(ret.ko[1]! / Math.max(1, ret.ko[0]!))} yd, ${ret.ko[2]} TD, ${ret.ko[3]} fum)  punt ${ret.pu[0]} (${f2(ret.pu[1]! / Math.max(1, ret.pu[0]!))} yd, ${ret.pu[2]} TD, ${ret.pu[3]} fum)  onside ${ret.on[0]} tried ${ret.on[1]} recovered`,
  ].join('\n'));
}

describe.skipIf(!process.env.LONG)('the league switches, measured', () => {
  const arm = process.env.ARM ?? 'all';
  const arms: [string, GameSimConfig][] = [
    ['off', cfg(false, false)], ['conditions', cfg(true, false)], ['kicking', cfg(false, true)], ['both', cfg(true, true)],
    ['clear', cfg(true, false, only('clear'))], ['rain', cfg(true, false, only('rain'))], ['snow', cfg(true, false, only('snow'))], ['wind', cfg(true, false, only('wind'))], ['heat', cfg(true, false, only('heat'))],
    ['rainFooting', cfg(true, false, rainOnly('footing'))], ['rainGrip', cfg(true, false, rainOnly('grip'))], ['rainFlight', cfg(true, false, rainOnly('flight', 'wind'))],
    // `ARM=<NAME> NAME=<name> MORE='<engine overrides, JSON>'`: any other weather, by name.
    ...(process.env.NAME ? [[process.env.NAME, cfg(true, false, JSON.parse(process.env.MORE ?? '{}') as DeepPartial<GameConfig>)] as [string, GameSimConfig]] : []),
    ['nostamina', cfg(true, false, deepMerge(only('clear'), { next: { wx: { stamina: { on: false } } } }) as DeepPartial<GameConfig>)],
  ];
  for (const [name, c] of arms) it.skipIf(arm !== 'all' && !arm.split(',').includes(name))(name, () => report(name, c));
});
