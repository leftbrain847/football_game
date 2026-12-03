/** Checks on a saved draft (`extra.draft`): run by validateFranchise on every load, so a broken draft is never resumed. */
import type { Issue } from '../roster';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, lo: number): v is number => Number.isInteger(v) && (v as number) >= lo;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Problems with a franchise's draft. `null` or absent = no draft, which is fine. */
export function draftErrors(raw: Json): Issue[] {
  const d = isObj(raw['extra']) ? raw['extra']['draft'] : undefined;
  if (d === undefined || d === null) return [];
  const out: Issue[] = [], err = (f: string, message: string): void => { out.push({ level: 'error', path: `extra.draft${f ? `.${f}` : ''}`, message }); };
  if (!isObj(d)) { err('', 'The draft is not an object.'); return out; }
  if (d['kind'] !== 'rookie' && d['kind'] !== 'full') err('kind', 'Unknown kind of draft.');
  if (!isInt(d['year'], 1800) || !isInt(d['seasonYear'], 1800)) err('year', 'Bad draft year.');
  const teams = isObj(raw['league']) && Array.isArray(raw['league']['teams']) ? new Set((raw['league']['teams'] as Json[]).map((t) => t['id'])) : new Set();
  const order = d['order'], pool = d['pool'], picks = d['picks'];
  if (!isInt(d['rounds'], 1) || !strings(order) || order.length % (d['rounds'] as number) !== 0) { err('order', 'The pick order does not match the rounds.'); return out; }
  if (!order.every((t) => teams.has(t))) err('order', 'A pick belongs to a team that is not in the league.');
  if (!strings(pool) || !Array.isArray(picks)) { err('pool', 'Missing pool or picks.'); return out; }
  const players = isObj(raw['players']) ? raw['players'] : {}, inPool = new Set(pool);
  if (!pool.every((id) => id in players)) err('pool', 'The pool lists a player who does not exist.');
  const onRoster = new Set<unknown>();
  if (isObj(raw['rosters'])) for (const r of Object.values(raw['rosters'])) if (isObj(r)) for (const l of ['active', 'practice', 'reserve']) if (Array.isArray(r[l])) for (const id of r[l] as unknown[]) onRoster.add(id);
  if (pool.some((id) => onRoster.has(id))) err('pool', 'A player in the draft pool is already on a roster.');
  if (picks.length > order.length) err('picks', 'More picks than the draft has.');
  const seen = new Set<unknown>();
  picks.forEach((p: unknown, i) => {
    if (!isObj(p) || p['no'] !== i + 1 || p['teamId'] !== order[i] || !inPool.has(p['playerId'] as string) || seen.has(p['playerId']) || (p['by'] !== 'user' && p['by'] !== 'ai') || !isInt(p['round'], 1)) err(`picks.${i}`, `Pick ${i + 1} is not valid.`);
    else seen.add(p['playerId']);
  });
  return out;
}
