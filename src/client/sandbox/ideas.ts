/**
 * "Start from an idea": the kinds of play a person might want to reward or punish, and the two or three questions that
 * turn one into a house rule. Data only (the page is `start.ts`): every answer is conditions from the engine's own
 * catalogue, so a finished idea is an ordinary house rule, fine-tuned like any other. Pure.
 */
import type { CustomRule, DiskRole, RuleCondition } from '../../../engine/src';
import { settled, whenOf, type RulePart } from '../../league/sandbox/parts';

/** Reward the side that made the play, or punish it. */
export type Aim = 'reward' | 'punish';
type Side = 'offense' | 'defense';
type Then = CustomRule['then'];

export interface Answer { label: string; note?: string; parts: readonly RulePart[] }
export interface Question { ask: string; answers: readonly Answer[] }
export interface Idea {
  id: string;
  label: string;
  blurb: string;
  /** Whose play it is: a reward goes to them, a punishment to the other side. */
  by: Side;
  questions: readonly Question[];
  /** Results that change nothing here (a touchdown that counts as a touchdown): not offered. */
  moot?: readonly string[];
  /** The tile's chalkboard drawing (viewBox 0 0 72 44): the ball's path, then marks (x a defender, o a teammate, b the ball). */
  art: { path: string; dash?: string; marks: readonly (readonly ['x' | 'o' | 'b', number, number])[] };
}

const and = (id: string, more: Omit<RuleCondition, 'id'> = {}): RulePart => ({ cond: { id, ...more }, link: 'and' });
const caused = (id: string): RulePart => ({ cond: { id }, link: 'caused' });
const a = (label: string, ...parts: RulePart[]): Answer => ({ label, parts });
const noted = (label: string, note: string, ...parts: RulePart[]): Answer => ({ label, note, parts });
const who = (label: string, id: string, role: DiskRole): Answer => a(label, and(id, { role }));

