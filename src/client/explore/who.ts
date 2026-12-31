/**
 * "Who he is" on the player card: where he came from, how he grows, his five scores as you know them, in words hedged by
 * how sure you are, what each one changes and by how much, and plainly which change nothing
 * (docs/decisions/who_he_is.md). The rows are pure; `whoSection` lays them out.
 */
import { PERSONALITY_KEYS, rareBodyOf, TRAIT_IDS, TRAITS, type FranchiseState, type PersonalityKey, type Player, type TraitId } from '../../franchise';
import { draftKnowledge, levelOfPlay } from '../../franchise/draft';
import { PERSONALITY_LABELS } from '../../franchise/explore/table';
import { basisOf, readOf } from '../../franchise/mind/character';
import { IMPACTS, idleLabels, idleScores, impactsOf } from '../../league/mind/impacts';
import { typeRead } from '../../league/mind/growth_type';
import { characterIn } from '../../league/mind/know';
import { storyOf } from '../../league/mind/story';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../league/config';
import { el } from '../ui';
import { add, openSheet } from './dom';
import { ageBar, growthOf, type Growth } from './growth';

export interface WhoRow { label: string; hedge: string; words: string; does: string[]; /** The label it is about: tapped, it opens the labels page. */ trait?: TraitId }
export interface Who { from: string; /** His rare body in his own numbers, or ''. */ body: string; growth: Growth | null; basis: string; rows: WhoRow[]; idle: string }

