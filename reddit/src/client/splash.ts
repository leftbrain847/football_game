import {requestExpandedMode} from '@devvit/web/client'

const $ = (id: string) => document.getElementById(id) as HTMLElement
$('play').addEventListener('click', ev => requestExpandedMode(ev, 'game'))
$('date').textContent = new Date().toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})

/** The player's local day, as the game's levels use it (YYYY-MM-DD). */
const localDay = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

type Board = {top: {user: string; score: number}[]; mine: number | null; players: number}
async function showBoard(): Promise<void> {
  const rsp = await fetch(`/api/board?date=${localDay()}`).catch(() => undefined)
  if (!rsp?.ok) return
  const b = (await rsp.json()) as Board
  const list = $('board')
  list.replaceChildren(
    ...b.top.map((row, i) => {
      const li = document.createElement('li')
      li.textContent = `${i + 1}. u/${row.user} · level ${row.score}`
      return li
    }),
  )
  $('line').textContent = b.players
    ? `${b.players} played today${b.mine !== null ? ` · your best: ${b.mine} of 10` : ''}`
    : 'Be the first on today’s board.'
}
void showBoard()
