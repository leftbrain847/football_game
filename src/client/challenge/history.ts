/**
 * The Monthly Challenge's history in localStorage (`football-game:challenge`), and the shared words. The rules are
 * pure in src/league/challenge.
 */
import { readChallengeHistory, type ChallengeHistory } from '../../league/challenge';

export const CHALLENGE_UI = {
  storageKey: 'football-game:challenge',
  words: {
    kicker: 'Monthly Challenge',
    tile: 'One bent league a month, same for everyone',
    sub: 'This month’s league, the same for everyone: bent rules, one question. Make your call, start the league, sim it and see.',
    bends: 'This month’s league',
    call: 'Your call',
    pick: 'Pick your answer first',
    start: 'Start the league',
    building: 'Building the month’s league',
    buildingSub: 'Every roster and staff made fresh, with this month’s rules from season 1.',
    studying: 'Every staff is studying the rules: playing the lab’s snaps…',
    labFailed: 'The rules lab didn’t run; the draft goes on without it.',
    team: (name: string) => `You run the ${name}. While the league sims, every team is run by its staff, yours too.`,
    played: 'Months played',
    right: 'Called right',
    done: (label: string, right: boolean) => `This month: ${label} · ${right ? 'called right' : 'called wrong'}`,
    progress: (played: number, of: number) => `Season ${Math.min(played, of)} of ${of} played. Sim the league to answer it.`,
    yourCall: (label: string) => `Your call: ${label}`,
    answer: (label: string) => `Answer: ${label}`,
    offScript: 'The rules were changed after the start, so this file is off the challenge (it doesn’t count).',
    counted: 'Counted for this month',
    share: 'Share',
    copied: 'Copied',
    noClipboard: 'Couldn’t reach the clipboard',
  },
};

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
export const loadChallengeHistory = (): ChallengeHistory => readChallengeHistory(storage()?.getItem(CHALLENGE_UI.storageKey) ?? null);
export const saveChallengeHistory = (h: ChallengeHistory): void => { try { storage()?.setItem(CHALLENGE_UI.storageKey, JSON.stringify(h)); } catch { /* private mode: kept for this visit */ } };

/** This month as `YYYY-MM`, in the player's own time zone (the challenge changes at their month's start). */
export function thisMonth(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Share the text (the share sheet, else the clipboard); `say` reports a clipboard copy. */
export function shareOut(text: string, say: (words: string) => void): void {
  const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
  if (nav.share) { void nav.share({ text }).catch(() => undefined); return; }
  void navigator.clipboard?.writeText(text).then(() => say(CHALLENGE_UI.words.copied), () => say(CHALLENGE_UI.words.noClipboard));
}
