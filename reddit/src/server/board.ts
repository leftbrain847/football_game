/** The day's leaderboard: each player's deepest level that day (Redis sorted set). */
export type Store = {
  zAdd(key: string, ...members: {member: string; score: number}[]): Promise<number>
  zScore(key: string, member: string): Promise<number | undefined>
  zCard(key: string): Promise<number>
  zRange(key: string, start: number, stop: number, options?: {by: 'rank'; reverse?: boolean}): Promise<{member: string; score: number}[]>
}

export const BOARD = {
  size: 10,
  /** The most levels a day has (the Breaking Football spec's 10). */
  maxScore: 10,
  key: (day: string) => `breaking:${day}:board`,
} as const

export class BoardError extends Error {}

/** Keep a score if it beats the player's best today. Returns the best after. */
export async function keepBest(r: Store, day: string, user: string, score: number): Promise<number> {
  if (!Number.isInteger(score) || score < 0 || score > BOARD.maxScore) throw new BoardError('Bad score.')
  const was = await r.zScore(BOARD.key(day), user)
  if (was !== undefined && was >= score) return was
  await r.zAdd(BOARD.key(day), {member: user, score})
  return score
}

export async function board(r: Store, day: string, user: string | null): Promise<{day: string; top: {user: string; score: number}[]; mine: number | null; players: number}> {
  const rows = await r.zRange(BOARD.key(day), 0, BOARD.size - 1, {by: 'rank', reverse: true})
  return {
    day,
    top: rows.map(x => ({user: x.member, score: x.score})),
    mine: user ? ((await r.zScore(BOARD.key(day), user)) ?? null) : null,
    players: await r.zCard(BOARD.key(day)),
  }
}
