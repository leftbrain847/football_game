import { describe, expect, it } from 'vitest';
import {
  addDriveSnap,
  closeDrive,
  DEFAULT_DRIVE_STORY,
  downCard,
  driveCard,
  newDriveStory,
  type DriveSnap,
  type DriveStory,
  type NextSnap,
} from '../../../src/game/presentation/drive_story';

const at = (quarter: number, secondsLeft: number) => ({ quarter, secondsLeft });
const snap = (o: Partial<DriveSnap> = {}): DriveSnap => ({ offense: 0, down: 1, distance: 10, yardsToGoal: 75, yards: 4, outcome: 'continue', kind: 'run', start: null, after: null, ...o });
const story = (...snaps: DriveSnap[]): DriveStory => snaps.reduce((s, x) => addDriveSnap(s, x), newDriveStory());
const three = (o: Partial<DriveSnap> = {}): DriveSnap[] => [snap(o), snap({ down: 2, distance: 6, ...o }), snap({ down: 3, distance: 2, ...o })];
const next = (o: Partial<NextSnap> = {}): NextSnap => ({ offense: 0, down: 1, distance: 10, yardsToGoal: 75, ...o });

describe('drives', () => {
  it('keeps one drive while the same team has the ball, without touching the story given', () => {
    const first = story(snap());
    const second = addDriveSnap(first, snap({ down: 2 }));
    expect(second.drive?.snaps).toHaveLength(2);
    expect(first.drive?.snaps).toHaveLength(1);
  });

  it('starts a new drive when the offense changes', () => {
    const s = story(...three(), snap({ offense: 1 }));
    expect(s.drive).toMatchObject({ offense: 1, closed: false });
    expect(s.drive?.snaps).toHaveLength(1);
  });

  it.each(['touchdown', 'safety', 'turnoverOnDowns', 'interception', 'fumbleLost'] as const)('starts a new drive after a %s, even for the same team', (outcome) => {
    expect(story(snap({ outcome }), snap()).drive?.snaps).toHaveLength(1);
  });

  it('starts a new drive after closeDrive (a punt returned for a score, say)', () => {
    const s = closeDrive(story(...three()));
    expect(addDriveSnap(s, snap()).drive?.snaps).toHaveLength(1);
    expect(closeDrive(s)).toBe(s);
    expect(closeDrive(newDriveStory())).toEqual(newDriveStory());
  });

  it('starts a new drive across the half and into overtime, not across a quarter or a later overtime period', () => {
    const q = (quarter: number) => snap({ start: at(quarter, 100), after: at(quarter, 90) });
    const after = (a: number, b: number) => story(q(a), q(b)).drive?.snaps.length;
    expect(after(1, 2)).toBe(2);
    expect(after(3, 4)).toBe(2);
    expect(after(2, 3)).toBe(1);
    expect(after(4, 5)).toBe(1);
    expect(after(5, 6)).toBe(2);
  });
});

