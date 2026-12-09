// Runs in the post before the game: hands the game a host that sends each try's deepest level to the server.
type Host = {score(date: string, spec: string, cleared: number, of: number): void}
let sent = -1
const host: Host = {
  score(date, spec, cleared) {
    if (cleared <= sent) return
    sent = cleared
    void fetch('/api/score', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({date, spec, cleared})}).catch(() => undefined)
  },
}
;(globalThis as {breaking_host?: Host}).breaking_host = host
