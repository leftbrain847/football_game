/**
 * What a staff changed in a play when it grew a new one from it: the two programs compared part by part, in plain words
 * ("The slot receiver runs a post, not a go"). Every line is read off the two programs; nothing is guessed about why.
 * A cross takes parts from a second play the lore doesn't name, so this says what is different, never where it came from.
 * Pure.
 */
import { DEFAULT_GAME_CONFIG, DEFAULT_QB_SLIDES, RECEIVER_SLOTS, type ReceiverRole } from '../../../engine/src';
import { slotXs } from '../adapt/concept';
import { routeType, type RouteType } from '../adapt/family';
import { RUN_LIBRARY, conceptEntry, designSlots, type PlayProgram, type RouteGene } from '../adapt/program';

const MAN: Record<string, string> = { X: 'The receiver wide left', Z: 'The receiver wide right', Y: 'The tight end', H: 'The slot receiver', RB: 'The back' };
const ROUTE: Record<RouteType, string> = {
  screen: 'a screen', flat: 'a flat', cross: 'a crosser', slant: 'a slant', out: 'an out', curl: 'a curl', dig: 'a dig', corner: 'a corner', post: 'a post', seam: 'a seam', go: 'a go', wheel: 'a wheel',
};
const ROLES: readonly [ReceiverRole, string, string][] = [['WR', 'wide receiver', 'wide receivers'], ['TE', 'tight end', 'tight ends'], ['RB', 'back', 'backs']];
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five'];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const runLabel = (id: string): string => (RUN_LIBRARY.find((r) => r.id === id)?.label ?? id).replace(/ \(.*\)$/, '').toLowerCase();
const qbLabel = (id: string): string => (id === 'bootWeak' ? 'boot away from the tight end' : id === 'bootStrong' ? 'boot to the tight end\'s side' : (DEFAULT_QB_SLIDES.entries.find((e) => e.id === id)?.label ?? id).toLowerCase());
const depthOf = (r: RouteGene): number => Math.max(0, ...r.waypoints.map((w) => w.dy));

/** A route with + toward his own sideline, as `routeType` reads it (a drawn route is kept + to the right). */
function towardSideline(r: RouteGene, x: number | undefined): RouteGene {
  return r.mirror === false && x !== undefined && x < 0 ? { waypoints: r.waypoints.map((w) => ({ ...w, dx: -w.dx })), end: r.end } : r;
}

interface ManRoute { man: string; /** Somebody lines up there: a book can hold a route for a tight end in a play with none. */ on: boolean; route: RouteGene | null }
/** Each man's route: by receiver when both plays are drawn that way, else by where he lines up. */
function routesOf(p: PlayProgram, byMan: boolean): ManRoute[] {
  const slots = designSlots(p.formation), spots = p.formation.spots;
  if (byMan) return p.pass!.perPlayer!.map((r, i) => ({ man: MAN[slots?.[i] ?? 'H']!, on: true, route: r && towardSideline(r, spots?.[i]?.x) }));
  // Where the men really line up: a cross can put drawn routes into a standard formation, which holds no spots.
  const at = slotXs(p, DEFAULT_GAME_CONFIG);
  return RECEIVER_SLOTS.map((s) => { const r = p.pass?.routes[s] ?? null; return { man: MAN[s]!, on: at.has(s), route: r && towardSideline(r, at.get(s)) }; });
}

function routeChange(man: string, a: RouteGene | null, b: RouteGene | null): string | null {
  if (!a && !b) return null;
  if (!a) return `${man} now goes out, on ${ROUTE[routeType(b!)]}`;
  if (!b) return `${man} no longer has a route`;
  if (same(a.waypoints, b.waypoints) && a.end === b.end) return null;
  const ta = routeType(a), tb = routeType(b);
  if (ta !== tb) return `${man} runs ${ROUTE[tb]}, not ${ROUTE[ta]}`;
  const d = Math.round(depthOf(b) - depthOf(a));
  return d ? `${man} runs his route ${Math.abs(d)} yard${Math.abs(d) === 1 ? '' : 's'} ${d > 0 ? 'deeper' : 'shorter'}` : `${man} runs his route on a different path`;
}

