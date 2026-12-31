/**
 * "Who he is" on the player card: his five scores as you know them, in words hedged by how sure you are, what each
 * one changes and by how much, and plainly which change nothing (docs/decisions/who_he_is.md). The rows are pure;
 * `whoSection` lays them out.
 */
import { PERSONALITY_KEYS, TRAITS, type FranchiseState, type PersonalityKey, type Player, type TraitId } from '../../franchise';
import { draftKnowledge, levelOfPlay } from '../../franchise/draft';
import { PERSONALITY_LABELS } from '../../franchise/explore/table';
import { basisOf, readOf } from '../../franchise/mind/character';
import { idleScores, impactsOf } from '../../league/mind/impacts';
import { typeRead } from '../../league/mind/growth_type';
import { characterIn } from '../../league/mind/know';
import { el } from '../ui';

export interface WhoRow { label: string; hedge: string; words: string; does: string[] }
export interface Who { basis: string; rows: WhoRow[]; idle: string }

const isScore = (k: PersonalityKey | TraitId): k is PersonalityKey => (PERSONALITY_KEYS as readonly string[]).includes(k);
const list = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`);

/** Everything the section says of him; null for a man who isn't in this franchise. */
export function whoOf(state: FranchiseState, p: Player): Who | null {
  const k = characterIn(state, p.id);
  if (!k) return null;
  const known = draftKnowledge(state)?.(p) ?? null;
  const does = impactsOf({ player: state.players[p.id]!, year: state.clock.year, character: k.character, known });
  const rows: WhoRow[] = PERSONALITY_KEYS.map((key) => ({ label: PERSONALITY_LABELS[key][0], ...readOf(key, k.character[key]), does: does.filter((d) => d.from === key).map((d) => d.text) }));
  // His growth type, once you've interviewed him: the guess, how often one like it is right, and what it would mean. Beside his work ethic: the two say how he will grow.
  const type = typeRead(state, p.id);
  if (type) rows.splice(PERSONALITY_KEYS.indexOf('workEthic') + 1, 0, { label: 'Growth', hedge: 'Probably', words: type.words, does: [`${type.odds} ${type.means}`] });
  for (const d of does) if (!isScore(d.from)) rows.push({ label: 'Durability', hedge: '', words: TRAITS[d.from].label, does: [d.text] });
  const idle = idleScores().map((x) => PERSONALITY_LABELS[x][0].toLowerCase());
  const said = list(idle);
  return { basis: `${basisOf(k.looks)}.`, rows, idle: idle.length ? `${said[0]!.toUpperCase()}${said.slice(1)} change${idle.length === 1 ? 's' : ''} nothing in the game yet.` : '' };
}

/**
 * The line under a prospect's facts: his school and its level, and what that does to the numbers above it. The stats
 * at a small school are flattered, but the shown numbers already allow for it: they are only less sure.
 */
export function schoolLine(state: FranchiseState, p: Player): string | null {
  const l = levelOfPlay(state, p.id);
  if (!l) return null;
  const how = l.noise <= 1 ? '' : l.noise < 1.5 ? ' His numbers are a little less sure for it.'
    : ' Stats run high there. His numbers allow for that, but they are less sure.';
  return `${p.origin}, ${l.label.toLowerCase()}.${how}`;
}

export function whoSection(state: FranchiseState, p: Player): HTMLElement | null {
  const w = whoOf(state, p);
  if (!w) return null;
  return el('section', { className: 'xc-who' }, [
    el('h3', { text: 'Who he is' }),
    el('p', { className: 'muted xc-who-basis', text: w.basis }),
    el('dl', {}, w.rows.flatMap((r) => [
      el('dt', { text: r.label }),
      el('dd', {}, [
        ...(r.hedge ? [el('span', { text: r.words ? `${r.hedge} ` : r.hedge })] : []),
        ...(r.words ? [el('b', { text: r.words })] : []),
        ...r.does.map((t) => el('small', { className: 'muted', text: t })),
      ]),
    ])),
    ...(w.idle ? [el('p', { className: 'muted', text: w.idle })] : []),
  ]);
}