export const IDEAS: readonly Idea[] = [
  {
    id: 'move', label: 'A running move', blurb: 'Hurdles, jukes, spins, stiff-arms, trucks', by: 'offense',
    questions: [
      { ask: 'Which move?', answers: [a('A hurdle', and('move', { n: 3 })), a('A juke', and('move', { n: 0 })), a('A spin move', and('move', { n: 1 })), a('A stiff-arm', and('move', { n: 2 })), a('A truck', and('move', { n: 4 }))] },
      { ask: 'Does it have to work?', answers: [
        noted('Only if it caused a broken tackle', 'The move beat the man it was aimed at.', caused('brokenTackle')),
        noted('Any broken tackle on the play will do', 'The move and a broken tackle, even if one had nothing to do with the other.', and('brokenTackle')),
        noted('No, trying it is enough', 'It counts even if he is tackled on the spot.'),
      ] },
    ],
    art: { path: 'M8 34 H24 Q36 2 48 34 H58', marks: [['x', 36, 32], ['b', 62, 34]] },
  },
  {
    id: 'big', label: 'A long gain', blurb: 'Big plays, however they happen', by: 'offense',
    questions: [
      { ask: 'How long?', answers: [a('10 yards or more', and('gainAtLeast', { n: 10 })), a('20 yards or more', and('gainAtLeast', { n: 20 })), a('40 yards or more', and('gainAtLeast', { n: 40 })), a('60 yards or more', and('gainAtLeast', { n: 60 }))] },
      { ask: 'How?', answers: [a('Any way at all'), a('On a pass', and('catch')), a('On a designed run', and('run')), a('On a quarterback scramble', and('scramble'))] },
    ],
    art: { path: 'M6 38 C26 36 40 22 60 10 M50 9 L61 9 L57 19', marks: [['x', 22, 16], ['x', 46, 36]] },
  },
  {
    id: 'catch', label: 'A catch', blurb: 'By a position, or in a place', by: 'offense',
    questions: [
      { ask: 'Who catches it?', answers: [a('Anyone', and('catch')), who('A tight end', 'caughtBy', 'TE'), who('A running back', 'caughtBy', 'RB'), who('A wide receiver', 'caughtBy', 'WR')] },
      { ask: 'What kind of catch?', answers: [a('Any catch'), a('Caught behind the line', and('catchBehindLine')), a('One that gains 20 yards or more', and('gainAtLeast', { n: 20 })), a('One that scores', and('touchdown'))] },
    ],
    art: { path: 'M8 36 Q32 0 58 16', dash: '4 4', marks: [['o', 60, 20], ['b', 36, 13]] },
  },
  {
    id: 'touchdown', label: 'A touchdown', blurb: 'By a way of scoring, or a position', by: 'offense',
    moot: ['touchdown'],
    questions: [
      { ask: 'Scored how?', answers: [a('Any way at all', and('touchdown')), a('On a pass', and('touchdown'), and('catch')), a('On a designed run', and('touchdown'), and('run')), a('On a quarterback scramble', and('touchdown'), and('scramble'))] },
      { ask: 'Who has the ball at the end?', answers: [a('Anyone'), who('An offensive lineman', 'carrierIs', 'OL'), who('A tight end', 'carrierIs', 'TE'), who('A running back', 'carrierIs', 'RB'), who('A wide receiver', 'carrierIs', 'WR')] },
    ],
    art: { path: 'M10 24 H44 M38 18 L45 24 L38 30 M54 4 V40', marks: [['b', 62, 24]] },
  },
  {
    id: 'broken', label: 'A broken tackle', blurb: 'Runners who will not go down', by: 'offense',
    questions: [
      { ask: 'On what kind of play?', answers: [a('Any play', and('brokenTackle')), a('A designed run', and('brokenTackle'), and('run')), a('After a catch', and('brokenTackle'), and('catch')), a('A quarterback scramble', and('brokenTackle'), and('scramble'))] },
      { ask: 'Does the play have to go anywhere?', answers: [a('No'), a('It gains 10 yards or more', and('gainAtLeast', { n: 10 })), a('It moves the chains', and('firstDownGained')), a('It scores', and('touchdown'))] },
    ],
    art: { path: 'M6 30 H26 L34 18 L42 30 H60', marks: [['x', 26, 14], ['x', 43, 14], ['b', 64, 30]] },
  },
  {
    id: 'chains', label: 'Moving the chains', blurb: 'On the downs that matter', by: 'offense',
    moot: ['firstDown'],
    questions: [
      { ask: 'On which down?', answers: [a('Any down', and('firstDownGained')), a('3rd down', and('firstDownGained'), and('down', { n: 3 })), a('4th down', and('firstDownGained'), and('down', { n: 4 }))] },
      { ask: 'With how far to go?', answers: [a('Any distance'), a('5 yards or more', and('distanceAtLeast', { n: 5 })), a('10 yards or more', and('distanceAtLeast', { n: 10 }))] },
    ],
    art: { path: 'M8 22 H50 M44 16 L51 22 L44 28 M28 4 V40 M58 4 V40', marks: [['o', 10, 34]] },
  },
  {
    id: 'scramble', label: 'A quarterback run', blurb: 'He tucks it and goes', by: 'offense',
    questions: [
      { ask: 'How far does he get?', answers: [a('Any scramble', and('scramble')), a('10 yards or more', and('scramble'), and('gainAtLeast', { n: 10 })), a('Past the line to gain', and('scramble'), and('firstDownGained')), a('Into the end zone', and('scramble'), and('touchdown'))] },
      { ask: 'On which down?', answers: [a('Any down'), a('3rd down', and('down', { n: 3 })), a('4th down', and('down', { n: 4 }))] },
    ],
    art: { path: 'M34 38 C14 34 12 22 26 20 C44 18 46 12 48 4', marks: [['x', 20, 8], ['x', 34, 8], ['b', 38, 38]] },
  },
  {
    id: 'lateral', label: 'A lateral', blurb: 'Pitching it back to a teammate', by: 'offense',
    questions: [
      { ask: 'What happens to it?', answers: [a('Any lateral', and('lateral')), a('A teammate catches it', and('lateralCaught')), a('It is dropped', and('droppedLateral'))] },
      { ask: 'On which down?', answers: [a('Any down'), a('3rd down', and('down', { n: 3 })), a('4th down', and('down', { n: 4 }))] },
    ],
    art: { path: 'M22 8 V22 M26 24 L50 34 M41 35 L51 34 L46 26', marks: [['o', 22, 28], ['o', 58, 36], ['x', 22, 4]] },
  },
  {
    id: 'sack', label: 'A sack', blurb: 'Getting to the quarterback', by: 'defense',
    questions: [
      { ask: 'On which down?', answers: [a('Any down', and('sack')), a('3rd down', and('sack'), and('down', { n: 3 })), a('4th down', and('sack'), and('down', { n: 4 }))] },
      { ask: 'Where?', answers: [a('Anywhere'), a('Inside the 20 the offense is attacking', and('redZone')), a('In the offense’s own half', and('ownHalf'))] },
    ],
    art: { path: 'M12 6 L30 24 M22 24 L31 25 L30 16 M60 6 L42 24 M50 24 L41 25 L42 16', marks: [['o', 36, 34]] },
  },
  {
    id: 'takeaway', label: 'A takeaway', blurb: 'Interceptions and lost fumbles', by: 'defense',
    moot: ['turnover'],
    questions: [
      { ask: 'Which kind?', answers: [a('An interception', and('interception')), a('A lost fumble', and('fumbleLost'))] },
      { ask: 'Where is the ball snapped?', answers: [a('Anywhere'), a('Inside the 20 the offense is attacking', and('redZone')), a('In the offense’s own half', and('ownHalf'))] },
    ],
    art: { path: 'M8 38 Q30 4 46 18', dash: '4 4', marks: [['x', 52, 22], ['o', 64, 10], ['b', 28, 18]] },
  },
  {
    id: 'stop', label: 'A stop for a loss', blurb: 'Brought down behind the line', by: 'defense',
    questions: [
      { ask: 'On what kind of play?', answers: [a('Any play', and('lossOfYards')), a('A designed run', and('lossOfYards'), and('run')), a('After a catch', and('lossOfYards'), and('catch'))] },
      { ask: 'Who makes the tackle?', answers: [a('Anyone'), who('A defensive lineman', 'tackledBy', 'DL'), who('A linebacker', 'tackledBy', 'LB'), who('A cornerback', 'tackledBy', 'CB'), who('A safety', 'tackledBy', 'S')] },
    ],
    art: { path: 'M36 4 V40 M58 22 H48 M54 16 L47 22 L54 28', marks: [['o', 22, 22], ['x', 64, 22]] },
  },
  {
    id: 'incomplete', label: 'A pass that falls', blurb: 'Coverage that holds', by: 'defense',
    moot: ['incomplete'],
    questions: [
      { ask: 'On which down?', answers: [a('Any down', and('incomplete')), a('3rd down', and('incomplete'), and('down', { n: 3 })), a('4th down', and('incomplete'), and('down', { n: 4 }))] },
      { ask: 'With how far to go?', answers: [a('Any distance'), a('5 yards or more', and('distanceAtLeast', { n: 5 })), a('10 yards or more', and('distanceAtLeast', { n: 10 }))] },
    ],
    art: { path: 'M8 36 Q30 2 46 34 M52 38 H64', dash: '4 4', marks: [['x', 56, 14], ['b', 49, 38]] },
  },
];

