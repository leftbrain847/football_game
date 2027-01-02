/**
 * The core plays of the learning rebuild (J, 2027-01-02; docs/decisions/core_plays.md): six Air Raid passes and four runs,
 * all from one look, each with a job for all 22 men. Everything here is data and pure functions laid over a config;
 * nothing outside the learned mode reads it, and no play of the standard book is changed. How to use it: the doc.
 */
import {
  DEFAULT_FORMATION,
  DEFAULT_GAME_CONFIG,
  applyPresnapInputs,
  createPlay,
  slotsOf,
  step,
  type DeepPartial,
  type DefensePackage,
  type FormationConfig,
  type GameConfig,
  type LayeredConfig,
  type PassPlayDef,
  type PathDef,
  type PlaySetup,
  type PlayState,
  type ReceiverSlot,
  type ResolvedConfig,
  type Stone,
  type Vec,
} from '../../../engine/src';

/**
 * Who is on the field. Every part is the full play with men left out: the men who stay stand on the same spots, run
 * the same play and have the same jobs. `full`: all 22. `no_lines`: a pass without either line (no rush, a clock on
 * the passer). `lines`: a run with only the two lines, the back and the passer who hands it to him. `lines_backers`: the same
 * with the two linebackers.
 */
export const CORE_PARTS = ['full', 'no_lines', 'lines', 'lines_backers'] as const;
export type CorePart = (typeof CORE_PARTS)[number];
export type CoreDefenseId = 'zone' | 'man';

/** A receiver's job on a pass: his route, and where and when he should be open (`dx` toward his sideline, `dy` downfield, from where he lines up). */
export interface CoreRoute { route: string; dx: number; dy: number; byMs: number; text: string }
export interface CorePass { id: string; label: string; type: 'pass'; /** A play of the standard book used as it is. */ book?: true; routes: Record<ReceiverSlot, CoreRoute>; reads: ReceiverSlot[]; idea: string }
/** A run is always one of the standard book's, called as it is. */
export interface CoreRun { id: string; label: string; type: 'run'; idea: string }
export type CorePlay = CorePass | CoreRun;

export interface CoreConfig {
  /** Without the lines the passer's clock runs out this long after the last man should be open (`clockOf`), ms. */
  graceMs: number;
  /** The pass rush is given this long to get home, and the line this long to hold it, ms. */
  pocketMs: number;
  /** The defense stands this far left of even, so the right safety is always the one nearest the ball and has the same job in every part, yards. */
  tieYds: number;
  defenses: Record<CoreDefenseId, { label: string; coverage: 'cover3' | 'cover1' }>;
}

export const CORE: CoreConfig = {
  graceMs: 500,
  pocketMs: 3000,
  tieYds: 0.01,
  defenses: { zone: { label: 'Zone (three deep)', coverage: 'cover3' }, man: { label: 'Man (one deep)', coverage: 'cover1' } },
};

