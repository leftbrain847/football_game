/**
 * Pretend facts for the writer's words: years of a team in the shapes of docs/decisions/writer_facts.md, drawn from a
 * seed. Not football, only its paperwork: every kind of fact, common and rare, so every phrase is used and read back.
 */
import type { Week } from '../../../src/league/writer/column';
import type { Mention, Story } from '../../../src/league/writer/threads';
import type { Fact, Take, When } from '../../../src/league/writer/types';

const FIRST = ['Dale', 'Marcus', 'Theo', 'Andre', 'Cole', 'Isaiah', 'Ruben', 'Wes', 'Omar', 'Pete'];
const LAST = ['Okafor', 'Lindqvist', 'Barrow', 'Tully', 'Reyes', 'Mbeki', 'Crane', 'Sato', 'Voss', 'St. Clair', 'de Vries', 'Dunne'];
const CITY = ['Harbor', 'Boise', 'St. Louis', 'Kansas City', 'Tampa', 'Omaha', 'Fargo', 'Spokane'];
const SLOTS: Record<string, string[]> = { QB: ['QB'], RB: ['RB'], WR: ['X', 'Z', 'H'], TE: ['Y'], OT: ['LT', 'RT'], C: ['C'], LB: ['MLB', 'WLB'], CB: ['CB1', 'NB'], S: ['FS', 'SS'] };
const STAT: Record<string, string> = { QB: 'py', RB: 'ry', WR: 'cy', TE: 'cy', LB: 'tk', CB: 'ik', S: 'tk' };
const GAME: Record<string, [number, number]> = { py: [300, 480], ry: [100, 290], cy: [100, 220], tk: [15, 20], ik: [2, 3] };
const YEAR: Record<string, [number, number]> = { py: [2100, 4800], ry: [300, 1700], cy: [200, 1500], tk: [40, 130], ik: [1, 8] };

interface Man { id: string; name: string; pos: string; age: number; how: string; joined: number; round?: number; pick?: number; first: boolean; had?: number; seen: number; out: number }