describe('driveCard', () => {
  it('is null while the drive goes on, and with no drive', () => {
    expect(driveCard(newDriveStory())).toBeNull();
    expect(driveCard(newDriveStory(), { by: 'punt' })).toBeNull();
    expect(driveCard(story(...three()))).toBeNull();
  });

  it('counts a touchdown drive', () => {
    const s = story(
      snap({ yards: 12.4, outcome: 'firstDown', kind: 'pass', start: at(1, 600), after: at(1, 590) }),
      snap({ yards: -2, start: at(1, 560), after: at(1, 554) }),
      snap({ down: 2, yards: 41, outcome: 'firstDown', kind: 'pass', start: at(1, 520), after: at(1, 512) }),
      snap({ yards: 23.6, outcome: 'touchdown', start: at(1, 480), after: at(1, 474) }),
    );
    expect(driveCard(s)).toEqual({
      team: 0,
      result: 'touchdown',
      label: 'Your drive',
      title: 'Touchdown',
      plays: 4,
      yards: 75,
      time: '2:06',
      runs: 2,
      passes: 2,
      firstDowns: 3,
      biggest: { yards: 41, kind: 'pass' },
      stats: [{ value: '4', label: 'plays' }, { value: '75', label: 'yards' }, { value: '2:06', label: 'time' }],
      detail: ['2 runs · 2 passes · 3 first downs', 'Longest: 41-yd pass'],
    });
  });

  it('can leave a touchdown out of the first downs', () => {
    const c = { ...DEFAULT_DRIVE_STORY, touchdownIsFirstDown: false };
    expect(driveCard(story(snap({ outcome: 'touchdown' })), {}, c)?.firstDowns).toBe(0);
  });

  it.each([
    ['interception', 'Interception'],
    ['fumbleLost', 'Fumble'],
    ['turnoverOnDowns', 'Turnover on downs'],
    ['safety', 'Safety'],
  ] as const)('words a drive ended by %s', (outcome, title) => {
    expect(driveCard(story(snap(), snap(), snap({ outcome })))?.title).toBe(title);
  });

  it('gives an interception or lost fumble no yards', () => {
    for (const outcome of ['interception', 'fumbleLost'] as const) {
      const card = driveCard(story(snap(), snap(), snap({ yards: 30, outcome })));
      expect(card?.yards).toBe(8);
      expect(card?.biggest).toEqual({ yards: 4, kind: 'run' });
    }
  });

  it.each([
    ['fieldGoal', 'Field goal'],
    ['missedFieldGoal', 'Missed field goal'],
    ['punt', 'Punt'],
    ['half', 'End of half'],
    ['game', 'End of game'],
  ] as const)('words a drive ended from outside by %s', (by, title) => {
    expect(driveCard(story(...three()), { by, offense: 0 })?.title).toBe(title);
  });

  it('lets the last snap say how it ended over what came from outside', () => {
    expect(driveCard(story(snap({ outcome: 'touchdown' })), { by: 'half' })?.result).toBe('touchdown');
  });

  it('gives no card for the other team or a closed drive', () => {
    expect(driveCard(story(...three()), { by: 'punt', offense: 1 })).toBeNull();
    expect(driveCard(closeDrive(story(...three())), { by: 'punt' })).toBeNull();
  });

  it('skips a short drive unless points were scored on it', () => {
    const short = story(snap(), snap());
    expect(driveCard(short, { by: 'punt' })).toBeNull();
    expect(driveCard(short, { by: 'missedFieldGoal' })).toBeNull();
    expect(driveCard(story(snap({ outcome: 'interception' })))).toBeNull();
    expect(driveCard(short, { by: 'fieldGoal' })?.plays).toBe(2);
    expect(driveCard(story(snap({ outcome: 'safety' })))?.plays).toBe(1);
    expect(driveCard(short, { by: 'punt' }, { ...DEFAULT_DRIVE_STORY, minPlays: 2 })?.plays).toBe(2);
  });

  it('uses singular words for one', () => {
    const card = driveCard(story(snap({ yards: 1, yardsToGoal: 1, outcome: 'touchdown' })));
    expect(card?.stats).toEqual([{ value: '1', label: 'play' }, { value: '1', label: 'yard' }]);
    expect(card?.detail).toEqual(['1 run · 0 passes · 1 first down', 'Longest: 1-yd run']);
    expect(driveCard(story(snap({ yards: -1, outcome: 'safety', kind: 'pass' })))?.stats[1]).toEqual({ value: '-1', label: 'yard' });
  });

  it('names no longest gain when nothing gained', () => {
    const card = driveCard(story(...three({ yards: 0, kind: 'pass' })), { by: 'punt' });
    expect(card?.biggest).toBeNull();
    expect(card?.detail).toEqual(['0 runs · 3 passes · 0 first downs']);
  });

  it('leaves the time out without a clock, or with a clock missing on any snap', () => {
    const card = driveCard(story(...three()), { by: 'punt' });
    expect(card?.time).toBeNull();
    expect(card?.stats).toHaveLength(2);
    const part = story(snap({ start: at(1, 600), after: at(1, 590) }), snap(), snap());
    expect(driveCard(part, { by: 'punt', clock: at(1, 500) })?.time).toBeNull();
  });

  it('counts the time between snaps, across a quarter, and through the kick', () => {
    const s = story(
      snap({ start: at(1, 30), after: at(1, 24) }),
      // The quarter ran out before this snap: the 24 seconds left are the drive's, the new quarter's aren't gone yet.
      snap({ start: at(2, 900), after: at(2, 893) }),
      snap({ start: at(2, 860), after: at(2, 855) }),
    );
    expect(driveCard(s, { by: 'punt' })?.time).toBe('1:15');
    expect(driveCard(s, { by: 'punt', clock: at(2, 840) })?.time).toBe('1:30');
  });

  it('gives a drive at the half what was left of the clock', () => {
    const s = story(snap({ start: at(2, 40), after: at(2, 34) }), snap({ start: at(2, 20), after: at(2, 14) }), snap({ start: at(2, 10), after: at(2, 4) }));
    expect(driveCard(s, { by: 'half', clock: at(3, 900) })?.time).toBe('0:40');
    expect(driveCard(s, { by: 'half', clock: at(2, 0) })?.time).toBe('0:40');
  });

  it('counts a drive through two overtime periods', () => {
    const s = story(snap({ start: at(5, 20), after: at(5, 12) }), snap({ start: at(6, 600), after: at(6, 590) }), snap({ start: at(6, 560), after: at(6, 550) }));
    expect(driveCard(s, { by: 'fieldGoal' })).toMatchObject({ plays: 3, time: '1:10' });
  });

  it('labels their drive', () => {
    expect(driveCard(story(...three({ offense: 1 })), { by: 'punt' })).toMatchObject({ team: 1, label: 'Their drive' });
  });
});

