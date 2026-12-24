/**
 * Lane AN: which tackle is a big hit, who joins it, who falls on the pile, and who drags the carrier. Pure, and only used
 * with `ContactPickConfig.next.enabled`; `contactsOf` itself is unchanged. Presentation only: the sim never reads it.
 */
import type { SimEvent } from '../../engine/src';
import { DEFAULT_CONTACT_NEXT } from './contact_next_config';
import {
  closingOf, contactsOf, DEFAULT_CONTACT_PICK, hitAngleOf,
  type Contact, type ContactBody, type ContactMemory, type ContactPickConfig,
} from './motion_pick';

export { DEFAULT_CONTACT_NEXT, type ContactNextConfig } from './contact_next_config';

/** The pick config with lane AN on or off. */
export const withNextContacts = (on: boolean, c: ContactPickConfig = DEFAULT_CONTACT_PICK): ContactPickConfig =>
  ({ ...c, next: { ...(c.next ?? DEFAULT_CONTACT_NEXT), enabled: on } });

/** All of lane AN on or off: the contacts, and the get-ups and celebrations after the whistle. */
export const withNextWhistle = (on: boolean, c: ContactPickConfig = DEFAULT_CONTACT_PICK): ContactPickConfig => {
  const p = withNextContacts(on, c);
  return { ...p, next: { ...p.next!, whistle: { ...p.next!.whistle, enabled: on } } };
};

/** Beaten men: defender id → sim ms until which he is out of the play. */
export type BeatenMemory = Record<string, number>;

export interface NextContext {
  /** The players as of the tick before: a tackle's own tick may already have stopped them. */
  before?: ReadonlyMap<string, ContactBody>;
  /** Men already in a contact the screen is playing. */
  busy?: ReadonlySet<string>;
  beaten?: BeatenMemory;
}

type View = Parameters<typeof contactsOf>[0];

/** How fast the two come together along the line between them (m/s), and the tackler's own speed. */
export function impactOf(a: ContactBody, b: ContactBody, yardM: number): { closing: number; own: number } {
  const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, d = Math.hypot(dx, dy);
  const closing = d > 1e-9 ? (((a.vel.x - b.vel.x) * dx + (a.vel.y - b.vel.y) * dy) / d) * yardM : 0;
  return { closing, own: Math.hypot(a.vel.x, a.vel.y) * yardM };
}

/** The man this tick's wrap puts on the carrier first (lane TK's event, read structurally), if any. */
export function wrapOf(events: readonly SimEvent[]): { holderId: string; carrierId: string } | null {
  for (const e of events) {
    if ((e as { type: string }).type !== 'wrap') continue;
    const w = e as unknown as { tacklerId?: string; carrierId?: string; holders?: number | readonly (string | { id: string })[] };
    if (!w.carrierId) continue;
    if (Array.isArray(w.holders)) {
      const first = (w.holders as readonly (string | { id: string })[])[0];
      const id = typeof first === 'string' ? first : first?.id ?? w.tacklerId;
      if (id) return { holderId: id, carrierId: w.carrierId };
    } else if ((w.holders === undefined || w.holders === 1) && w.tacklerId) return { holderId: w.tacklerId, carrierId: w.carrierId };
  }
  return null;
}

