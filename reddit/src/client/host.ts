// Runs in the post before the game: hands the game a host that sends each try's deepest level to the server.
type Board = {top: {user: string; score: number}[]; mine: number | null; players: number}
type Host = {
  score(date: string, spec: string, cleared: number, of: number): void
  board(date: string): Promise<Board | null>
}
let sent = -1
const host: Host = {
  score(date, spec, cleared) {
    if (cleared <= sent) return
    sent = cleared
    void fetch('/api/score', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({date, spec, cleared})}).catch(() => undefined)
  },
  async board(date) {
    const rsp = await fetch(`/api/board?date=${encodeURIComponent(date)}`).catch(() => undefined)
    return rsp?.ok ? ((await rsp.json()) as Board) : null
  },
}
;(globalThis as {breaking_host?: Host}).breaking_host = host