describe('third and fourth down tallies', () => {
  it('counts each team apart, converted by a first down or a touchdown', () => {
    const s = story(
      snap({ down: 3, outcome: 'firstDown' }),
      snap({ down: 3 }),
      snap({ down: 4, outcome: 'turnoverOnDowns' }),
      snap({ offense: 1, down: 3, outcome: 'touchdown' }),
      snap({ offense: 1, down: 4, outcome: 'firstDown' }),
      snap({ offense: 1, down: 3, outcome: 'interception' }),
      snap({ down: 2, outcome: 'firstDown' }),
    );
    expect(s.downs).toEqual([{ third: [1, 2], fourth: [0, 1] }, { third: [1, 2], fourth: [1, 1] }]);
  });

  it('keeps the tallies through a closed drive', () => {
    expect(closeDrive(story(snap({ down: 3 }))).downs[0].third).toEqual([0, 1]);
  });
});

describe('downCard', () => {
  it('stays quiet on an ordinary down', () => {
    expect(downCard(newDriveStory(), next())).toBeNull();
    expect(downCard(newDriveStory(), next({ down: 2, distance: 15, yardsToGoal: 21 }))).toBeNull();
  });

  it('shows third down, without a count until there are enough tries', () => {
    const q = next({ down: 3, distance: 7 });
    expect(downCard(newDriveStory(), q)).toEqual({ team: 0, stake: 'third', kicker: 'Third down', title: '3rd & 7', fact: null });
    expect(downCard(story(snap({ down: 3 })), q)?.fact).toBeNull();
    const s = story(snap({ down: 3, outcome: 'firstDown' }), snap({ down: 3 }), snap({ down: 3, outcome: 'firstDown' }), snap({ down: 3 }), snap({ down: 3 }));
    expect(downCard(s, q)?.fact).toBe('2 of 5 on third down today');
    expect(downCard(s, next({ offense: 1, down: 3 }))?.fact).toBeNull();
  });

  it('words their count as theirs, and fourth down by its own count', () => {
    const s = story(snap({ offense: 1, down: 4, outcome: 'firstDown' }));
    expect(downCard(s, next({ offense: 1, down: 4, distance: 0.4 }))).toEqual({ team: 1, stake: 'fourth', kicker: 'Fourth down', title: '4th & inches', fact: 'They are 1 of 1 on fourth down today' });
  });

  it('shows goal to go on any down, with the drive so far once it has enough snaps', () => {
    expect(downCard(newDriveStory(), next({ distance: 8, yardsToGoal: 8 }))).toMatchObject({ stake: 'goal', title: '1st & Goal', fact: null });
    const s = story(snap({ yards: 30 }), snap({ yards: 37, outcome: 'firstDown', yardsToGoal: 45 }));
    expect(downCard(s, next({ down: 2, distance: 8, yardsToGoal: 8 }))).toMatchObject({ kicker: 'Goal to go', fact: '2 plays, 67 yards this drive' });
  });

  it('ranks the down over the field', () => {
    expect(downCard(newDriveStory(), next({ down: 3, distance: 5, yardsToGoal: 5 }))).toMatchObject({ stake: 'third', title: '3rd & Goal' });
  });

  it('shows the red zone for the first snap inside it only', () => {
    const outside = story(snap({ yardsToGoal: 40 }));
    expect(downCard(outside, next({ yardsToGoal: 20 }))).toMatchObject({ stake: 'redZone', kicker: 'Red zone', title: '1st & 10', fact: null });
    const inside = story(snap({ yardsToGoal: 40 }), snap({ yardsToGoal: 19 }));
    expect(downCard(inside, next({ down: 2, yardsToGoal: 15 }))).toBeNull();
  });

  it('treats a new drive as new: after a change, a score, a kick or the half', () => {
    const q = next({ yardsToGoal: 18 });
    const inside = snap({ yardsToGoal: 18, start: at(2, 50), after: at(2, 40) });
    expect(downCard(story(inside), { ...q, offense: 1 })?.stake).toBe('redZone');
    expect(downCard(story({ ...inside, outcome: 'touchdown' }), q)?.stake).toBe('redZone');
    expect(downCard(closeDrive(story(inside)), q)?.stake).toBe('redZone');
    expect(downCard(story(inside), { ...q, clock: at(3, 900) })?.stake).toBe('redZone');
    expect(downCard(story(inside), { ...q, clock: at(2, 20) })).toBeNull();
  });

  it('takes its numbers from the config', () => {
    const c = { ...DEFAULT_DRIVE_STORY, redZoneYds: 30, minAttempts: { third: 1, fourth: 1 } };
    expect(downCard(newDriveStory(), next({ yardsToGoal: 28 }), c)?.stake).toBe('redZone');
    expect(downCard(story(snap({ down: 3 })), next({ down: 3 }), c)?.fact).toBe('0 of 1 on third down today');
  });
});