/** Games started, by man and year, so jobs are won, kept and lost over the seasons. */
const STARTS = [17, 17, 0, 17, 2, 16, 17, 5];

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
      const f: Fact = { id: `t0.${when.year}.${when.week}.${kind}.${m?.id ?? ''}`, when, kind, team: 't0', players: m ? [m.id] : kind === 'champion' ? men.slice(0, 3).map((x) => x.id) : [], data: { ...who, ...data }, weight };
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
        if (rnd() < 0.4) add('retired', m, { games: int(8, 180), started: int(0, 17), titles: int(0, 2), ...(m.how === 'drafted' ? { all: true } : {}) });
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
        if (kind === 'kept') add(kind, m, { apy: int(800, 21000), years: int(1, 5), starts: true, started: pick([0, 5, 9, 14, 17, 17]), of: 17 });
        else if (kind === 'contract_year') add(kind, m, { apy: int(800, 21000) });
        else if (kind === 'tenure') { if (year - m.joined >= 3) add(kind, m, { starts: true }); }
        else if (kind === 'growth') add(kind, m, rnd() < 0.6 ? { was, now: was + up, up: true } : { was, now: was - up, up: false });
        else add(kind, m, { slot: pick(SLOTS[m.pos]!), ...vs, summer: true, ...('from' in vs ? { gone: rnd() < 0.5 } : {}) });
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
          const n = int(...GAME[st]!), rank = int(1, 4), extras = (k: string): Fact['data'] => (k === 'ry' ? { ra: int(12, 30), rt: int(0, 3) } : k === 'cy' ? { rc: int(5, 14), ct: int(0, 3) } : k === 'py' ? { pt: int(0, 5) } : k === 'tk' ? { sk: int(0, 2) } : {});
          add('big_game', m, { ...o, st, n, ...extras(st), bar: GAME[st]![0], rank, usual: Math.round(n * (rnd() < 0.3 ? 0.5 : 0.9)), next: rank === 1 ? (rnd() < 0.3 ? Math.floor(n / 2) : n - 1 - int(0, 9)) : n + int(1, 50), had: 0, ...(m.how === 'drafted' ? { best: n > m.seen } : {}) });
          m.seen = Math.max(m.seen, n);
          if (rnd() < 0.3 && st !== 'tk') add('milestone', m, { st, n: { py: 5000, ry: 1000, cy: 2000, ik: 10 }[st]!, ...o });
        } else if (r < 0.7) { const over = rnd() < 0.3; m.out = over ? 99 : int(1, 4); add('injury', m, { what: pick(['torn_ACL', 'high_ankle_sprain']), seasonEnding: over, ...(over ? {} : { weeks: int(1, 9) }), ...o }); }
        else if (r < 0.75 && m.pos === 'QB') add('poor_game', m, { ...o, st: 'pi', n: int(3, 5) });
        else if (r < 0.8) { if (!tie) add('old_team', m, { ...o, ...s }); }
        else if (r < 0.86) add('stand_in', m, { slot: pick(SLOTS[m.pos]!), for: `${pick(FIRST)} Hargrove`, ...o });
        else if (r < 0.88 && (m.pos === 'RB' || m.pos === 'WR')) { const more = rnd() < 0.5, a = rnd() < 0.3 && !more ? 0 : int(4, 12), b = int(24, 40); add('usage', m, { st: m.pos === 'RB' ? 'ra' : 'rc', more, n: more ? b : a, games: 4, nBefore: more ? a : b, before: 3, yst: m.pos === 'RB' ? 'ry' : 'cy', yards: int(20, 300), yardsBefore: int(20, 300) }); }
        else if (r < 0.9 && st) { const past = int(...YEAR[st]!); add('passed_last', m, { st, n: past + int(1, 60), last: past, games: int(3, 14), lastGames: 17 }); }
        else if (r < 0.905) add('moved', m, { slot: 'FS', from: m.pos, trial: true, started: true });
        else if (r < 0.92) add(rnd() < 0.5 ? 'won_job' : 'lost_job', m, { slot: pick(SLOTS[m.pos]!) });
        else if (r < 0.96 && st && m.how !== 'drafted') add('milestone', m, { st, n: { py: 5000, ry: 1000, cy: 2000, tk: 100, ik: 10 }[st]!, ...o });
      }
      if (when.week === 9) for (const m of men.filter((z) => z.how === 'signed').slice(0, 2)) add('check_in', m, { stayed: m.joined < year, apy: int(800, 9000), years: 2, games: 8, starts: int(0, 8), ...rec });
      return won;
    };
    for (let k = 1; k <= 18; k++) if (k !== 8) week({ year, week: k }, (add) => {
      play({ year, week: k }, add, {});
      if (k === 18) add('playoffs', null, { made: rec.w >= 9, ...(rec.w >= 9 ? { seed: int(1, 7) } : {}), place: int(1, 4), ...rec }, 0.7);
    }); else week({ year, week: k }, () => undefined);
    const looks = (add: Parameters<Parameters<typeof week>[1]>[0], champion: boolean): void => {
      const prev = rnd() < 0.2 ? ([rec.w, rec.l] as [number, number]) : last;
      add('season', null, { ...rec, pf: int(200, 500), pa: int(200, 500), place: int(1, 4), playoffs: rec.w >= 9, champion, ...(prev ? { pw: prev[0], pl: prev[1], pt: prev[0] === rec.w && prev[1] === rec.l ? rec.t : 0 } : {}), ...(y ? { before: y, best: rnd() < 0.3, worst: rnd() < 0.15 } : {}) }, 0.9);
      for (const m of men) { const st = STAT[m.pos], n = st ? int(...YEAR[st]!) : 0; add('player_season', m, { games: 17, starts: STARTS[(Number(m.id.slice(1)) + (y >> 1)) % STARTS.length]!, of: 17, ...(st ? { st, n, ...(m.had && rnd() < 0.7 ? { prev: m.had } : {}), ...(rnd() < 0.4 ? { rank: int(1, 10) } : {}) } : {}) }); if (n) m.had = n; }
      for (let i = 0; i < 2; i++) { const pos = pick(Object.keys(STAT)), v = int(1, 7), none = rnd() < 0.3, m: Man = { id: `p${++no}`, name: `${pick(FIRST)} ${pick(LAST)}`, pos, age: 29, how: 'here', joined: 2027, first: true, seen: 0, out: 0 }; add('elsewhere', m, none ? { none: true, games: 0, st: STAT[pos]!, n: 0 } : { with: `t${v}`, withName: CITY[v]!, games: 17, st: STAT[pos]!, n: int(...YEAR[STAT[pos]!]!), ...(rnd() < 0.4 ? { rank: int(1, 10) } : {}) }); }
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

const num = (f: Fact | undefined, k: string): number => Number(f?.data[k] ?? NaN);
const before = (a: When, b: When): boolean => a.year < b.year || (a.year === b.year && a.week < b.week);

/** A week with a story to speak of, for every moment and shape a story has: the words don't care how the story was found. */
export function storyWeeks(p: ReturnType<typeof pretend>): { on: string; week: Week }[] {
  const out: { on: string; week: Week }[] = [], started = (f: Fact): boolean => f.kind === 'player_season' && num(f, 'starts') * 2 >= num(f, 'of');
  type Shape = [on: string, why: Mention['why'], kind: string, asks: string, how: string | null, lead: (f: Fact, his: Fact[]) => boolean];
  const since = (f: Fact): number => f.when.year - num(f, 'joined');
  const kinds: [string, string, (f: Fact, his: Fact[]) => boolean][] = [
    ['late_pick', 'can_he_keep_it', (f) => started(f) && num(f, 'round') >= 5 && since(f) >= 1], ['late_pick', 'can_he_keep_it', (f) => started(f) && f.data['how'] === 'signed' && since(f) >= 1],
    ['long_wait', 'can_he_keep_it', (f) => started(f) && since(f) >= 2], ['high_pick', 'will_it_ever_come', (f) => f.kind === 'player_season' && num(f, 'round') === 1 && since(f) >= 1],
    ['one_that_stayed', 'was_it_right', (f) => f.kind === 'kept'], ['big_signing', 'was_it_right', (f) => f.kind === 'signed'], ['comeback', 'is_he_the_same', (f) => f.kind === 'return' || started(f)],
    ['last_years', 'how_long', (f) => started(f) && since(f) >= 1], ['the_constant', 'how_long', (f, his) => started(f) && [1, 2].every((k) => his.some((x) => started(x) && x.when.year === f.when.year - k))], ['the_star', 'how_long', (f) => started(f) && since(f) >= 2], ['came_home', 'what_next', (f) => started(f)], ['lost_the_job', 'will_he_get_it_back', (f) => f.kind === 'player_season'],
    ['broke_out', 'can_he_do_it_again', (f, his) => { const same = his.filter((x) => x.kind === 'player_season' && x.data['st'] === f.data['st']); return started(f) && same.length > 0 && same.every((x) => num(x, 'n') < num(f, 'n')); }],
  ];
  const shapes: Shape[] = [
    ...(['opened', 'turned'] as const).flatMap((why) => kinds.map(([k, asks, lead]): Shape => [`story.${why}.${k}`, why, k, asks, null, lead])),
    ...([['can_he_keep_it', 'kept_it'], ['can_he_keep_it', 'lost_it'], ['will_it_ever_come', 'it_came'], ['was_it_right', 'right'], ['was_it_right', 'wrong'], ['was_it_right', 'not_really'], ['will_he_be_back', 'came_back'], ['is_he_the_same', 'same'], ['is_he_the_same', 'not_quite'], ['is_he_the_same', 'lost_it'], ['will_he_get_it_back', 'got_it_back'], ['can_he_do_it_again', 'did_it_again'], ['can_he_do_it_again', 'one_year']] as const)
      .map(([asks, how]): Shape => [`story.answered.${asks}.${how}`, 'answered', asks === 'will_it_ever_come' ? 'high_pick' : 'comeback', asks, how, (f) => f.kind === 'player_season' && since(f) >= 1 && (how !== 'it_came' || (started(f) && num(f, 'round') <= 2))]),
    ...['will_he_be_back', 'will_it_ever_come', 'can_he_keep_it'].map((asks): Shape => [`story.never.${asks}`, 'closed', asks === 'will_it_ever_come' ? 'high_pick' : 'comeback', asks, 'never', (f, his) => (f.kind === 'left' || f.kind === 'retired') && (asks !== 'will_it_ever_come' || !Number.isNaN(num(f, 'pick'))) && his.filter((x) => started(x) && x.data['st'] !== undefined).length >= 2]),
    ...['will_he_be_back', 'will_it_ever_come', 'can_he_keep_it', 'was_it_right', 'is_he_the_same'].map((asks): Shape => [`story.back.${asks}`, 'back', asks === 'will_it_ever_come' ? 'high_pick' : 'comeback', asks, null, (f, his) => f.kind === 'player_season' && (asks !== 'was_it_right' || his.some((x) => (x.kind === 'signed' || x.kind === 'kept') && x.when.year === f.when.year)) && (asks !== 'will_it_ever_come' || !Number.isNaN(num(f, 'pick')))]),
    ['story.faded', 'closed', 'late_pick', 'what_next', null, (f) => started(f)],
  ];
  const all = [...p.facts.values()];
  for (const [on, why, kind, asks, how, lead] of shapes) {
    let n = 0;
    for (const f of all) {
      if (!f.data['name'] || n >= 12) continue;
      const his = all.filter((x) => x.players[0] === f.players[0] && before(x.when, f.when));
      if (!lead(f, his)) continue;
      const later = why === 'back' || on === 'story.faded', when = later ? { year: f.when.year + 1, week: 6 } : f.when, week = p.weeks.find((w) => w.when.year === when.year && w.when.week === when.week);
      if (!week) continue;
      const oneYear = asks === 'was_it_right' && !!how && his.some((x) => (x.kind === 'signed' || x.kind === 'kept') && x.when.year === when.year), asked = { year: when.year - ((how || later) && !oneYear ? 1 : 0), week: oneYear ? 0 : 104 }, closed = why === 'closed';
      const story = {
        id: 'story.x', kind, player: f.players[0]!, men: [f.players[0]!], opened: asked, beats: [...his.map((x) => x.id), f.id], asks, said: null, owed: null,
        closed: closed ? { when, how: on === 'story.faded' ? 'faded' : 'retired' } : null,
        turns: [{ when: asked, kind, asks, answer: how ? { when, how, by: [f.id] } : null }],
      } as unknown as Story;
      n++;
      // Every third man who goes was here before the writer was: his first season is not in the paper's files.
      const unseen = closed && n % 3 === 0 ? his.find((x) => x.kind === 'player_season')?.id : undefined;
      out.push({ on, week: { ...week, ...(unseen ? { past: (week.past ?? []).filter((x) => x.id !== unseen) } : {}), facts: later ? [] : week.facts, seed: n, book: { stories: [story], table: [{ story: story.id, why, facts: later ? [] : [f.id], since: when }] } } });
    }
  }
  // Men who line up together, and the end of it.
  for (const w of p.weeks.filter((x) => x.when.week === 104 && x.when.year > 2030)) {
    const men = w.facts.filter(started).slice(0, 3);
    if (men.length < 3) continue;
    const line = { id: 'story.line', kind: 'the_line', player: null, men: men.map((f) => f.players[0]!), opened: w.when, beats: all.filter((x) => started(x) && x.when.year > w.when.year - 3 && x.when.year <= w.when.year).map((x) => x.id), asks: 'how_long_together', said: null, owed: null, closed: null, turns: [{ when: w.when, kind: 'the_line', asks: 'how_long_together', answer: null }] } as unknown as Story;
    out.push({ on: 'story.opened.the_line', week: { ...w, facts: [], book: { stories: [line], table: [{ story: line.id, why: 'opened', facts: men.map((f) => f.id), since: w.when }] } } });
  }
  for (const w of p.weeks.filter((x) => x.when.week === 0 && x.facts.some((f) => f.kind === 'retired'))) {
    const f = w.facts.find((x) => x.kind === 'retired')!, line = { id: 'story.line', kind: 'the_line', player: null, men: ['p1', 'p2'], opened: { year: w.when.year - 1, week: 104 }, beats: all.filter((x) => started(x) && x.when.year < w.when.year).slice(-20).map((x) => x.id), asks: 'how_long_together', said: null, owed: null, closed: { when: w.when, how: 'broken_up' }, turns: [{ when: { year: w.when.year - 1, week: 104 }, kind: 'the_line', asks: 'how_long_together', answer: null }] } as unknown as Story;
    out.push({ on: 'story.closed.the_line', week: { ...w, book: { stories: [line], table: [{ story: line.id, why: 'closed', facts: [f.id], since: w.when }] } } });
  }
  return out;
}

/** Every kind of opinion, the week it is made and the week it is settled, right and wrong, by each sort of fact that can settle it. */
export function takeWeeks(p: ReturnType<typeof pretend>): { kind: string; made: Week; settled: Week }[] {
  const out: { kind: string; made: Week; settled: Week }[] = [], n = num, all = [...p.facts.values()];
  const kinds: [string, (f: Fact) => boolean, (f: Fact) => Take['test']][] = [
    ['deal_too_long', (f) => f.kind === 'kept', (f) => ({ by: f.when.year + n(f, 'years') - 1, years: n(f, 'years'), apy: n(f, 'apy'), age_then: n(f, 'age') + n(f, 'years') - 1 })],
    ['deal_will_pay', (f) => f.kind === 'signed', (f) => ({ by: f.when.year + n(f, 'years') - 1, years: n(f, 'years'), apy: n(f, 'apy') })],
    ['pick_will_start', (f) => f.kind === 'drafted', (f) => ({ by: f.when.year + 1, round: n(f, 'round'), pick: n(f, 'pick') })],
    ['wont_start', (f) => f.kind === 'player_season', (f) => ({ by: f.when.year + 2, waited: n(f, 'seasons') + 1, round: 6 })],
    ['will_keep_job', (f) => f.kind === 'won_job' && f.data['summer'] === true, (f) => ({ by: f.when.year, waited: 2, slot: String(f.data['slot']) })],
    ['wont_be_same', (f) => f.kind === 'injury' && f.data['seasonEnding'] === true, (f) => ({ by: f.when.year + 1 })],
    ['best_behind', (f) => f.kind === 'player_season' && f.data['st'] !== undefined, (f) => ({ by: f.when.year + 2, top: 10, peak: 3, peak_year: f.when.year - 1, st: String(f.data['st']), n: n(f, 'n') })],
    ['next_step', (f) => f.kind === 'player_season' && f.data['st'] !== undefined, (f) => ({ by: f.when.year + 2, st: String(f.data['st']), n: n(f, 'n'), prev: Math.floor(n(f, 'n') / 2) })],
    ['record_flatters', (f) => f.kind === 'game' && f.when.week === 9, (f) => ({ by: f.when.year, w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't'), points: f.when.year % 2 ? -12 : 5, left: 9 })],
    ['better_than_record', (f) => f.kind === 'game' && f.when.week === 9, (f) => ({ by: f.when.year, w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't'), points: 31, left: 9 })],
    ['will_slip', (f) => f.kind === 'season', (f) => ({ by: f.when.year + 1, w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't'), points: 4, earned: Math.max(1, n(f, 'w') - 2) })],
    ['will_climb', (f) => f.kind === 'season', (f) => ({ by: f.when.year + 1, w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't'), points: 90, earned: n(f, 'w') + 2 })],
    ['hot_start', (f) => f.kind === 'big_game' && f.when.week < 100 && all.some((x) => x.kind === 'big_game' && x.players[0] === f.players[0] && x.when.year === f.when.year && before(x.when, f.when)), (f) => ({ by: f.when.year, week: f.when.week, top: 10, st: String(f.data['st']) })],
    ['playoffs_yes', (f) => f.kind === 'game' && f.when.week === 5, (f) => ({ by: f.when.year, games: n(f, 'w') + n(f, 'l') + n(f, 't'), w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't') })],
    ['playoffs_no', (f) => f.kind === 'game' && f.when.week === 5, (f) => ({ by: f.when.year, games: n(f, 'w') + n(f, 'l') + n(f, 't'), w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't') })],
    ['run_ends', (f) => f.kind === 'game' && f.when.week === 6, (f) => ({ by: f.when.year, n: 4, next: 2, w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't') })],
    ['slide_ends', (f) => f.kind === 'game' && f.when.week === 6, (f) => ({ by: f.when.year, n: 4, next: 2, w: n(f, 'w'), l: n(f, 'l'), t: n(f, 't') })],
  ];
  /** What settles them besides a man's year and the season's end. */
  const ownWay: Record<string, string> = { playoffs_yes: 'playoffs', playoffs_no: 'playoffs', run_ends: 'game', slide_ends: 'game' };
  const at = (w: When): Week => p.weeks.find((x) => x.when.year === w.year && x.when.week === w.week)!;
  for (const [kind, ok, test] of kinds) for (const how of ownWay[kind] ? [ownWay[kind]!] : ['player_season', 'left', 'retired', 'season', 'won_job', 'lost_job']) {
    let k = 0;
    for (const f of all) {
      if (!ok(f) || k >= 8) continue;
      const about = f.data['name'] ? f.players[0]! : null, t = test(f);
      if (how !== 'season' && !about && !ownWay[kind]) continue;
      const by = all.find((x) => x.kind === how && before(f.when, x.when) && (how === 'season' || (ownWay[kind] ? x.when.year === f.when.year && x.when.week < 100 : x.players[0] === about)) && (how !== 'lost_job' || x.when.week > 0) && (how !== 'player_season' || t['st'] === undefined || x.data['st'] === t['st'])
        // The season alone settles it only when he wasn't in it.
        && (how !== 'season' || (kind === 'record_flatters' || kind === 'better_than_record' ? x.when.year === f.when.year : !about || !all.some((y) => y.kind === 'player_season' && y.players[0] === about && y.when.year === x.when.year))));
      if (!by) continue;
      const take: Take = { id: `take:${kind}`, made: f.when, kind, because: kind === 'hot_start' ? [all.find((x) => x.kind === 'big_game' && x.players[0] === f.players[0] && x.when.year === f.when.year && before(x.when, f.when))!.id, f.id] : [f.id], about, test: { ...t, ...(about ? { age: n(f, 'age') } : {}) }, settled: null };
      k++;
      // Alone in its week, so there is room for it.
      out.push({ kind, made: { ...at(f.when), facts: [f], seed: k, takes: [take] }, settled: { ...at(by.when), facts: [by], seed: k, takes: [{ ...take, settled: { when: by.when, right: k % 2 === 0, by: [by.id] } }] } });
    }
  }
  return out;
}
