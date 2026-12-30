/**
 * Pretend facts for the writer's words: years of a team in the shapes of docs/decisions/writer_facts.md, drawn from a
 * seed. Not football, only its paperwork: every kind of fact, common and rare, so every phrase is used and read back.
 */
import type { Week } from '../../../src/league/writer/column';
import type { Fact, When } from '../../../src/league/writer/types';

const FIRST = ['Dale', 'Marcus', 'Theo', 'Andre', 'Cole', 'Isaiah', 'Ruben', 'Wes', 'Omar', 'Pete'];
const LAST = ['Okafor', 'Lindqvist', 'Barrow', 'Tully', 'Reyes', 'Mbeki', 'Crane', 'Sato', 'Voss', 'St. Clair', 'de Vries', 'Dunne'];
const CITY = ['Harbor', 'Boise', 'St. Louis', 'Kansas City', 'Tampa', 'Omaha', 'Fargo', 'Spokane'];
const SLOTS: Record<string, string[]> = { QB: ['QB'], RB: ['RB'], WR: ['X', 'Z', 'H'], TE: ['Y'], OT: ['LT', 'RT'], C: ['C'], LB: ['MLB', 'WLB'], CB: ['CB1', 'NB'], S: ['FS', 'SS'] };
const STAT: Record<string, string> = { QB: 'py', RB: 'ry', WR: 'cy', TE: 'cy', LB: 'tk', CB: 'ik', S: 'tk' };
const GAME: Record<string, [number, number]> = { py: [250, 440], ry: [80, 210], cy: [100, 220], tk: [10, 15], ik: [2, 3] };
const YEAR: Record<string, [number, number]> = { py: [2100, 4800], ry: [300, 1700], cy: [200, 1500], tk: [40, 130], ik: [1, 8] };

interface Man { id: string; name: string; pos: string; age: number; how: string; joined: number; round?: number; pick?: number; first: boolean; seen: number; out: number }

export const PRETEND_CITY = 'Harbor';

