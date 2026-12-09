/** Every Reddit-side setting in one place. */
export const REDDIT = {
  /** The day's post title; {date} is filled in. */
  postTitle: 'Breaking Football: {date}',
  /** The day turns over at midnight here. */
  timeZone: 'America/New_York',
  menuToast: "Today's Breaking Football post is up.",
} as const

export const Endpoint = {
  Score: '/api/score',
  Board: '/api/board',
  OnAppInstall: '/internal/on/app/install',
  OnMenuNewPost: '/internal/on/menu/new-post',
  OnDailyPost: '/internal/scheduler/daily-post',
} as const

/** The day (YYYY-MM-DD) in the game's time zone. */
export const dayIn = (timeZone: string, now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(now)

/** The post title for a day, e.g. "Daily Gauntlet: December 8, 2026". */
export function postTitle(day: string, template: string = REDDIT.postTitle): string {
  const date = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'})
  return template.replace('{date}', date)
}

/** Days a client may report a score for: its local date can be a day either side of ours. */
export function nearDay(day: string, ours: string): boolean {
  const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Math.abs(ms(day) - ms(ours)) <= 86_400_000
}