/** Routes the standard library doesn't have. `dx > 0` = toward his sideline, `dy` from where he stands (the back is 5 yards behind the line). */
export const CORE_ROUTES: PathDef[] = [
  { id: 'core_mesh_low', label: 'Mesh, under', mirror: true, end: 'continue', waypoints: [{ dx: -1, dy: 3 }, { dx: -18, dy: 4 }] },
  { id: 'core_mesh_high', label: 'Mesh, over', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 5 }, { dx: -18, dy: 6 }] },
  { id: 'core_flare', label: 'Flare', mirror: true, end: 'continue', waypoints: [{ dx: 4, dy: 0 }, { dx: 10, dy: 3 }, { dx: 12, dy: 12 }] },
  { id: 'core_stick', label: 'Stick', mirror: true, end: 'stop', waypoints: [{ dx: 0, dy: 5 }, { dx: 1.5, dy: 5, speed: 0.5 }] },
  { id: 'core_arrow', label: 'Arrow (back)', mirror: true, end: 'continue', waypoints: [{ dx: 3, dy: 3 }, { dx: 12, dy: 8 }] },
  { id: 'core_arrow_slot', label: 'Arrow (slot)', mirror: true, end: 'continue', waypoints: [{ dx: 2, dy: 2 }, { dx: 11, dy: 4.5 }] },
  { id: 'core_shallow', label: 'Shallow cross', mirror: true, end: 'continue', waypoints: [{ dx: -2, dy: 2.5 }, { dx: -20, dy: 4 }] },
  { id: 'core_dig', label: 'Dig at 11', mirror: true, end: 'continue', waypoints: [{ dx: 0.5, dy: 11 }, { dx: -14, dy: 11 }] },
  { id: 'core_cross', label: 'Deep cross', mirror: true, end: 'continue', waypoints: [{ dx: -2, dy: 7 }, { dx: -9, dy: 14 }, { dx: -22, dy: 20 }] },
  { id: 'core_deep_dig', label: 'Dig at 15', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 15 }, { dx: -14, dy: 15 }] },
  { id: 'core_quick_out', label: 'Quick out', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 3.5 }, { dx: 10, dy: 4 }] },
  { id: 'core_curl_13', label: 'Curl at 13', mirror: true, end: 'stop', waypoints: [{ dx: 0, dy: 13 }, { dx: -1.5, dy: 11, speed: 0.4 }] },
  { id: 'core_curl_middle', label: 'Curl over the ball', mirror: true, end: 'stop', waypoints: [{ dx: 1, dy: 5 }, { dx: -2.5, dy: 10 }, { dx: -4, dy: 8.5, speed: 0.4 }] },
];

const r = (route: string, dx: number, dy: number, byMs: number, text: string): CoreRoute => ({ route, dx, dy, byMs, text });

