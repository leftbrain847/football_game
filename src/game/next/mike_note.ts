/**
 * After your pass, whether the linebacker you named the Mike was the one who came (docs/hidden_parts.json `line-calls`:
 * "a line after the play saying if you named the right man"). Counted from who really rushed. Pure.
 */
import type { PlayState } from '../../../engine/src';

export interface MikeCall { named: string; came: boolean; others: string[] }

/** What naming him came to, once the rush is on (`null`: nobody named, or no rush yet). */
export function mikeCall(state: Pick<PlayState, 'atLine' | 'line' | 'disks'>): MikeCall | null {
  const named = state.atLine?.mike, rushers = state.line?.mode === 'pass' ? state.line.rushers : null;
  if (!named || !rushers) return null;
  const backers = rushers.filter((id) => id !== named && state.disks.some((d) => d.id === id && d.side === 'defense' && d.role === 'LB'));
  return { named, came: rushers.includes(named), others: backers };
}

/** The line after the play. `who`: a defender as the screen names him ("#54"). */
export function mikeWords(m: MikeCall, who: (id: string) => string): { text: string; tone: 'good' | 'bad' | 'plain' } {
  if (m.came) return { text: `You named the right man: ${who(m.named)} came, and your line was ready`, tone: 'good' };
  if (m.others.length === 0) return { text: `${who(m.named)} dropped back, and no linebacker came`, tone: 'plain' };
  return { text: `Wrong man: ${who(m.named)} dropped back and ${m.others.map(who).join(' and ')} came`, tone: 'bad' };
}