export function pretend(seed: number, years: number): { weeks: Week[]; facts: Map<string, Fact> } {
  let x = (seed * 2654435761 + 1) | 0;
  const rnd = (): number => { x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((x ^ (x >>> 13)) >>> 0) / 4294967296; };
  const int = (a: number, b: number): number => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]!;
  const facts = new Map<string, Fact>(), weeks: Week[] = [], men: Man[] = [];
  let no = 0, titles = 0, last: [number, number] | null = null, run = 0;

  const week = (when: When, make: (add: (kind: string, m: Man | null, data: Fact['data'], weight?: number) => void) => void): void => {
    const now: Fact[] = [];
    make((kind, m, data, weight = 0.3 + rnd() * 0.5) => {
      const who = m ? { name: m.name, pos: m.pos, age: m.age, how: m.how, joined: m.joined, seasons: when.year - m.joined, ...(m.round ? { round: m.round, pick: m.pick! } : {}) } : {};
      const f: Fact = { id: `t0.${when.year}.${when.week}.${kind}.${m?.id ?? ''}`, when, kind, team: 't0', players: m ? [m.id] : [], data: { ...who, ...data }, weight };
      now.push(f);
      facts.set(f.id, f);
    });
    weeks.push({ when, city: PRETEND_CITY, facts: now, past: [...facts.values()], seed });
  };
  const man = (how: string, joined: number, age: number): Man => {
    const id = `p${++no}`, round = int(1, 7);
    const m: Man = { id, name: `${pick(FIRST)} ${pick(LAST)}`, pos: pick(Object.keys(SLOTS)), age, how, joined, first: how !== 'drafted', seen: 0, out: 0, ...(how === 'drafted' ? { round, pick: (round - 1) * 32 + int(1, 32) } : {}) };
    men.push(m);
    return m;
  };
  const other = (): Record<string, string> => { const v = int(1, 7); return { vs: `t${v}`, vsName: CITY[v]! }; };
  const from = (): Record<string, string> => { const v = int(1, 7); return { from: `t${v}`, fromName: CITY[v]! }; };
  const score = (): { us: number; them: number } => { const us = pick([0, 6, 9, 13, 16, 20, 21, 24, 27, 28, 34, 41]), them = pick([0, 3, 10, 13, 17, 20, 23, 24, 27, 31, 38]); return { us, them }; };

  for (let y = 0; y < years; y++) {
    const year = 2027 + y, begun = { w: 0, l: 0, t: 0 }, rec = begun;
    week({ year, week: 0 }, (add) => {
      if (men.length > 14) for (let i = 0; i < 3; i++) {
        const m = men.splice(int(0, 6), 1)[0]!, v = int(1, 7);
        if (rnd() < 0.4) add('retired', m, { games: int(8, 180), started: int(0, 17), titles: 0, ...(m.how === 'drafted' ? { all: true } : {}) });
        else add('left', m, { way: pick(['released', 'expired', 'traded']), ...(rnd() < 0.5 ? { to: `t${v}`, toName: CITY[v]! } : {}) });
      }
      for (const m of men) { m.age++; if (m.out > 1) m.out = 1; }
      const old = [...men];
      for (let i = 0; i < 2; i++) add('drafted', man('drafted', year, int(21, 23)), { origin: 'Coldwater State', starts: rnd() < 0.3, active: true });
      add('signed', man('signed', year, int(25, 33)), { apy: int(800, 21000), years: int(1, 4), starts: true, rookie: false, ...(rnd() < 0.7 ? from() : {}), ...(rnd() < 0.3 ? { back: true } : {}) });
      if (rnd() < 0.4) add('traded_for', man('traded', year, int(24, 30)), { ...from(), starts: true });
      for (const kind of ['kept', 'contract_year', 'tenure', 'growth', 'won_job', 'lost_job']) {
        const m = old.length ? old.splice(int(0, old.length - 1), 1)[0]! : null;
        if (!m || rnd() < 0.3) continue;
        const was = int(60, 80), up = int(4, 9), vs = rnd() < 0.5 ? {} : { [kind === 'won_job' ? 'from' : 'to']: `${pick(FIRST)} Hargrove` };
        if (kind === 'kept') add(kind, m, { apy: int(800, 21000), years: int(1, 5), starts: true, started: int(0, 17), of: 17 });
        else if (kind === 'contract_year') add(kind, m, { apy: int(800, 21000) });
        else if (kind === 'tenure') { if (year - m.joined >= 3) add(kind, m, { starts: true }); }
        else if (kind === 'growth') add(kind, m, { was, now: was + up, up });
        else add(kind, m, { slot: pick(SLOTS[m.pos]!), ...vs, summer: true });
      }
    });
    const play = (when: When, add: Parameters<Parameters<typeof week>[1]>[0], extra: Fact['data'], s = score()): boolean => {
      const o = other(), won = s.us > s.them, tie = s.us === s.them;
      if (extra['round'] === undefined) { if (tie) rec.t++; else if (won) rec.w++; else rec.l++; }
      const k = when.week - 1, vw = int(0, Math.max(0, k));
      add('game', null, { ...o, ...s, won, tie, home: rnd() < 0.5, ot: tie || (Math.abs(s.us - s.them) <= 7 && rnd() < 0.2), ...rec, vw, vl: Math.max(0, k - vw), vt: 0, division: false, ...extra }, 0.55);
      if (extra['round'] === undefined) {
        const was = run;
        run = tie ? 0 : won ? Math.max(1, run + 1) : Math.min(-1, run - 1);
        if (Math.abs(run) >= 3) add('streak', null, { won: run > 0, n: Math.abs(run), over: false }, 0.5);
        if (Math.abs(was) >= 3 && Math.sign(run) !== Math.sign(was)) add('streak', null, { won: was > 0, n: Math.abs(was), over: true }, 0.5);
        if (rnd() < 0.15) { const took = rnd() < 0.5; add('first_place', null, { took, place: took ? 1 : 2, was: took ? 2 : 1 }, rnd() < 0.5 ? 0.6 : 0.4); }
        if (rnd() < 0.1) { const r = score(); if (r.us !== r.them) add('rematch', null, { ...o, ...r, year: year - 1, round: 1 }, 0.5); }
      }
      const some = [...men].sort(() => rnd() - 0.5).slice(0, 3);
      for (const m of some) {
        const st = STAT[m.pos], r = rnd();
        if (m.out) { if (m.out-- === 1) add('return', m, { what: 'high_ankle_sprain', missed: int(1, 6), starts: true }); continue; }
        if (!m.first && r < 0.5) { m.first = true; add('first_start', m, { slot: pick(SLOTS[m.pos]!), years: year - m.joined, games: (year - m.joined) * 12 + int(0, 8), ...o }); if (rnd() < 0.3) add('first_touchdown', m, { st: 'ct', games: int(1, 30), ...o }); }
        else if (r < 0.6 && st) {
          const n = int(...GAME[st]!);
          add('big_game', m, { ...o, st, n, rank: int(1, 6), had: 0, ...(m.how === 'drafted' ? { best: n > m.seen } : {}) });
          m.seen = Math.max(m.seen, n);
          if (rnd() < 0.3 && st !== 'tk') add('milestone', m, { st, n: { py: 5000, ry: 1000, cy: 2000, ik: 10 }[st]!, ...o });
        } else if (r < 0.7) { const over = rnd() < 0.3; m.out = over ? 99 : int(1, 4); add('injury', m, { what: pick(['torn_ACL', 'high_ankle_sprain']), seasonEnding: over, ...(over ? {} : { weeks: int(1, 9) }), ...o }); }
        else if (r < 0.75 && m.pos === 'QB') add('poor_game', m, { ...o, st: 'pi', n: int(3, 5) });
        else if (r < 0.8) { if (!tie) add('old_team', m, { ...o, ...s }); }
        else if (r < 0.86) add('stand_in', m, { slot: pick(SLOTS[m.pos]!), for: `${pick(FIRST)} Hargrove`, ...o });
        else if (r < 0.92) add(rnd() < 0.5 ? 'won_job' : 'lost_job', m, { slot: pick(SLOTS[m.pos]!) });
        else if (r < 0.96 && st && m.how !== 'drafted') add('milestone', m, { st, n: { py: 5000, ry: 1000, cy: 2000, tk: 100, ik: 10 }[st]!, ...o });
      }
      if (when.week === 9) for (const m of men.filter((z) => z.how === 'signed').slice(0, 2)) add('check_in', m, { stayed: m.joined < year, apy: int(800, 9000), years: 2, games: 8, starts: int(1, 8), ...rec });
      return won;
    };
    for (let k = 1; k <= 18; k++) if (k !== 8) week({ year, week: k }, (add) => {
      play({ year, week: k }, add, {});
      if (k === 18) add('playoffs', null, { made: rec.w >= 9, ...(rec.w >= 9 ? { seed: int(1, 7) } : {}), place: int(1, 4), ...rec }, 0.7);
    }); else week({ year, week: k }, () => undefined);
    const looks = (add: Parameters<Parameters<typeof week>[1]>[0], champion: boolean): void => {
      const prev = last;
      add('season', null, { ...rec, pf: int(200, 500), pa: int(200, 500), place: int(1, 4), playoffs: rec.w >= 9, champion, ...(prev ? { pw: prev[0], pl: prev[1], pt: 0 } : {}), ...(y ? { before: y, best: rnd() < 0.3, worst: false } : {}) }, 0.9);
      for (const m of men.slice(0, 5)) { const st = STAT[m.pos], n = st ? int(...YEAR[st]!) : 0; add('player_season', m, { games: 17, starts: pick([17, 17, 12, 5]), of: 17, ...(st ? { st, n, ...(rnd() < 0.5 ? { prev: int(...YEAR[st]!) } : {}), ...(rnd() < 0.4 ? { rank: int(1, 10) } : {}) } : {}) }); }
      last = [rec.w, rec.l];
    };
    let alive = rec.w >= 9;
    for (let r = 1; r <= 4; r++) week({ year, week: 100 + r }, (add) => {
      if (alive) {
        let s = score();
        if (s.us === s.them) s = { us: s.us + 3, them: s.them };
        if (rnd() < 0.5) s = { us: Math.max(s.us, s.them), them: Math.min(s.us, s.them) };
        const won = play({ year, week: 100 + r }, add, { round: r, rounds: 4, final: r === 4 }, s);
        if (r === 4 && won) { titles++; add('champion', null, { ...other(), ...s, titles }, 1); }
        alive = won;
      }
      if (r === 4) looks(add, alive);
    });
  }
  return { weeks, facts };
}