export const CORE_PLAYS: CorePlay[] = [
  {
    id: 'core_mesh', label: 'Mesh', type: 'pass', reads: ['RB', 'H', 'Y', 'X', 'Z'],
    idea: 'Two men cross over the middle at arm’s length, so whoever covers them gets in each other’s way.',
    routes: {
      X: r('dig', -5.8, 10.4, 2200, 'Ten yards up, then across the middle behind the crossers.'),
      Z: r('corner', 2.5, 18, 2350, 'Ten yards up, then deep to the corner.'),
      H: r('core_mesh_low', -14, 3.9, 2200, 'Cross left to right at 3 yards, just under the tight end.'),
      Y: r('core_mesh_high', -12, 5.9, 2700, 'Cross right to left at 5 yards, just over the slot man.'),
      RB: r('core_flare', 9.6, 2.8, 1600, 'Swing wide to the right.'),
    },
  },
  {
    id: 'core_stick', label: 'Stick', type: 'pass', reads: ['RB', 'Y', 'X', 'H', 'Z'],
    idea: 'The tight end sits at 5 yards while the back runs wide under him. One defender can’t take both.',
    routes: {
      X: r('slant', -5.2, 7.2, 1400, 'Two yards up, then slant inside.'),
      Z: r('go', 0, 18, 2300, 'Straight up the sideline to clear the corner out.'),
      H: r('core_arrow_slot', 8.2, 3.7, 1400, 'Break to the left sideline at 3 yards.'),
      Y: r('core_stick', 2.2, 5.3, 2000, 'Five yards up, turn out and stop.'),
      RB: r('core_arrow', 8.3, 5.9, 1600, 'Out to the right flat, under the tight end.'),
    },
  },
  {
    id: 'core_shallow', label: 'Shallow cross', type: 'pass', reads: ['Y', 'H', 'X', 'RB', 'Z'],
    idea: 'One man crosses right behind the linemen, another crosses the other way 8 yards deeper.',
    routes: {
      X: r('post', -3.8, 18, 2400, 'Ten yards up, then deep toward the posts.'),
      Z: r('go', 0, 18, 2300, 'Straight up the sideline.'),
      H: r('core_dig', -6.2, 11.6, 2400, 'Eleven yards up, then across left to right.'),
      Y: r('core_shallow', -14, 3.6, 2400, 'Cross right to left at 3 yards, on the heels of the line, and never stop.'),
      RB: r('core_flare', 9.6, 2.8, 1600, 'Swing wide to the right.'),
    },
  },
  {
    id: 'core_y_cross', label: 'Y-cross', type: 'pass', reads: ['X', 'Y', 'H', 'Z', 'RB'],
    idea: 'The tight end runs a long deep cross into the side the other routes have emptied.',
    routes: {
      X: r('go', 0, 20, 2500, 'Straight up the left sideline and take the corner with you.'),
      Z: r('core_deep_dig', -6.3, 15.8, 2800, 'Fifteen yards up, then across.'),
      H: r('core_quick_out', 6.8, 4, 1600, 'Three yards up, then break to the left sideline.'),
      Y: r('core_cross', -18.2, 18.2, 3800, 'Cross the field right to left, climbing to about 18 yards.'),
      RB: r('core_flare', 9.6, 2.8, 1600, 'Swing wide to the right.'),
    },
  },
  {
    id: 'fourVerticals', label: 'Four verticals', type: 'pass', book: true, reads: ['H', 'Y', 'Z', 'X', 'RB'],
    idea: 'Four men straight down the field. Three deep defenders can’t cover four.',
    routes: {
      X: r('go', 0, 20, 2500, 'Straight up the left sideline.'),
      Z: r('go', 0, 20, 2500, 'Straight up the right sideline.'),
      H: r('seam', -1.5, 19.2, 2400, 'Straight up the left seam.'),
      Y: r('seam', -1.4, 18.8, 2800, 'Straight up the right seam.'),
      RB: r('flat', 8.2, 1.6, 1400, 'Out to the right as the short throw.'),
    },
  },
  {
    id: 'core_all_curls', label: 'All curls', type: 'pass', reads: ['X', 'H', 'Y', 'Z', 'RB'],
    idea: 'Three men turn back to the passer across the field, with a short man under each side.',
    routes: {
      X: r('core_curl_13', -1.5, 11, 3000, 'Thirteen yards up, then turn back.'),
      Z: r('curl', -1.1, 8.2, 2600, 'Ten yards up, then turn back.'),
      H: r('core_arrow_slot', 8.2, 3.7, 1400, 'Break to the left sideline at 3 yards.'),
      Y: r('core_curl_middle', -4.5, 8.8, 2900, 'Get outside, then turn back over the middle at about 9 yards.'),
      RB: r('core_arrow', 8.3, 5.9, 1600, 'Out to the right flat.'),
    },
  },
  { id: 'insideZone', label: 'Inside run', type: 'run', idea: 'Everyone blocks the man to his right and the back picks the hole near the middle.' },
  { id: 'toss', label: 'Outside toss', type: 'run', idea: 'The ball goes wide right at once and the back races for the edge.' },
  { id: 'outsideZone', label: 'Outside zone', type: 'run', idea: 'The whole line runs right and the back cuts where it opens.' },
  { id: 'power', label: 'Power', type: 'run', idea: 'The line blocks down and the left guard comes around to lead through the hole.' },
];