/** The point sizes offered as big buttons. */
export const POINT_CHOICES = [1, 2, 3, 6] as const;

/** Who the points go to: the side that made the play when it is rewarded, the other when it is punished. */
export const paidSide = (by: Side, aim: Aim): Side => ((by === 'offense') === (aim === 'reward') ? 'offense' : 'defense');
export const pointsThen = (side: Side, n: number): Then => ({ id: side === 'offense' ? 'offensePoints' : 'defensePoints', n });

const then = (label: string, id: string, n?: number): { label: string; then: Then } => ({ label, then: n === undefined ? { id } : { id, n } });
/** What else a reward or a punishment can be, for whichever side it helps. */
export const OTHER_RESULTS: Record<Side, readonly { label: string; then: Then }[]> = {
  offense: [then('An automatic first down', 'firstDown'), then('A touchdown', 'touchdown'), then('The down is replayed', 'replayDown')],
  defense: [then('The offense goes back 10 yards', 'penalty', 10), then('The play is wiped out', 'incomplete'), then('The down is used up', 'lossOfDown'), then('The defense gets the ball', 'turnover')],
};

/** The parts picked so far: every answer's, in the order they were asked. `answers[k]` is the k-th question's choice. */
export const ideaParts = (idea: Idea, answers: readonly number[]): RulePart[] => {
  const parts = settled(idea.questions.flatMap((q, k) => (answers[k] === undefined ? [] : (q.answers[answers[k]!]?.parts ?? []).map((p) => ({ ...p, cond: { ...p.cond } })))));
  // "Anyone catches it" says nothing once the kind of catch does.
  const says = (id: string): boolean => parts.some((p) => p.cond.id === id);
  return says('catchBehindLine') || says('caughtBy') ? parts.filter((p) => p.cond.id !== 'catch') : parts;
};

export const ideaRule = (idea: Idea, answers: readonly number[], result: Then): CustomRule => ({ when: whenOf(ideaParts(idea, answers)), then: { ...result } });