const men = (rs: readonly ReceiverRole[]): string => ROLES.flatMap(([r, one, many]) => { const n = rs.filter((x) => x === r).length; return n ? [`${NUMBER[n] ?? n} ${n === 1 ? one : many}`] : []; }).join(', ');

/** Everything about a play but its name and whose it is. */
const drawing = (p: PlayProgram): unknown => { const { id: _i, name: _n, origin: _o, ...rest } = p; return rest; };

/** What is different in `child` from the play it grew from, one line a change (empty: the same play under a new name). */
export function playChanges(parent: PlayProgram, child: PlayProgram): string[] {
  const out: string[] = [];
  const say = (s: string | null): void => { if (s && !out.includes(s)) out.push(s); };
  const pc = parent.concept, cc = child.concept;
  if (cc && cc.play !== pc?.play) say(`Turned into a new kind of play: ${(conceptEntry(child)?.label ?? cc.play).toLowerCase()}`);
  else if (cc && cc.slot !== pc?.slot) say('Another man carries it');
  const fa = parent.formation, fb = child.formation;
  if (!same([...fa.receivers].sort(), [...fb.receivers].sort())) say(`On the field: ${men(fb.receivers)} (was ${men(fa.receivers)})`);
  else if (!same(fa.receivers, fb.receivers) || !same(fa.spots, fb.spots)) say('The same men line up in different places');
  // A drawn spot for the quarterback is where he stands, whatever the depth says.
  const da = fa.qbSpot?.y ?? fa.qbDepthYds, db = fb.qbSpot?.y ?? fb.qbDepthYds;
  if (da !== db) say(db <= 1 && !fb.qbSpot ? 'The quarterback is under center' : `The quarterback lines up ${db} yard${db === 1 ? '' : 's'} back, not ${da}`);
  else if ((fa.qbSpot?.x ?? 0) !== (fb.qbSpot?.x ?? 0)) say('The quarterback lines up in a different spot');
  if (parent.run && child.run) {
    if (parent.run.runId !== child.run.runId && !(cc && cc.play !== pc?.play)) say(`Blocked as ${runLabel(child.run.runId)}, not ${runLabel(parent.run.runId)}`);
    if (parent.run.side !== child.run.side) say('Run to the other side');
  }
  // A new kind of play brings its own routes: naming each would bury the change that matters.
  if (parent.pass && child.pass && cc?.play === pc?.play) {
    const a = parent.pass, b = child.pass;
    const byMan = !!a.perPlayer && !!b.perPlayer && a.perPlayer.length === b.perPlayer.length && same(fa.receivers, fb.receivers) && same(fa.spots, fb.spots);
    const ra = routesOf(parent, byMan), rb = routesOf(child, byMan);
    rb.forEach((x, i) => { if (x.on) say(ra[i]!.on ? routeChange(x.man, ra[i]!.route, x.route) : x.route && `${x.man} runs ${ROUTE[routeType(x.route)]}`); });
    if (a.qbSlideId !== b.qbSlideId) say(`The quarterback's move: ${qbLabel(b.qbSlideId)}, not ${qbLabel(a.qbSlideId)}`);
    if (!a.fakeRunId && b.fakeRunId) say(`Fakes a run first (${runLabel(b.fakeRunId)})`);
    else if (a.fakeRunId && !b.fakeRunId) say('No fake any more');
    else if (a.fakeRunId !== b.fakeRunId) say(`Fakes ${runLabel(b.fakeRunId!)}, not ${runLabel(a.fakeRunId!)}`);
    if (!same(a.reads, b.reads)) say('The quarterback looks at his receivers in a different order');
  }
  return out.length || same(drawing(parent), drawing(child)) ? out : ['A change too small to name'];
}