export const corePlay = (id: string): CorePlay => {
  const p = CORE_PLAYS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown core play "${id}"`);
  return p;
};

const SLOTS: readonly ReceiverSlot[] = ['X', 'Z', 'Y', 'H', 'RB'];

/** The core passes as the engine's playbook entries (a `book` play is already in it). */
export const corePlayDefs = (): PassPlayDef[] =>
  CORE_PLAYS.flatMap((p) => (p.type === 'pass' && !p.book ? [{ id: p.id, label: p.label, type: 'pass' as const, routes: Object.fromEntries(SLOTS.map((s) => [s, p.routes[s].route])), qbSlideId: 'drop', fake: null, reads: p.reads }] : []));

/** The parts a play can be tested in, smallest first. */
export const partsOf = (play: CorePlay): CorePart[] => (play.type === 'pass' ? ['no_lines', 'full'] : ['lines', 'lines_backers', 'full']);

/** How long the passer has without a rush: until `graceMs` after the last man should be open. */
export const clockOf = (play: CorePass, c: CoreConfig = CORE): number => Math.max(...SLOTS.map((k) => play.routes[k].byMs)) + c.graceMs;

/** The defense each part leaves on the field. */
const LEFT_IN: Record<Exclude<CorePart, 'full'>, DefensePackage['counts']> = {
  no_lines: { DL: 0, LB: 2, CB: 3, S: 2 },
  lines: { DL: 4, LB: 0, CB: 0, S: 0 },
  lines_backers: { DL: 4, LB: 2, CB: 0, S: 0 },
};
const packageId = (part: CorePart): string => `core_${part}`;

/**
 * The layer that puts a core play's look on the field: shotgun, one back, one tight end, three wide receivers, against
 * nickel in the zone or the man call, with the men `part` keeps. Goes on after the game's own feature
 * layers (`engineLayers`), and your policies go on after it.
 */
export function coreLayer(playId: string, defense: CoreDefenseId, part: CorePart = 'full', base: GameConfig = DEFAULT_GAME_CONFIG, c: CoreConfig = CORE): DeepPartial<LayeredConfig> {
  const f = DEFAULT_FORMATION, play = corePlay(playId);
  if (!partsOf(play).includes(part)) throw new Error(`${play.label} has no part "${part}"`);
  const own = new Set(corePlayDefs().map((p) => p.id));
  const ownRoutes = new Set(CORE_ROUTES.map((p) => p.id));
  let men: Partial<FormationConfig> = {};
  if (part === 'no_lines') {
    // With no line the engine would pull the tight end in to the ball, so each man's spot is named (a wide man is held to the sideline margin).
    const wide = base.sport.field.widthYds, lineHalf = ((f.lineCount - 1) * f.lineSplitYds) / 2;
    const slotBack = base.sim.losGapYds + base.disks.roles.WR.radiusYds + f.slotDepthYds;
    men = { offenseCount: 6, lineCount: 0, receiverSpots: [{ x: -wide, y: 0 }, { x: wide, y: 0 }, { x: lineHalf + f.teSplitYds, y: 0 }, { x: -f.wrInnerSplitYds, y: slotBack }, null] };
  } else if (part !== 'full') men = { offenseCount: 7, receiverRoles: ['RB'] };
  return {
    routes: { entries: [...base.routes.entries.filter((e) => !ownRoutes.has(e.id)), ...CORE_ROUTES] },
    plays: { entries: [...base.plays.entries.filter((p) => !own.has(p.id)), ...corePlayDefs()] },
    formation: {
      ...f,
      ...men,
      ...(part === 'full' ? {} : { defensePackageId: packageId(part), defensePackages: [...f.defensePackages, { id: packageId(part), label: 'Core', counts: LEFT_IN[part] }] }),
    },
    defense: { coverage: c.defenses[defense].coverage, rush: { blitzers: 0 }, shade: { yds: -c.tieYds } },
    // Nobody walks up to press before the snap (it is drawn by player id, so a part would line up unlike the full play).
    // Without a rush the passer throws and never runs.
    next: { mn: { press: { enabled: false } }, ...(part === 'no_lines' ? { mq: { enabled: false } } : {}) },
    ...(play.type === 'pass' && part === 'no_lines' ? { sim: { pocketTimerMs: clockOf(play, c) }, qb: { scramble: { enabled: false } } } : {}),
  };
}

/** Lined up in the core look with the play called, ready to snap. `config` must carry that play's `coreLayer`. */
export const lineUpCore = (config: ResolvedConfig, setup: PlaySetup, playId: string): PlayState =>
  applyPresnapInputs(createPlay(config, setup), [{ type: 'callPlay', playId: corePlay(playId).id }], config).state;

/** A man's place in the look: the same name in every part, where his id may differ. */
export const CORE_MEN = ['QB', 'X', 'H', 'Y', 'Z', 'RB', 'LT', 'LG', 'C', 'RG', 'RT', 'DE_L', 'DT_L', 'DT_R', 'DE_R', 'LB_L', 'LB_R', 'CB_L', 'NB', 'CB_R', 'S_L', 'S_R'] as const;
export type CoreMan = (typeof CORE_MEN)[number];

/** Player id by place, for a lined-up core play (left and right as the offense sees it). */
export function coreMenOf(s: Pick<PlayState, 'disks' | 'spotX' | 'mirror'>): Partial<Record<CoreMan, string>> {
  const out: Partial<Record<CoreMan, string>> = {};
  for (const [id, slot] of Object.entries(slotsOf(s))) out[slot] = id;
  const across = (role: Stone['role'], names: readonly CoreMan[]): void => {
    s.disks.filter((d) => d.role === role).sort((a, b) => a.home.x - b.home.x).forEach((d, i) => { const n = names[i]; if (n) out[n] = d.id; });
  };
  across('QB', ['QB']);
  across('OL', ['LT', 'LG', 'C', 'RG', 'RT']);
  across('DL', ['DE_L', 'DT_L', 'DT_R', 'DE_R']);
  across('LB', ['LB_L', 'LB_R']);
  across('CB', ['CB_L', 'NB', 'CB_R']);
  across('S', ['S_L', 'S_R']);
  return out;
}

/**
 * One man's assignment: a goal, never how to reach it, in `words` a person can read. The fields are the snap record's
 * (`AssignmentFact`), so either can be handed to the other.
 */
export interface CoreJob {
  man: CoreMan;
  kind: 'pass' | 'hand_off' | 'carry' | 'route' | 'pass_block' | 'run_block' | 'rush' | 'gap' | 'man' | 'zone';
  words: string;
  /** The man it is about: who he blocks, covers or hands to. Absent: nobody is his. */
  targetId?: string;
  /** The place it is about, field yards: where to be open, the middle of a zone, the gap on the line. */
  spot?: Vec;
  /** When, ms after the snap: be open by, throw by, hold him off until, reach the passer by. */
  byMs?: number;
  routeId?: string;
  deep?: boolean;
  /** The passer's order: receiver ids, first look first. */
  order?: string[];
  /** A receiver's place in that order, 0 first. */
  read?: number;
  /** The carrier: the line to gain, as a field y. */
  toY?: number;
}

const PLACE: Record<CoreMan, string> = {
  QB: 'the passer', X: 'the left wide man', H: 'the slot man', Y: 'the tight end', Z: 'the right wide man', RB: 'the back',
  LT: 'the left tackle', LG: 'the left guard', C: 'the center', RG: 'the right guard', RT: 'the right tackle',
  DE_L: 'the left end', DT_L: 'the left inside lineman', DT_R: 'the right inside lineman', DE_R: 'the right end', LB_L: 'the left linebacker', LB_R: 'the right linebacker',
  CB_L: 'the left corner', NB: 'the nickel back', CB_R: 'the right corner', S_L: 'the left safety', S_R: 'the right safety',
};
/** What to call a man on the screen. Left and right are the offense's. */
export const placeName = (m: CoreMan): string => PLACE[m];

const yds = (n: number): string => `${Math.round(Math.abs(n))} yards`;
const sideOf = (x: number, cx: number): string => (Math.abs(x - cx) < 1 ? 'in the middle' : `${yds(x - cx)} ${x < cx ? 'left' : 'right'} of the ball`);

/**
 * Every man's assignment on a lined-up core play, by player id. Defenders', blockers' and rushers' come from who the
 * engine itself matches up at the snap, read from a snapped copy, so they always fit the call on the field. Pure: `s` is untouched.
 */
export function coreJobs(s: PlayState, config: ResolvedConfig, c: CoreConfig = CORE): Record<string, CoreJob> {
  if (s.phase !== 'presnap' || s.playId === null) throw new Error('coreJobs reads a lined-up play before the snap');
  const play = corePlay(s.playId);
  let snapped = step(s, [{ type: 'snap' }], config);
  // The line is matched up at the snap, the coverage on the next tick.
  if (snapped.phase === 'live' && !snapped.defense.assignments) snapped = step(snapped, [], config);
  const ids = coreMenOf(s);
  const nameOf = new Map(Object.entries(ids).map(([man, id]) => [id, man as CoreMan]));
  const named = (id: string): string => { const m = nameOf.get(id); return m ? PLACE[m] : 'his man'; };
  const line = snapped.line, cover = snapped.defense.assignments ?? {};
  const call = s.call.type === 'run' ? s.call : null;
  const run = call ? config.run.plays.find((p) => p.id === call.runId) : undefined;
  const hole: Vec = { x: s.spotX + (run && call ? run.hole.x * call.dir : 0), y: s.losY };
  const out: Record<string, CoreJob> = {};
  const seconds = (ms: number): string => `${ms / 1000} seconds`;
  const free = new Set(s.disks.filter((d) => d.side === 'defense' && !(line?.rushers ?? []).includes(d.id)).map((d) => d.id));
  /** A wide man on a run has nobody in the box: the nearest defender out there nobody else has is his. */
  const outside = (d: Stone): string | undefined => {
    const near = s.disks.filter((x) => free.has(x.id)).sort((a, b) => Math.abs(a.home.x - d.home.x) - Math.abs(b.home.x - d.home.x) || a.home.y - b.home.y)[0];
    if (near) free.delete(near.id);
    return near?.id;
  };
  const passJob = (p: CorePass, man: CoreMan, d: Stone): Omit<CoreJob, 'man'> => {
    const slot = SLOTS.find((k) => k === man);
    if (slot) {
      const q = p.routes[slot];
      const x = d.home.x + q.dx * (d.home.x < s.spotX ? -1 : 1);
      return { kind: 'route', routeId: q.route, spot: { x: Math.max(1, Math.min(config.sport.field.widthYds - 1, x)), y: d.home.y + q.dy }, byMs: q.byMs, read: p.reads.indexOf(slot), words: q.text };
    }
    if (man === 'QB') {
      const order = p.reads.flatMap((k) => ids[k] ?? []), byMs = config.sim.pocketTimerMs;
      return { kind: 'pass', order, byMs, words: `Get it to an open man within ${seconds(byMs)}. Look first at ${named(order[0] ?? '')}.` };
    }
    const targetId = line?.assignments[d.id] ?? undefined;
    return { kind: 'pass_block', ...(targetId ? { targetId } : {}), byMs: c.pocketMs, words: targetId ? `Keep ${named(targetId)} off the passer for ${seconds(c.pocketMs)}.` : `Nobody is yours: help keep the passer clean for ${seconds(c.pocketMs)}.` };
  };
  const runJob = (man: CoreMan, d: Stone): Omit<CoreJob, 'man'> => {
    const at = sideOf(hole.x, s.spotX);
    if (man === 'QB') return { kind: 'hand_off', ...(ids.RB ? { targetId: ids.RB } : {}), words: 'Give the ball to the back.' };
    if (man === 'RB') return { kind: 'carry', spot: { ...hole }, toY: s.losY + s.situation.distance, words: `Take it through the gap ${at} and reach the line to gain.` };
    const targetId = man === 'X' || man === 'Z' || man === 'H' ? outside(d) : (line?.assignments[d.id] ?? undefined);
    return { kind: 'run_block', ...(targetId ? { targetId } : {}), spot: { ...hole }, words: targetId ? `Keep ${named(targetId)} out of the gap ${at}.` : `Nobody is yours: help open the gap ${at}.` };
  };
  const defenseJob = (d: Stone): Omit<CoreJob, 'man'> => {
    const rf = line?.rf, gap = rf?.front[d.id] ?? rf?.support[d.id];
    const fit = gap !== undefined ? rf?.gaps[gap]?.x : line?.fits?.[d.id];
    if (play.type === 'run' && (fit !== undefined || line?.rushers.includes(d.id))) {
      const x = fit ?? d.home.x;
      return { kind: 'gap', spot: { x, y: s.losY }, words: `Hold the gap ${sideOf(x, s.spotX)} and get to the ball.` };
    }
    const a = cover[d.id];
    if (a?.type === 'man') return { kind: 'man', targetId: a.targetId, words: `Don't let ${named(a.targetId)} be open.` };
    if (a) return { kind: 'zone', spot: { ...a.landmark }, deep: !!a.deep, words: `${a.deep ? 'Let nobody get open deep' : 'Let nobody be open'} around ${yds(a.landmark.y - s.losY)} downfield, ${sideOf(a.landmark.x, s.spotX)}.` };
    return { kind: 'rush', byMs: c.pocketMs, words: `Reach the passer within ${seconds(c.pocketMs)}.` };
  };
  for (const [man, id] of Object.entries(ids) as [CoreMan, string][]) {
    const d = s.disks.find((x) => x.id === id)!;
    out[id] = { man, ...(d.side === 'defense' ? defenseJob(d) : play.type === 'pass' ? passJob(play, man, d) : runJob(man, d)) };
  }
  return out;
}