const isScore = (k: PersonalityKey | TraitId): k is PersonalityKey => (PERSONALITY_KEYS as readonly string[]).includes(k);
const list = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`);
const feet = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;

/** What a label is about, beside it. */
const ABOUT: Partial<Record<TraitId, string>> = { iron_man: 'Durability', brittle: 'Durability', mentor: 'Teaching' };

/** A rare body (src/franchise/outliers.ts) in his own numbers. */
const RARE: Readonly<Record<string, (p: Player) => string>> = {
  freakEdge: (p) => `${p.weightLb} lb with a back’s speed (${p.ratings.speed})`,
  scatBack: (p) => `${feet(p.heightIn)}, ${p.weightLb} lb, with ${p.ratings.agility} agility`,
  giantReceiver: (p) => `${feet(p.heightIn)}, ${p.weightLb} lb, with ${p.ratings.speed} speed`,
  fastLineman: (p) => `${p.weightLb} lb lineman with ${p.ratings.speed} speed`,
  cannonArm: (p) => `${p.ratings.throwPower} arm strength with ${p.ratings.throwAccuracy} accuracy`,
};

/** Where he played before (a prospect's school has a line of its own, `schoolLine`), and the line of his background that stayed with him. */
export function fromLine(state: FranchiseState, p: Player): string {
  const story = storyOf(state, p.id);
  return [p.origin && !levelOfPlay(state, p.id) && `From ${p.origin}.`, story].filter(Boolean).join(' ');
}

/** Everything the section says of him; null for a man who isn't in this franchise. */
export function whoOf(state: FranchiseState, p: Player): Who | null {
  const k = characterIn(state, p.id);
  if (!k) return null;
  const known = draftKnowledge(state)?.(p) ?? null, him = state.players[p.id]!;
  const does = impactsOf({ player: him, year: state.clock.year, character: k.character, known });
  const rows: WhoRow[] = PERSONALITY_KEYS.map((key) => ({ label: PERSONALITY_LABELS[key][0], ...readOf(key, k.character[key]), does: does.filter((d) => d.from === key).map((d) => d.text) }));
  // His growth type, once you've interviewed him: the guess, how often one like it is right, and what it would mean. Beside his work ethic: the two say how he will grow.
  // Once he is in the league his type is known, and has its own line and bar.
  const type = known ? typeRead(state, p.id) : null;
  if (type) rows.splice(PERSONALITY_KEYS.indexOf('workEthic') + 1, 0, { label: 'Growth', hedge: 'Probably', words: type.words, does: [`${type.odds} ${type.means}`] });
  for (const d of does) if (!isScore(d.from)) rows.push({ label: ABOUT[d.from] ?? 'Label', hedge: '', words: TRAITS[d.from].label, does: [d.text], trait: d.from });
  // A rare body is told once he has a season behind him; a prospect's would give his true ratings away.
  const rare = !known && him.experience > 0 ? rareBodyOf(him) : null;
  const idle = idleScores().map((x) => PERSONALITY_LABELS[x][0].toLowerCase());
  const said = list(idle);
  return {
    from: fromLine(state, him),
    body: (rare && RARE[rare]?.(him)) || '',
    // A prospect's curve is hidden until it is scouted.
    growth: !known ? growthOf(him, state.clock.year) : known.devCurve ? growthOf({ ...him, devCurve: known.devCurve }, state.clock.year) : null,
    basis: `${basisOf(k.looks)}.`, rows, idle: idle.length ? `${said[0]!.toUpperCase()}${said.slice(1)} change${idle.length === 1 ? 's' : ''} nothing in the game yet.` : '',
  };
}

export interface LabelLine { name: string; does: string; men: number }

/** The labels that do something, what each really does, and how many rostered men carry it. */
export function labelLines(state: FranchiseState, p: Player): LabelLine[] {
  const k = characterIn(state, p.id), idle = new Set(idleLabels());
  if (!k) return [];
  const c = { player: state.players[p.id]!, year: state.clock.year, character: k.character, known: null, cfg: DEFAULT_LEAGUE_SIM_CONFIG };
  const men = Object.values(state.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]).map((id) => state.players[id]).filter((x) => !!x);
  return TRAIT_IDS.filter((t) => !idle.has(t)).flatMap((t) => {
    const does = IMPACTS.filter((i) => (i.on?.() ?? true) && i.labels?.includes(t)).map((i) => i.say(c, t)).filter(Boolean).join(' ');
    return does ? [{ name: TRAITS[t].label, does, men: men.filter((x) => x!.traits.includes(t)).length }] : [];
  });
}

function openLabels(state: FranchiseState, p: Player, host: HTMLElement): void {
  const s = openSheet(host, 'Labels');
  add(s.body, ...labelLines(state, p).map((l) => el('section', { className: 'xc-style' }, [
    el('h3', {}, [el('b', { text: l.name }), el('span', { className: 'muted', text: `${l.men} ${l.men === 1 ? 'man has' : 'men have'} it` })]), el('p', { text: l.does }),
  ])));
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

export function whoSection(state: FranchiseState, p: Player, host?: HTMLElement): HTMLElement | null {
  const w = whoOf(state, p);
  if (!w) return null;
  const words = (r: WhoRow): Node => (r.trait && host ? el('button', { className: 'xc-label', text: `${r.words} ›`, onClick: () => openLabels(state, p, host) }) : el('b', { text: r.words }));
  // The scores that change nothing share one paragraph; what does something gets a row.
  const names = new Set(idleScores().map((k) => PERSONALITY_LABELS[k][0])), quiet = w.rows.filter((r) => names.has(r.label)), rows = w.rows.filter((r) => !names.has(r.label));
  return el('section', { className: 'xc-who' }, [
    el('h3', { text: 'Who he is' }),
    ...(w.from ? [el('p', { text: w.from })] : []),
    ...(w.body ? [el('p', {}, [el('b', { text: 'Rare body: ' }), el('span', { text: `${w.body}.` })])] : []),
    ...(w.growth ? [el('p', { className: 'xc-grow', text: `${w.growth.text}${w.growth.capped ? '. At his ceiling.' : ''}` }), ageBar(w.growth)] : []),
    el('p', { className: 'muted xc-who-basis', text: w.basis }),
    el('dl', {}, rows.flatMap((r) => [
      el('dt', { text: r.label }),
      el('dd', {}, [
        ...(r.hedge ? [el('span', { text: r.words ? `${r.hedge} ` : r.hedge })] : []),
        ...(r.words ? [words(r)] : []),
        ...r.does.map((t) => el('small', { className: 'muted', text: t })),
      ]),
    ])),
    ...(quiet.length ? [el('p', { className: 'muted xc-idle' }, [
      ...quiet.flatMap((r) => [el('span', { text: `${r.label}: ` }), el('b', { text: `${[r.hedge, r.words].filter(Boolean).join(' ').toLowerCase()}. ` })]),
      el('span', { text: quiet.length === 1 ? 'It changes nothing in the game yet.' : 'None of these change anything in the game yet.' }),
    ])] : []),
  ]);
}