/** A tackle or sack with its big hit, its joiners and its pile. */
function gangUp(k: Contact, view: View, by: ReadonlyMap<string, ContactBody>, c: ContactPickConfig, ctx: NextContext, taken: Set<string>): Contact {
  const N = c.next!;
  const a = by.get(k.aId), b = by.get(k.bId);
  if (!a || !b) return k;
  // Each man as he was coming in: the tick before, where there is one.
  const was = (p: ContactBody) => ({ ...p, vel: (ctx.before?.get(p.id) ?? p).vel });
  const car = was(b);
  const out: Contact = { ...k };
  const hit = impactOf(was(a), car, c.yardM);
  // A sack is a big hit only off a real run at him, which the two speeds already ask; a dive never is.
  const event = view.events.find((e) => e.type === 'tackle' && e.carrierId === k.bId) as { helperIds?: readonly string[]; hit?: number } | undefined;
  // Lane TK says which tackles were big hits (`hit`, how hard); without it, the speeds do.
  if (!k.dive && (event?.hit !== undefined || (hit.closing >= N.hitMps && hit.own >= N.hitMinMps))) out.hit = true;
  const free = (p: ContactBody) =>
    p.side === 'defense' && !taken.has(p.id) && !ctx.busy?.has(p.id) && !((ctx.beaten?.[p.id] ?? 0) > view.timeMs) &&
    p.action !== 'engaged' && p.action !== 'down' && p.action !== 'stance';
  const reach = view.players
    .filter(free)
    .map((p) => {
      const d = Math.hypot(p.pos.x - b.pos.x, p.pos.y - b.pos.y), closing = closingOf(was(p), car);
      // The carrier stops at the tackle: a man gets there on his own speed toward him.
      const own = closingOf(was(p), { ...car, vel: { x: 0, y: 0 } });
      return { p, d, closing, inS: own > 0 ? Math.max(0, d - N.reachYds) / own : Infinity };
    })
    .filter((x) => x.closing > 0)
    .sort((x, y) => x.inS - y.inS || x.d - y.d || (x.p.id < y.p.id ? -1 : 1));
  const helpers = event?.helperIds
    ? event.helperIds.map((id) => by.get(id)).filter((p): p is ContactBody => !!p && p.id !== k.aId && !taken.has(p.id))
    : reach.filter((x) => x.d <= N.reachYds).map((x) => x.p);
  const man = (p: ContactBody) => {
    taken.add(p.id);
    return { id: p.id, angle: hitAngleOf(p.pos, b) };
  };
  const join = helpers.slice(0, Math.min(N.maxJoin, N.maxExtra)).map(man);
  const pile = reach.filter((x) => x.d > N.reachYds && x.d <= N.pileYds && x.inS <= N.pileS && !taken.has(x.p.id)).slice(0, Math.max(0, Math.min(N.maxPile, N.maxExtra - join.length))).map((x) => man(x.p));
  if (join.length) out.join = join;
  if (pile.length) out.pile = pile;
  return out;
}

/** `contactsOf`, then (with `c.next.enabled`) big hits, joiners and the pile on its tackles and sacks. */
export function nextContactsOf(view: View, memory: ContactMemory, c: ContactPickConfig, ctx: NextContext = {}): { contacts: Contact[]; memory: ContactMemory } {
  const r = contactsOf(view, memory, c);
  if (!c.next?.enabled) return r;
  const by = new Map(view.players.map((p) => [p.id, p]));
  // Nobody already in this tick's tackle, truck or miss is also a joiner; a block gives way.
  const taken = new Set(r.contacts.filter((k) => k.holds !== 'none').flatMap((k) => [k.aId, k.bId]));
  const contacts = r.contacts.map((k) => (k.kind === 'tackle' && k.holds === 'both' ? gangUp(k, view, by, c, ctx, taken) : k));
  const extra = new Set(contacts.flatMap((k) => [...(k.join ?? []), ...(k.pile ?? [])].map((m) => m.id)));
  return { contacts: contacts.filter((k) => k.kind !== 'block' || (!extra.has(k.aId) && !extra.has(k.bId))), memory: r.memory };
}

/** The beaten men after this tick's events. */
export function beatenAfter(events: readonly SimEvent[], timeMs: number, was: BeatenMemory, beatenMs: number): BeatenMemory {
  const out: BeatenMemory = {};
  for (const [id, t] of Object.entries(was)) if (t > timeMs) out[id] = t;
  for (const e of events) {
    if (e.type === 'brokenTackle') out[e.defenderId] = timeMs + beatenMs;
    else if (e.type === 'move' && e.outcome === 'beat' && e.defenderId) out[e.defenderId] = timeMs + beatenMs;
  }
  return out;
}
